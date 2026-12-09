/**
 * agents.js — Multi-agent architecture with an event bus and Coordinator orchestration.
 * Named agents: CoordinatorAgent, ImageAgent, MatcherAgent, VerifierAgent, NotifierAgent, RecoveryAgent.
 */
(function (global) {
  'use strict';

  const TIMELINE_STAGES = [
    { key: 'reported', label: 'Reported' },
    { key: 'matched', label: 'Matched' },
    { key: 'verified', label: 'Verified' },
    { key: 'notified', label: 'Notified' },
    { key: 'ready_for_pickup', label: 'Ready for pickup' },
    { key: 'recovered', label: 'Recovered' }
  ];

  // Simple Event Bus for inter-agent communication
  const AgentBus = {
    _listeners: {},
    on: function (eventName, handler) {
      if (!this._listeners[eventName]) this._listeners[eventName] = [];
      this._listeners[eventName].push(handler);
    },
    off: function (eventName, handler) {
      if (!this._listeners[eventName]) return;
      this._listeners[eventName] = this._listeners[eventName].filter(function (fn) {
        return fn !== handler;
      });
    },
    emit: function (eventName, payload) {
      const handlers = this._listeners[eventName] || [];
      for (let i = 0; i < handlers.length; i++) {
        try {
          handlers[i](payload);
        } catch (err) {
          // Keep bus resilient
        }
      }
    }
  };

  // Sequential log queue so live agent steps appear one by one with short delays
  const LogPipeline = {
    _queue: [],
    _draining: false,
    _onRenderEntry: null,

    setRenderer: function (fn) {
      this._onRenderEntry = fn;
    },

    push: function (agent, message, targetAgent) {
      const entry = {
        id: global.LFDStorage.generateId('log'),
        timestamp: new Date().toISOString(),
        agent: agent,
        targetAgent: targetAgent || '',
        message: message
      };
      global.LFDStorage.appendLog(entry);
      this._queue.push(entry);
      this._drain();
      return entry;
    },

    _drain: function () {
      if (this._draining || this._queue.length === 0) return;
      this._draining = true;
      const self = this;
      const next = this._queue.shift();
      if (typeof this._onRenderEntry === 'function') {
        this._onRenderEntry(next);
      }
      global.setTimeout(function () {
        self._draining = false;
        self._drain();
      }, 220);
    }
  };

  function advanceItemStatus(itemId, newStatus) {
    const order = ['reported', 'matched', 'verified', 'notified', 'ready_for_pickup', 'recovered'];
    const items = global.LFDStorage.getItems();
    const item = items.find(function (it) { return it.id === itemId; });
    if (!item) return null;

    const currentIdx = order.indexOf(item.status || 'reported');
    const nextIdx = order.indexOf(newStatus);
    const history = Object.assign({}, item.statusHistory || {});
    const now = new Date().toISOString();

    for (let i = 0; i <= nextIdx; i++) {
      const stageKey = order[i];
      if (!history[stageKey]) history[stageKey] = now;
    }

    const finalStatus = nextIdx > currentIdx ? newStatus : item.status;
    return global.LFDStorage.updateItem(itemId, {
      status: finalStatus,
      statusHistory: history
    });
  }

  // 1. Image Agent
  const ImageAgent = {
    name: 'Image Agent',
    analyze: async function (options) {
      LogPipeline.push('Coordinator', 'Coordinator → Image Agent: inspecting uploaded photo', 'Image Agent');
      const result = await global.ImageAnalyzer.analyzePhoto(options);
      const summaryParts = [];
      if (result.category) summaryParts.push(result.category);
      if (result.color) summaryParts.push(result.color);
      if (result.brand) summaryParts.push(result.brand);
      const summary = summaryParts.length ? summaryParts.join(', ') : 'visual histogram extracted';
      const via = result.source === 'gemini' ? 'via Gemini Vision' : 'via local canvas';
      LogPipeline.push('Image Agent', 'Image Agent → Coordinator: detected ' + summary + ' (' + via + ')', 'Coordinator');
      AgentBus.emit('image:analyzed', result);
      return result;
    }
  };

  // 2. Matcher Agent
  const MatcherAgent = {
    name: 'Matcher',
    scanItem: function (newItem, options) {
      const silent = options && options.silent;
      const allItems = global.LFDStorage.getItems();
      const oppositeCount = allItems.filter(function (it) {
        return it.type !== newItem.type && it.status !== 'recovered';
      }).length;

      if (!silent) {
        LogPipeline.push(
          'Coordinator',
          'Coordinator → Matcher: scanning ' + oppositeCount + ' opposite reports for "' + newItem.name + '"',
          'Matcher'
        );
      }

      const candidates = global.MatcherEngine.findMatchesForItem(newItem, allItems);
      if (candidates.length === 0) {
        if (!silent) {
          LogPipeline.push(
            'Matcher',
            'Matcher → Coordinator: no matches >= 45% found yet for "' + newItem.name + '"',
            'Coordinator'
          );
        }
        return [];
      }

      const savedMatches = [];
      for (let i = 0; i < candidates.length; i++) {
        const c = candidates[i];
        const existingMatches = global.LFDStorage.getMatches();
        const existing = existingMatches.find(function (m) {
          return m.lostId === c.lostItem.id && m.foundId === c.foundItem.id;
        });

        const matchRecord = global.LFDStorage.upsertMatch({
          id: existing ? existing.id : global.LFDStorage.generateId('match'),
          lostId: c.lostItem.id,
          foundId: c.foundItem.id,
          score: c.evaluation.totalScore,
          tier: c.evaluation.tier,
          breakdown: c.evaluation.breakdown,
          reasons: c.evaluation.reasons,
          verificationStatus: existing ? existing.verificationStatus : 'pending',
          wrongAttempts: existing ? existing.wrongAttempts : 0,
          locked: existing ? existing.locked : false,
          questions: existing ? existing.questions : null,
          claimCode: existing ? existing.claimCode : '',
          handoverPoint: existing ? existing.handoverPoint : '',
          timeSlot: existing ? existing.timeSlot : '',
          createdAt: existing ? existing.createdAt : new Date().toISOString()
        });

        advanceItemStatus(c.lostItem.id, 'matched');
        advanceItemStatus(c.foundItem.id, 'matched');
        savedMatches.push(matchRecord);

        if (c.evaluation.tier === 'strong') {
          LogPipeline.push(
            'Matcher',
            'Matcher → Verifier: strong match ' + c.evaluation.totalScore + '% ("' + c.lostItem.name + '" ↔ "' + c.foundItem.name + '")',
            'Verifier'
          );
        } else {
          LogPipeline.push(
            'Matcher',
            'Matcher → Notifier: possible match ' + c.evaluation.totalScore + '% ("' + c.lostItem.name + '" ↔ "' + c.foundItem.name + '")',
            'Notifier'
          );
        }

        AgentBus.emit('match:found', {
          match: matchRecord,
          lostItem: c.lostItem,
          foundItem: c.foundItem,
          isNew: !existing
        });
      }

      return savedMatches;
    }
  };

  // 3. Verifier Agent
  const VerifierAgent = {
    name: 'Verifier',

    generateQuestions: function (match, lostItem, foundItem) {
      const hidden = Array.isArray(foundItem.hiddenDetails) ? foundItem.hiddenDetails.filter(Boolean) : [];
      const cat = foundItem.category || 'item';

      const q1Expected = hidden.length > 0 ? hidden : [foundItem.description || foundItem.color || cat];
      const q2Expected = hidden.concat([foundItem.brand || '', foundItem.description || '']).filter(Boolean);
      const q3Expected = [
        foundItem.location || '',
        lostItem.location || '',
        foundItem.datetime || '',
        lostItem.datetime || ''
      ].filter(Boolean);

      return [
        {
          id: 'q1',
          prompt:
            'Question 1: Describe a distinguishing mark, sticker, scratch, or hidden detail on this ' +
            cat.toLowerCase() +
            ' that only the owner would know.',
          placeholder: 'e.g. cracked bottom corner, cat sticker on back',
          expectedPool: q1Expected
        },
        {
          id: 'q2',
          prompt:
            'Question 2: Mention a secondary detail — such as the brand, inside contents, wallpaper, case, or another unique feature.',
          placeholder: 'e.g. Samsung, astronaut lockscreen, physics notebook inside',
          expectedPool: q2Expected
        },
        {
          id: 'q3',
          prompt:
            'Question 3: Where on campus (building/zone) and roughly when was this ' +
            cat.toLowerCase() +
            ' lost?',
          placeholder: 'e.g. Library or Main Block, afternoon / today',
          expectedPool: q3Expected
        }
      ];
    },

    _scoreQuestionAnswer: function (answer, expectedPool, extraLocations) {
      const ansTokens = global.MatcherEngine.tokenize(answer);
      if (!ansTokens.length) return false;

      const combinedExpected = (expectedPool || []).join(' ');
      const expTokens = global.MatcherEngine.tokenize(combinedExpected);

      // Include adjacent locations as valid campus-zone approximations for Q3
      if (Array.isArray(extraLocations)) {
        for (let i = 0; i < extraLocations.length; i++) {
          const adjTokens = global.MatcherEngine.tokenize(extraLocations[i]);
          for (let j = 0; j < adjTokens.length; j++) {
            if (expTokens.indexOf(adjTokens[j]) === -1) expTokens.push(adjTokens[j]);
          }
        }
      }

      if (!expTokens.length) return ansTokens.length >= 1;

      for (let i = 0; i < ansTokens.length; i++) {
        for (let j = 0; j < expTokens.length; j++) {
          if (global.MatcherEngine.fuzzyTokenMatch(ansTokens[i], expTokens[j]) >= 0.72) {
            return true;
          }
        }
      }

      // Substring check for multi-word phrases or short codes (like "RK", "fx991")
      const cleanAns = (answer || '').toLowerCase().trim();
      for (let k = 0; k < expectedPool.length; k++) {
        const piece = String(expectedPool[k] || '').toLowerCase().trim();
        if (piece.length >= 2 && (cleanAns.indexOf(piece) !== -1 || piece.indexOf(cleanAns) !== -1)) {
          if (cleanAns.length >= 2) return true;
        }
      }
      return false;
    },

    verifyAttempt: function (matchId, answers) {
      const matches = global.LFDStorage.getMatches();
      const match = matches.find(function (m) { return m.id === matchId; });
      if (!match) return { error: 'Match not found.' };
      if (match.locked) return { error: 'This claim is locked after 3 failed attempts.' };

      const items = global.LFDStorage.getItems();
      const lostItem = items.find(function (it) { return it.id === match.lostId; });
      const foundItem = items.find(function (it) { return it.id === match.foundId; });
      if (!lostItem || !foundItem) return { error: 'Matched items no longer exist.' };

      const questions = this.generateQuestions(match, lostItem, foundItem);
      const adjFound = global.MatcherEngine.LOCATION_ADJACENCY[foundItem.location] || [];
      const adjLost = global.MatcherEngine.LOCATION_ADJACENCY[lostItem.location] || [];
      const adjacentZones = adjFound.concat(adjLost);

      const results = [];
      let score = 0;

      // Track Q1 matched phrase so Q2 prefers a different detail if multiple hidden details exist
      const q1Pass = this._scoreQuestionAnswer(answers[0], questions[0].expectedPool);
      if (q1Pass) score += 1;
      results.push({ index: 1, passed: q1Pass });

      const q2Pass = this._scoreQuestionAnswer(answers[1], questions[1].expectedPool);
      if (q2Pass) score += 1;
      results.push({ index: 2, passed: q2Pass });

      // For Q3 also accept time descriptors like today, yesterday, morning, afternoon, evening, night, hours
      const q3Pool = questions[2].expectedPool.concat([
        'today', 'yesterday', 'morning', 'afternoon', 'evening', 'night', 'hour', 'hours', 'day'
      ]);
      const q3Pass = this._scoreQuestionAnswer(answers[2], q3Pool, adjacentZones);
      if (q3Pass) score += 1;
      results.push({ index: 3, passed: q3Pass });

      const passed = score >= 2;
      if (passed) {
        global.LFDStorage.updateMatch(matchId, {
          verificationStatus: 'verified',
          verificationScore: score
        });
        advanceItemStatus(lostItem.id, 'verified');
        advanceItemStatus(foundItem.id, 'verified');

        LogPipeline.push(
          'Verifier',
          'Verifier → Notifier: ownership verified (' + score + '/3) for "' + lostItem.name + '"',
          'Notifier'
        );

        AgentBus.emit('verification:passed', {
          matchId: matchId,
          score: score,
          lostItem: lostItem,
          foundItem: foundItem
        });

        return {
          passed: true,
          score: score,
          results: results,
          wrongAttempts: match.wrongAttempts || 0,
          locked: false
        };
      } else {
        const nextWrong = (match.wrongAttempts || 0) + 1;
        const locked = nextWrong >= 3;
        global.LFDStorage.updateMatch(matchId, {
          wrongAttempts: nextWrong,
          locked: locked,
          verificationStatus: locked ? 'locked' : 'failed'
        });

        LogPipeline.push(
          'Verifier',
          locked
            ? 'Verifier → Coordinator: claim LOCKED after 3 failed attempts for "' + lostItem.name + '"'
            : 'Verifier → Coordinator: verification failed (' + score + '/3), attempt ' + nextWrong + '/3',
          'Coordinator'
        );

        return {
          passed: false,
          score: score,
          results: results,
          wrongAttempts: nextWrong,
          locked: locked
        };
      }
    }
  };

  // 4. Notifier Agent
  const NotifierAgent = {
    name: 'Notifier',

    notifyMatchFound: function (match, lostItem, foundItem) {
      // Avoid duplicate match-found notifications for the same match
      const existing = global.LFDStorage.getNotifications().some(function (n) {
        return n.matchId === match.id && n.kind === 'match_found';
      });
      if (existing) return;

      const maskedFinder = global.LFDStorage.maskContact(foundItem.contactInfo, foundItem.contactName);
      const maskedOwner = global.LFDStorage.maskContact(lostItem.contactInfo, lostItem.contactName);
      const now = new Date().toISOString();

      global.LFDStorage.addNotification({
        id: global.LFDStorage.generateId('notif'),
        matchId: match.id,
        kind: 'match_found',
        recipientRole: 'Owner (' + lostItem.contactName + ')',
        title: 'Potential Match Found (' + match.score + '%) — ' + lostItem.name,
        body:
          'Found item "' +
          foundItem.name +
          '" at ' +
          foundItem.location +
          ' matches your lost ' +
          lostItem.category +
          '. Finder contact stays masked (' +
          maskedFinder +
          ') until ownership is verified.',
        maskedContact: maskedFinder,
        verified: false,
        read: false,
        createdAt: now
      });

      global.LFDStorage.addNotification({
        id: global.LFDStorage.generateId('notif'),
        matchId: match.id,
        kind: 'match_found',
        recipientRole: 'Finder (' + foundItem.contactName + ')',
        title: 'Owner Match Candidate (' + match.score + '%) — ' + foundItem.name,
        body:
          'A lost report for "' +
          lostItem.name +
          '" matches what you found at ' +
          foundItem.location +
          '. Owner contact stays masked (' +
          maskedOwner +
          ') until ownership verification passes.',
        maskedContact: maskedOwner,
        verified: false,
        read: false,
        createdAt: now
      });

      LogPipeline.push(
        'Notifier',
        'Notifier → Coordinator: masked match alerts sent to owner & finder (' + maskedOwner + ' / ' + maskedFinder + ')',
        'Coordinator'
      );
    },

    notifyVerifiedAndHandover: function (match, lostItem, foundItem, recoveryPlan) {
      advanceItemStatus(lostItem.id, 'notified');
      advanceItemStatus(foundItem.id, 'notified');

      const ownerContact = (lostItem.contactInfo || lostItem.contactName) + ' (' + lostItem.contactName + ')';
      const finderContact = (foundItem.contactInfo || foundItem.contactName) + ' (' + foundItem.contactName + ')';
      const now = new Date().toISOString();

      // Mark earlier masked notifications for this match as unlocked
      const updatedList = global.LFDStorage.getNotifications().map(function (n) {
        if (n.matchId === match.id) {
          return Object.assign({}, n, { verified: true });
        }
        return n;
      });
      global.LFDStorage.saveNotifications(updatedList);

      global.LFDStorage.addNotification({
        id: global.LFDStorage.generateId('notif'),
        matchId: match.id,
        kind: 'verified_handover',
        recipientRole: 'Owner (' + lostItem.contactName + ')',
        title: 'Ownership Verified! Claim Code ' + recoveryPlan.claimCode,
        body:
          'Your claim for "' +
          lostItem.name +
          '" passed verification. Pick up at ' +
          recoveryPlan.handoverPoint +
          ' (' +
          recoveryPlan.timeSlot +
          '). Finder contact unlocked: ' +
          finderContact +
          '.',
        unmaskedContact: finderContact,
        claimCode: recoveryPlan.claimCode,
        verified: true,
        read: false,
        createdAt: now
      });

      global.LFDStorage.addNotification({
        id: global.LFDStorage.generateId('notif'),
        matchId: match.id,
        kind: 'verified_handover',
        recipientRole: 'Finder (' + foundItem.contactName + ')',
        title: 'Owner Verified for "' + foundItem.name + '" — ' + recoveryPlan.claimCode,
        body:
          'Ownership verified! Please drop off / coordinate handover at ' +
          recoveryPlan.handoverPoint +
          ' (' +
          recoveryPlan.timeSlot +
          '). Owner contact unlocked: ' +
          ownerContact +
          '.',
        unmaskedContact: ownerContact,
        claimCode: recoveryPlan.claimCode,
        verified: true,
        read: false,
        createdAt: now
      });

      LogPipeline.push(
        'Notifier',
        'Notifier → Recovery: verified notifications sent & contacts unmasked for ' + recoveryPlan.claimCode,
        'Recovery'
      );
    }
  };

  // 5. Recovery Agent
  const RecoveryAgent = {
    name: 'Recovery',

    scheduleHandover: function (matchId, lostItem, foundItem) {
      const libraryZones = ['Library', 'Main Block', 'Auditorium'];
      const handoverPoint =
        libraryZones.indexOf(foundItem.location) !== -1 ? 'Library Help Desk' : 'Security Desk';

      const now = new Date();
      const hour = now.getHours();
      const timeSlot =
        hour < 15
          ? 'Today, 4:00 PM – 5:30 PM'
          : 'Tomorrow, 10:30 AM – 12:00 PM';

      const digits = String(Math.floor(1000 + Math.random() * 9000));
      const claimCode = 'LFD-' + digits;

      const updatedMatch = global.LFDStorage.updateMatch(matchId, {
        handoverPoint: handoverPoint,
        timeSlot: timeSlot,
        claimCode: claimCode,
        verificationStatus: 'ready_for_pickup'
      });

      return {
        match: updatedMatch,
        handoverPoint: handoverPoint,
        timeSlot: timeSlot,
        claimCode: claimCode
      };
    },

    finalizeReadyForPickup: function (matchId, lostItem, foundItem, plan) {
      advanceItemStatus(lostItem.id, 'ready_for_pickup');
      advanceItemStatus(foundItem.id, 'ready_for_pickup');

      LogPipeline.push(
        'Recovery',
        'Recovery → Coordinator: claim ' +
          plan.claimCode +
          ' scheduled at ' +
          plan.handoverPoint +
          ' (' +
          plan.timeSlot +
          ') — Ready for pickup',
        'Coordinator'
      );
      AgentBus.emit('recovery:ready', { matchId: matchId, plan: plan });
    },

    markRecovered: function (matchId) {
      const matches = global.LFDStorage.getMatches();
      const match = matches.find(function (m) { return m.id === matchId; });
      if (!match) return null;

      global.LFDStorage.updateMatch(matchId, {
        verificationStatus: 'recovered',
        recoveredAt: new Date().toISOString()
      });

      advanceItemStatus(match.lostId, 'recovered');
      advanceItemStatus(match.foundId, 'recovered');

      const items = global.LFDStorage.getItems();
      const lostItem = items.find(function (it) { return it.id === match.lostId; });

      LogPipeline.push(
        'Recovery',
        'Recovery → Coordinator: ' +
          (match.claimCode || 'Claim') +
          ' (' +
          (lostItem ? lostItem.name : 'Item') +
          ') marked as Recovered',
        'Coordinator'
      );

      global.LFDStorage.addNotification({
        id: global.LFDStorage.generateId('notif'),
        matchId: match.id,
        kind: 'recovered',
        recipientRole: 'All Parties',
        title: 'Case Closed: ' + (lostItem ? lostItem.name : 'Item') + ' Recovered',
        body:
          'Claim ' +
          (match.claimCode || '') +
          ' has been successfully handed over at ' +
          (match.handoverPoint || 'Campus Desk') +
          ' and marked Recovered.',
        verified: true,
        read: false,
        createdAt: new Date().toISOString()
      });

      AgentBus.emit('recovery:completed', { matchId: matchId });
      return true;
    }
  };

  // 6. Coordinator Agent — Orchestrates hand-offs across the event bus
  const CoordinatorAgent = {
    name: 'Coordinator',
    _initialized: false,

    init: function () {
      if (this._initialized) return;
      this._initialized = true;

      AgentBus.on('report:submitted', function (payload) {
        const item = payload.item;
        const silent = payload.silent;
        if (!silent) {
          LogPipeline.push(
            'Coordinator',
            'Coordinator: new ' + item.type.toUpperCase() + ' report registered — "' + item.name + '" at ' + item.location,
            'Matcher'
          );
        }
        MatcherAgent.scanItem(item, { silent: silent });
      });

      AgentBus.on('match:found', function (payload) {
        if (payload.isNew) {
          NotifierAgent.notifyMatchFound(payload.match, payload.lostItem, payload.foundItem);
        }
      });

      AgentBus.on('verification:passed', function (payload) {
        const plan = RecoveryAgent.scheduleHandover(payload.matchId, payload.lostItem, payload.foundItem);
        NotifierAgent.notifyVerifiedAndHandover(plan.match, payload.lostItem, payload.foundItem, plan);
        RecoveryAgent.finalizeReadyForPickup(payload.matchId, payload.lostItem, payload.foundItem, plan);
      });
    },

    submitReport: function (itemData, options) {
      const now = new Date().toISOString();
      const item = Object.assign(
        {
          id: global.LFDStorage.generateId(itemData.type || 'item'),
          status: 'reported',
          statusHistory: { reported: now },
          createdAt: now
        },
        itemData
      );
      global.LFDStorage.addItem(item);
      AgentBus.emit('report:submitted', { item: item, silent: options && options.silent });
      return item;
    }
  };

  CoordinatorAgent.init();

  global.Agents = {
    TIMELINE_STAGES: TIMELINE_STAGES,
    AgentBus: AgentBus,
    LogPipeline: LogPipeline,
    CoordinatorAgent: CoordinatorAgent,
    ImageAgent: ImageAgent,
    MatcherAgent: MatcherAgent,
    VerifierAgent: VerifierAgent,
    NotifierAgent: NotifierAgent,
    RecoveryAgent: RecoveryAgent,
    advanceItemStatus: advanceItemStatus
  };
})(window);
