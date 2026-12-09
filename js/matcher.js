/**
 * matcher.js — Multi-dimensional campus Lost & Found matching engine.
 * Weights (total 100): Text (25), Category (20), Color (15), Location (15), Time (10), Brand (10), Image (5).
 */
(function (global) {
  'use strict';

  const CAMPUS_LOCATIONS = [
    'Library',
    'Canteen',
    'Main Block',
    'Hostel',
    'Sports Ground',
    'Parking',
    'Auditorium',
    'Bus Stop'
  ];

  const LOCATION_ADJACENCY = {
    Library: ['Main Block', 'Auditorium'],
    'Main Block': ['Library', 'Canteen', 'Auditorium', 'Parking'],
    Canteen: ['Main Block', 'Hostel', 'Sports Ground'],
    Hostel: ['Canteen', 'Sports Ground', 'Bus Stop'],
    'Sports Ground': ['Hostel', 'Canteen', 'Parking'],
    Parking: ['Main Block', 'Sports Ground', 'Bus Stop'],
    Auditorium: ['Library', 'Main Block'],
    'Bus Stop': ['Parking', 'Hostel']
  };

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

  function fuzzyTokenMatch(t1, t2) {
    if (t1 === t2) return 1;
    if (t1.length >= 4 && t2.length >= 4) {
      if (t1.indexOf(t2) !== -1 || t2.indexOf(t1) !== -1) return 0.85;
      const dist = levenshtein(t1, t2);
      const maxLen = Math.max(t1.length, t2.length);
      const sim = 1 - dist / maxLen;
      if (sim >= 0.75) return sim;
    }
    return 0;
  }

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

  function scoreText(lostItem, foundItem) {
    const lostText = [lostItem.name, lostItem.description, lostItem.brand].filter(Boolean).join(' ');
    // Keep public text separate from hiddenDetails so we never leak hidden details in explanations
    const foundPublicText = [foundItem.name, foundItem.description, foundItem.brand].filter(Boolean).join(' ');
    const foundHiddenText = Array.isArray(foundItem.hiddenDetails) ? foundItem.hiddenDetails.join(' ') : '';

    const lostTokens = tokenize(lostText);
    const foundTokens = tokenize(foundPublicText);
    const hiddenTokens = tokenize(foundHiddenText);

    if (!lostTokens.length || !foundTokens.length) {
      return { score: 0, max: 25, reason: 'Insufficient text description on one or both items.' };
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
      if (bestSim >= 0.75) {
        matchedWeight += bestSim;
        matchedPublicWords.push(matchedTok);
      } else if (hiddenTokens.length) {
        // Bonus if lost description independently mentioned a secret detail
        for (let k = 0; k < hiddenTokens.length; k++) {
          const hSim = fuzzyTokenMatch(lostTokens[i], hiddenTokens[k]);
          if (hSim >= 0.8) {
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
    const score = Math.min(25, Math.round(blended * 25));

    const reason =
      matchedPublicWords.length > 0
        ? 'Text & synonym overlap (' + score + '/25): shared terms "' + matchedPublicWords.slice(0, 4).join('", "') + '".'
        : 'Low text keyword overlap (' + score + '/25) between titles and descriptions.';

    return { score: score, max: 25, reason: reason };
  }

  function scoreCategory(lostItem, foundItem) {
    const c1 = (lostItem.category || '').trim().toLowerCase();
    const c2 = (foundItem.category || '').trim().toLowerCase();
    if (!c1 || !c2) {
      return { score: 0, max: 20, reason: 'Category missing on one of the reports (0/20).' };
    }
    if (c1 === c2) {
      return { score: 20, max: 20, reason: 'Exact category match: both are ' + lostItem.category + ' (20/20).' };
    }
    for (let i = 0; i < RELATED_CATEGORIES.length; i++) {
      const pair = RELATED_CATEGORIES[i].map(function (x) { return x.toLowerCase(); });
      if ((pair[0] === c1 && pair[1] === c2) || (pair[1] === c1 && pair[0] === c2)) {
        return {
          score: 6,
          max: 20,
          reason: 'Related categories (' + lostItem.category + ' & ' + foundItem.category + ') (6/20).'
        };
      }
    }
    return {
      score: 0,
      max: 20,
      reason: 'Different categories: ' + lostItem.category + ' vs ' + foundItem.category + ' (0/20).'
    };
  }

  function scoreColor(lostItem, foundItem) {
    const col1 = (lostItem.color || '').trim().toLowerCase();
    const col2 = (foundItem.color || '').trim().toLowerCase();
    if (!col1 || !col2) {
      return { score: 3, max: 15, reason: 'Color not specified on one report (3/15).' };
    }
    if (col1 === col2) {
      return { score: 15, max: 15, reason: 'Exact color match: ' + lostItem.color + ' (15/15).' };
    }
    for (let i = 0; i < CLOSE_COLOR_FAMILIES.length; i++) {
      const fam = CLOSE_COLOR_FAMILIES[i];
      if ((fam[0] === col1 && fam[1] === col2) || (fam[1] === col1 && fam[0] === col2)) {
        return {
          score: 10,
          max: 15,
          reason: 'Similar color family: ' + lostItem.color + ' and ' + foundItem.color + ' (10/15).'
        };
      }
    }
    return {
      score: 0,
      max: 15,
      reason: 'Color mismatch: ' + lostItem.color + ' vs ' + foundItem.color + ' (0/15).'
    };
  }

  function areAdjacent(locA, locB) {
    const neighbors = LOCATION_ADJACENCY[locA] || [];
    return neighbors.indexOf(locB) !== -1;
  }

  function areTwoHops(locA, locB) {
    const neighbors = LOCATION_ADJACENCY[locA] || [];
    for (let i = 0; i < neighbors.length; i++) {
      if (areAdjacent(neighbors[i], locB)) return true;
    }
    return false;
  }

  function scoreLocation(lostItem, foundItem) {
    const l1 = (lostItem.location || '').trim();
    const l2 = (foundItem.location || '').trim();
    if (!l1 || !l2) {
      return { score: 0, max: 15, reason: 'Location missing on one report (0/15).' };
    }
    if (l1 === l2) {
      return { score: 15, max: 15, reason: 'Exact location match: both at ' + l1 + ' (15/15).' };
    }
    if (areAdjacent(l1, l2)) {
      return {
        score: 10,
        max: 15,
        reason: 'Adjacent campus zones: ' + l1 + ' is right next to ' + l2 + ' (10/15).'
      };
    }
    if (areTwoHops(l1, l2)) {
      return {
        score: 4,
        max: 15,
        reason: 'Nearby campus area (2 zones apart): ' + l1 + ' and ' + l2 + ' (4/15).'
      };
    }
    return {
      score: 0,
      max: 15,
      reason: 'Distant campus locations: ' + l1 + ' vs ' + l2 + ' (0/15).'
    };
  }

  function scoreTime(lostItem, foundItem) {
    const tLost = new Date(lostItem.datetime).getTime();
    const tFound = new Date(foundItem.datetime).getTime();
    if (isNaN(tLost) || isNaN(tFound)) {
      return { score: 2, max: 10, reason: 'Timestamp missing on one report (2/10).' };
    }
    const diffMs = tFound - tLost;
    const diffHours = diffMs / (1000 * 60 * 60);

    // Allow 15 minutes clock-skew tolerance; otherwise found must be after lost
    if (diffMs < -15 * 60 * 1000) {
      return {
        score: 0,
        max: 10,
        reason: 'Found timestamp is earlier than lost timestamp (0/10).'
      };
    }
    if (diffHours <= 2) {
      return { score: 10, max: 10, reason: 'Found shortly after loss (within 2 hours) (10/10).' };
    }
    if (diffHours <= 6) {
      return { score: 8, max: 10, reason: 'Found within 6 hours of loss (8/10).' };
    }
    if (diffHours <= 24) {
      return { score: 6, max: 10, reason: 'Found within 24 hours of loss (6/10).' };
    }
    if (diffHours <= 72) {
      return { score: 4, max: 10, reason: 'Found within 3 days of loss (4/10).' };
    }
    if (diffHours <= 168) {
      return { score: 2, max: 10, reason: 'Found within 7 days of loss (2/10).' };
    }
    return { score: 1, max: 10, reason: 'Found more than a week after loss (1/10).' };
  }

  function scoreBrand(lostItem, foundItem) {
    const b1 = (lostItem.brand || '').trim().toLowerCase();
    const b2 = (foundItem.brand || '').trim().toLowerCase();
    const unknown1 = !b1 || b1 === 'unknown' || b1 === 'generic' || b1 === 'none';
    const unknown2 = !b2 || b2 === 'unknown' || b2 === 'generic' || b2 === 'none';

    if (unknown1 && unknown2) {
      return { score: 4, max: 10, reason: 'Brand unspecified on both reports (4/10).' };
    }
    if (unknown1 || unknown2) {
      return { score: 3, max: 10, reason: 'Brand only known on one report (3/10).' };
    }
    if (b1 === b2 || fuzzyTokenMatch(b1, b2) >= 0.8) {
      return { score: 10, max: 10, reason: 'Brand match: ' + lostItem.brand + ' (10/10).' };
    }
    return {
      score: 0,
      max: 10,
      reason: 'Different brands: ' + lostItem.brand + ' vs ' + foundItem.brand + ' (0/10).'
    };
  }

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

  function scoreImage(lostItem, foundItem) {
    const sim = cosineSimilarity(lostItem.histogram, foundItem.histogram);
    if (sim === null) {
      return { score: 1, max: 5, reason: 'Photo histogram unavailable on one or both items (1/5).' };
    }
    const score = Math.min(5, Math.round(sim * 5));
    const pct = Math.round(sim * 100);
    return {
      score: score,
      max: 5,
      reason: 'Image color-histogram similarity ' + pct + '% (' + score + '/5).'
    };
  }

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
    if (totalScore >= 70) tier = 'strong';
    else if (totalScore >= 45) tier = 'possible';

    const reasons = [
      category.reason,
      text.reason,
      color.reason,
      location.reason,
      time.reason,
      brand.reason,
      image.reason
    ];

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
      reasons: reasons
    };
  }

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
      if (evaluation.totalScore >= 45) {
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

  global.MatcherEngine = {
    CAMPUS_LOCATIONS: CAMPUS_LOCATIONS,
    LOCATION_ADJACENCY: LOCATION_ADJACENCY,
    areAdjacent: areAdjacent,
    scorePair: scorePair,
    findMatchesForItem: findMatchesForItem,
    fuzzyTokenMatch: fuzzyTokenMatch,
    tokenize: tokenize
  };
})(window);
