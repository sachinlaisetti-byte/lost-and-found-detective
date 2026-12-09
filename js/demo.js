/**
 * demo.js — Inline SVG photo generator, 10-item Campus Demo Dataset, and Guided Story Demo runner
 * under the single global namespace window.LFD.Demo.
 */
(function (global) {
  'use strict';

  const LFD = global.LFD || (global.LFD = {});

  const COLOR_HEX = {
    Black: '#1f2937',
    White: '#e5e7eb',
    Silver: '#9ca3af',
    Grey: '#6b7280',
    Blue: '#2563eb',
    Navy: '#1e3a8a',
    Red: '#dc2626',
    Green: '#16a34a',
    Yellow: '#ca8a04',
    Orange: '#ea580c',
    Purple: '#7c3aed',
    Pink: '#db2777',
    Brown: '#78350f',
    Gold: '#d4af37',
    Beige: '#b89f78'
  };

  const BG_HEX = {
    Black: '#f3f4f6',
    White: '#e2e8f0',
    Silver: '#f1f5f9',
    Grey: '#f3f4f6',
    Blue: '#eff6ff',
    Navy: '#eef2ff',
    Red: '#fef2f2',
    Green: '#f0fdf4',
    Yellow: '#fefce8',
    Orange: '#fff7ed',
    Purple: '#faf5ff',
    Pink: '#fdf2f8',
    Brown: '#fef3c7',
    Gold: '#fffbeb',
    Beige: '#fafaf9'
  };

  /**
   * Returns SVG vector markup for a campus item category icon.
   * @param {string} category - Campus item category name.
   * @param {string} fill - Primary fill color hex.
   * @returns {string} Inner SVG markup string.
   */
  function getCategoryIconMarkup(category, fill) {
    const stroke = fill === '#e5e7eb' ? '#64748b' : '#ffffff';
    switch (category) {
      case 'Phone':
        return (
          '<rect x="64" y="28" width="72" height="144" rx="14" fill="' + fill + '" stroke="' + stroke + '" stroke-width="4"/>' +
          '<rect x="74" y="46" width="52" height="98" rx="4" fill="#93c5fd" opacity="0.35"/>' +
          '<circle cx="100" cy="158" r="5" fill="' + stroke + '"/>'
        );
      case 'Laptop':
        return (
          '<rect x="38" y="46" width="124" height="82" rx="8" fill="' + fill + '" stroke="' + stroke + '" stroke-width="4"/>' +
          '<rect x="48" y="56" width="104" height="62" rx="3" fill="#93c5fd" opacity="0.3"/>' +
          '<path d="M26 134 L174 134 L162 152 L38 152 Z" fill="' + fill + '" stroke="' + stroke + '" stroke-width="3"/>'
        );
      case 'Wallet':
        return (
          '<rect x="36" y="56" width="128" height="88" rx="12" fill="' + fill + '" stroke="' + stroke + '" stroke-width="4"/>' +
          '<rect x="116" y="84" width="48" height="32" rx="6" fill="' + stroke + '" opacity="0.25"/>' +
          '<circle cx="132" cy="100" r="5" fill="' + stroke + '"/>'
        );
      case 'Keys':
        return (
          '<circle cx="72" cy="84" r="24" fill="none" stroke="' + fill + '" stroke-width="10"/>' +
          '<rect x="92" y="79" width="68" height="10" rx="4" fill="' + fill + '"/>' +
          '<rect x="128" y="89" width="8" height="18" rx="2" fill="' + fill + '"/>' +
          '<rect x="146" y="89" width="8" height="14" rx="2" fill="' + fill + '"/>'
        );
      case 'Books':
        return (
          '<rect x="44" y="42" width="104" height="116" rx="8" fill="' + fill + '" stroke="' + stroke + '" stroke-width="4"/>' +
          '<rect x="62" y="42" width="10" height="116" fill="' + stroke + '" opacity="0.35"/>' +
          '<rect x="84" y="68" width="48" height="12" rx="3" fill="' + stroke + '" opacity="0.7"/>'
        );
      case 'Bottle':
        return (
          '<rect x="82" y="26" width="36" height="18" rx="4" fill="' + fill + '"/>' +
          '<path d="M72 52 L128 52 L132 162 C132 168 126 172 120 172 L80 172 C74 172 68 168 68 162 Z" fill="' + fill + '" stroke="' + stroke + '" stroke-width="4"/>' +
          '<rect x="74" y="86" width="52" height="28" fill="' + stroke + '" opacity="0.25"/>'
        );
      case 'Bag':
        return (
          '<path d="M74 48 C74 32 126 32 126 48" fill="none" stroke="' + fill + '" stroke-width="8"/>' +
          '<rect x="48" y="50" width="104" height="114" rx="22" fill="' + fill + '" stroke="' + stroke + '" stroke-width="4"/>' +
          '<rect x="64" y="96" width="72" height="46" rx="10" fill="' + stroke + '" opacity="0.25"/>'
        );
      case 'Earphones':
        return (
          '<rect x="52" y="54" width="96" height="92" rx="26" fill="' + fill + '" stroke="' + stroke + '" stroke-width="4"/>' +
          '<line x1="54" y1="88" x2="146" y2="88" stroke="' + stroke + '" stroke-width="4"/>' +
          '<circle cx="100" cy="116" r="6" fill="' + stroke + '"/>'
        );
      case 'Watch':
        return (
          '<rect x="82" y="24" width="36" height="40" rx="6" fill="' + fill + '" opacity="0.85"/>' +
          '<rect x="82" y="136" width="36" height="40" rx="6" fill="' + fill + '" opacity="0.85"/>' +
          '<circle cx="100" cy="100" r="38" fill="' + fill + '" stroke="' + stroke + '" stroke-width="5"/>' +
          '<polyline points="100,78 100,100 116,108" fill="none" stroke="' + stroke + '" stroke-width="4" stroke-linecap="round"/>'
        );
      case 'Calculator':
        return (
          '<rect x="56" y="32" width="88" height="136" rx="10" fill="' + fill + '" stroke="' + stroke + '" stroke-width="4"/>' +
          '<rect x="68" y="46" width="64" height="28" rx="4" fill="#a7f3d0" opacity="0.8"/>' +
          '<circle cx="76" cy="96" r="6" fill="' + stroke + '"/><circle cx="100" cy="96" r="6" fill="' + stroke + '"/><circle cx="124" cy="96" r="6" fill="' + stroke + '"/>' +
          '<circle cx="76" cy="120" r="6" fill="' + stroke + '"/><circle cx="100" cy="120" r="6" fill="' + stroke + '"/><circle cx="124" cy="120" r="6" fill="' + stroke + '"/>' +
          '<circle cx="76" cy="144" r="6" fill="' + stroke + '"/><circle cx="100" cy="144" r="6" fill="' + stroke + '"/><circle cx="124" cy="144" r="6" fill="' + stroke + '"/>'
        );
      case 'Umbrella':
        return (
          '<path d="M36 96 C36 46 164 46 164 96 Z" fill="' + fill + '" stroke="' + stroke + '" stroke-width="4"/>' +
          '<path d="M100 96 L100 152 C100 166 120 166 120 152" fill="none" stroke="' + fill + '" stroke-width="6" stroke-linecap="round"/>'
        );
      default:
        return (
          '<rect x="34" y="54" width="132" height="92" rx="10" fill="' + fill + '" stroke="' + stroke + '" stroke-width="4"/>' +
          '<circle cx="68" cy="94" r="14" fill="' + stroke + '" opacity="0.7"/>' +
          '<rect x="94" y="82" width="54" height="8" rx="3" fill="' + stroke + '" opacity="0.8"/>' +
          '<rect x="94" y="100" width="42" height="8" rx="3" fill="' + stroke + '" opacity="0.6"/>'
        );
    }
  }

  /**
   * Generates a crisp inline SVG data URI for an item category and color.
   * @param {string} category - Campus item category.
   * @param {string} colorName - Named color key.
   * @returns {string} Inline SVG data URI.
   */
  function generateCategorySvgDataUri(category, colorName) {
    const fill = COLOR_HEX[colorName] || '#4f46e5';
    const bg = BG_HEX[colorName] || '#f1f5f9';
    const icon = getCategoryIconMarkup(category, fill);
    const svg =
      '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 200 200" width="200" height="200">' +
      '<rect width="200" height="200" rx="20" fill="' + bg + '"/>' +
      icon +
      '</svg>';
    return 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg);
  }

  /**
   * Formats a local datetime string offset by hoursDelta from now.
   * @param {number} hoursDelta - Hours relative to current time.
   * @returns {string} Datetime-local string (YYYY-MM-DDTHH:MM).
   */
  function isoHoursOffset(hoursDelta) {
    const d = new Date(Date.now() + hoursDelta * 3600 * 1000);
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
   * Attaches inline SVG photo and extracted histogram to a raw demo item record.
   * @param {Object} raw - Raw demo item fields.
   * @returns {Promise<Object>} Item payload ready for CoordinatorAgent.submitReport.
   */
  async function buildItemPayload(raw) {
    const photo = generateCategorySvgDataUri(raw.category, raw.color);
    const visual = await LFD.ImageAgent.extractColorAndHistogram(photo);
    return {
      type: raw.type,
      name: raw.name,
      category: raw.category,
      color: raw.color,
      brand: raw.brand,
      description: raw.description,
      location: raw.location,
      datetime: raw.datetime,
      contactName: raw.contactName,
      contactInfo: raw.contactInfo,
      hiddenDetails: raw.hiddenDetails || [],
      photo: photo,
      histogram: visual.histogram
    };
  }

  /**
   * Resets state and loads 10 realistic campus demo items (3 strong, 1 near-miss, 1 no-match).
   * @returns {Promise<void>}
   */
  async function loadDemoData() {
    LFD.Storage.resetAllData();

    const rawItems = [
      {
        type: 'lost',
        name: 'Black Samsung Galaxy S23',
        category: 'Phone',
        color: 'Black',
        brand: 'Samsung',
        description: 'Black matte Samsung smartphone in clear bumper case with small crack near bottom speaker.',
        location: 'Library',
        datetime: isoHoursOffset(-4),
        contactName: 'Aarav Mehta',
        contactInfo: '9876543210'
      },
      {
        type: 'found',
        name: 'Samsung Galaxy Smartphone',
        category: 'Phone',
        color: 'Black',
        brand: 'Samsung',
        description: 'Found black Samsung mobile phone on study desk in clear bumper case.',
        location: 'Main Block',
        datetime: isoHoursOffset(-3),
        contactName: 'Priya Nair',
        contactInfo: '9123456789',
        hiddenDetails: ['cracked bottom corner', 'astronaut lockscreen', 'cat sticker inside case']
      },
      {
        type: 'lost',
        name: 'Blue Wildcraft Laptop Backpack',
        category: 'Bag',
        color: 'Blue',
        brand: 'Wildcraft',
        description: 'Blue Wildcraft backpack with two side mesh pockets and silver zipper pull.',
        location: 'Canteen',
        datetime: isoHoursOffset(-6),
        contactName: 'Sneha Rao',
        contactInfo: '9845012345'
      },
      {
        type: 'found',
        name: 'Navy Wildcraft Backpack',
        category: 'Bag',
        color: 'Navy',
        brand: 'Wildcraft',
        description: 'Left near Canteen juice counter, blue Wildcraft bag with side mesh pockets.',
        location: 'Canteen',
        datetime: isoHoursOffset(-5),
        contactName: 'Kabir Verma',
        contactInfo: '9988776655',
        hiddenDetails: ['red keychain on zip', 'physics notebook inside', 'broken buckle']
      },
      {
        type: 'lost',
        name: 'Silver Casio Scientific Calculator',
        category: 'Calculator',
        color: 'Silver',
        brand: 'Casio',
        description: 'Casio fx-991EX scientific calculator with black slide cover.',
        location: 'Main Block',
        datetime: isoHoursOffset(-24),
        contactName: 'Rohan Kulkarni',
        contactInfo: '9765432109'
      },
      {
        type: 'found',
        name: 'Casio fx-991EX Calculator',
        category: 'Calculator',
        color: 'Silver',
        brand: 'Casio',
        description: 'Silver Casio scientific calculator left in row C with slide cover.',
        location: 'Auditorium',
        datetime: isoHoursOffset(-22),
        contactName: 'Divya Iyer',
        contactInfo: '9012345678',
        hiddenDetails: ['initials RK on back', 'yellow sticky note inside cover']
      },
      {
        type: 'lost',
        name: 'White Apple AirPods Case',
        category: 'Earphones',
        color: 'White',
        brand: 'Apple',
        description: 'White wireless earbuds charging case lost near hostel gate.',
        location: 'Hostel',
        datetime: isoHoursOffset(-10),
        contactName: 'Vikram Joshi',
        contactInfo: '9822334455'
      },
      {
        type: 'found',
        name: 'White Wireless Earbuds',
        category: 'Earphones',
        color: 'White',
        brand: 'Boat',
        description: 'Small white tws earbuds case picked up near reading hall.',
        location: 'Library',
        datetime: isoHoursOffset(-6),
        contactName: 'Neha Gupta',
        contactInfo: '9811223344',
        hiddenDetails: ['blue silicone sleeve', 'scratch on hinge']
      },
      {
        type: 'lost',
        name: 'Red Milton Thermos Bottle',
        category: 'Bottle',
        color: 'Red',
        brand: 'Milton',
        description: 'Red insulated stainless steel water bottle 1L.',
        location: 'Sports Ground',
        datetime: isoHoursOffset(-48),
        contactName: 'Ananya Sen',
        contactInfo: '9833445566'
      },
      {
        type: 'found',
        name: 'Brown Leather Bifold Wallet',
        category: 'Wallet',
        color: 'Brown',
        brand: 'Woodland',
        description: 'Brown leather wallet found near two-wheeler parking lane.',
        location: 'Parking',
        datetime: isoHoursOffset(-20),
        contactName: 'Siddharth Roy',
        contactInfo: '9877665544',
        hiddenDetails: ['metro smart card inside', 'family photo', 'torn inner pocket']
      }
    ];

    LFD.Agents.LogPipeline.push(
      'Coordinator',
      'Coordinator: loading 10 campus demo items (5 Lost, 5 Found)...',
      'Matcher'
    );

    for (let i = 0; i < rawItems.length; i++) {
      const payload = await buildItemPayload(rawItems[i]);
      LFD.Agents.CoordinatorAgent.submitReport(payload, { silent: false });
    }
  }

  let activeDemoToken = 0;

  /**
   * Cancels any currently running guided demo animation sequence.
   */
  function cancelGuidedDemo() {
    activeDemoToken += 1;
  }

  /**
   * Async delay helper guarded by a cancellation token.
   * @param {number} ms - Milliseconds to wait.
   * @param {number} token - Expected activeDemoToken value.
   * @returns {Promise<void>}
   */
  function wait(ms, token) {
    return new Promise(function (resolve, reject) {
      global.setTimeout(function () {
        if (token !== activeDemoToken) reject(new Error('DEMO_CANCELLED'));
        else resolve();
      }, ms);
    });
  }

  /**
   * Executes the full 6-step autonomous recovery story with live UI and agent log updates.
   * @param {Object} hooks - UI callbacks ({ setBanner, switchTab, refresh, openMatchVerification }).
   * @returns {Promise<void>}
   */
  async function runGuidedDemo(hooks) {
    activeDemoToken += 1;
    const token = activeDemoToken;
    const setBanner = (hooks && hooks.setBanner) || function () {};
    const switchTab = (hooks && hooks.switchTab) || function () {};
    const refresh = (hooks && hooks.refresh) || function () {};
    const openMatchVerification = (hooks && hooks.openMatchVerification) || function () {};

    try {
      setBanner('Step 1/6: Owner reports a Lost Gold Titan Watch at Library...');
      switchTab('report-lost');
      await wait(700, token);

      const lostPayload = await buildItemPayload({
        type: 'lost',
        name: 'Gold Titan Analog Watch',
        category: 'Watch',
        color: 'Gold',
        brand: 'Titan',
        description: 'Gold dial Titan wristwatch with brown leather strap lost near reading room.',
        location: 'Library',
        datetime: isoHoursOffset(-2),
        contactName: 'Ishaan Kapoor',
        contactInfo: '9810203040'
      });

      await LFD.Agents.ImageAgent.analyze({
        fileName: 'gold_titan_watch.jpg',
        description: lostPayload.description,
        dataUrl: lostPayload.photo,
        apiKey: ''
      });
      const submittedLost = LFD.Agents.CoordinatorAgent.submitReport(lostPayload);
      refresh();
      await wait(1100, token);

      setBanner('Step 2/6: Finder submits a Found Titan Watch at adjacent Main Block...');
      switchTab('report-found');
      await wait(700, token);

      const foundPayload = await buildItemPayload({
        type: 'found',
        name: 'Titan Gold Dial Wristwatch',
        category: 'Watch',
        color: 'Gold',
        brand: 'Titan',
        description: 'Found gold Titan watch with brown strap near Main Block corridor.',
        location: 'Main Block',
        datetime: isoHoursOffset(-1),
        contactName: 'Meera Krishnan',
        contactInfo: '9900112233',
        hiddenDetails: ['engraved initials IK on back', 'scuffed clasp']
      });

      await LFD.Agents.ImageAgent.analyze({
        fileName: 'titan_watch_found.jpg',
        description: foundPayload.description,
        dataUrl: foundPayload.photo,
        apiKey: ''
      });
      const submittedFound = LFD.Agents.CoordinatorAgent.submitReport(foundPayload);
      refresh();
      await wait(1200, token);

      const matches = LFD.Storage.getMatches();
      const targetMatch = matches.find(function (m) {
        return m.lostId === submittedLost.id && m.foundId === submittedFound.id;
      }) || matches[0];

      if (!targetMatch) {
        setBanner('Guided Demo finished.');
        return;
      }

      setBanner('Step 3/6: Matcher Agent found a ' + targetMatch.score + '% Strong Match! Inspecting breakdown...');
      switchTab('matches');
      refresh();
      await wait(1300, token);

      setBanner('Step 4/6: Verifier Agent asks 3 ownership questions & checks answers...');
      openMatchVerification(targetMatch.id);
      await wait(900, token);

      const q1El = document.getElementById('verify-ans-0');
      const q2El = document.getElementById('verify-ans-1');
      const q3El = document.getElementById('verify-ans-2');
      if (q1El) q1El.value = 'engraved initials IK on back';
      await wait(450, token);
      if (q2El) q2El.value = 'Titan gold watch with brown leather strap';
      await wait(450, token);
      if (q3El) q3El.value = 'Library today';
      await wait(550, token);

      LFD.Agents.VerifierAgent.verifyAttempt(targetMatch.id, [
        q1El ? q1El.value : 'engraved initials IK',
        q2El ? q2El.value : 'Titan watch',
        q3El ? q3El.value : 'Library'
      ]);
      refresh();
      await wait(1200, token);

      setBanner('Step 5/6: Notifier Agent unlocks contacts & sends claim code...');
      switchTab('notifications');
      refresh();
      await wait(1300, token);

      setBanner('Step 6/6: Recovery Agent completes handover — marking item Recovered!');
      LFD.Agents.RecoveryAgent.markRecovered(targetMatch.id);
      switchTab('dashboard');
      refresh();
      await wait(1200, token);

      setBanner('Guided Demo complete! Check the Agent Activity Log for the full autonomous trace.');
      global.setTimeout(function () {
        if (token === activeDemoToken) setBanner('');
      }, 4500);
    } catch (err) {
      if (err && err.message !== 'DEMO_CANCELLED') {
        setBanner('');
      }
    }
  }

  LFD.Demo = {
    generateCategorySvgDataUri: generateCategorySvgDataUri,
    loadDemoData: loadDemoData,
    runGuidedDemo: runGuidedDemo,
    cancelGuidedDemo: cancelGuidedDemo
  };
})(window);
