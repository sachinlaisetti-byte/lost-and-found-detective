/**
 * agents.js — Multi-agent architecture with an event bus and Coordinator orchestration
 * under the single global namespace window.LFD.Agents.
 */
(function (global) {
  'use strict';

  const LFD = global.LFD || (global.LFD = {});
  const C = LFD.CONSTANTS;
  const T = C.THRESHOLDS;
  const TIMELINE_STAGES = C.TIMELINE_STAGES;

  /**
   * Event bus connecting autonomous agents.
   */
  const AgentBus = {
    _listeners: {},

    /**
     * Subscribes a handler to a named bus event.
     * @param {string} eventName - Event identifier.
     * @param {Function} handler - Listener callback.
     */
    on: function (eventName, handler) {
      if (!this._listeners[eventName]) this._listeners[eventName] = [];
      this._listeners[eventName].push(handler);
    },

    /**
     * Unsubscribes a handler from a named bus event.
     * @param {string} eventName - Event identifier.
     * @param {Function} handler - Listener callback to remove.
     */
    off: function (eventName, handler) {
      if (!this._listeners[eventName]) return;
      this._listeners[eventName] = this._listeners[eventName].filter(function (fn) {
        return fn !== handler;
      });
    },

    /**
     * Emits an event with payload to all registered handlers.
     * @param {string} eventName - Event identifier.
     * @param {*} payload - Event payload.
     */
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

  /**
   * Sequential animated log queue that persists up to MAX_LOG_ENTRIES (200) and streams UI updates.
   */
  const LogPipeline = {
    _queue: [],
    _draining: false,
    _onRenderEntry: null,

    /**
     * Registers a UI render callback for incoming log entries.
     * @param {Function} fn - Renderer callback receiving a log entry.
     */
    setRenderer: function (fn) {
      this._onRenderEntry = fn;
    },

    /**
     * Persists a new agent activity entry and queues it for sequential UI display.
     * @param {string} agent - Originating agent name.
     * @param {string} message - Human-readable hand-off message.
     * @param {string} [targetAgent=''] - Optional target agent name.
     * @returns {Object} Saved log entry.
     */
    push: function (agent, message, targetAgent) {
      const entry = {
        id: LFD.Storage.generateId('log'),
        timestamp: new Date().toISOString(),
        agent: agent,
        targetAgent: targetAgent || '',
        message: message
      };
      LFD.Storage.appendLog(entry);
      this._queue.push(entry);
      this._drain();
      return entry;
    },

    /**
     * Flushes queued log entries one by one with short delays for live visual feedback.
     */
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

  /**
   * Advances an item's status forward along TIMELINE_STAGES without ever regressing.
   * @param {string} itemId - Item ID.
   * @param {string} newStatus - Target stage key.
   * @returns {Object|null} Updated item or null.
   */
  function advanceItemStatus(itemId, newStatus) {
    const order = TIMELINE_STAGES.map(function (s) { return s.key; });
    const items = LFD.Storage.getItems();
    const item = items.find(function (it) { return it.id === itemId; });
    if (!item) return null;

    const currentIdx = order.indexOf(item.status || 'reported');
    const nextIdx = order.indexOf(newStatus);
    if (nextIdx === -1) return item;

    const history = Object.assign({}, item.statusHistory || {});
    const now = new Date().toISOString();

    for (let i = 0; i <= nextIdx; i++) {
      const stageKey = order[i];
      if (!history[stageKey]) history[stageKey] = now;
    }

    const finalStatus = nextIdx > currentIdx ? newStatus : item.status;
    return LFD.Storage.updateItem(itemId, {
      status: finalStatus,
      statusHistory: history
    });
  }

  /**
   * 1. Image Agent — coordinates photo analysis and reports detected attributes.
   */
  const ImageAgent = {
    name: 'Image Agent',

    /**
     * Runs ImageAgent photo analysis and emits image:analyzed on AgentBus.
     * @param {Object} options - Photo analysis inputs.
     * @returns {Promise<Object>} Detected item metadata.
     */
    analyze: async function (options) {
      LogPipeline.push('Coordinator', 'Coordinator → Image Agent: inspecting uploaded photo', 'Image Agent');
      const result = await LFD.ImageAgent.analyzePhoto(options);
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

  /**
   * 2. Matcher Agent — scans opposite-type reports and creates explainable matches.
   */
  const MatcherAgent = {
    name: 'Matcher',

    /**
     * Scans opposite reports for a newly submitted item and emits match:found events.
     * @param {Object} newItem - Newly submitted lost or found item.
     * @param {Object} [options] - Optional flags ({ silent }).
     * @returns {Array<Object>} Saved matches scoring >= POSSIBLE_MATCH.
     */
    scanItem: function (newItem, options) {
      const silent = options && options.silent;
      const allItems = LFD.Storage.getItems();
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

      const candidates = LFD.Matcher.findMatchesForItem(newItem, allItems);
      if (candidates.length === 0) {
        if (!silent) {
          LogPipeline.push(
            'Matcher',
            'Matcher → Coordinator: no matches >= ' + T.POSSIBLE_MATCH + '% found yet for "' + newItem.name + '"',
            'Coordinator'
          );
        }
        return [];
      }

      const savedMatches = [];
      for (let i = 0; i < candidates.length; i++) {
        const c = candidates[i];
        const existingMatches = LFD.Storage.getMatches();
        const existing = existingMatches.find(function (m) {
          return m.lostId === c.lostItem.id && m.foundId === c.foundItem.id;
        });

        const matchRecord = LFD.Storage.upsertMatch({
          id: existing ? existing.id : LFD.Storage.generateId('match'),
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

  /**
   * 3. Verifier Agent — generates 3 ownership questions and scores fuzzy answers.
   */
  const VerifierAgent = {
    name: 'Verifier',

    /**
     * Builds 3 ownership questions from the found item's hidden details and attributes.
     * @param {Object} match - Match record.
     * @param {Object} lostItem - Lost item report.
     * @param {Object} foundItem - Found item report.
     * @returns {Array<Object>} Three question definitions.
     */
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

    /**
     * Fuzzy-compares a claimant answer against expected tokens and adjacent campus zones.
     * @param {string} answer - User-provided answer string.
     * @param {string[]} expectedPool - Expected phrase list.
     * @param {string[]} [extraLocations] - Adjacent campus locations accepted for Q3.
     * @returns {boolean} True if answer passes fuzzy threshold.
     */
    scoreQuestionAnswer: function (answer, expectedPool, extraLocations) {
      const clipped = String(answer || '').trim().slice(0, C.LIMITS.ANSWER_MAX);
      const ansTokens = LFD.Matcher.tokenize(clipped);
      if (!ansTokens.length) return false;

      const combinedExpected = (expectedPool || []).join(' ');
      const expTokens = LFD.Matcher.tokenize(combinedExpected);

      if (Array.isArray(extraLocations)) {
        for (let i = 0; i < extraLocations.length; i++) {
          const adjTokens = LFD.Matcher.tokenize(extraLocations[i]);
          for (let j = 0; j < adjTokens.length; j++) {
            if (expTokens.indexOf(adjTokens[j]) === -1) expTokens.push(adjTokens[j]);
          }
        }
      }

      if (!expTokens.length) return ansTokens.length >= 1;

      for (let i = 0; i < ansTokens.length; i++) {
        for (let j = 0; j < expTokens.length; j++) {
          if (LFD.Matcher.fuzzyTokenMatch(ansTokens[i], expTokens[j]) >= T.FUZZY_MATCH_MIN) {
            return true;
          }
        }
      }

      const cleanAns = clipped.toLowerCase();
      for (let k = 0; k < expectedPool.length; k++) {
        const piece = String(expectedPool[k] || '').toLowerCase().trim();
        if (piece.length >= 2 && (cleanAns.indexOf(piece) !== -1 || piece.indexOf(cleanAns) !== -1)) {
          if (cleanAns.length >= 2) return true;
        }
      }
      return false;
    },

    /**
     * Evaluates a 3-question ownership verification submission; passes at >= 2/3, locks at 3 wrong attempts.
     * @param {string} matchId - Target match ID.
     * @param {string[]} answers - Array of 3 answer strings.
     * @returns {Object} Verification outcome.
     */
    verifyAttempt: function (matchId, answers) {
      const matches = LFD.Storage.getMatches();
      const match = matches.find(function (m) { return m.id === matchId; });
      if (!match) return { error: 'Match not found.' };
      if (match.locked) return { error: 'This claim is locked after ' + T.VERIFY_MAX_ATTEMPTS + ' failed attempts.' };

      const items = LFD.Storage.getItems();
      const lostItem = items.find(function (it) { return it.id === match.lostId; });
      const foundItem = items.find(function (it) { return it.id === match.foundId; });
      if (!lostItem || !foundItem) return { error: 'Matched items no longer exist.' };

      const questions = this.generateQuestions(match, lostItem, foundItem);
      const adjFound = LFD.Matcher.LOCATION_ADJACENCY[foundItem.location] || [];
      const adjLost = LFD.Matcher.LOCATION_ADJACENCY[lostItem.location] || [];
      const adjacentZones = adjFound.concat(adjLost);

      const safeAnswers = Array.isArray(answers) ? answers : [];
      const results = [];
      let score = 0;

      const q1Pass = this.scoreQuestionAnswer(safeAnswers[0], questions[0].expectedPool);
      if (q1Pass) score += 1;
      results.push({ index: 1, passed: q1Pass });

      const q2Pass = this.scoreQuestionAnswer(safeAnswers[1], questions[1].expectedPool);
      if (q2Pass) score += 1;
      results.push({ index: 2, passed: q2Pass });

      const q3Pool = questions[2].expectedPool.concat([
        'today', 'yesterday', 'morning', 'afternoon', 'evening', 'night', 'hour', 'hours', 'day'
      ]);
      const q3Pass = this.scoreQuestionAnswer(safeAnswers[2], q3Pool, adjacentZones);
      if (q3Pass) score += 1;
      results.push({ index: 3, passed: q3Pass });

      const passed = score >= T.VERIFY_PASS_SCORE;
      if (passed) {
        LFD.Storage.updateMatch(matchId, {
          verificationStatus: 'verified',
          verificationScore: score
        });
        advanceItemStatus(lostItem.id, 'verified');
        advanceItemStatus(foundItem.id, 'verified');

        LogPipeline.push(
          'Verifier',
          'Verifier → Notifier: ownership verified (' + score + '/' + T.VERIFY_TOTAL_QUESTIONS + ') for "' + lostItem.name + '"',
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
      }

      const nextWrong = (match.wrongAttempts || 0) + 1;
      const locked = nextWrong >= T.VERIFY_MAX_ATTEMPTS;
      LFD.Storage.updateMatch(matchId, {
        wrongAttempts: nextWrong,
        locked: locked,
        verificationStatus: locked ? 'locked' : 'failed'
      });

      LogPipeline.push(
        'Verifier',
        locked
          ? 'Verifier → Coordinator: claim LOCKED after ' + T.VERIFY_MAX_ATTEMPTS + ' failed attempts for "' + lostItem.name + '"'
          : 'Verifier → Coordinator: verification failed (' + score + '/' + T.VERIFY_TOTAL_QUESTIONS + '), attempt ' + nextWrong + '/' + T.VERIFY_MAX_ATTEMPTS,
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
  };

  /**
   * 4. Notifier Agent — sends privacy-preserving masked alerts and unlocks contacts after verification.
   */
  const NotifierAgent = {
    name: 'Notifier',

    /**
     * Dispatches masked match alerts to both owner and finder.
     * @param {Object} match - Match record.
     * @param {Object} lostItem - Lost item report.
     * @param {Object} foundItem - Found item report.
     */
    notifyMatchFound: function (match, lostItem, foundItem) {
      const existing = LFD.Storage.getNotifications().some(function (n) {
        return n.matchId === match.id && n.kind === 'match_found';
      });
      if (existing) return;

      const maskedFinder = LFD.Storage.maskContact(foundItem.contactInfo, foundItem.contactName);
      const maskedOwner = LFD.Storage.maskContact(lostItem.contactInfo, lostItem.contactName);
      const now = new Date().toISOString();

      LFD.Storage.addNotification({
        id: LFD.Storage.generateId('notif'),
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

      LFD.Storage.addNotification({
        id: LFD.Storage.generateId('notif'),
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

    /**
     * Unlocks contact details and notifies both parties with claim code & handover instructions.
     * @param {Object} match - Match record.
     * @param {Object} lostItem - Lost item report.
     * @param {Object} foundItem - Found item report.
     * @param {Object} recoveryPlan - Handover details from RecoveryAgent.
     */
    notifyVerifiedAndHandover: function (match, lostItem, foundItem, recoveryPlan) {
      advanceItemStatus(lostItem.id, 'notified');
      advanceItemStatus(foundItem.id, 'notified');

      const ownerContact = (lostItem.contactInfo || lostItem.contactName) + ' (' + lostItem.contactName + ')';
      const finderContact = (foundItem.contactInfo || foundItem.contactName) + ' (' + foundItem.contactName + ')';
      const now = new Date().toISOString();

      const updatedList = LFD.Storage.getNotifications().map(function (n) {
        if (n.matchId === match.id) {
          return Object.assign({}, n, { verified: true });
        }
        return n;
      });
      LFD.Storage.saveNotifications(updatedList);

      LFD.Storage.addNotification({
        id: LFD.Storage.generateId('notif'),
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

      LFD.Storage.addNotification({
        id: LFD.Storage.generateId('notif'),
        matchId: match.id,
        kind: 'verified_handover',
        recipientRole: 'Finder (' + foundItem.contactName + ')',
        title: 'Owner Verified for "' + foundItem.name + '" — ' + recoveryPlan.claimCode,
        body:
          'Ownership verified! Please coordinate handover at ' +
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

  /**
   * 5. Recovery Agent — schedules campus desk handover and completes recovery closure.
   */
  const RecoveryAgent = {
    name: 'Recovery',

    /**
     * Generates a claim code (LFD-XXXX), handover desk, and pickup window.
     * @param {string} matchId - Verified match ID.
     * @param {Object} lostItem - Lost item report.
     * @param {Object} foundItem - Found item report.
     * @returns {Object} Scheduled recovery plan.
     */
    scheduleHandover: function (matchId, lostItem, foundItem) {
      const libraryZones = ['Library', 'Main Block', 'Auditorium'];
      const handoverPoint =
        libraryZones.indexOf(foundItem.location) !== -1 ? 'Library Help Desk' : 'Security Desk';

      const now = new Date();
      const timeSlot =
        now.getHours() < 15
          ? 'Today, 4:00 PM – 5:30 PM'
          : 'Tomorrow, 10:30 AM – 12:00 PM';

      const digits = String(Math.floor(1000 + Math.random() * 9000));
      const claimCode = 'LFD-' + digits;

      const updatedMatch = LFD.Storage.updateMatch(matchId, {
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

    /**
     * Advances item timelines to Ready for pickup and logs recovery readiness.
     * @param {string} matchId - Match ID.
     * @param {Object} lostItem - Lost item report.
     * @param {Object} foundItem - Found item report.
     * @param {Object} plan - Scheduled handover plan.
     */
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

    /**
     * Marks a match and both linked items as Recovered and sends closure notice.
     * @param {string} matchId - Match ID to close.
     * @returns {boolean|null} True if closed, null if match not found.
     */
    markRecovered: function (matchId) {
      const matches = LFD.Storage.getMatches();
      const match = matches.find(function (m) { return m.id === matchId; });
      if (!match) return null;

      LFD.Storage.updateMatch(matchId, {
        verificationStatus: 'recovered',
        recoveredAt: new Date().toISOString()
      });

      advanceItemStatus(match.lostId, 'recovered');
      advanceItemStatus(match.foundId, 'recovered');

      const items = LFD.Storage.getItems();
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

      LFD.Storage.addNotification({
        id: LFD.Storage.generateId('notif'),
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

  /**
   * 6. Coordinator Agent — orchestrates agent hand-offs via AgentBus.
   */
  const CoordinatorAgent = {
    name: 'Coordinator',
    _initialized: false,

    /**
     * Wires AgentBus event handlers once on startup.
     */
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

    /**
     * Registers a new Lost or Found item and triggers autonomous matching.
     * @param {Object} itemData - Validated report payload.
     * @param {Object} [options] - Optional flags ({ silent }).
     * @returns {Object} Saved item record.
     */
    submitReport: function (itemData, options) {
      const now = new Date().toISOString();
      const item = Object.assign(
        {
          id: LFD.Storage.generateId(itemData.type || 'item'),
          status: 'reported',
          statusHistory: { reported: now },
          createdAt: now
        },
        itemData
      );
      LFD.Storage.addItem(item);
      AgentBus.emit('report:submitted', { item: item, silent: options && options.silent });
      return item;
    }
  };

  CoordinatorAgent.init();

  LFD.Agents = {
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
