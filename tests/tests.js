/**
 * tests.js — Built-in zero-dependency test runner & 24 unit/integration assertions for Lost & Found Detective.
 */
(function (global) {
  'use strict';

  const LFD = global.LFD;
  const C = LFD.CONSTANTS;
  const Storage = LFD.Storage;
  const Matcher = LFD.Matcher;
  const ImageAgent = LFD.ImageAgent;
  const Agents = LFD.Agents;

  const registeredTests = [];

  /**
   * Registers a test case with the built-in runner.
   * @param {string} name - Descriptive test name.
   * @param {Function} fn - Synchronous or async assertion function.
   */
  function test(name, fn) {
    registeredTests.push({ name: name, fn: fn });
  }

  /**
   * Asserts a boolean condition is truthy.
   * @param {*} cond - Condition to verify.
   * @param {string} msg - Failure message.
   */
  function assertTrue(cond, msg) {
    if (!cond) throw new Error(msg || 'Expected condition to be true.');
  }

  /**
   * Asserts a boolean condition is falsy.
   * @param {*} cond - Condition to verify.
   * @param {string} msg - Failure message.
   */
  function assertFalse(cond, msg) {
    if (cond) throw new Error(msg || 'Expected condition to be false.');
  }

  /**
   * Asserts strict equality between actual and expected values.
   * @param {*} actual - Actual value.
   * @param {*} expected - Expected value.
   * @param {string} [msg] - Optional failure message.
   */
  function assertEqual(actual, expected, msg) {
    if (actual !== expected) {
      throw new Error((msg ? msg + ' — ' : '') + 'Expected ' + JSON.stringify(expected) + ', got ' + JSON.stringify(actual));
    }
  }

  /**
   * Creates a snapshot of all LFD localStorage keys so tests never erase user data.
   * @returns {Object} Key-value map.
   */
  function snapshotStorage() {
    const snap = {};
    Object.keys(C.STORAGE_KEYS).forEach(function (k) {
      const storageKey = C.STORAGE_KEYS[k];
      try {
        snap[storageKey] = global.localStorage.getItem(storageKey);
      } catch (err) {
        snap[storageKey] = null;
      }
    });
    return snap;
  }

  /**
   * Restores localStorage keys from a prior snapshot.
   * @param {Object} snap - Key-value map from snapshotStorage.
   */
  function restoreStorage(snap) {
    Object.keys(snap).forEach(function (storageKey) {
      try {
        if (snap[storageKey] === null) global.localStorage.removeItem(storageKey);
        else global.localStorage.setItem(storageKey, snap[storageKey]);
      } catch (err) {
        // Ignore storage restriction
      }
    });
  }

  // --- 24 Unit & Integration Tests ---

  test('1. Single global namespace window.LFD exposes all modules & weights sum to 100', function () {
    assertTrue(Boolean(LFD && LFD.CONSTANTS && LFD.Storage && LFD.ImageAgent && LFD.Matcher && LFD.Agents && LFD.Demo), 'Missing LFD module');
    const w = C.WEIGHTS;
    const sum = w.TEXT + w.CATEGORY + w.COLOR + w.LOCATION + w.TIME + w.BRAND + w.IMAGE;
    assertEqual(sum, 100, 'Scoring weights must sum to 100');
  });

  test('2. Matcher scoring: Strong Match (>= 70%)', function () {
    const lost = {
      type: 'lost', name: 'Black Samsung Galaxy S23', category: 'Phone', color: 'Black',
      brand: 'Samsung', description: 'Black phone in clear bumper case', location: 'Library',
      datetime: '2026-12-09T10:00'
    };
    const found = {
      type: 'found', name: 'Samsung Galaxy Smartphone', category: 'Phone', color: 'Black',
      brand: 'Samsung', description: 'Black Samsung mobile phone in clear bumper case', location: 'Main Block',
      datetime: '2026-12-09T11:00', hiddenDetails: ['cracked corner']
    };
    const res = Matcher.scorePair(lost, found);
    assertTrue(res.totalScore >= C.THRESHOLDS.STRONG_MATCH, 'Expected strong score >= 70, got ' + res.totalScore);
    assertEqual(res.tier, 'strong');
  });

  test('3. Matcher scoring: Near-Miss / Possible Match (45% - 69%)', function () {
    const lost = {
      type: 'lost', name: 'White Apple AirPods Case', category: 'Earphones', color: 'White',
      brand: 'Apple', description: 'White wireless earbuds charging case', location: 'Hostel',
      datetime: '2026-12-09T08:00'
    };
    const found = {
      type: 'found', name: 'White Wireless Earbuds', category: 'Earphones', color: 'White',
      brand: 'Boat', description: 'White earbuds case near reading hall', location: 'Library',
      datetime: '2026-12-09T12:00', hiddenDetails: ['blue sleeve']
    };
    const res = Matcher.scorePair(lost, found);
    assertTrue(res.totalScore >= 45 && res.totalScore < 70, 'Expected possible score 45-69, got ' + res.totalScore);
    assertEqual(res.tier, 'possible');
  });

  test('4. Matcher scoring: No Match (< 45%)', function () {
    const lost = {
      type: 'lost', name: 'Red Milton Thermos Bottle', category: 'Bottle', color: 'Red',
      brand: 'Milton', description: 'Red 1L water flask', location: 'Sports Ground',
      datetime: '2026-12-08T09:00'
    };
    const found = {
      type: 'found', name: 'Brown Leather Wallet', category: 'Wallet', color: 'Brown',
      brand: 'Woodland', description: 'Brown wallet near parking', location: 'Parking',
      datetime: '2026-12-09T12:00', hiddenDetails: ['metro card']
    };
    const res = Matcher.scorePair(lost, found);
    assertTrue(res.totalScore < C.THRESHOLDS.POSSIBLE_MATCH, 'Expected no match < 45, got ' + res.totalScore);
    assertEqual(res.tier, 'none');
  });

  test('5. Matcher scoring: Time order rule (found before lost gets 0/10; closer gets more)', function () {
    const lost = { type: 'lost', name: 'Keys', category: 'Keys', color: 'Silver', location: 'Canteen', datetime: '2026-12-09T12:00', description: 'Room keys' };
    const foundEarlier = { type: 'found', name: 'Keys', category: 'Keys', color: 'Silver', location: 'Canteen', datetime: '2026-12-09T10:00', description: 'Room keys' };
    const foundSoon = { type: 'found', name: 'Keys', category: 'Keys', color: 'Silver', location: 'Canteen', datetime: '2026-12-09T13:00', description: 'Room keys' };
    const foundLater = { type: 'found', name: 'Keys', category: 'Keys', color: 'Silver', location: 'Canteen', datetime: '2026-12-11T13:00', description: 'Room keys' };

    assertEqual(Matcher.scorePair(lost, foundEarlier).breakdown.time.score, 0, 'Found before lost must score 0/10');
    assertTrue(
      Matcher.scorePair(lost, foundSoon).breakdown.time.score > Matcher.scorePair(lost, foundLater).breakdown.time.score,
      'Closer recovery time must score higher'
    );
  });

  test('6. Matcher scoring: Synonym expansion & fuzzy text matching', function () {
    const lost = { type: 'lost', name: 'Blue Backpack', category: 'Bag', color: 'Blue', location: 'Canteen', datetime: '2026-12-09T10:00', description: 'Rucksack with insulated flask' };
    const found = { type: 'found', name: 'Blue Satchel', category: 'Bag', color: 'Blue', location: 'Canteen', datetime: '2026-12-09T11:00', description: 'Bag with thermos bottle' };
    const res = Matcher.scorePair(lost, found);
    assertTrue(res.breakdown.text.score >= 18, 'Synonyms backpack/satchel and flask/thermos should yield strong text score, got ' + res.breakdown.text.score);
  });

  test('7. Matcher scoring: Campus location adjacency scores 10/15 vs 0/15 for distant zones', function () {
    const lost = { type: 'lost', name: 'Umbrella', category: 'Umbrella', color: 'Black', location: 'Library', datetime: '2026-12-09T10:00', description: 'Black umbrella' };
    const foundAdjacent = { type: 'found', name: 'Umbrella', category: 'Umbrella', color: 'Black', location: 'Main Block', datetime: '2026-12-09T11:00', description: 'Black umbrella' };
    const foundFar = { type: 'found', name: 'Umbrella', category: 'Umbrella', color: 'Black', location: 'Bus Stop', datetime: '2026-12-09T11:00', description: 'Black umbrella' };

    assertEqual(Matcher.scorePair(lost, foundAdjacent).breakdown.location.score, 10);
    assertEqual(Matcher.scorePair(lost, foundFar).breakdown.location.score, 0);
  });

  test('8. Matcher efficiency: compares only against unrecovered opposite-type reports', function () {
    const lostA = { id: 'l1', type: 'lost', status: 'reported', name: 'Black Dell Laptop', category: 'Laptop', color: 'Black', location: 'Library', datetime: '2026-12-09T10:00', description: 'Dell XPS laptop' };
    const lostB = { id: 'l2', type: 'lost', status: 'reported', name: 'Black Dell Laptop', category: 'Laptop', color: 'Black', location: 'Library', datetime: '2026-12-09T10:00', description: 'Dell XPS laptop' };
    const foundRecovered = { id: 'f1', type: 'found', status: 'recovered', name: 'Black Dell Laptop', category: 'Laptop', color: 'Black', location: 'Library', datetime: '2026-12-09T11:00', description: 'Dell XPS laptop' };
    const foundActive = { id: 'f2', type: 'found', status: 'reported', name: 'Black Dell Laptop', category: 'Laptop', color: 'Black', location: 'Library', datetime: '2026-12-09T11:00', description: 'Dell XPS laptop' };

    const results = Matcher.findMatchesForItem(lostA, [lostA, lostB, foundRecovered, foundActive]);
    assertEqual(results.length, 1, 'Should match only the active opposite-type report');
    assertEqual(results[0].foundItem.id, 'f2');
  });

  test('9. Fuzzy answer comparison: accepts exact & typo-tolerant matches', function () {
    const pool = ['cracked bottom corner', 'astronaut lockscreen'];
    assertTrue(Agents.VerifierAgent.scoreQuestionAnswer('cracked bottom corner', pool), 'Exact phrase should pass');
    assertTrue(Agents.VerifierAgent.scoreQuestionAnswer('astronut lokscreen', pool), 'Minor typos should pass fuzzy threshold');
  });

  test('10. Fuzzy answer comparison: rejects completely unrelated answers', function () {
    const pool = ['engraved initials IK on back', 'scuffed clasp'];
    assertFalse(Agents.VerifierAgent.scoreQuestionAnswer('purple dinosaur backpack', pool), 'Unrelated answer must fail');
    assertFalse(Agents.VerifierAgent.scoreQuestionAnswer('', pool), 'Blank answer must fail');
  });

  test('11. Verifier rule: passes when at least 2 of 3 answers match', function () {
    Storage.resetAllData();
    const lost = Agents.CoordinatorAgent.submitReport({
      type: 'lost', name: 'Black Phone', category: 'Phone', color: 'Black', brand: 'Samsung',
      location: 'Library', datetime: '2026-12-09T09:00', contactName: 'Aarav', contactInfo: '9876543210',
      description: 'Black phone'
    }, { silent: true });
    const found = Agents.CoordinatorAgent.submitReport({
      type: 'found', name: 'Black Samsung Phone', category: 'Phone', color: 'Black', brand: 'Samsung',
      location: 'Library', datetime: '2026-12-09T10:00', contactName: 'Priya', contactInfo: '9123456789',
      description: 'Black Samsung phone', hiddenDetails: ['cat sticker', 'cracked screen']
    }, { silent: true });

    const match = Storage.getMatches().find(function (m) { return m.lostId === lost.id && m.foundId === found.id; });
    assertTrue(Boolean(match), 'Match should exist');
    const res = Agents.VerifierAgent.verifyAttempt(match.id, ['cat sticker', 'completely wrong xyz', 'Library']);
    assertTrue(res.passed, '2 of 3 correct should pass');
    assertEqual(res.score, 2);
  });

  test('12. Verifier rule: fails at 1 of 3 and increments wrongAttempts', function () {
    Storage.resetAllData();
    const lost = Agents.CoordinatorAgent.submitReport({
      type: 'lost', name: 'Silver Calculator', category: 'Calculator', color: 'Silver', brand: 'Casio',
      location: 'Main Block', datetime: '2026-12-09T09:00', contactName: 'Rohan', contactInfo: '9765432109',
      description: 'Casio calculator'
    }, { silent: true });
    const found = Agents.CoordinatorAgent.submitReport({
      type: 'found', name: 'Casio Calculator', category: 'Calculator', color: 'Silver', brand: 'Casio',
      location: 'Main Block', datetime: '2026-12-09T10:00', contactName: 'Divya', contactInfo: '9012345678',
      description: 'Casio calculator', hiddenDetails: ['initials RK', 'yellow sticky note']
    }, { silent: true });

    const match = Storage.getMatches()[0];
    const res = Agents.VerifierAgent.verifyAttempt(match.id, ['wrong1', 'wrong2', 'Main Block']);
    assertFalse(res.passed, '1 of 3 must fail');
    assertEqual(res.wrongAttempts, 1);
    assertFalse(res.locked, 'Should not lock on 1st wrong attempt');
  });

  test('13. Verifier rule: 3 wrong attempts lock the claim permanently', function () {
    Storage.resetAllData();
    Agents.CoordinatorAgent.submitReport({
      type: 'lost', name: 'Blue Bottle', category: 'Bottle', color: 'Blue', brand: 'Milton',
      location: 'Canteen', datetime: '2026-12-09T09:00', contactName: 'Ana', contactInfo: '9800001111',
      description: 'Blue Milton bottle'
    }, { silent: true });
    Agents.CoordinatorAgent.submitReport({
      type: 'found', name: 'Blue Milton Flask', category: 'Bottle', color: 'Blue', brand: 'Milton',
      location: 'Canteen', datetime: '2026-12-09T10:00', contactName: 'Kabir', contactInfo: '9800002222',
      description: 'Blue Milton bottle', hiddenDetails: ['dented cap', 'science sticker']
    }, { silent: true });

    const match = Storage.getMatches()[0];
    Agents.VerifierAgent.verifyAttempt(match.id, ['nope', 'nope', 'Mars']);
    Agents.VerifierAgent.verifyAttempt(match.id, ['nope', 'nope', 'Mars']);
    const third = Agents.VerifierAgent.verifyAttempt(match.id, ['nope', 'nope', 'Mars']);
    assertTrue(third.locked, '3rd wrong attempt must lock claim');
    assertEqual(third.wrongAttempts, 3);

    const lockedTry = Agents.VerifierAgent.verifyAttempt(match.id, ['dented cap', 'Milton', 'Canteen']);
    assertTrue(Boolean(lockedTry.error), 'Locked claim must reject further attempts');
  });

  test('14. Contact masking: masks phone numbers (e.g. 98••••••10)', function () {
    assertEqual(Storage.maskContact('9876543210', 'Aarav Mehta'), '98••••••10');
  });

  test('15. Contact masking: masks campus email addresses', function () {
    assertEqual(Storage.maskContact('aarav@campus.edu', 'Aarav Mehta'), 'a•••••@campus.edu');
  });

  test('16. Contact masking: falls back to masked name when phone/email omitted', function () {
    assertEqual(Storage.maskContact('', 'Aarav Mehta'), 'A•••• M••••');
  });

  test('17. Input sanitization: escapeHTML neutralizes XSS payloads', function () {
    const payload = '<img src=x onerror="alert(1)"> & <script>evil()</script>';
    const escaped = Storage.escapeHTML(payload);
    assertFalse(escaped.indexOf('<') !== -1 || escaped.indexOf('>') !== -1, 'Angle brackets must be escaped');
    assertTrue(escaped.indexOf('&lt;script&gt;') !== -1, 'Script tag must be escaped');
    assertTrue(escaped.indexOf('&quot;') !== -1, 'Quotes must be escaped');
  });

  test('18. Image source check: allows safe data URIs and rejects javascript: URLs', function () {
    assertTrue(Storage.isSafeDataImageUrl('data:image/jpeg;base64,/9j/4AAQ'), 'JPEG data URI allowed');
    assertTrue(Storage.isSafeDataImageUrl('data:image/svg+xml;charset=utf-8,%3Csvg%3E'), 'SVG data URI allowed');
    assertFalse(Storage.isSafeDataImageUrl('javascript:alert(1)'), 'javascript: URI must be rejected');
    assertFalse(Storage.isSafeDataImageUrl('data:text/html,<script>alert(1)</script>'), 'HTML data URI must be rejected');
  });

  test('19. Upload validation: allows JPEG/PNG/WEBP <= 5 MB, rejects invalid type or > 5 MB', function () {
    assertTrue(ImageAgent.validateImageFile({ type: 'image/jpeg', size: 1024 * 500 }).valid, 'Valid JPEG should pass');
    assertTrue(ImageAgent.validateImageFile({ type: 'image/png', size: 1024 * 500 }).valid, 'Valid PNG should pass');
    assertTrue(ImageAgent.validateImageFile({ type: 'image/webp', size: 1024 * 500 }).valid, 'Valid WebP should pass');
    assertFalse(ImageAgent.validateImageFile({ type: 'image/svg+xml', size: 1024 }).valid, 'SVG upload must be rejected');
    assertFalse(ImageAgent.validateImageFile({ type: 'application/pdf', size: 1024 }).valid, 'PDF upload must be rejected');
    assertFalse(ImageAgent.validateImageFile({ type: 'image/jpeg', size: 6 * 1024 * 1024 }).valid, '> 5 MB upload must be rejected');
  });

  test('20. Form field validation: trims inputs and enforces max length limits', function () {
    const ok = Storage.validateReportInput({
      type: 'lost', name: '  Blue Wallet  ', category: 'Wallet', color: ' Blue ',
      brand: 'Fossil', location: 'Library', datetime: '2026-12-09T10:00',
      contactName: '  Riya  ', contactInfo: '9876543210', description: '  Leather wallet  '
    });
    assertTrue(ok.valid, 'Trimmed valid input should pass');
    assertEqual(ok.cleaned.name, 'Blue Wallet');

    const tooLong = Storage.validateReportInput({
      type: 'found', name: 'X'.repeat(90), category: 'Wallet', color: 'Black',
      location: 'Library', datetime: '2026-12-09T10:00', contactName: 'Riya',
      description: 'Wallet', hiddenRaw: ''
    });
    assertFalse(tooLong.valid, 'Overlong name & missing hiddenDetails should fail');
    assertTrue(Boolean(tooLong.errors.name) && Boolean(tooLong.errors.hiddenDetails), 'Expected errors on name and hiddenDetails');
  });

  test('21. Duplicate detection: catches identical name + location + time within same type', function () {
    Storage.resetAllData();
    Storage.addItem({
      id: 'dup1', type: 'lost', name: 'Black Keys', category: 'Keys', color: 'Black',
      location: 'Parking', datetime: '2026-12-09T09:30', contactName: 'Sam', description: 'Bike key'
    });
    assertTrue(Storage.isDuplicateReport('lost', '  black keys ', 'Parking', '2026-12-09T09:30'), 'Exact duplicate must be detected');
    assertFalse(Storage.isDuplicateReport('lost', 'Black Keys', 'Parking', '2026-12-09T11:30'), 'Different time is not a duplicate');
    assertFalse(Storage.isDuplicateReport('found', 'Black Keys', 'Parking', '2026-12-09T09:30'), 'Opposite type is not a duplicate');
  });

  test('22. Status transitions: advances Reported -> Matched -> Verified -> Notified -> Ready for pickup -> Recovered without regression', function () {
    Storage.resetAllData();
    const item = Agents.CoordinatorAgent.submitReport({
      type: 'lost', name: 'Campus ID Card', category: 'ID card', color: 'Blue',
      location: 'Main Block', datetime: '2026-12-09T09:00', contactName: 'Tara', description: 'Student ID'
    }, { silent: true });

    assertEqual(item.status, 'reported');
    Agents.advanceItemStatus(item.id, 'matched');
    Agents.advanceItemStatus(item.id, 'verified');
    Agents.advanceItemStatus(item.id, 'notified');
    Agents.advanceItemStatus(item.id, 'ready_for_pickup');
    Agents.advanceItemStatus(item.id, 'recovered');
    Agents.advanceItemStatus(item.id, 'matched'); // Must not regress backwards

    const finalItem = Storage.getItems().find(function (i) { return i.id === item.id; });
    assertEqual(finalItem.status, 'recovered');
    assertTrue(Boolean(finalItem.statusHistory.verified && finalItem.statusHistory.recovered), 'Timeline timestamps should be recorded');
  });

  test('23. Notifier & Recovery Agents: masked alerts pre-verify, unlocked contacts + LFD-XXXX + Desk + Recovered post-verify', function () {
    Storage.resetAllData();
    Agents.CoordinatorAgent.submitReport({
      type: 'lost', name: 'Blue Notebook', category: 'Books', color: 'Blue', brand: 'Classmate',
      location: 'Library', datetime: '2026-12-09T08:00', contactName: 'Kiran', contactInfo: '9876500001',
      description: 'Blue spiral notebook'
    }, { silent: true });
    Agents.CoordinatorAgent.submitReport({
      type: 'found', name: 'Classmate Spiral Notebook', category: 'Books', color: 'Blue', brand: 'Classmate',
      location: 'Library', datetime: '2026-12-09T09:00', contactName: 'Meera', contactInfo: '9876500002',
      description: 'Blue spiral notebook found on desk', hiddenDetails: ['calculus notes', 'red pen clipped']
    }, { silent: true });

    const preNotifs = Storage.getNotifications();
    assertEqual(preNotifs.length, 2, 'Two masked notifications (owner + finder) should be created');
    assertTrue(preNotifs.every(function (n) { return !n.verified && n.maskedContact.indexOf('••••') !== -1; }), 'Contacts must be masked pre-verification');

    const match = Storage.getMatches()[0];
    const vRes = Agents.VerifierAgent.verifyAttempt(match.id, ['calculus notes', 'Classmate', 'Library']);
    assertTrue(vRes.passed, 'Verification should pass');

    const updatedMatch = Storage.getMatches()[0];
    assertTrue(/^LFD-\d{4}$/.test(updatedMatch.claimCode), 'Expected LFD-XXXX claim code');
    assertEqual(updatedMatch.handoverPoint, 'Library Help Desk');

    const postNotifs = Storage.getNotifications();
    assertTrue(postNotifs.some(function (n) { return n.kind === 'verified_handover' && n.verified && n.unmaskedContact; }), 'Unmasked contact alert expected after verification');

    Agents.RecoveryAgent.markRecovered(match.id);
    assertEqual(Storage.getMatches()[0].verificationStatus, 'recovered');
  });

  test('24. Log capping: persisted Agent Activity Log never exceeds 200 entries', function () {
    Storage.resetAllData();
    for (let i = 0; i < 235; i++) {
      Storage.appendLog({
        id: 'log_' + i,
        timestamp: new Date().toISOString(),
        agent: 'Coordinator',
        message: 'Entry #' + i
      });
    }
    const logs = Storage.getLogs();
    assertEqual(logs.length, 200, 'Logs must be capped at 200 entries');
    assertEqual(logs[0].message, 'Entry #35', 'Oldest entries should be trimmed FIFO');
  });

  test('25. Image Agent: ignores light background, detects Gold watch color, and returns confidence', async function () {
    const goldWatchSvg = LFD.Demo.generateCategorySvgDataUri('Watch', 'Gold');
    const info = await ImageAgent.extractColorAndHistogram(goldWatchSvg);
    assertEqual(info.color, 'Gold', 'Expected Gold watch color, got ' + info.color);
    assertTrue(typeof info.confidence === 'number' && info.confidence > 50 && info.confidence <= 100, 'Expected confidence 51-100, got ' + info.confidence);
  });

  /**
   * Executes all registered tests while preserving prior localStorage state, then renders results.
   */
  async function runAllTests() {
    const snap = snapshotStorage();
    const listEl = document.getElementById('test-results');
    const summaryEl = document.getElementById('test-summary-text');
    listEl.innerHTML = '';

    let passedCount = 0;
    const total = registeredTests.length;

    for (let i = 0; i < total; i++) {
      const tc = registeredTests[i];
      const row = document.createElement('div');
      row.className = 'test-case';

      const info = document.createElement('div');
      const title = document.createElement('strong');
      title.textContent = tc.name;
      info.appendChild(title);

      const badge = document.createElement('span');
      badge.className = 'test-status';

      try {
        await tc.fn();
        passedCount += 1;
        row.classList.add('test-pass');
        badge.textContent = 'PASS';
      } catch (err) {
        row.classList.add('test-fail');
        badge.textContent = 'FAIL';
        const errDiv = document.createElement('div');
        errDiv.className = 'test-error-msg';
        errDiv.textContent = err && err.message ? err.message : String(err);
        info.appendChild(errDiv);
      }

      row.appendChild(info);
      row.appendChild(badge);
      listEl.appendChild(row);
    }

    restoreStorage(snap);
    summaryEl.textContent =
      passedCount + ' / ' + total + ' tests passed' + (passedCount === total ? ' — All checks green!' : ' — Some tests failed.');
  }

  document.addEventListener('DOMContentLoaded', function () {
    const btn = document.getElementById('btn-rerun-tests');
    if (btn) btn.addEventListener('click', runAllTests);
    runAllTests();
  });
})(window);
