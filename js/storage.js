/**
 * storage.js — Safe localStorage persistence, sanitization, validation, and contact masking
 * under the single global namespace window.LFD.
 */
(function (global) {
  'use strict';

  const LFD = global.LFD || (global.LFD = {});
  const C = LFD.CONSTANTS;
  const KEYS = C.STORAGE_KEYS;
  const LIMITS = C.LIMITS;

  /**
   * Safely reads and parses a JSON value from localStorage.
   * @param {string} key - Storage key name.
   * @param {*} fallback - Default value if missing or unreadable.
   * @returns {*} Parsed value or fallback.
   */
  function safeGet(key, fallback) {
    try {
      const raw = global.localStorage.getItem(key);
      if (raw === null || raw === undefined) return fallback;
      return JSON.parse(raw);
    } catch (err) {
      return fallback;
    }
  }

  /**
   * Safely serializes and writes a JSON value to localStorage.
   * @param {string} key - Storage key name.
   * @param {*} value - Serializable data to persist.
   * @returns {boolean} True if write succeeded.
   */
  function safeSet(key, value) {
    try {
      global.localStorage.setItem(key, JSON.stringify(value));
      return true;
    } catch (err) {
      return false;
    }
  }

  /**
   * Safely removes a key from localStorage.
   * @param {string} key - Storage key name.
   * @returns {boolean} True if removal succeeded.
   */
  function safeRemove(key) {
    try {
      global.localStorage.removeItem(key);
      return true;
    } catch (err) {
      return false;
    }
  }

  /**
   * Generates a short unique identifier with an optional prefix.
   * @param {string} [prefix='id'] - Identifier prefix.
   * @returns {string} Unique ID string.
   */
  function generateId(prefix) {
    const rand = Math.random().toString(36).slice(2, 7);
    const ts = Date.now().toString(36).slice(-5);
    return (prefix || 'id') + '_' + ts + '_' + rand;
  }

  /**
   * Escapes HTML special characters to prevent XSS when building markup.
   * @param {*} str - Raw untrusted string or value.
   * @returns {string} Escaped safe HTML string.
   */
  function escapeHTML(str) {
    if (str === null || str === undefined) return '';
    return String(str)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;')
      .replace(/`/g, '&#96;')
      .replace(/\//g, '&#x2F;');
  }

  /**
   * Checks whether an image source is a safe data URI (JPEG, PNG, WEBP, or generated SVG).
   * @param {string} url - Image URI candidate.
   * @returns {boolean} True when safe to bind to an img src attribute.
   */
  function isSafeDataImageUrl(url) {
    if (typeof url !== 'string') return false;
    return /^data:image\/(jpeg|png|webp|svg\+xml);/i.test(url.trim());
  }

  /**
   * Validates and normalizes trimmed report form fields against length limits.
   * @param {Object} input - Raw report fields.
   * @returns {{ valid: boolean, errors: Object, cleaned: Object }} Validation result.
   */
  function validateReportInput(input) {
    const data = input || {};
    const type = data.type === 'found' ? 'found' : 'lost';
    const errors = {};

    const name = String(data.name || '').trim();
    const category = String(data.category || '').trim();
    const color = String(data.color || '').trim();
    const brand = String(data.brand || '').trim();
    const location = String(data.location || '').trim();
    const datetime = String(data.datetime || '').trim();
    const contactName = String(data.contactName || '').trim();
    const contactInfo = String(data.contactInfo || '').trim();
    const description = String(data.description || '').trim();
    const hiddenRaw = String(data.hiddenRaw || '').trim();

    if (!name) errors.name = 'Please enter an item name.';
    else if (name.length > LIMITS.NAME_MAX) errors.name = 'Item name must be at most ' + LIMITS.NAME_MAX + ' characters.';

    if (!category || C.CAMPUS_CATEGORIES.indexOf(category) === -1) {
      errors.category = 'Please pick a valid campus category.';
    }

    if (!color) errors.color = 'Please enter the primary color.';
    else if (color.length > LIMITS.COLOR_MAX) errors.color = 'Color must be at most ' + LIMITS.COLOR_MAX + ' characters.';

    if (brand.length > LIMITS.BRAND_MAX) {
      errors.brand = 'Brand must be at most ' + LIMITS.BRAND_MAX + ' characters.';
    }

    if (!location || C.CAMPUS_LOCATIONS.indexOf(location) === -1) {
      errors.location = 'Please choose a valid campus location.';
    }

    if (!datetime) errors.datetime = 'Please enter date & time.';

    if (!contactName) errors.contactName = 'Please enter your name.';
    else if (contactName.length > LIMITS.CONTACT_NAME_MAX) {
      errors.contactName = 'Name must be at most ' + LIMITS.CONTACT_NAME_MAX + ' characters.';
    }

    if (contactInfo.length > LIMITS.CONTACT_INFO_MAX) {
      errors.contactInfo = 'Contact info must be at most ' + LIMITS.CONTACT_INFO_MAX + ' characters.';
    }

    if (!description) errors.description = 'Please provide a brief description.';
    else if (description.length > LIMITS.DESC_MAX) {
      errors.description = 'Description must be at most ' + LIMITS.DESC_MAX + ' characters.';
    }

    if (type === 'found') {
      if (!hiddenRaw) {
        errors.hiddenDetails = 'Please enter at least one comma-separated hidden detail to protect ownership.';
      } else if (hiddenRaw.length > LIMITS.HIDDEN_MAX) {
        errors.hiddenDetails = 'Hidden details must be at most ' + LIMITS.HIDDEN_MAX + ' characters.';
      }
    }

    const hiddenDetails = hiddenRaw
      ? hiddenRaw.split(',').map(function (s) { return s.trim(); }).filter(Boolean)
      : [];

    return {
      valid: Object.keys(errors).length === 0,
      errors: errors,
      cleaned: {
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
        hiddenDetails: hiddenDetails
      }
    };
  }

  /**
   * Detects duplicate submissions matching type, trimmed name, location, and datetime.
   * @param {string} type - 'lost' or 'found'.
   * @param {string} name - Item name.
   * @param {string} location - Campus location.
   * @param {string} datetime - Report timestamp string.
   * @returns {boolean} True if an identical report already exists.
   */
  function isDuplicateReport(type, name, location, datetime) {
    const normName = String(name || '').trim().toLowerCase();
    return getItems().some(function (it) {
      return (
        it.type === type &&
        String(it.name || '').trim().toLowerCase() === normName &&
        it.location === location &&
        it.datetime === datetime
      );
    });
  }

  /**
   * Creates a debounced wrapper that delays invoking fn until wait ms have elapsed.
   * @param {Function} fn - Callback to debounce.
   * @param {number} [wait=220] - Delay in milliseconds.
   * @returns {Function} Debounced function.
   */
  function debounce(fn, wait) {
    let timer = null;
    const delay = typeof wait === 'number' ? wait : LIMITS.DEBOUNCE_MS;
    return function () {
      const ctx = this;
      const args = arguments;
      if (timer) global.clearTimeout(timer);
      timer = global.setTimeout(function () {
        fn.apply(ctx, args);
      }, delay);
    };
  }

  /**
   * Masks phone numbers, campus emails, or names until ownership is verified.
   * @param {string} contactInfo - Phone number or email address.
   * @param {string} contactName - Reporter's display name.
   * @returns {string} Masked contact string (e.g., 98••••••12).
   */
  function maskContact(contactInfo, contactName) {
    const raw = (contactInfo || '').trim();
    if (raw) {
      if (raw.indexOf('@') !== -1) {
        const parts = raw.split('@');
        const user = parts[0] || '';
        const domain = parts[1] || '';
        const visible = user.slice(0, 1) || 'u';
        return visible + '•••••@' + domain;
      }
      const digits = raw.replace(/\s+/g, '');
      if (digits.length >= 6) {
        return digits.slice(0, 2) + '••••••' + digits.slice(-2);
      }
      if (digits.length >= 3) {
        return digits.slice(0, 1) + '••••' + digits.slice(-1);
      }
    }
    const name = (contactName || 'User').trim();
    return name
      .split(/\s+/)
      .map(function (part) {
        if (part.length <= 1) return part + '•';
        return part.slice(0, 1) + '••••';
      })
      .join(' ');
  }

  /**
   * Retrieves all lost and found item reports.
   * @returns {Array<Object>} List of items.
   */
  function getItems() {
    const items = safeGet(KEYS.ITEMS, []);
    return Array.isArray(items) ? items : [];
  }

  /**
   * Persists the full items array.
   * @param {Array<Object>} items - Items array.
   * @returns {boolean} True if persisted.
   */
  function saveItems(items) {
    return safeSet(KEYS.ITEMS, Array.isArray(items) ? items : []);
  }

  /**
   * Prepends a new item report and persists it.
   * @param {Object} item - Item report object.
   * @returns {Object} Saved item.
   */
  function addItem(item) {
    const items = getItems();
    items.unshift(item);
    saveItems(items);
    return item;
  }

  /**
   * Patches an existing item report by ID.
   * @param {string} itemId - Target item ID.
   * @param {Object} patch - Fields to merge.
   * @returns {Object|null} Updated item or null if not found.
   */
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

  /**
   * Retrieves all persisted matches.
   * @returns {Array<Object>} Match records.
   */
  function getMatches() {
    const matches = safeGet(KEYS.MATCHES, []);
    return Array.isArray(matches) ? matches : [];
  }

  /**
   * Persists the full matches array.
   * @param {Array<Object>} matches - Match records.
   * @returns {boolean} True if persisted.
   */
  function saveMatches(matches) {
    return safeSet(KEYS.MATCHES, Array.isArray(matches) ? matches : []);
  }

  /**
   * Inserts or updates a match record keyed by ID or (lostId, foundId).
   * @param {Object} match - Match record.
   * @returns {Object} Upserted match record.
   */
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

  /**
   * Patches an existing match record by ID.
   * @param {string} matchId - Target match ID.
   * @param {Object} patch - Fields to merge.
   * @returns {Object|null} Updated match or null.
   */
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

  /**
   * Retrieves all notifications.
   * @returns {Array<Object>} Notification list.
   */
  function getNotifications() {
    const list = safeGet(KEYS.NOTIFICATIONS, []);
    return Array.isArray(list) ? list : [];
  }

  /**
   * Persists the notifications list.
   * @param {Array<Object>} list - Notifications array.
   * @returns {boolean} True if persisted.
   */
  function saveNotifications(list) {
    return safeSet(KEYS.NOTIFICATIONS, Array.isArray(list) ? list : []);
  }

  /**
   * Prepends a new notification and persists it.
   * @param {Object} notif - Notification object.
   * @returns {Object} Saved notification.
   */
  function addNotification(notif) {
    const list = getNotifications();
    list.unshift(notif);
    saveNotifications(list);
    return notif;
  }

  /**
   * Marks a single notification as read.
   * @param {string} id - Notification ID.
   * @returns {Array<Object>} Updated notification list.
   */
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

  /**
   * Marks every notification as read.
   * @returns {Array<Object>} Updated notification list.
   */
  function markAllNotificationsRead() {
    const list = getNotifications().map(function (n) {
      return Object.assign({}, n, { read: true });
    });
    saveNotifications(list);
    return list;
  }

  /**
   * Retrieves persisted agent activity log entries.
   * @returns {Array<Object>} Log entries.
   */
  function getLogs() {
    const logs = safeGet(KEYS.LOGS, []);
    return Array.isArray(logs) ? logs : [];
  }

  /**
   * Appends a log entry while capping stored logs to MAX_LOG_ENTRIES (200).
   * @param {Object} entry - Log entry object.
   * @returns {Array<Object>} Capped log list.
   */
  function appendLog(entry) {
    const logs = getLogs();
    logs.push(entry);
    const maxEntries = LIMITS.MAX_LOG_ENTRIES;
    const trimmed = logs.length > maxEntries ? logs.slice(logs.length - maxEntries) : logs;
    safeSet(KEYS.LOGS, trimmed);
    return trimmed;
  }

  /**
   * Clears all persisted agent logs.
   */
  function clearLogs() {
    safeSet(KEYS.LOGS, []);
  }

  /**
   * Retrieves user settings (theme and optional local Gemini API key).
   * @returns {{ geminiApiKey: string, theme: string }} Settings object.
   */
  function getSettings() {
    const def = { geminiApiKey: '', theme: 'light' };
    const saved = safeGet(KEYS.SETTINGS, def);
    return Object.assign({}, def, saved || {});
  }

  /**
   * Merges and persists settings into localStorage.
   * @param {Object} patch - Settings fields to update.
   * @returns {Object} Updated settings.
   */
  function saveSettings(patch) {
    const next = Object.assign({}, getSettings(), patch);
    safeSet(KEYS.SETTINGS, next);
    return next;
  }

  /**
   * Clears items, matches, notifications, and logs while preserving user settings.
   */
  function resetAllData() {
    safeRemove(KEYS.ITEMS);
    safeRemove(KEYS.MATCHES);
    safeRemove(KEYS.NOTIFICATIONS);
    safeRemove(KEYS.LOGS);
  }

  LFD.Storage = {
    KEYS: KEYS,
    safeGet: safeGet,
    safeSet: safeSet,
    safeRemove: safeRemove,
    generateId: generateId,
    escapeHTML: escapeHTML,
    isSafeDataImageUrl: isSafeDataImageUrl,
    validateReportInput: validateReportInput,
    isDuplicateReport: isDuplicateReport,
    debounce: debounce,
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
