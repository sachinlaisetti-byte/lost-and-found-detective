/**
 * storage.js — Safe localStorage persistence, IDs, sanitization, and contact masking.
 * All localStorage calls are wrapped in try/catch to work reliably on file:// and restricted modes.
 */
(function (global) {
  'use strict';

  const KEYS = {
    ITEMS: 'lfd_items_v1',
    MATCHES: 'lfd_matches_v1',
    NOTIFICATIONS: 'lfd_notifications_v1',
    LOGS: 'lfd_logs_v1',
    SETTINGS: 'lfd_settings_v1'
  };

  const MAX_LOG_ENTRIES = 200;

  function safeGet(key, fallback) {
    try {
      const raw = global.localStorage.getItem(key);
      if (raw === null || raw === undefined) return fallback;
      return JSON.parse(raw);
    } catch (err) {
      return fallback;
    }
  }

  function safeSet(key, value) {
    try {
      global.localStorage.setItem(key, JSON.stringify(value));
      return true;
    } catch (err) {
      return false;
    }
  }

  function safeRemove(key) {
    try {
      global.localStorage.removeItem(key);
      return true;
    } catch (err) {
      return false;
    }
  }

  function generateId(prefix) {
    const rand = Math.random().toString(36).slice(2, 7);
    const ts = Date.now().toString(36).slice(-5);
    return (prefix || 'id') + '_' + ts + '_' + rand;
  }

  function escapeHtml(str) {
    if (str === null || str === undefined) return '';
    return String(str)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function maskContact(contactInfo, contactName) {
    const raw = (contactInfo || '').trim();
    if (raw) {
      // Email format
      if (raw.indexOf('@') !== -1) {
        const parts = raw.split('@');
        const user = parts[0] || '';
        const domain = parts[1] || '';
        const visible = user.slice(0, 1) || 'u';
        return visible + '•••••@' + domain;
      }
      // Phone / digit string
      const digits = raw.replace(/\s+/g, '');
      if (digits.length >= 6) {
        return digits.slice(0, 2) + '••••••' + digits.slice(-2);
      }
      if (digits.length >= 3) {
        return digits.slice(0, 1) + '••••' + digits.slice(-1);
      }
    }
    const name = (contactName || 'User').trim();
    const parts = name.split(/\s+/);
    return parts
      .map(function (part) {
        if (part.length <= 1) return part + '•';
        return part.slice(0, 1) + '••••';
      })
      .join(' ');
  }

  function getItems() {
    const items = safeGet(KEYS.ITEMS, []);
    return Array.isArray(items) ? items : [];
  }

  function saveItems(items) {
    return safeSet(KEYS.ITEMS, Array.isArray(items) ? items : []);
  }

  function addItem(item) {
    const items = getItems();
    items.unshift(item);
    saveItems(items);
    return item;
  }

  function updateItem(itemId, patch) {
    const items = getItems();
    let updated = null;
    for (let i = 0; i < items.length; i++) {
      if (items[i].id === itemId) {
        items[i] = Object.assign({}, items[i], patch);
        updated = items[i];
        break;
      }
    }
    if (updated) saveItems(items);
    return updated;
  }

  function getMatches() {
    const matches = safeGet(KEYS.MATCHES, []);
    return Array.isArray(matches) ? matches : [];
  }

  function saveMatches(matches) {
    return safeSet(KEYS.MATCHES, Array.isArray(matches) ? matches : []);
  }

  function upsertMatch(match) {
    const matches = getMatches();
    let foundIdx = -1;
    for (let i = 0; i < matches.length; i++) {
      if (
        matches[i].id === match.id ||
        (matches[i].lostId === match.lostId && matches[i].foundId === match.foundId)
      ) {
        foundIdx = i;
        break;
      }
    }
    if (foundIdx >= 0) {
      matches[foundIdx] = Object.assign({}, matches[foundIdx], match);
    } else {
      matches.unshift(match);
    }
    saveMatches(matches);
    return foundIdx >= 0 ? matches[foundIdx] : match;
  }

  function updateMatch(matchId, patch) {
    const matches = getMatches();
    let updated = null;
    for (let i = 0; i < matches.length; i++) {
      if (matches[i].id === matchId) {
        matches[i] = Object.assign({}, matches[i], patch);
        updated = matches[i];
        break;
      }
    }
    if (updated) saveMatches(matches);
    return updated;
  }

  function getNotifications() {
    const list = safeGet(KEYS.NOTIFICATIONS, []);
    return Array.isArray(list) ? list : [];
  }

  function saveNotifications(list) {
    return safeSet(KEYS.NOTIFICATIONS, Array.isArray(list) ? list : []);
  }

  function addNotification(notif) {
    const list = getNotifications();
    list.unshift(notif);
    saveNotifications(list);
    return notif;
  }

  function markNotificationRead(id) {
    const list = getNotifications();
    for (let i = 0; i < list.length; i++) {
      if (list[i].id === id) {
        list[i].read = true;
      }
    }
    saveNotifications(list);
    return list;
  }

  function markAllNotificationsRead() {
    const list = getNotifications().map(function (n) {
      return Object.assign({}, n, { read: true });
    });
    saveNotifications(list);
    return list;
  }

  function getLogs() {
    const logs = safeGet(KEYS.LOGS, []);
    return Array.isArray(logs) ? logs : [];
  }

  function appendLog(entry) {
    const logs = getLogs();
    logs.push(entry);
    const trimmed = logs.length > MAX_LOG_ENTRIES ? logs.slice(logs.length - MAX_LOG_ENTRIES) : logs;
    safeSet(KEYS.LOGS, trimmed);
    return trimmed;
  }

  function clearLogs() {
    safeSet(KEYS.LOGS, []);
  }

  function getSettings() {
    const def = { geminiApiKey: '', theme: 'light' };
    const saved = safeGet(KEYS.SETTINGS, def);
    return Object.assign({}, def, saved || {});
  }

  function saveSettings(patch) {
    const next = Object.assign({}, getSettings(), patch);
    safeSet(KEYS.SETTINGS, next);
    return next;
  }

  function resetAllData() {
    safeRemove(KEYS.ITEMS);
    safeRemove(KEYS.MATCHES);
    safeRemove(KEYS.NOTIFICATIONS);
    safeRemove(KEYS.LOGS);
  }

  global.LFDStorage = {
    KEYS: KEYS,
    generateId: generateId,
    escapeHtml: escapeHtml,
    maskContact: maskContact,
    getItems: getItems,
    saveItems: saveItems,
    addItem: addItem,
    updateItem: updateItem,
    getMatches: getMatches,
    saveMatches: saveMatches,
    upsertMatch: upsertMatch,
    updateMatch: updateMatch,
    getNotifications: getNotifications,
    saveNotifications: saveNotifications,
    addNotification: addNotification,
    markNotificationRead: markNotificationRead,
    markAllNotificationsRead: markAllNotificationsRead,
    getLogs: getLogs,
    appendLog: appendLog,
    clearLogs: clearLogs,
    getSettings: getSettings,
    saveSettings: saveSettings,
    resetAllData: resetAllData
  };
})(window);
