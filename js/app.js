/**
 * app.js — UI controller, form handling, rendering, and live agent log updates.
 */
(function (global) {
  'use strict';

  const Storage = global.LFDStorage;
  const Agents = global.Agents;
  const MatcherEngine = global.MatcherEngine;
  const ImageAnalyzer = global.ImageAnalyzer;
  const DemoRunner = global.DemoRunner;
  const esc = Storage.escapeHtml;

  const state = {
    activeTab: 'dashboard',
    selectedMatchId: null,
    lastVerifyResult: null,
    logFilter: 'all',
    draftPhotos: {
      lost: { dataUrl: '', histogram: null },
      found: { dataUrl: '', histogram: null }
    }
  };

  function nowLocalDatetime() {
    const d = new Date();
    const pad = function (n) { return String(n).padStart(2, '0'); };
    return (
      d.getFullYear() +
      '-' +
      pad(d.getMonth() + 1) +
      '-' +
      pad(d.getDate()) +
      'T' +
      pad(d.getHours()) +
      ':' +
      pad(d.getMinutes())
    );
  }

  function formatDisplayTime(isoStr) {
    if (!isoStr) return 'Unknown time';
    const d = new Date(isoStr);
    if (isNaN(d.getTime())) return isoStr;
    return d.toLocaleString(undefined, {
      month: 'short',
      day: 'numeric',
      hour: '2-digit',
      minute: '2-digit'
    });
  }

  function formatLogTime(isoStr) {
    const d = new Date(isoStr);
    if (isNaN(d.getTime())) return '';
    return d.toLocaleTimeString(undefined, {
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit'
    });
  }

  function showToast(message, variant) {
    const container = document.getElementById('toast-container');
    if (!container) return;
    const toast = document.createElement('div');
    toast.className = 'toast toast-' + (variant || 'info');
    toast.textContent = message;
    container.appendChild(toast);
    global.setTimeout(function () {
      toast.classList.add('toast-hide');
      global.setTimeout(function () {
        if (toast.parentNode) toast.parentNode.removeChild(toast);
      }, 260);
    }, 3200);
  }

  function applyTheme(theme) {
    const mode = theme === 'dark' ? 'dark' : 'light';
    document.documentElement.setAttribute('data-theme', mode);
    const toggle = document.getElementById('setting-theme-toggle');
    if (toggle) toggle.checked = mode === 'dark';
    const icon = document.getElementById('header-theme-icon');
    if (icon) icon.textContent = mode === 'dark' ? '☀️' : '🌙';
  }

  function switchTab(tabId) {
    state.activeTab = tabId;
    const buttons = document.querySelectorAll('.tab-btn');
    for (let i = 0; i < buttons.length; i++) {
      const btn = buttons[i];
      btn.classList.toggle('active', btn.getAttribute('data-tab') === tabId);
    }
    const screens = document.querySelectorAll('.screen');
    for (let j = 0; j < screens.length; j++) {
      const scr = screens[j];
      scr.classList.toggle('active', scr.id === 'screen-' + tabId);
    }
    renderAll();
  }

  function populateSelects() {
    const catSelects = [document.getElementById('lost-category'), document.getElementById('found-category')];
    catSelects.forEach(function (sel) {
      if (!sel) return;
      sel.innerHTML = '<option value="">Select category...</option>';
      ImageAnalyzer.CAMPUS_CATEGORIES.forEach(function (cat) {
        const opt = document.createElement('option');
        opt.value = cat;
        opt.textContent = cat;
        sel.appendChild(opt);
      });
    });

    const locSelects = [document.getElementById('lost-location'), document.getElementById('found-location')];
    locSelects.forEach(function (sel) {
      if (!sel) return;
      sel.innerHTML = '<option value="">Select campus location...</option>';
      MatcherEngine.CAMPUS_LOCATIONS.forEach(function (loc) {
        const opt = document.createElement('option');
        opt.value = loc;
        opt.textContent = loc;
        sel.appendChild(opt);
      });
    });

    const lostDt = document.getElementById('lost-datetime');
    const foundDt = document.getElementById('found-datetime');
    if (lostDt && !lostDt.value) lostDt.value = nowLocalDatetime();
    if (foundDt && !foundDt.value) foundDt.value = nowLocalDatetime();
  }

  function agentClass(agentName) {
    const lower = (agentName || '').toLowerCase();
    if (lower.indexOf('image') !== -1) return 'agent-image';
    if (lower.indexOf('matcher') !== -1) return 'agent-matcher';
    if (lower.indexOf('verifier') !== -1) return 'agent-verifier';
    if (lower.indexOf('notifier') !== -1) return 'agent-notifier';
    if (lower.indexOf('recovery') !== -1) return 'agent-recovery';
    return 'agent-coordinator';
  }

  function updateBadges() {
    const matches = Storage.getMatches();
    const notifs = Storage.getNotifications();
    const logs = Storage.getLogs();
    const unread = notifs.filter(function (n) { return !n.read; }).length;

    const matchBadge = document.getElementById('tab-matches-badge');
    if (matchBadge) matchBadge.textContent = String(matches.length);

    const logBadge = document.getElementById('tab-log-badge');
    if (logBadge) logBadge.textContent = String(logs.length);

    const tabUnread = document.getElementById('tab-unread-badge');
    const headerUnread = document.getElementById('header-unread-badge');
    [tabUnread, headerUnread].forEach(function (el) {
      if (!el) return;
      el.textContent = String(unread);
      el.classList.toggle('hidden', unread === 0);
    });
  }

  function renderTimeline(item, linkedMatch) {
    const stages = Agents.TIMELINE_STAGES;
    const order = stages.map(function (s) { return s.key; });
    const currentIdx = order.indexOf(item.status || 'reported');

    const stepsHtml = stages
      .map(function (st, idx) {
        const done = idx <= currentIdx;
        const active = idx === currentIdx;
        const cls = done ? (active ? 'step done current' : 'step done') : 'step';
        return (
          '<div class="' + cls + '">' +
          '<span class="step-dot" aria-hidden="true"></span>' +
          '<span class="step-label">' + esc(st.label) + '</span>' +
          '</div>'
        );
      })
      .join('');

    let recoverBtn = '';
    if (
      linkedMatch &&
      (linkedMatch.verificationStatus === 'ready_for_pickup' ||
        linkedMatch.verificationStatus === 'verified') &&
      item.status !== 'recovered'
    ) {
      recoverBtn =
        '<button type="button" class="btn btn-sm btn-success mark-recovered-btn" data-match-id="' +
        esc(linkedMatch.id) +
        '">Mark as Recovered</button>';
    }

    let claimMeta = '';
    if (linkedMatch && linkedMatch.claimCode) {
      claimMeta =
        '<div class="claim-chip">Claim <strong>' +
        esc(linkedMatch.claimCode) +
        '</strong> • ' +
        esc(linkedMatch.handoverPoint) +
        ' (' +
        esc(linkedMatch.timeSlot) +
        ')</div>';
    }

    return (
      '<div class="timeline-card">' +
      '<div class="timeline-head">' +
      '<div class="timeline-item-meta">' +
      '<span class="type-pill type-' + esc(item.type) + '">' + esc(item.type.toUpperCase()) + '</span>' +
      '<strong>' + esc(item.name) + '</strong>' +
      '<span class="muted small">• ' + esc(item.location) + ' • ' + esc(formatDisplayTime(item.datetime)) + '</span>' +
      '</div>' +
      recoverBtn +
      '</div>' +
      claimMeta +
      '<div class="timeline-track">' + stepsHtml + '</div>' +
      '</div>'
    );
  }

  function renderDashboard() {
    const items = Storage.getItems();
    const matches = Storage.getMatches();
    const logs = Storage.getLogs();

    const lostCount = items.filter(function (it) { return it.type === 'lost'; }).length;
    const foundCount = items.filter(function (it) { return it.type === 'found'; }).length;
    const matchedCount = matches.length;
    const recoveredCount = matches.filter(function (m) {
      return m.verificationStatus === 'recovered';
    }).length;

    document.getElementById('stat-lost-count').textContent = String(lostCount);
    document.getElementById('stat-found-count').textContent = String(foundCount);
    document.getElementById('stat-matched-count').textContent = String(matchedCount);
    document.getElementById('stat-recovered-count').textContent = String(recoveredCount);

    const itemsWrap = document.getElementById('dashboard-items-list');
    if (!items.length) {
      itemsWrap.innerHTML =
        '<div class="empty-state">' +
        '<p>No reports yet. Click <strong>Load Demo Data</strong> or <strong>Run Guided Demo</strong> above, or report a lost/found item.</p>' +
        '</div>';
    } else {
      itemsWrap.innerHTML = items
        .slice(0, 10)
        .map(function (it) {
          const linkedMatch = matches.find(function (m) {
            return m.lostId === it.id || m.foundId === it.id;
          });
          return renderTimeline(it, linkedMatch);
        })
        .join('');
    }

    const recentLogWrap = document.getElementById('dashboard-recent-log');
    if (!logs.length) {
      recentLogWrap.innerHTML =
        '<div class="empty-state"><p>Agents are standing by. Activity will stream here live.</p></div>';
    } else {
      recentLogWrap.innerHTML = logs
        .slice(-7)
        .reverse()
        .map(function (entry) {
          return (
            '<div class="mini-log-item">' +
            '<span class="agent-pill ' + agentClass(entry.agent) + '">' + esc(entry.agent) + '</span>' +
            '<span class="mini-log-msg">' + esc(entry.message) + '</span>' +
            '<span class="log-time">' + esc(formatLogTime(entry.timestamp)) + '</span>' +
            '</div>'
          );
        })
        .join('');
    }
  }

  function renderMatchRing(score, tier) {
    const r = 28;
    const circ = 2 * Math.PI * r;
    const offset = circ - (score / 100) * circ;
    const ringColor = tier === 'strong' ? 'var(--success)' : 'var(--warning)';
    return (
      '<div class="score-ring" aria-label="Match score ' + score + ' percent">' +
      '<svg width="70" height="70" viewBox="0 0 70 70">' +
      '<circle cx="35" cy="35" r="' + r + '" stroke="var(--border)" stroke-width="6" fill="none"/>' +
      '<circle cx="35" cy="35" r="' + r + '" stroke="' + ringColor + '" stroke-width="6" fill="none" ' +
      'stroke-dasharray="' + circ.toFixed(1) + '" stroke-dashoffset="' + offset.toFixed(1) + '" ' +
      'stroke-linecap="round" transform="rotate(-90 35 35)"/>' +
      '</svg>' +
      '<span class="score-ring-text">' + score + '%</span>' +
      '</div>'
    );
  }

  function renderItemSide(item, roleLabel, isVerified) {
    const photoSrc = item.photo || DemoRunner.generateCategorySvgDataUri(item.category, item.color);
    const contactDisplay = isVerified
      ? (item.contactInfo ? item.contactName + ' (' + item.contactInfo + ')' : item.contactName)
      : item.contactName + ' (' + Storage.maskContact(item.contactInfo, item.contactName) + ')';

    return (
      '<div class="match-item-box">' +
      '<div class="match-item-head">' +
      '<span class="type-pill type-' + esc(item.type) + '">' + esc(roleLabel) + '</span>' +
      '<span class="status-pill status-' + esc(item.status || 'reported') + '">' + esc((item.status || 'reported').replace(/_/g, ' ')) + '</span>' +
      '</div>' +
      '<div class="match-item-body">' +
      '<img class="match-thumb" src="' + esc(photoSrc) + '" alt="' + esc(item.name) + '">' +
      '<div>' +
      '<h4>' + esc(item.name) + '</h4>' +
      '<p class="muted small">' + esc(item.category) + ' • ' + esc(item.color) + (item.brand ? ' • ' + esc(item.brand) : '') + '</p>' +
      '<p class="muted small">📍 ' + esc(item.location) + ' • 🕒 ' + esc(formatDisplayTime(item.datetime)) + '</p>' +
      '<p class="small">' + esc(item.description) + '</p>' +
      '<p class="small contact-line">Contact: <strong>' + esc(contactDisplay) + '</strong></p>' +
      '</div>' +
      '</div>' +
      '</div>'
    );
  }

  function renderMatches() {
    const container = document.getElementById('matches-container');
    const matches = Storage.getMatches().slice().sort(function (a, b) {
      return b.score - a.score;
    });
    const items = Storage.getItems();

    if (!matches.length) {
      container.innerHTML =
        '<div class="panel empty-state">' +
        '<p>No matches found yet (minimum threshold: 45%). Report both lost and found items or load demo data.</p>' +
        '</div>';
      return;
    }

    container.innerHTML = matches
      .map(function (m) {
        const lostItem = items.find(function (it) { return it.id === m.lostId; });
        const foundItem = items.find(function (it) { return it.id === m.foundId; });
        if (!lostItem || !foundItem) return '';

        const isVerified =
          m.verificationStatus === 'verified' ||
          m.verificationStatus === 'ready_for_pickup' ||
          m.verificationStatus === 'recovered';

        const breakdownKeys = [
          { key: 'text', label: 'Text & Synonyms' },
          { key: 'category', label: 'Category' },
          { key: 'color', label: 'Color' },
          { key: 'location', label: 'Location' },
          { key: 'time', label: 'Time' },
          { key: 'brand', label: 'Brand' },
          { key: 'image', label: 'Image Histogram' }
        ];

        const barsHtml = breakdownKeys
          .map(function (dim) {
            const b = (m.breakdown && m.breakdown[dim.key]) || { score: 0, max: 10 };
            const pct = Math.round((b.score / (b.max || 1)) * 100);
            return (
              '<div class="bd-row">' +
              '<span class="bd-label">' + esc(dim.label) + '</span>' +
              '<div class="bd-bar"><div class="bd-fill" style="width:' + pct + '%"></div></div>' +
              '<span class="bd-val">' + b.score + '/' + b.max + '</span>' +
              '</div>'
            );
          })
          .join('');

        const reasonsHtml = (m.reasons || [])
          .map(function (r) { return '<li>' + esc(r) + '</li>'; })
          .join('');

        let actionHtml = '';
        if (m.locked) {
          actionHtml = '<span class="status-pill status-locked">Claim Locked (3 wrong attempts)</span>';
        } else if (m.verificationStatus === 'recovered') {
          actionHtml =
            '<span class="status-pill status-recovered">Recovered • ' + esc(m.claimCode) + '</span>';
        } else if (isVerified) {
          actionHtml =
            '<div class="verified-actions">' +
            '<span class="status-pill status-verified">Verified • ' + esc(m.claimCode) + ' (' + esc(m.handoverPoint) + ')</span>' +
            '<button type="button" class="btn btn-sm btn-success mark-recovered-btn" data-match-id="' + esc(m.id) + '">Mark as Recovered</button>' +
            '</div>';
        } else {
          actionHtml =
            '<button type="button" class="btn btn-primary verify-match-btn" data-match-id="' +
            esc(m.id) +
            '">Verify Ownership</button>';
        }

        const tierLabel = m.tier === 'strong' ? 'Strong Match' : 'Possible Match';
        return (
          '<article class="panel match-card">' +
          '<div class="match-card-top">' +
          '<div class="match-score-wrap">' +
          renderMatchRing(m.score, m.tier) +
          '<div>' +
          '<span class="tier-badge tier-' + esc(m.tier) + '">' + tierLabel + '</span>' +
          '<p class="muted small">Match ID: ' + esc(m.id) + '</p>' +
          '</div>' +
          '</div>' +
          actionHtml +
          '</div>' +
          '<div class="match-sides">' +
          renderItemSide(lostItem, 'LOST', isVerified) +
          renderItemSide(foundItem, 'FOUND', isVerified) +
          '</div>' +
          '<div class="match-explain-grid">' +
          '<div><h5>Score Breakdown</h5><div class="bd-list">' + barsHtml + '</div></div>' +
          '<div><h5>Why Agents Matched This</h5><ul class="reason-list">' + reasonsHtml + '</ul></div>' +
          '</div>' +
          '</article>'
        );
      })
      .join('');
  }

  function renderVerification() {
    const container = document.getElementById('verification-container');
    const matches = Storage.getMatches();
    const items = Storage.getItems();

    if (!matches.length) {
      container.innerHTML =
        '<div class="panel empty-state"><p>No matched items available for verification yet.</p></div>';
      return;
    }

    if (!state.selectedMatchId || !matches.some(function (m) { return m.id === state.selectedMatchId; })) {
      const pending = matches.find(function (m) {
        return !m.locked && m.verificationStatus !== 'recovered';
      });
      state.selectedMatchId = pending ? pending.id : matches[0].id;
    }

    const match = matches.find(function (m) { return m.id === state.selectedMatchId; });
    const lostItem = items.find(function (it) { return it.id === match.lostId; });
    const foundItem = items.find(function (it) { return it.id === match.foundId; });
    if (!lostItem || !foundItem) {
      container.innerHTML = '<div class="panel empty-state"><p>Matched items missing.</p></div>';
      return;
    }

    const selectorOptions = matches
      .map(function (m) {
        const l = items.find(function (it) { return it.id === m.lostId; });
        const f = items.find(function (it) { return it.id === m.foundId; });
        const label =
          (l ? l.name : 'Lost') +
          ' ↔ ' +
          (f ? f.name : 'Found') +
          ' (' +
          m.score +
          '% — ' +
          m.verificationStatus.replace(/_/g, ' ') +
          ')';
        return (
          '<option value="' + esc(m.id) + '"' + (m.id === match.id ? ' selected' : '') + '>' +
          esc(label) +
          '</option>'
        );
      })
      .join('');

    const isVerified =
      match.verificationStatus === 'verified' ||
      match.verificationStatus === 'ready_for_pickup' ||
      match.verificationStatus === 'recovered';

    const questions = Agents.VerifierAgent.generateQuestions(match, lostItem, foundItem);

    let bodyHtml = '';
    if (match.locked) {
      bodyHtml =
        '<div class="alert alert-danger">' +
        '<strong>Claim Locked:</strong> 3 incorrect verification attempts were recorded for this match. Please visit the Campus Security Desk in person with student ID.' +
        '</div>';
    } else if (isVerified) {
      const ownerContact = lostItem.contactName + (lostItem.contactInfo ? ' — ' + lostItem.contactInfo : '');
      const finderContact = foundItem.contactName + (foundItem.contactInfo ? ' — ' + foundItem.contactInfo : '');
      bodyHtml =
        '<div class="recovery-card">' +
        '<div class="recovery-head">' +
        '<span class="status-pill status-verified">Ownership Verified</span>' +
        '<span class="claim-code-big">' + esc(match.claimCode || 'LFD-4821') + '</span>' +
        '</div>' +
        '<div class="recovery-details">' +
        '<p><strong>Handover Point:</strong> ' + esc(match.handoverPoint || 'Library Help Desk') + '</p>' +
        '<p><strong>Suggested Time Slot:</strong> ' + esc(match.timeSlot || 'Today, 4:00 PM – 5:30 PM') + '</p>' +
        '<p><strong>Owner Contact (Unlocked):</strong> ' + esc(ownerContact) + '</p>' +
        '<p><strong>Finder Contact (Unlocked):</strong> ' + esc(finderContact) + '</p>' +
        '</div>' +
        (match.verificationStatus !== 'recovered'
          ? '<button type="button" class="btn btn-success mark-recovered-btn" data-match-id="' + esc(match.id) + '">Mark as Recovered</button>'
          : '<span class="status-pill status-recovered">Item Marked as Recovered</span>') +
        '</div>';
    } else {
      const wrong = match.wrongAttempts || 0;
      const attemptFeedback =
        state.lastVerifyResult && state.lastVerifyResult.matchId === match.id && !state.lastVerifyResult.passed
          ? '<div class="alert alert-warning">Scored ' +
            state.lastVerifyResult.score +
            '/3 (need at least 2/3 to pass). Attempts remaining: ' +
            (3 - wrong) +
            '</div>'
          : '';

      const qHtml = questions
        .map(function (q, idx) {
          return (
            '<div class="form-group">' +
            '<label for="verify-ans-' + idx + '">' + esc(q.prompt) + '</label>' +
            '<input type="text" id="verify-ans-' + idx + '" required placeholder="' + esc(q.placeholder) + '">' +
            '</div>'
          );
        })
        .join('');

      bodyHtml =
        '<div class="verify-meta-row">' +
        '<span class="muted small">Pass requirement: <strong>2 of 3</strong> correct</span>' +
        '<span class="attempt-pill">Wrong attempts: <strong>' + wrong + ' / 3</strong></span>' +
        '</div>' +
        attemptFeedback +
        '<form id="form-verify" data-match-id="' + esc(match.id) + '">' +
        '<div class="stack-list">' + qHtml + '</div>' +
        '<div class="form-footer"><button type="submit" class="btn btn-primary">Submit Verification Answers</button></div>' +
        '</form>';
    }

    container.innerHTML =
      '<div class="panel stack-list">' +
      '<div class="form-group">' +
      '<label for="verify-match-select">Select Matched Pair</label>' +
      '<select id="verify-match-select">' + selectorOptions + '</select>' +
      '</div>' +
      '<div class="verify-pair-summary">' +
      '<div><strong>Lost:</strong> ' + esc(lostItem.name) + ' (' + esc(lostItem.location) + ')</div>' +
      '<div><strong>Found:</strong> ' + esc(foundItem.name) + ' (' + esc(foundItem.location) + ')</div>' +
      '<div><strong>Match Score:</strong> ' + match.score + '%</div>' +
      '</div>' +
      bodyHtml +
      '</div>';
  }

  function renderNotifications() {
    const container = document.getElementById('notifications-container');
    const list = Storage.getNotifications();

    if (!list.length) {
      container.innerHTML =
        '<div class="panel empty-state"><p>No notifications yet. Matches and verifications will trigger alerts here.</p></div>';
      return;
    }

    container.innerHTML = list
      .map(function (n) {
        const unreadCls = n.read ? '' : ' unread';
        const lockPill = n.verified
          ? '<span class="status-pill status-verified">Contacts Unlocked</span>'
          : '<span class="status-pill status-masked">Contact Masked</span>';

        return (
          '<article class="panel notif-card' + unreadCls + '">' +
          '<div class="notif-top">' +
          '<div>' +
          '<span class="muted small">' + esc(n.recipientRole || 'User') + ' • ' + esc(formatDisplayTime(n.createdAt)) + '</span>' +
          '<h4>' + esc(n.title) + '</h4>' +
          '</div>' +
          '<div class="action-row">' +
          lockPill +
          (!n.read
            ? '<button type="button" class="btn btn-sm btn-ghost mark-notif-read-btn" data-notif-id="' + esc(n.id) + '">Mark Read</button>'
            : '') +
          '</div>' +
          '</div>' +
          '<p>' + esc(n.body) + '</p>' +
          (n.matchId && !n.verified
            ? '<div class="notif-actions"><button type="button" class="btn btn-sm btn-primary verify-match-btn" data-match-id="' + esc(n.matchId) + '">Verify Ownership</button></div>'
            : '') +
          '</article>'
        );
      })
      .join('');
  }

  function createLogRowElement(entry) {
    const row = document.createElement('div');
    row.className = 'log-entry';
    row.innerHTML =
      '<span class="log-time">' + esc(formatLogTime(entry.timestamp)) + '</span>' +
      '<span class="agent-pill ' + agentClass(entry.agent) + '">' + esc(entry.agent) + '</span>' +
      '<span class="log-message">' + esc(entry.message) + '</span>';
    return row;
  }

  function renderAgentLog() {
    const feed = document.getElementById('agent-log-feed');
    if (!feed) return;
    const logs = Storage.getLogs().filter(function (entry) {
      return state.logFilter === 'all' || entry.agent === state.logFilter;
    });

    if (!logs.length) {
      feed.innerHTML =
        '<div class="empty-state"><p>No agent log entries yet. Submit a report or run a demo to watch agents collaborate.</p></div>';
      return;
    }

    feed.innerHTML = '';
    // Newest at bottom or top? Show chronological feed with auto-scroll to latest
    logs.forEach(function (entry) {
      feed.appendChild(createLogRowElement(entry));
    });
    feed.scrollTop = feed.scrollHeight;
  }

  function renderSettings() {
    const settings = Storage.getSettings();
    const keyInput = document.getElementById('setting-gemini-key');
    if (keyInput && document.activeElement !== keyInput) {
      keyInput.value = settings.geminiApiKey || '';
    }
    applyTheme(settings.theme);
  }

  function renderAll() {
    updateBadges();
    if (state.activeTab === 'dashboard') renderDashboard();
    if (state.activeTab === 'matches') renderMatches();
    if (state.activeTab === 'verification') renderVerification();
    if (state.activeTab === 'notifications') renderNotifications();
    if (state.activeTab === 'agent-log') renderAgentLog();
    if (state.activeTab === 'settings') renderSettings();
  }

  function clearFormErrors(prefix) {
    const errs = document.querySelectorAll('[id^="err-' + prefix + '-"]');
    for (let i = 0; i < errs.length; i++) {
      errs[i].textContent = '';
    }
  }

  function setFieldError(id, msg) {
    const el = document.getElementById(id);
    if (el) el.textContent = msg;
  }

  function isDuplicateReport(type, name, location, datetime) {
    const normName = name.trim().toLowerCase();
    return Storage.getItems().some(function (it) {
      return (
        it.type === type &&
        (it.name || '').trim().toLowerCase() === normName &&
        it.location === location &&
        it.datetime === datetime
      );
    });
  }

  function setupPhotoHandler(type) {
    const fileInput = document.getElementById(type + '-photo');
    const skeleton = document.getElementById(type + '-photo-skeleton');
    const previewWrap = document.getElementById(type + '-photo-preview-wrap');
    const previewImg = document.getElementById(type + '-photo-preview');
    const statusPill = document.getElementById(type + '-image-agent-status');

    if (!fileInput) return;

    fileInput.addEventListener('change', async function (evt) {
      const file = evt.target.files && evt.target.files[0];
      if (!file) return;

      skeleton.classList.remove('hidden');
      previewWrap.classList.add('hidden');

      try {
        const compressed = await ImageAnalyzer.compressImageFile(file, 400, 0.7);
        const settings = Storage.getSettings();
        const descEl = document.getElementById(type + '-description');
        const analysis = await Agents.ImageAgent.analyze({
          fileName: file.name,
          description: descEl ? descEl.value : '',
          dataUrl: compressed.dataUrl,
          apiKey: settings.geminiApiKey
        });

        state.draftPhotos[type] = {
          dataUrl: compressed.dataUrl,
          histogram: analysis.histogram
        };

        previewImg.src = compressed.dataUrl;
        const detectedParts = [];
        if (analysis.category) detectedParts.push('Category: ' + analysis.category);
        if (analysis.color) detectedParts.push('Color: ' + analysis.color);
        if (analysis.brand) detectedParts.push('Brand: ' + analysis.brand);
        statusPill.textContent =
          'Image Agent (' +
          (analysis.source === 'gemini' ? 'Gemini' : 'Local') +
          '): ' +
          (detectedParts.length ? detectedParts.join(' • ') : 'Photo compressed');

        // Auto-fill form fields
        const catEl = document.getElementById(type + '-category');
        const colorEl = document.getElementById(type + '-color');
        const brandEl = document.getElementById(type + '-brand');
        const nameEl = document.getElementById(type + '-name');

        if (analysis.category && catEl && !catEl.value) catEl.value = analysis.category;
        if (analysis.color && colorEl) colorEl.value = analysis.color;
        if (analysis.brand && brandEl && !brandEl.value) brandEl.value = analysis.brand;
        if (analysis.features && descEl && !descEl.value.trim()) {
          descEl.value = analysis.features;
        }
        if (nameEl && !nameEl.value.trim() && (analysis.color || analysis.brand || analysis.category)) {
          nameEl.value = [analysis.color, analysis.brand, analysis.category].filter(Boolean).join(' ');
        }

        skeleton.classList.add('hidden');
        previewWrap.classList.remove('hidden');
        showToast('Image compressed & analyzed by Image Agent.', 'success');
      } catch (err) {
        skeleton.classList.add('hidden');
        showToast('Could not read that image file. Please try a valid JPG/PNG.', 'error');
      }
    });
  }

  function handleReportSubmit(type) {
    clearFormErrors(type);

    const name = document.getElementById(type + '-name').value.trim();
    const category = document.getElementById(type + '-category').value.trim();
    const color = document.getElementById(type + '-color').value.trim();
    const brand = document.getElementById(type + '-brand').value.trim();
    const location = document.getElementById(type + '-location').value.trim();
    const datetime = document.getElementById(type + '-datetime').value.trim();
    const contactName = document.getElementById(type + '-contact-name').value.trim();
    const contactInfo = document.getElementById(type + '-contact-info').value.trim();
    const description = document.getElementById(type + '-description').value.trim();
    const hiddenRaw =
      type === 'found' ? document.getElementById('found-hidden-details').value.trim() : '';

    let hasError = false;
    if (!name) {
      setFieldError('err-' + type + '-name', 'Please enter an item name.');
      hasError = true;
    }
    if (!category) {
      setFieldError('err-' + type + '-category', 'Please pick a category.');
      hasError = true;
    }
    if (!color) {
      setFieldError('err-' + type + '-color', 'Please enter the primary color.');
      hasError = true;
    }
    if (!location) {
      setFieldError('err-' + type + '-location', 'Please choose a campus location.');
      hasError = true;
    }
    if (!datetime) {
      setFieldError('err-' + type + '-datetime', 'Please enter date & time.');
      hasError = true;
    }
    if (!contactName) {
      setFieldError('err-' + type + '-contact-name', 'Please enter your name.');
      hasError = true;
    }
    if (!description) {
      setFieldError('err-' + type + '-description', 'Please provide a brief description.');
      hasError = true;
    }
    if (type === 'found' && !hiddenRaw) {
      setFieldError(
        'err-found-hidden-details',
        'Please enter at least one comma-separated hidden detail to protect ownership.'
      );
      hasError = true;
    }

    if (hasError) {
      showToast('Please fix the highlighted form fields.', 'error');
      return;
    }

    if (isDuplicateReport(type, name, location, datetime)) {
      showToast('Duplicate report detected (same name, location, and time).', 'warning');
      setFieldError('err-' + type + '-name', 'An identical report already exists for this location & time.');
      return;
    }

    const draft = state.draftPhotos[type];
    const hiddenDetails = hiddenRaw
      ? hiddenRaw.split(',').map(function (s) { return s.trim(); }).filter(Boolean)
      : [];

    const fallbackPhoto = DemoRunner.generateCategorySvgDataUri(category, color);
    const photoToSave = draft.dataUrl || fallbackPhoto;

    const finalizeSubmit = function (histogram) {
      Agents.CoordinatorAgent.submitReport({
        type: type,
        name: name,
        category: category,
        color: color,
        brand: brand,
        location: location,
        datetime: datetime,
        contactName: contactName,
        contactInfo: contactInfo,
        description: description,
        hiddenDetails: hiddenDetails,
        photo: photoToSave,
        histogram: histogram
      });

      document.getElementById('form-' + type).reset();
      document.getElementById(type + '-datetime').value = nowLocalDatetime();
      document.getElementById(type + '-photo-preview-wrap').classList.add('hidden');
      state.draftPhotos[type] = { dataUrl: '', histogram: null };

      showToast(
        (type === 'lost' ? 'Lost' : 'Found') + ' report submitted! Matcher Agent scanned campus reports.',
        'success'
      );
      switchTab('matches');
    };

    if (draft.histogram) {
      finalizeSubmit(draft.histogram);
    } else {
      ImageAnalyzer.extractColorAndHistogram(photoToSave).then(function (info) {
        finalizeSubmit(info.histogram);
      });
    }
  }

  function setGuidedBanner(text) {
    const banner = document.getElementById('guided-demo-banner');
    const txtEl = document.getElementById('guided-demo-text');
    if (!banner || !txtEl) return;
    if (!text) {
      banner.classList.add('hidden');
    } else {
      txtEl.textContent = text;
      banner.classList.remove('hidden');
    }
  }

  function bindEvents() {
    // Tab switching
    const tabBtns = document.querySelectorAll('.tab-btn');
    for (let i = 0; i < tabBtns.length; i++) {
      tabBtns[i].addEventListener('click', function () {
        switchTab(this.getAttribute('data-tab'));
      });
    }

    document.getElementById('header-notif-btn').addEventListener('click', function () {
      switchTab('notifications');
    });

    document.getElementById('header-theme-btn').addEventListener('click', function () {
      const current = Storage.getSettings().theme;
      const next = current === 'dark' ? 'light' : 'dark';
      Storage.saveSettings({ theme: next });
      applyTheme(next);
    });

    document.getElementById('btn-goto-log').addEventListener('click', function () {
      switchTab('agent-log');
    });

    // Dashboard buttons
    document.getElementById('btn-load-demo').addEventListener('click', async function () {
      DemoRunner.cancelGuidedDemo();
      setGuidedBanner('');
      await DemoRunner.loadDemoData();
      renderAll();
      showToast('Loaded 10 demo items (3 strong matches, 1 near-miss, 1 no-match).', 'success');
    });

    document.getElementById('btn-run-guided').addEventListener('click', function () {
      DemoRunner.runGuidedDemo({
        setBanner: setGuidedBanner,
        switchTab: switchTab,
        refresh: renderAll,
        openMatchVerification: function (matchId) {
          state.selectedMatchId = matchId;
          switchTab('verification');
        }
      });
    });

    document.getElementById('stop-guided-demo-btn').addEventListener('click', function () {
      DemoRunner.cancelGuidedDemo();
      setGuidedBanner('');
      showToast('Guided demo stopped.', 'info');
    });

    document.getElementById('btn-reset-all').addEventListener('click', function () {
      DemoRunner.cancelGuidedDemo();
      setGuidedBanner('');
      Storage.resetAllData();
      state.selectedMatchId = null;
      state.lastVerifyResult = null;
      renderAll();
      showToast('All items, matches, notifications, and logs cleared.', 'info');
    });

    // Forms
    setupPhotoHandler('lost');
    setupPhotoHandler('found');

    document.getElementById('form-lost').addEventListener('submit', function (e) {
      e.preventDefault();
      handleReportSubmit('lost');
    });

    document.getElementById('form-found').addEventListener('submit', function (e) {
      e.preventDefault();
      handleReportSubmit('found');
    });

    // Delegated clicks for Verify Ownership, Mark as Recovered, Mark Read
    document.addEventListener('click', function (e) {
      const verifyBtn = e.target.closest('.verify-match-btn');
      if (verifyBtn) {
        state.selectedMatchId = verifyBtn.getAttribute('data-match-id');
        state.lastVerifyResult = null;
        switchTab('verification');
        return;
      }

      const recoverBtn = e.target.closest('.mark-recovered-btn');
      if (recoverBtn) {
        const matchId = recoverBtn.getAttribute('data-match-id');
        if (Agents.RecoveryAgent.markRecovered(matchId)) {
          renderAll();
          showToast('Item marked as Recovered! Case closed.', 'success');
        }
        return;
      }

      const readBtn = e.target.closest('.mark-notif-read-btn');
      if (readBtn) {
        Storage.markNotificationRead(readBtn.getAttribute('data-notif-id'));
        renderAll();
      }
    });

    // Verification form & selector
    document.addEventListener('change', function (e) {
      if (e.target && e.target.id === 'verify-match-select') {
        state.selectedMatchId = e.target.value;
        state.lastVerifyResult = null;
        renderVerification();
      }
    });

    document.addEventListener('submit', function (e) {
      if (e.target && e.target.id === 'form-verify') {
        e.preventDefault();
        const matchId = e.target.getAttribute('data-match-id');
        const ans = [
          document.getElementById('verify-ans-0').value.trim(),
          document.getElementById('verify-ans-1').value.trim(),
          document.getElementById('verify-ans-2').value.trim()
        ];

        if (!ans[0] && !ans[1] && !ans[2]) {
          showToast('Please answer the ownership questions.', 'warning');
          return;
        }

        const res = Agents.VerifierAgent.verifyAttempt(matchId, ans);
        if (res.error) {
          showToast(res.error, 'error');
          renderVerification();
          return;
        }

        state.lastVerifyResult = Object.assign({ matchId: matchId }, res);
        if (res.passed) {
          showToast('Ownership verified (' + res.score + '/3)! Handover scheduled.', 'success');
        } else if (res.locked) {
          showToast('Claim locked after 3 failed verification attempts.', 'error');
        } else {
          showToast('Verification failed (' + res.score + '/3). Try again.', 'warning');
        }
        renderAll();
      }
    });

    // Notifications
    document.getElementById('btn-mark-all-read').addEventListener('click', function () {
      Storage.markAllNotificationsRead();
      renderAll();
      showToast('All notifications marked as read.', 'info');
    });

    // Agent log controls
    document.getElementById('log-agent-filter').addEventListener('change', function () {
      state.logFilter = this.value;
      renderAgentLog();
    });

    document.getElementById('btn-clear-log').addEventListener('click', function () {
      Storage.clearLogs();
      renderAll();
      showToast('Agent log cleared.', 'info');
    });

    // Settings
    document.getElementById('btn-toggle-key-vis').addEventListener('click', function () {
      const inp = document.getElementById('setting-gemini-key');
      if (!inp) return;
      const isPass = inp.type === 'password';
      inp.type = isPass ? 'text' : 'password';
      this.textContent = isPass ? 'Hide' : 'Show';
    });

    document.getElementById('btn-save-key').addEventListener('click', function () {
      const inp = document.getElementById('setting-gemini-key');
      Storage.saveSettings({ geminiApiKey: (inp && inp.value.trim()) || '' });
      showToast('Gemini API key saved to localStorage only.', 'success');
    });

    document.getElementById('btn-clear-key').addEventListener('click', function () {
      Storage.saveSettings({ geminiApiKey: '' });
      const inp = document.getElementById('setting-gemini-key');
      if (inp) inp.value = '';
      showToast('Gemini API key removed.', 'info');
    });

    document.getElementById('setting-theme-toggle').addEventListener('change', function () {
      const mode = this.checked ? 'dark' : 'light';
      Storage.saveSettings({ theme: mode });
      applyTheme(mode);
    });
  }

  function initLiveLogPipeline() {
    Agents.LogPipeline.setRenderer(function (entry) {
      updateBadges();
      if (state.activeTab === 'dashboard') {
        renderDashboard();
      }
      if (state.activeTab === 'agent-log') {
        const feed = document.getElementById('agent-log-feed');
        if (!feed) return;
        if (state.logFilter === 'all' || entry.agent === state.logFilter) {
          const empty = feed.querySelector('.empty-state');
          if (empty) feed.innerHTML = '';
          const row = createLogRowElement(entry);
          row.classList.add('log-enter');
          feed.appendChild(row);
          feed.scrollTop = feed.scrollHeight;
        }
      }
    });
  }

  document.addEventListener('DOMContentLoaded', function () {
    populateSelects();
    applyTheme(Storage.getSettings().theme);
    bindEvents();
    initLiveLogPipeline();
    renderAll();
  });
})(window);
