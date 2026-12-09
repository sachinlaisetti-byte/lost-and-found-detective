/**
 * app.js — UI controller, keyboard tablist navigation, form validation, photo upload validation,
 * and escaped DOM rendering under the single global namespace window.LFD.App.
 */
(function (global) {
  'use strict';

  const LFD = global.LFD || (global.LFD = {});
  const C = LFD.CONSTANTS;
  const Storage = LFD.Storage;
  const Agents = LFD.Agents;
  const ImageAgent = LFD.ImageAgent;
  const Demo = LFD.Demo;
  const esc = Storage.escapeHTML;

  const state = {
    activeTab: 'dashboard',
    selectedMatchId: null,
    lastVerifyResult: null,
    logFilter: 'all',
    lastDashboardSig: '',
    lastMatchesSig: '',
    draftPhotos: {
      lost: { dataUrl: '', histogram: null },
      found: { dataUrl: '', histogram: null }
    }
  };

  /**
   * Formats the current local time as YYYY-MM-DDTHH:MM for datetime-local inputs.
   * @returns {string} Formatted local datetime string.
   */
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

  /**
   * Formats an ISO or datetime-local string into a human-readable timestamp.
   * @param {string} isoStr - Date string.
   * @returns {string} Localized date-time label.
   */
  function formatDisplayTime(isoStr) {
    if (!isoStr) return 'Unknown time';
    const d = new Date(isoStr);
    if (isNaN(d.getTime())) return String(isoStr);
    return d.toLocaleString(undefined, {
      month: 'short',
      day: 'numeric',
      hour: '2-digit',
      minute: '2-digit'
    });
  }

  /**
   * Formats an ISO timestamp to HH:MM:SS for the Agent Activity Log.
   * @param {string} isoStr - ISO timestamp.
   * @returns {string} Localized time string.
   */
  function formatLogTime(isoStr) {
    const d = new Date(isoStr);
    if (isNaN(d.getTime())) return '';
    return d.toLocaleTimeString(undefined, {
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit'
    });
  }

  /**
   * Displays an accessible toast notification via textContent (never raw HTML).
   * @param {string} message - Toast text.
   * @param {string} [variant='info'] - Visual variant ('info', 'success', 'warning', 'error').
   */
  function showToast(message, variant) {
    const container = document.getElementById('toast-container');
    if (!container) return;
    const toast = document.createElement('div');
    toast.className = 'toast toast-' + (variant || 'info');
    toast.setAttribute('role', 'status');
    toast.textContent = message;
    container.appendChild(toast);
    global.setTimeout(function () {
      toast.classList.add('toast-hide');
      global.setTimeout(function () {
        if (toast.parentNode) toast.parentNode.removeChild(toast);
      }, 260);
    }, 3200);
  }

  /**
   * Applies Light or Dark theme attributes and updates UI toggle state.
   * @param {string} theme - 'light' or 'dark'.
   */
  function applyTheme(theme) {
    const mode = theme === 'dark' ? 'dark' : 'light';
    document.documentElement.setAttribute('data-theme', mode);
    const toggle = document.getElementById('setting-theme-toggle');
    if (toggle) toggle.checked = mode === 'dark';
    const icon = document.getElementById('header-theme-icon');
    if (icon) icon.textContent = mode === 'dark' ? '☀️' : '🌙';
  }

  /**
   * Switches active tab and updates ARIA tablist/tabpanel states.
   * @param {string} tabId - Target tab identifier (e.g. 'dashboard').
   * @param {boolean} [focusTab=false] - Whether to move keyboard focus to the selected tab.
   */
  function switchTab(tabId, focusTab) {
    state.activeTab = tabId;
    const buttons = document.querySelectorAll('[role="tab"]');
    for (let i = 0; i < buttons.length; i++) {
      const btn = buttons[i];
      const isSelected = btn.getAttribute('data-tab') === tabId;
      btn.classList.toggle('active', isSelected);
      btn.setAttribute('aria-selected', isSelected ? 'true' : 'false');
      btn.setAttribute('tabindex', isSelected ? '0' : '-1');
      if (isSelected && focusTab) btn.focus();
    }

    const screens = document.querySelectorAll('[role="tabpanel"]');
    for (let j = 0; j < screens.length; j++) {
      const scr = screens[j];
      const isActive = scr.id === 'screen-' + tabId;
      scr.classList.toggle('active', isActive);
      if (isActive) {
        scr.removeAttribute('hidden');
      } else {
        scr.setAttribute('hidden', '');
      }
    }
    renderAll();
  }

  /**
   * Populates category/location dropdowns and sets default datetime values.
   */
  function populateSelects() {
    const catSelects = [document.getElementById('lost-category'), document.getElementById('found-category')];
    catSelects.forEach(function (sel) {
      if (!sel) return;
      sel.innerHTML = '<option value="">Select category...</option>';
      C.CAMPUS_CATEGORIES.forEach(function (cat) {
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
      C.CAMPUS_LOCATIONS.forEach(function (loc) {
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

  /**
   * Maps an agent name to its color-coding CSS class.
   * @param {string} agentName - Agent display name.
   * @returns {string} CSS class name.
   */
  function agentClass(agentName) {
    const lower = (agentName || '').toLowerCase();
    if (lower.indexOf('image') !== -1) return 'agent-image';
    if (lower.indexOf('matcher') !== -1) return 'agent-matcher';
    if (lower.indexOf('verifier') !== -1) return 'agent-verifier';
    if (lower.indexOf('notifier') !== -1) return 'agent-notifier';
    if (lower.indexOf('recovery') !== -1) return 'agent-recovery';
    return 'agent-coordinator';
  }

  /**
   * Updates match, unread notification, and activity log badge counts.
   */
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

  /**
   * Builds the escaped HTML card for a single item's 6-stage status timeline.
   * @param {Object} item - Item report.
   * @param {Object|undefined} linkedMatch - Linked match record if matched.
   * @returns {string} Escaped HTML markup.
   */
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
      '<span class="type-pill type-' + esc(item.type) + '">' + esc(String(item.type).toUpperCase()) + '</span>' +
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

  /**
   * Renders Dashboard counts, item timelines, and recent agent log preview.
   */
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
            '<span class="agent-pill ' + esc(agentClass(entry.agent)) + '">' + esc(entry.agent) + '</span>' +
            '<span class="mini-log-msg">' + esc(entry.message) + '</span>' +
            '<span class="log-time">' + esc(formatLogTime(entry.timestamp)) + '</span>' +
            '</div>'
          );
        })
        .join('');
    }
  }

  /**
   * Renders an accessible SVG circular progress ring for match score percentage.
   * @param {number} score - Match score 0..100.
   * @param {string} tier - 'strong' or 'possible'.
   * @returns {string} SVG ring markup.
   */
  function renderMatchRing(score, tier) {
    const r = 28;
    const circ = 2 * Math.PI * r;
    const clamped = Math.max(0, Math.min(100, Number(score) || 0));
    const offset = circ - (clamped / 100) * circ;
    const ringClass = tier === 'strong' ? 'ring-strong' : 'ring-possible';
    return (
      '<div class="score-ring" aria-label="Match score ' + clamped + ' percent">' +
      '<svg width="70" height="70" viewBox="0 0 70 70" aria-hidden="true">' +
      '<circle class="ring-track" cx="35" cy="35" r="' + r + '" stroke-width="6" fill="none"/>' +
      '<circle class="ring-value ' + ringClass + '" cx="35" cy="35" r="' + r + '" stroke-width="6" fill="none" ' +
      'stroke-dasharray="' + circ.toFixed(1) + '" stroke-dashoffset="' + offset.toFixed(1) + '" ' +
      'stroke-linecap="round" transform="rotate(-90 35 35)"/>' +
      '</svg>' +
      '<span class="score-ring-text">' + clamped + '%</span>' +
      '</div>'
    );
  }

  /**
   * Renders one side (Lost or Found) of a Match card with validated image URI and escaped text.
   * @param {Object} item - Lost or Found item report.
   * @param {string} roleLabel - 'LOST' or 'FOUND'.
   * @param {boolean} isVerified - Whether contacts are unlocked.
   * @returns {string} Escaped HTML markup.
   */
  function renderItemSide(item, roleLabel, isVerified) {
    const fallbackSvg = Demo.generateCategorySvgDataUri(item.category, item.color);
    const photoSrc = Storage.isSafeDataImageUrl(item.photo) ? item.photo : fallbackSvg;
    const contactDisplay = isVerified
      ? (item.contactInfo ? item.contactName + ' (' + item.contactInfo + ')' : item.contactName)
      : item.contactName + ' (' + Storage.maskContact(item.contactInfo, item.contactName) + ')';

    const statusSlug = String(item.status || 'reported').replace(/[^a-z_]/gi, '');
    const statusLabel = statusSlug.replace(/_/g, ' ');

    return (
      '<div class="match-item-box">' +
      '<div class="match-item-head">' +
      '<span class="type-pill type-' + esc(item.type) + '">' + esc(roleLabel) + '</span>' +
      '<span class="status-pill status-' + esc(statusSlug) + '">' + esc(statusLabel) + '</span>' +
      '</div>' +
      '<div class="match-item-body">' +
      '<img class="match-thumb" src="' + esc(photoSrc) + '" alt="' + esc(roleLabel + ' item photo: ' + item.name) + '">' +
      '<div>' +
      '<h4>' + esc(item.name) + '</h4>' +
      '<p class="muted small">' + esc(item.category) + ' • ' + esc(item.color) + (item.brand ? ' • ' + esc(item.brand) : '') + '</p>' +
      '<p class="muted small">Location: ' + esc(item.location) + ' • Time: ' + esc(formatDisplayTime(item.datetime)) + '</p>' +
      '<p class="small">' + esc(item.description) + '</p>' +
      '<p class="small contact-line">Contact: <strong>' + esc(contactDisplay) + '</strong></p>' +
      '</div>' +
      '</div>' +
      '</div>'
    );
  }

  /**
   * Renders the Autonomous Matches tab with side-by-side cards and progress-element breakdowns.
   */
  function renderMatches() {
    const container = document.getElementById('matches-container');
    const matches = Storage.getMatches().slice().sort(function (a, b) {
      return b.score - a.score;
    });
    const items = Storage.getItems();

    if (!matches.length) {
      container.innerHTML =
        '<div class="panel empty-state">' +
        '<p>No matches found yet (minimum threshold: ' + C.THRESHOLDS.POSSIBLE_MATCH + '%). Report both lost and found items or load demo data.</p>' +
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
              '<progress class="bd-progress" value="' + pct + '" max="100" aria-label="' + esc(dim.label) + ' score ' + b.score + ' out of ' + b.max + '"></progress>' +
              '<span class="bd-val">' + Number(b.score) + '/' + Number(b.max) + '</span>' +
              '</div>'
            );
          })
          .join('');

        const reasonsHtml = (m.reasons || [])
          .map(function (r) { return '<li>' + esc(r) + '</li>'; })
          .join('');

        let actionHtml = '';
        if (m.locked) {
          actionHtml = '<span class="status-pill status-locked">Claim Locked (' + C.THRESHOLDS.VERIFY_MAX_ATTEMPTS + ' wrong attempts)</span>';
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
          '<span class="tier-badge tier-' + esc(m.tier) + '">' + esc(tierLabel) + '</span>' +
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

  /**
   * Renders the Ownership Verification screen with 3 questions, attempt counter, and recovery card.
   */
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
          String(m.verificationStatus).replace(/_/g, ' ') +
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
        '<div class="alert alert-danger" role="alert">' +
        '<strong>Claim Locked:</strong> ' + C.THRESHOLDS.VERIFY_MAX_ATTEMPTS + ' incorrect verification attempts were recorded for this match. Please visit the Campus Security Desk in person with student ID.' +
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
          ? '<div class="alert alert-warning" role="alert">Scored ' +
            Number(state.lastVerifyResult.score) +
            '/' + C.THRESHOLDS.VERIFY_TOTAL_QUESTIONS + ' (need at least ' + C.THRESHOLDS.VERIFY_PASS_SCORE + '/' + C.THRESHOLDS.VERIFY_TOTAL_QUESTIONS + ' to pass). Attempts remaining: ' +
            (C.THRESHOLDS.VERIFY_MAX_ATTEMPTS - wrong) +
            '</div>'
          : '';

      const qHtml = questions
        .map(function (q, idx) {
          return (
            '<div class="form-group">' +
            '<label for="verify-ans-' + idx + '">' + esc(q.prompt) + '</label>' +
            '<input type="text" id="verify-ans-' + idx + '" maxlength="' + C.LIMITS.ANSWER_MAX + '" required placeholder="' + esc(q.placeholder) + '">' +
            '</div>'
          );
        })
        .join('');

      bodyHtml =
        '<div class="verify-meta-row">' +
        '<span class="muted small">Pass requirement: <strong>' + C.THRESHOLDS.VERIFY_PASS_SCORE + ' of ' + C.THRESHOLDS.VERIFY_TOTAL_QUESTIONS + '</strong> correct</span>' +
        '<span class="attempt-pill">Wrong attempts: <strong>' + wrong + ' / ' + C.THRESHOLDS.VERIFY_MAX_ATTEMPTS + '</strong></span>' +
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
      '<div><strong>Match Score:</strong> ' + Number(match.score) + '%</div>' +
      '</div>' +
      bodyHtml +
      '</div>';
  }

  /**
   * Renders the Notifications Inbox with masked/unlocked contact indicators.
   */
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

  /**
   * Creates a DOM log row using textContent so user-entered item names are never parsed as HTML.
   * @param {Object} entry - Log entry object.
   * @returns {HTMLDivElement} Log row element.
   */
  function createLogRowElement(entry) {
    const row = document.createElement('div');
    row.className = 'log-entry';

    const timeSpan = document.createElement('span');
    timeSpan.className = 'log-time';
    timeSpan.textContent = formatLogTime(entry.timestamp);

    const agentSpan = document.createElement('span');
    agentSpan.className = 'agent-pill ' + agentClass(entry.agent);
    agentSpan.textContent = entry.agent;

    const msgSpan = document.createElement('span');
    msgSpan.className = 'log-message';
    msgSpan.textContent = entry.message;

    row.appendChild(timeSpan);
    row.appendChild(agentSpan);
    row.appendChild(msgSpan);
    return row;
  }

  /**
   * Renders the persisted Agent Activity Log filtered by selected agent.
   */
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
    logs.forEach(function (entry) {
      feed.appendChild(createLogRowElement(entry));
    });
    feed.scrollTop = feed.scrollHeight;
  }

  /**
   * Renders Settings screen without logging or displaying saved API keys in plaintext.
   */
  function renderSettings() {
    const settings = Storage.getSettings();
    const keyInput = document.getElementById('setting-gemini-key');
    const keyStatus = document.getElementById('setting-key-status');
    const hasKey = Boolean(settings.geminiApiKey && settings.geminiApiKey.trim());

    if (keyInput && document.activeElement !== keyInput) {
      keyInput.value = '';
      keyInput.placeholder = hasKey ? '•••••••• (key saved in this browser)' : 'Enter optional Gemini API key';
    }
    if (keyStatus) {
      keyStatus.textContent = hasKey
        ? 'Status: Gemini API key is saved locally in this browser.'
        : 'Status: No API key saved (using offline local image analysis).';
    }
    applyTheme(settings.theme);
  }

  /**
   * Refreshes badges and the currently active screen.
   */
  function renderAll() {
    updateBadges();
    if (state.activeTab === 'dashboard') renderDashboard();
    if (state.activeTab === 'matches') renderMatches();
    if (state.activeTab === 'verification') renderVerification();
    if (state.activeTab === 'notifications') renderNotifications();
    if (state.activeTab === 'agent-log') renderAgentLog();
    if (state.activeTab === 'settings') renderSettings();
  }

  /**
   * Clears inline validation messages for a report form.
   * @param {string} prefix - 'lost' or 'found'.
   */
  function clearFormErrors(prefix) {
    const errs = document.querySelectorAll('[id^="err-' + prefix + '-"]');
    for (let i = 0; i < errs.length; i++) {
      errs[i].textContent = '';
    }
  }

  /**
   * Sets an inline field validation message safely using textContent.
   * @param {string} id - Error span element ID.
   * @param {string} msg - Error text.
   */
  function setFieldError(id, msg) {
    const el = document.getElementById(id);
    if (el) el.textContent = msg;
  }

  /**
   * Attaches validated photo upload, compression, and Image Agent auto-fill to a form.
   * @param {string} type - 'lost' or 'found'.
   */
  function setupPhotoHandler(type) {
    const fileInput = document.getElementById(type + '-photo');
    const skeleton = document.getElementById(type + '-photo-skeleton');
    const previewWrap = document.getElementById(type + '-photo-preview-wrap');
    const previewImg = document.getElementById(type + '-photo-preview');
    const statusPill = document.getElementById(type + '-image-agent-status');

    if (!fileInput) return;

    fileInput.addEventListener('change', async function (evt) {
      const file = evt.target.files && evt.target.files[0];
      setFieldError('err-' + type + '-photo', '');
      if (!file) return;

      const fileCheck = ImageAgent.validateImageFile(file);
      if (!fileCheck.valid) {
        fileInput.value = '';
        state.draftPhotos[type] = { dataUrl: '', histogram: null };
        previewWrap.classList.add('hidden');
        setFieldError('err-' + type + '-photo', fileCheck.error);
        showToast(fileCheck.error, 'error');
        return;
      }

      skeleton.classList.remove('hidden');
      previewWrap.classList.add('hidden');

      try {
        const compressed = await ImageAgent.compressImageFile(
          file,
          C.LIMITS.PHOTO_MAX_DIM,
          C.LIMITS.PHOTO_QUALITY
        );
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
        if (analysis.color) {
          const conf = analysis.colorConfidence ? ' (' + analysis.colorConfidence + '% conf)' : '';
          detectedParts.push('Color: ' + analysis.color + conf);
        }
        if (analysis.brand) detectedParts.push('Brand: ' + analysis.brand);
        statusPill.textContent =
          'Image Agent (' +
          (analysis.source === 'gemini' ? 'Gemini' : 'Local') +
          '): ' +
          (detectedParts.length ? detectedParts.join(' • ') : 'Photo compressed');

        const catEl = document.getElementById(type + '-category');
        const colorEl = document.getElementById(type + '-color');
        const brandEl = document.getElementById(type + '-brand');
        const nameEl = document.getElementById(type + '-name');

        if (analysis.category && catEl && !catEl.value) catEl.value = analysis.category;
        if (analysis.color && colorEl) colorEl.value = analysis.color;
        if (analysis.brand && brandEl && !brandEl.value) brandEl.value = analysis.brand;
        if (analysis.features && descEl && !descEl.value.trim()) {
          descEl.value = String(analysis.features).slice(0, C.LIMITS.DESC_MAX);
        }
        if (nameEl && !nameEl.value.trim() && (analysis.color || analysis.brand || analysis.category)) {
          nameEl.value = [analysis.color, analysis.brand, analysis.category]
            .filter(Boolean)
            .join(' ')
            .slice(0, C.LIMITS.NAME_MAX);
        }

        skeleton.classList.add('hidden');
        previewWrap.classList.remove('hidden');
        showToast('Image compressed & analyzed by Image Agent.', 'success');
      } catch (err) {
        skeleton.classList.add('hidden');
        fileInput.value = '';
        showToast(err && err.message ? err.message : 'Could not process image.', 'error');
      }
    });
  }

  /**
   * Attaches debounced live field validation on text inputs to avoid redundant work while typing.
   * @param {string} type - 'lost' or 'found'.
   */
  function setupDebouncedValidation(type) {
    const rules = [
      { id: type + '-name', errId: 'err-' + type + '-name', max: C.LIMITS.NAME_MAX, label: 'Item name' },
      { id: type + '-color', errId: 'err-' + type + '-color', max: C.LIMITS.COLOR_MAX, label: 'Color' },
      { id: type + '-brand', errId: 'err-' + type + '-brand', max: C.LIMITS.BRAND_MAX, label: 'Brand' },
      { id: type + '-contact-name', errId: 'err-' + type + '-contact-name', max: C.LIMITS.CONTACT_NAME_MAX, label: 'Name' },
      { id: type + '-contact-info', errId: 'err-' + type + '-contact-info', max: C.LIMITS.CONTACT_INFO_MAX, label: 'Contact info' },
      { id: type + '-description', errId: 'err-' + type + '-description', max: C.LIMITS.DESC_MAX, label: 'Description' }
    ];
    if (type === 'found') {
      rules.push({
        id: 'found-hidden-details',
        errId: 'err-found-hidden-details',
        max: C.LIMITS.HIDDEN_MAX,
        label: 'Hidden details'
      });
    }

    rules.forEach(function (rule) {
      const el = document.getElementById(rule.id);
      if (!el) return;
      const handler = Storage.debounce(function () {
        const val = el.value.trim();
        if (val.length > rule.max) {
          setFieldError(rule.errId, rule.label + ' must be at most ' + rule.max + ' characters.');
        } else {
          setFieldError(rule.errId, '');
        }
      }, C.LIMITS.DEBOUNCE_MS);
      el.addEventListener('input', handler);
    });
  }

  /**
   * Validates, checks duplicates, and submits a Lost or Found report.
   * @param {string} type - 'lost' or 'found'.
   */
  function handleReportSubmit(type) {
    clearFormErrors(type);

    const validation = Storage.validateReportInput({
      type: type,
      name: document.getElementById(type + '-name').value,
      category: document.getElementById(type + '-category').value,
      color: document.getElementById(type + '-color').value,
      brand: document.getElementById(type + '-brand').value,
      location: document.getElementById(type + '-location').value,
      datetime: document.getElementById(type + '-datetime').value,
      contactName: document.getElementById(type + '-contact-name').value,
      contactInfo: document.getElementById(type + '-contact-info').value,
      description: document.getElementById(type + '-description').value,
      hiddenRaw: type === 'found' ? document.getElementById('found-hidden-details').value : ''
    });

    if (!validation.valid) {
      const errMap = {
        name: 'err-' + type + '-name',
        category: 'err-' + type + '-category',
        color: 'err-' + type + '-color',
        brand: 'err-' + type + '-brand',
        location: 'err-' + type + '-location',
        datetime: 'err-' + type + '-datetime',
        contactName: 'err-' + type + '-contact-name',
        contactInfo: 'err-' + type + '-contact-info',
        description: 'err-' + type + '-description',
        hiddenDetails: 'err-found-hidden-details'
      };
      Object.keys(validation.errors).forEach(function (fieldKey) {
        if (errMap[fieldKey]) setFieldError(errMap[fieldKey], validation.errors[fieldKey]);
      });
      showToast('Please fix the highlighted form fields.', 'error');
      return;
    }

    const cleaned = validation.cleaned;
    if (Storage.isDuplicateReport(type, cleaned.name, cleaned.location, cleaned.datetime)) {
      showToast('Duplicate report detected (same name, location, and time).', 'warning');
      setFieldError('err-' + type + '-name', 'An identical report already exists for this location & time.');
      return;
    }

    const draft = state.draftPhotos[type];
    const fallbackPhoto = Demo.generateCategorySvgDataUri(cleaned.category, cleaned.color);
    const photoToSave = Storage.isSafeDataImageUrl(draft.dataUrl) ? draft.dataUrl : fallbackPhoto;

    const finalizeSubmit = function (histogram) {
      Agents.CoordinatorAgent.submitReport({
        type: type,
        name: cleaned.name,
        category: cleaned.category,
        color: cleaned.color,
        brand: cleaned.brand,
        location: cleaned.location,
        datetime: cleaned.datetime,
        contactName: cleaned.contactName,
        contactInfo: cleaned.contactInfo,
        description: cleaned.description,
        hiddenDetails: cleaned.hiddenDetails,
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
      ImageAgent.extractColorAndHistogram(photoToSave).then(function (info) {
        finalizeSubmit(info.histogram);
      });
    }
  }

  /**
   * Updates the Guided Demo progress banner text and visibility.
   * @param {string} text - Banner message, or empty string to hide.
   */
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

  /**
   * Enables WAI-ARIA arrow-key navigation (Left/Right/Up/Down/Home/End) across the tablist.
   */
  function bindTabKeyboardNav() {
    const tablist = document.querySelector('[role="tablist"]');
    if (!tablist) return;

    tablist.addEventListener('keydown', function (e) {
      const tabs = Array.prototype.slice.call(tablist.querySelectorAll('[role="tab"]'));
      const currentIdx = tabs.indexOf(document.activeElement);
      if (currentIdx === -1) return;

      let nextIdx = -1;
      if (e.key === 'ArrowRight' || e.key === 'ArrowDown') {
        nextIdx = (currentIdx + 1) % tabs.length;
      } else if (e.key === 'ArrowLeft' || e.key === 'ArrowUp') {
        nextIdx = (currentIdx - 1 + tabs.length) % tabs.length;
      } else if (e.key === 'Home') {
        nextIdx = 0;
      } else if (e.key === 'End') {
        nextIdx = tabs.length - 1;
      }

      if (nextIdx !== -1) {
        e.preventDefault();
        switchTab(tabs[nextIdx].getAttribute('data-tab'), true);
      }
    });
  }

  /**
   * Binds all UI click, submit, and change event listeners.
   */
  function bindEvents() {
    const tabBtns = document.querySelectorAll('[role="tab"]');
    for (let i = 0; i < tabBtns.length; i++) {
      tabBtns[i].addEventListener('click', function () {
        switchTab(this.getAttribute('data-tab'), false);
      });
    }
    bindTabKeyboardNav();

    document.getElementById('header-notif-btn').addEventListener('click', function () {
      switchTab('notifications', false);
    });

    document.getElementById('header-theme-btn').addEventListener('click', function () {
      const current = Storage.getSettings().theme;
      const next = current === 'dark' ? 'light' : 'dark';
      Storage.saveSettings({ theme: next });
      applyTheme(next);
    });

    document.getElementById('btn-goto-log').addEventListener('click', function () {
      switchTab('agent-log', false);
    });

    document.getElementById('btn-load-demo').addEventListener('click', async function () {
      Demo.cancelGuidedDemo();
      setGuidedBanner('');
      await Demo.loadDemoData();
      renderAll();
      showToast('Loaded 10 demo items (3 strong matches, 1 near-miss, 1 no-match).', 'success');
    });

    document.getElementById('btn-run-guided').addEventListener('click', function () {
      Demo.runGuidedDemo({
        setBanner: setGuidedBanner,
        switchTab: switchTab,
        refresh: renderAll,
        openMatchVerification: function (matchId) {
          state.selectedMatchId = matchId;
          switchTab('verification', false);
        }
      });
    });

    document.getElementById('stop-guided-demo-btn').addEventListener('click', function () {
      Demo.cancelGuidedDemo();
      setGuidedBanner('');
      showToast('Guided demo stopped.', 'info');
    });

    document.getElementById('btn-reset-all').addEventListener('click', function () {
      Demo.cancelGuidedDemo();
      setGuidedBanner('');
      Storage.resetAllData();
      state.selectedMatchId = null;
      state.lastVerifyResult = null;
      renderAll();
      showToast('All items, matches, notifications, and logs cleared.', 'info');
    });

    setupPhotoHandler('lost');
    setupPhotoHandler('found');
    setupDebouncedValidation('lost');
    setupDebouncedValidation('found');

    document.getElementById('form-lost').addEventListener('submit', function (e) {
      e.preventDefault();
      handleReportSubmit('lost');
    });

    document.getElementById('form-found').addEventListener('submit', function (e) {
      e.preventDefault();
      handleReportSubmit('found');
    });

    document.addEventListener('click', function (e) {
      const verifyBtn = e.target.closest('.verify-match-btn');
      if (verifyBtn) {
        state.selectedMatchId = verifyBtn.getAttribute('data-match-id');
        state.lastVerifyResult = null;
        switchTab('verification', false);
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
          document.getElementById('verify-ans-0').value.trim().slice(0, C.LIMITS.ANSWER_MAX),
          document.getElementById('verify-ans-1').value.trim().slice(0, C.LIMITS.ANSWER_MAX),
          document.getElementById('verify-ans-2').value.trim().slice(0, C.LIMITS.ANSWER_MAX)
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

    document.getElementById('btn-mark-all-read').addEventListener('click', function () {
      Storage.markAllNotificationsRead();
      renderAll();
      showToast('All notifications marked as read.', 'info');
    });

    document.getElementById('log-agent-filter').addEventListener('change', function () {
      state.logFilter = this.value;
      renderAgentLog();
    });

    document.getElementById('btn-clear-log').addEventListener('click', function () {
      Storage.clearLogs();
      renderAll();
      showToast('Agent log cleared.', 'info');
    });

    document.getElementById('btn-toggle-key-vis').addEventListener('click', function () {
      const inp = document.getElementById('setting-gemini-key');
      if (!inp) return;
      const isPass = inp.type === 'password';
      inp.type = isPass ? 'text' : 'password';
      this.textContent = isPass ? 'Hide' : 'Show';
    });

    document.getElementById('btn-save-key').addEventListener('click', function () {
      const inp = document.getElementById('setting-gemini-key');
      const val = (inp && inp.value.trim()) || '';
      if (!val) {
        showToast('Enter an API key first, or click Clear Key to remove.', 'warning');
        return;
      }
      Storage.saveSettings({ geminiApiKey: val });
      inp.value = '';
      renderSettings();
      showToast('Gemini API key saved to this browser only.', 'success');
    });

    document.getElementById('btn-clear-key').addEventListener('click', function () {
      Storage.saveSettings({ geminiApiKey: '' });
      const inp = document.getElementById('setting-gemini-key');
      if (inp) inp.value = '';
      renderSettings();
      showToast('Gemini API key removed from this browser.', 'info');
    });

    document.getElementById('setting-theme-toggle').addEventListener('change', function () {
      const mode = this.checked ? 'dark' : 'light';
      Storage.saveSettings({ theme: mode });
      applyTheme(mode);
    });
  }

  /**
   * Hooks LogPipeline so incoming agent messages stream sequentially into the UI.
   */
  function initLiveLogPipeline() {
    const debouncedDashboardRefresh = Storage.debounce(function () {
      if (state.activeTab === 'dashboard') renderDashboard();
    }, 150);

    Agents.LogPipeline.setRenderer(function (entry) {
      updateBadges();
      debouncedDashboardRefresh();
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

  /**
   * Initializes the application once the DOM is ready.
   */
  function init() {
    populateSelects();
    applyTheme(Storage.getSettings().theme);
    bindEvents();
    initLiveLogPipeline();
    renderAll();
  }

  document.addEventListener('DOMContentLoaded', init);

  LFD.App = {
    switchTab: switchTab,
    renderAll: renderAll
  };
})(window);
