/**
 * matcher.js — Multi-dimensional campus Lost & Found matching engine under window.LFD.Matcher.
 * Compares only a newly submitted report against opposite-type active reports.
 */
(function (global) {
  'use strict';

  const LFD = global.LFD || (global.LFD = {});
  const C = LFD.CONSTANTS;
  const W = C.WEIGHTS;
  const T = C.THRESHOLDS;
  const CAMPUS_LOCATIONS = C.CAMPUS_LOCATIONS;
  const LOCATION_ADJACENCY = C.LOCATION_ADJACENCY;

  const SYNONYM_GROUPS = [
    ['phone', 'mobile', 'cellphone', 'smartphone', 'handset', 'galaxy', 'iphone'],
    ['earphones', 'earbuds', 'airpods', 'buds', 'headphones', 'headset', 'neckband', 'tws'],
    ['bottle', 'flask', 'thermos', 'sipper', 'tumbler', 'waterbottle'],
    ['bag', 'backpack', 'rucksack', 'satchel', 'tote', 'sack', 'pouch'],
    ['books', 'book', 'notebook', 'textbook', 'register', 'notes', 'binder', 'diary'],
    ['id', 'idcard', 'badge', 'smartcard', 'lanyard', 'studentcard'],
    ['wallet', 'purse', 'cardholder', 'billfold', 'clutch'],
    ['keys', 'key', 'keychain', 'keyring', 'fob'],
    ['watch', 'wristwatch', 'smartwatch', 'timepiece'],
    ['calculator', 'calc', 'scientific'],
    ['laptop', 'macbook', 'ultrabook', 'chromebook', 'thinkpad'],
    ['umbrella', 'parasol', 'brolly'],
    ['cracked', 'broken', 'chipped', 'damaged', 'scratch', 'scratched'],
    ['sticker', 'decal', 'label', 'patch'],
    ['case', 'cover', 'bumper', 'sleeve', 'pouch'],
    ['steel', 'metal', 'metallic', 'insulated', 'stainless'],
    ['clear', 'transparent'],
    ['navy', 'blue', 'azure', 'cobalt'],
    ['grey', 'gray', 'silver', 'metallic'],
    ['black', 'dark', 'matte']
  ];

  const SYNONYM_MAP = {};
  (function buildSynonymMap() {
    for (let i = 0; i < SYNONYM_GROUPS.length; i++) {
      const group = SYNONYM_GROUPS[i];
      const canonical = group[0];
      for (let j = 0; j < group.length; j++) {
        SYNONYM_MAP[group[j]] = canonical;
      }
    }
  })();

  const STOPWORDS = {
    the: true, a: true, an: true, and: true, or: true, of: true, in: true, on: true,
    at: true, to: true, for: true, with: true, near: true, from: true, by: true,
    is: true, was: true, it: true, my: true, this: true, that: true, left: true,
    lost: true, found: true, item: true, color: true, very: true, small: true
  };

  const RELATED_CATEGORIES = [
    ['Wallet', 'ID card'],
    ['Phone', 'Earphones'],
    ['Books', 'Calculator'],
    ['Laptop', 'Bag'],
    ['Keys', 'Wallet']
  ];

  const CLOSE_COLOR_FAMILIES = [
    ['blue', 'navy'],
    ['grey', 'silver'],
    ['black', 'grey'],
    ['yellow', 'gold'],
    ['brown', 'beige'],
    ['red', 'orange'],
    ['red', 'pink'],
    ['white', 'beige'],
    ['white', 'silver']
  ];

  /**
   * Computes Levenshtein edit distance between two strings.
   * @param {string} a - First string.
   * @param {string} b - Second string.
   * @returns {number} Edit distance.
   */
  function levenshtein(a, b) {
    if (a === b) return 0;
    if (!a.length) return b.length;
    if (!b.length) return a.length;
    const prev = [];
    const curr = [];
    for (let j = 0; j <= b.length; j++) prev[j] = j;
    for (let i = 1; i <= a.length; i++) {
      curr[0] = i;
      for (let j = 1; j <= b.length; j++) {
        const cost = a[i - 1] === b[j - 1] ? 0 : 1;
        curr[j] = Math.min(prev[j] + 1, curr[j - 1] + 1, prev[j - 1] + cost);
      }
      for (let j = 0; j <= b.length; j++) prev[j] = curr[j];
    }
    return prev[b.length];
  }

  /**
   * Scores similarity between two normalized tokens using exact, substring, or Levenshtein matching.
   * @param {string} t1 - First token.
   * @param {string} t2 - Second token.
   * @returns {number} Similarity in [0, 1].
   */
  function fuzzyTokenMatch(t1, t2) {
    if (t1 === t2) return 1;
    if (t1.length >= 4 && t2.length >= 4) {
      if (t1.indexOf(t2) !== -1 || t2.indexOf(t1) !== -1) return 0.85;
      const dist = levenshtein(t1, t2);
      const maxLen = Math.max(t1.length, t2.length);
      const sim = 1 - dist / maxLen;
      if (sim >= T.FUZZY_TEXT_MIN) return sim;
    }
    return 0;
  }

  /**
   * Tokenizes free text into unique canonical tokens with synonym expansion.
   * @param {string} text - Raw input text.
   * @returns {string[]} Unique normalized tokens.
   */
  function tokenize(text) {
    const clean = (text || '')
      .toLowerCase()
      .replace(/id\s+card/g, 'idcard')
      .replace(/[^a-z0-9\s-]/g, ' ')
      .replace(/-/g, '');
    const rawTokens = clean.split(/\s+/);
    const result = [];
    const seen = {};
    for (let i = 0; i < rawTokens.length; i++) {
      let tok = rawTokens[i].trim();
      if (!tok || tok.length < 2 || STOPWORDS[tok]) continue;
      if (SYNONYM_MAP[tok]) tok = SYNONYM_MAP[tok];
      if (!seen[tok]) {
        seen[tok] = true;
        result.push(tok);
      }
    }
    return result;
  }

  /**
   * Computes text similarity score (max WEIGHTS.TEXT = 25) without leaking hiddenDetails.
   * @param {Object} lostItem - Lost item report.
   * @param {Object} foundItem - Found item report.
   * @returns {{ score: number, max: number, reason: string }} Dimension result.
   */
  function scoreText(lostItem, foundItem) {
    const lostText = [lostItem.name, lostItem.description, lostItem.brand].filter(Boolean).join(' ');
    const foundPublicText = [foundItem.name, foundItem.description, foundItem.brand].filter(Boolean).join(' ');
    const foundHiddenText = Array.isArray(foundItem.hiddenDetails) ? foundItem.hiddenDetails.join(' ') : '';

    const lostTokens = tokenize(lostText);
    const foundTokens = tokenize(foundPublicText);
    const hiddenTokens = tokenize(foundHiddenText);

    if (!lostTokens.length || !foundTokens.length) {
      return { score: 0, max: W.TEXT, reason: 'Insufficient text description on one or both items.' };
    }

    let matchedWeight = 0;
    const matchedPublicWords = [];

    for (let i = 0; i < lostTokens.length; i++) {
      let bestSim = 0;
      let matchedTok = '';
      for (let j = 0; j < foundTokens.length; j++) {
        const sim = fuzzyTokenMatch(lostTokens[i], foundTokens[j]);
        if (sim > bestSim) {
          bestSim = sim;
          matchedTok = lostTokens[i];
        }
      }
      if (bestSim >= T.FUZZY_TEXT_MIN) {
        matchedWeight += bestSim;
        matchedPublicWords.push(matchedTok);
      } else if (hiddenTokens.length) {
        for (let k = 0; k < hiddenTokens.length; k++) {
          if (fuzzyTokenMatch(lostTokens[i], hiddenTokens[k]) >= 0.8) {
            matchedWeight += 0.9;
            break;
          }
        }
      }
    }

    const unionSize = new Set(lostTokens.concat(foundTokens)).size || 1;
    const overlapRatio = matchedWeight / Math.min(lostTokens.length, foundTokens.length);
    const jaccard = matchedWeight / unionSize;
    const blended = 0.65 * Math.min(1, overlapRatio) + 0.35 * Math.min(1, jaccard * 1.6);
    const score = Math.min(W.TEXT, Math.round(blended * W.TEXT));

    const reason =
      matchedPublicWords.length > 0
        ? 'Text & synonym overlap (' + score + '/' + W.TEXT + '): shared terms "' + matchedPublicWords.slice(0, 4).join('", "') + '".'
        : 'Low text keyword overlap (' + score + '/' + W.TEXT + ') between titles and descriptions.';

    return { score: score, max: W.TEXT, reason: reason };
  }

  /**
   * Computes category match score (max WEIGHTS.CATEGORY = 20).
   * @param {Object} lostItem - Lost item report.
   * @param {Object} foundItem - Found item report.
   * @returns {{ score: number, max: number, reason: string }} Dimension result.
   */
  function scoreCategory(lostItem, foundItem) {
    const c1 = (lostItem.category || '').trim().toLowerCase();
    const c2 = (foundItem.category || '').trim().toLowerCase();
    if (!c1 || !c2) {
      return { score: 0, max: W.CATEGORY, reason: 'Category missing on one of the reports (0/' + W.CATEGORY + ').' };
    }
    if (c1 === c2) {
      return { score: W.CATEGORY, max: W.CATEGORY, reason: 'Exact category match: both are ' + lostItem.category + ' (' + W.CATEGORY + '/' + W.CATEGORY + ').' };
    }
    for (let i = 0; i < RELATED_CATEGORIES.length; i++) {
      const pair = RELATED_CATEGORIES[i].map(function (x) { return x.toLowerCase(); });
      if ((pair[0] === c1 && pair[1] === c2) || (pair[1] === c1 && pair[0] === c2)) {
        return {
          score: 6,
          max: W.CATEGORY,
          reason: 'Related categories (' + lostItem.category + ' & ' + foundItem.category + ') (6/' + W.CATEGORY + ').'
        };
      }
    }
    return {
      score: 0,
      max: W.CATEGORY,
      reason: 'Different categories: ' + lostItem.category + ' vs ' + foundItem.category + ' (0/' + W.CATEGORY + ').'
    };
  }

  /**
   * Computes color match score (max WEIGHTS.COLOR = 15).
   * @param {Object} lostItem - Lost item report.
   * @param {Object} foundItem - Found item report.
   * @returns {{ score: number, max: number, reason: string }} Dimension result.
   */
  function scoreColor(lostItem, foundItem) {
    const col1 = (lostItem.color || '').trim().toLowerCase();
    const col2 = (foundItem.color || '').trim().toLowerCase();
    if (!col1 || !col2) {
      return { score: 3, max: W.COLOR, reason: 'Color not specified on one report (3/' + W.COLOR + ').' };
    }
    if (col1 === col2) {
      return { score: W.COLOR, max: W.COLOR, reason: 'Exact color match: ' + lostItem.color + ' (' + W.COLOR + '/' + W.COLOR + ').' };
    }
    for (let i = 0; i < CLOSE_COLOR_FAMILIES.length; i++) {
      const fam = CLOSE_COLOR_FAMILIES[i];
      if ((fam[0] === col1 && fam[1] === col2) || (fam[1] === col1 && fam[0] === col2)) {
        return {
          score: 10,
          max: W.COLOR,
          reason: 'Similar color family: ' + lostItem.color + ' and ' + foundItem.color + ' (10/' + W.COLOR + ').'
        };
      }
    }
    return {
      score: 0,
      max: W.COLOR,
      reason: 'Color mismatch: ' + lostItem.color + ' vs ' + foundItem.color + ' (0/' + W.COLOR + ').'
    };
  }

  /**
   * Checks whether two campus zones are directly adjacent.
   * @param {string} locA - First campus zone.
   * @param {string} locB - Second campus zone.
   * @returns {boolean} True if adjacent.
   */
  function areAdjacent(locA, locB) {
    const neighbors = LOCATION_ADJACENCY[locA] || [];
    return neighbors.indexOf(locB) !== -1;
  }

  /**
   * Checks whether two campus zones are separated by two hops in the campus graph.
   * @param {string} locA - First campus zone.
   * @param {string} locB - Second campus zone.
   * @returns {boolean} True if 2 hops apart.
   */
  function areTwoHops(locA, locB) {
    const neighbors = LOCATION_ADJACENCY[locA] || [];
    for (let i = 0; i < neighbors.length; i++) {
      if (areAdjacent(neighbors[i], locB)) return true;
    }
    return false;
  }

  /**
   * Computes location proximity score using campus adjacency (max WEIGHTS.LOCATION = 15).
   * @param {Object} lostItem - Lost item report.
   * @param {Object} foundItem - Found item report.
   * @returns {{ score: number, max: number, reason: string }} Dimension result.
   */
  function scoreLocation(lostItem, foundItem) {
    const l1 = (lostItem.location || '').trim();
    const l2 = (foundItem.location || '').trim();
    if (!l1 || !l2) {
      return { score: 0, max: W.LOCATION, reason: 'Location missing on one report (0/' + W.LOCATION + ').' };
    }
    if (l1 === l2) {
      return { score: W.LOCATION, max: W.LOCATION, reason: 'Exact location match: both at ' + l1 + ' (' + W.LOCATION + '/' + W.LOCATION + ').' };
    }
    if (areAdjacent(l1, l2)) {
      return {
        score: 10,
        max: W.LOCATION,
        reason: 'Adjacent campus zones: ' + l1 + ' is right next to ' + l2 + ' (10/' + W.LOCATION + ').'
      };
    }
    if (areTwoHops(l1, l2)) {
      return {
        score: 4,
        max: W.LOCATION,
        reason: 'Nearby campus area (2 zones apart): ' + l1 + ' and ' + l2 + ' (4/' + W.LOCATION + ').'
      };
    }
    return {
      score: 0,
      max: W.LOCATION,
      reason: 'Distant campus locations: ' + l1 + ' vs ' + l2 + ' (0/' + W.LOCATION + ').'
    };
  }

  /**
   * Computes temporal plausibility and proximity score (max WEIGHTS.TIME = 10).
   * Found timestamp must follow lost timestamp (with 15-min grace); closer is better.
   * @param {Object} lostItem - Lost item report.
   * @param {Object} foundItem - Found item report.
   * @returns {{ score: number, max: number, reason: string }} Dimension result.
   */
  function scoreTime(lostItem, foundItem) {
    const tLost = new Date(lostItem.datetime).getTime();
    const tFound = new Date(foundItem.datetime).getTime();
    if (isNaN(tLost) || isNaN(tFound)) {
      return { score: 2, max: W.TIME, reason: 'Timestamp missing on one report (2/' + W.TIME + ').' };
    }
    const diffMs = tFound - tLost;
    const diffHours = diffMs / (1000 * 60 * 60);

    if (diffMs < -T.TIME_GRACE_MINUTES * 60 * 1000) {
      return {
        score: 0,
        max: W.TIME,
        reason: 'Found timestamp is earlier than lost timestamp (0/' + W.TIME + ').'
      };
    }
    if (diffHours <= 2) {
      return { score: W.TIME, max: W.TIME, reason: 'Found shortly after loss (within 2 hours) (' + W.TIME + '/' + W.TIME + ').' };
    }
    if (diffHours <= 6) {
      return { score: 8, max: W.TIME, reason: 'Found within 6 hours of loss (8/' + W.TIME + ').' };
    }
    if (diffHours <= 24) {
      return { score: 6, max: W.TIME, reason: 'Found within 24 hours of loss (6/' + W.TIME + ').' };
    }
    if (diffHours <= 72) {
      return { score: 4, max: W.TIME, reason: 'Found within 3 days of loss (4/' + W.TIME + ').' };
    }
    if (diffHours <= 168) {
      return { score: 2, max: W.TIME, reason: 'Found within 7 days of loss (2/' + W.TIME + ').' };
    }
    return { score: 1, max: W.TIME, reason: 'Found more than a week after loss (1/' + W.TIME + ').' };
  }

  /**
   * Computes brand match score (max WEIGHTS.BRAND = 10).
   * @param {Object} lostItem - Lost item report.
   * @param {Object} foundItem - Found item report.
   * @returns {{ score: number, max: number, reason: string }} Dimension result.
   */
  function scoreBrand(lostItem, foundItem) {
    const b1 = (lostItem.brand || '').trim().toLowerCase();
    const b2 = (foundItem.brand || '').trim().toLowerCase();
    const unknown1 = !b1 || b1 === 'unknown' || b1 === 'generic' || b1 === 'none';
    const unknown2 = !b2 || b2 === 'unknown' || b2 === 'generic' || b2 === 'none';

    if (unknown1 && unknown2) {
      return { score: 4, max: W.BRAND, reason: 'Brand unspecified on both reports (4/' + W.BRAND + ').' };
    }
    if (unknown1 || unknown2) {
      return { score: 3, max: W.BRAND, reason: 'Brand only known on one report (3/' + W.BRAND + ').' };
    }
    if (b1 === b2 || fuzzyTokenMatch(b1, b2) >= 0.8) {
      return { score: W.BRAND, max: W.BRAND, reason: 'Brand match: ' + lostItem.brand + ' (' + W.BRAND + '/' + W.BRAND + ').' };
    }
    return {
      score: 0,
      max: W.BRAND,
      reason: 'Different brands: ' + lostItem.brand + ' vs ' + foundItem.brand + ' (0/' + W.BRAND + ').'
    };
  }

  /**
   * Computes cosine similarity between two numeric histogram vectors.
   * @param {number[]} h1 - First histogram.
   * @param {number[]} h2 - Second histogram.
   * @returns {number|null} Cosine similarity in [0, 1] or null if unavailable.
   */
  function cosineSimilarity(h1, h2) {
    if (!Array.isArray(h1) || !Array.isArray(h2) || h1.length !== h2.length) return null;
    let dot = 0;
    let mag1 = 0;
    let mag2 = 0;
    for (let i = 0; i < h1.length; i++) {
      dot += h1[i] * h2[i];
      mag1 += h1[i] * h1[i];
      mag2 += h2[i] * h2[i];
    }
    if (mag1 === 0 || mag2 === 0) return 0;
    return dot / (Math.sqrt(mag1) * Math.sqrt(mag2));
  }

  /**
   * Computes image color-histogram similarity score (max WEIGHTS.IMAGE = 5).
   * @param {Object} lostItem - Lost item report.
   * @param {Object} foundItem - Found item report.
   * @returns {{ score: number, max: number, reason: string }} Dimension result.
   */
  function scoreImage(lostItem, foundItem) {
    const sim = cosineSimilarity(lostItem.histogram, foundItem.histogram);
    if (sim === null) {
      return { score: 1, max: W.IMAGE, reason: 'Photo histogram unavailable on one or both items (1/' + W.IMAGE + ').' };
    }
    const score = Math.min(W.IMAGE, Math.round(sim * W.IMAGE));
    const pct = Math.round(sim * 100);
    return {
      score: score,
      max: W.IMAGE,
      reason: 'Image color-histogram similarity ' + pct + '% (' + score + '/' + W.IMAGE + ').'
    };
  }

  /**
   * Scores a Lost-Found pair across all 7 weighted dimensions and assigns a match tier.
   * @param {Object} lostItem - Lost item report.
   * @param {Object} foundItem - Found item report.
   * @returns {{ totalScore: number, tier: string, breakdown: Object, reasons: string[] }} Full match evaluation.
   */
  function scorePair(lostItem, foundItem) {
    const text = scoreText(lostItem, foundItem);
    const category = scoreCategory(lostItem, foundItem);
    const color = scoreColor(lostItem, foundItem);
    const location = scoreLocation(lostItem, foundItem);
    const time = scoreTime(lostItem, foundItem);
    const brand = scoreBrand(lostItem, foundItem);
    const image = scoreImage(lostItem, foundItem);

    const totalScore = Math.min(
      100,
      text.score + category.score + color.score + location.score + time.score + brand.score + image.score
    );

    let tier = 'none';
    if (totalScore >= T.STRONG_MATCH) tier = 'strong';
    else if (totalScore >= T.POSSIBLE_MATCH) tier = 'possible';

    return {
      totalScore: totalScore,
      tier: tier,
      breakdown: {
        image: image,
        text: text,
        category: category,
        color: color,
        brand: brand,
        location: location,
        time: time
      },
      reasons: [
        category.reason,
        text.reason,
        color.reason,
        location.reason,
        time.reason,
        brand.reason,
        image.reason
      ]
    };
  }

  /**
   * Compares a newly reported item ONLY against unrecovered opposite-type reports.
   * @param {Object} targetItem - Newly submitted lost or found item.
   * @param {Array<Object>} allItems - All existing reports.
   * @returns {Array<Object>} Sorted candidate matches scoring >= POSSIBLE_MATCH (45).
   */
  function findMatchesForItem(targetItem, allItems) {
    const oppositeType = targetItem.type === 'lost' ? 'found' : 'lost';
    const candidates = (allItems || []).filter(function (it) {
      return it.type === oppositeType && it.status !== 'recovered';
    });

    const results = [];
    for (let i = 0; i < candidates.length; i++) {
      const other = candidates[i];
      const lostItem = targetItem.type === 'lost' ? targetItem : other;
      const foundItem = targetItem.type === 'found' ? targetItem : other;
      const evaluation = scorePair(lostItem, foundItem);
      if (evaluation.totalScore >= T.POSSIBLE_MATCH) {
        results.push({
          lostItem: lostItem,
          foundItem: foundItem,
          evaluation: evaluation
        });
      }
    }
    results.sort(function (a, b) {
      return b.evaluation.totalScore - a.evaluation.totalScore;
    });
    return results;
  }

  LFD.Matcher = {
    CAMPUS_LOCATIONS: CAMPUS_LOCATIONS,
    LOCATION_ADJACENCY: LOCATION_ADJACENCY,
    areAdjacent: areAdjacent,
    scorePair: scorePair,
    findMatchesForItem: findMatchesForItem,
    fuzzyTokenMatch: fuzzyTokenMatch,
    tokenize: tokenize
  };
})(window);
