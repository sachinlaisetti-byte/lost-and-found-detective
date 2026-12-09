/**
 * constants.js — Centralized configuration, weights, thresholds, limits, and campus metadata
 * under the single global namespace window.LFD.
 */
(function (global) {
  'use strict';

  const LFD = global.LFD || (global.LFD = {});

  /**
   * All matching weights, decision thresholds, validation limits, and campus reference data.
   */
  LFD.CONSTANTS = {
    WEIGHTS: {
      TEXT: 25,
      CATEGORY: 20,
      COLOR: 15,
      LOCATION: 15,
      TIME: 10,
      BRAND: 10,
      IMAGE: 5
    },

    THRESHOLDS: {
      STRONG_MATCH: 70,
      POSSIBLE_MATCH: 45,
      VERIFY_PASS_SCORE: 2,
      VERIFY_TOTAL_QUESTIONS: 3,
      VERIFY_MAX_ATTEMPTS: 3,
      FUZZY_MATCH_MIN: 0.72,
      FUZZY_TEXT_MIN: 0.75,
      TIME_GRACE_MINUTES: 15
    },

    LIMITS: {
      MAX_LOG_ENTRIES: 200,
      MAX_UPLOAD_BYTES: 5 * 1024 * 1024,
      ALLOWED_IMAGE_TYPES: ['image/jpeg', 'image/png', 'image/webp'],
      PHOTO_MAX_DIM: 400,
      PHOTO_QUALITY: 0.7,
      NAME_MAX: 80,
      BRAND_MAX: 50,
      COLOR_MAX: 30,
      CONTACT_NAME_MAX: 60,
      CONTACT_INFO_MAX: 80,
      DESC_MAX: 500,
      HIDDEN_MAX: 250,
      ANSWER_MAX: 200,
      DEBOUNCE_MS: 220
    },

    STORAGE_KEYS: {
      ITEMS: 'lfd_items_v1',
      MATCHES: 'lfd_matches_v1',
      NOTIFICATIONS: 'lfd_notifications_v1',
      LOGS: 'lfd_logs_v1',
      SETTINGS: 'lfd_settings_v1'
    },

    CAMPUS_CATEGORIES: [
      'ID card',
      'Phone',
      'Laptop',
      'Wallet',
      'Keys',
      'Books',
      'Bottle',
      'Bag',
      'Earphones',
      'Watch',
      'Calculator',
      'Umbrella'
    ],

    CAMPUS_LOCATIONS: [
      'Library',
      'Canteen',
      'Main Block',
      'Hostel',
      'Sports Ground',
      'Parking',
      'Auditorium',
      'Bus Stop'
    ],

    LOCATION_ADJACENCY: {
      Library: ['Main Block', 'Auditorium'],
      'Main Block': ['Library', 'Canteen', 'Auditorium', 'Parking'],
      Canteen: ['Main Block', 'Hostel', 'Sports Ground'],
      Hostel: ['Canteen', 'Sports Ground', 'Bus Stop'],
      'Sports Ground': ['Hostel', 'Canteen', 'Parking'],
      Parking: ['Main Block', 'Sports Ground', 'Bus Stop'],
      Auditorium: ['Library', 'Main Block'],
      'Bus Stop': ['Parking', 'Hostel']
    },

    TIMELINE_STAGES: [
      { key: 'reported', label: 'Reported' },
      { key: 'matched', label: 'Matched' },
      { key: 'verified', label: 'Verified' },
      { key: 'notified', label: 'Notified' },
      { key: 'ready_for_pickup', label: 'Ready for pickup' },
      { key: 'recovered', label: 'Recovered' }
    ]
  };
})(window);
