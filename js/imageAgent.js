/**
 * imageAgent.js — Photo upload validation (JPEG/PNG/WEBP <= 5 MB), compression (max 400px JPEG @ 0.7),
 * canvas dominant color quantization, histogram extraction, local keyword guessing, and optional Gemini Vision.
 */
(function (global) {
  'use strict';

  const GEMINI_MODEL = 'gemini-2.5-flash';

  const LFD = global.LFD || (global.LFD = {});
  const C = LFD.CONSTANTS;
  const CAMPUS_CATEGORIES = C.CAMPUS_CATEGORIES;
  const LIMITS = C.LIMITS;

  const NAMED_COLORS = [
    { name: 'Black', rgb: [24, 24, 28] },
    { name: 'White', rgb: [244, 244, 246] },
    { name: 'Silver', rgb: [192, 198, 206] },
    { name: 'Grey', rgb: [128, 134, 142] },
    { name: 'Blue', rgb: [37, 99, 235] },
    { name: 'Navy', rgb: [30, 58, 138] },
    { name: 'Red', rgb: [220, 38, 38] },
    { name: 'Green', rgb: [22, 163, 74] },
    { name: 'Yellow', rgb: [234, 179, 8] },
    { name: 'Orange', rgb: [249, 115, 22] },
    { name: 'Purple', rgb: [147, 51, 234] },
    { name: 'Pink', rgb: [236, 72, 153] },
    { name: 'Brown', rgb: [120, 74, 42] },
    { name: 'Gold', rgb: [212, 175, 55] },
    { name: 'Beige', rgb: [214, 196, 168] }
  ];

  const CATEGORY_KEYWORDS = {
    'ID card': ['id card', 'idcard', 'student card', 'campus id', 'badge', 'lanyard', 'smart card', 'library card', 'card'],
    Phone: ['phone', 'iphone', 'samsung', 'galaxy', 'oneplus', 'pixel', 'redmi', 'xiaomi', 'realme', 'vivo', 'oppo', 'mobile', 'smartphone', 'cell'],
    Laptop: ['laptop', 'macbook', 'thinkpad', 'ideapad', 'inspiron', 'pavilion', 'vivobook', 'chromebook', 'ultrabook', 'notebook pc'],
    Wallet: ['wallet', 'purse', 'billfold', 'cardholder', 'leather fold', 'clutch'],
    Keys: ['key', 'keys', 'keychain', 'keyring', 'fob', 'room key', 'bike key'],
    Books: ['book', 'books', 'textbook', 'notebook', 'register', 'notes', 'binder', 'diary', 'manual'],
    Bottle: ['bottle', 'flask', 'thermos', 'hydro', 'milton', 'cello', 'sipper', 'tumbler', 'water'],
    Bag: ['bag', 'backpack', 'rucksack', 'tote', 'satchel', 'wildcraft', 'skybags', 'pouch', 'sling'],
    Earphones: ['earphone', 'earphones', 'earbuds', 'airpods', 'buds', 'headphone', 'headphones', 'neckband', 'tws', 'pods'],
    Watch: ['watch', 'smartwatch', 'wristwatch', 'casio watch', 'titan', 'fossil', 'apple watch', 'fitbit', 'mi band'],
    Calculator: ['calculator', 'calc', 'fx-991', 'fx991', 'fx-82', 'scientific'],
    Umbrella: ['umbrella', 'parasol', 'rain', 'brolly']
  };

  const BRAND_KEYWORDS = [
    { brand: 'Apple', keys: ['apple', 'iphone', 'macbook', 'airpods', 'ipad', 'iwatch'] },
    { brand: 'Samsung', keys: ['samsung', 'galaxy', 'buds'] },
    { brand: 'OnePlus', keys: ['oneplus', 'nord'] },
    { brand: 'Google', keys: ['pixel'] },
    { brand: 'Xiaomi', keys: ['xiaomi', 'redmi', 'poco', 'mi band'] },
    { brand: 'Realme', keys: ['realme'] },
    { brand: 'Dell', keys: ['dell', 'inspiron', 'xps', 'latitude', 'vostro'] },
    { brand: 'HP', keys: ['hp', 'pavilion', 'envy', 'victus', 'elitebook'] },
    { brand: 'Lenovo', keys: ['lenovo', 'thinkpad', 'ideapad', 'yoga'] },
    { brand: 'Asus', keys: ['asus', 'vivobook', 'zenbook', 'rog'] },
    { brand: 'Casio', keys: ['casio', 'fx-991', 'fx991', 'g-shock', 'gshock'] },
    { brand: 'Sony', keys: ['sony', 'wh-1000', 'wf-1000'] },
    { brand: 'JBL', keys: ['jbl'] },
    { brand: 'Boat', keys: ['boat', 'airdopes'] },
    { brand: 'Wildcraft', keys: ['wildcraft'] },
    { brand: 'Skybags', keys: ['skybags'] },
    { brand: 'American Tourister', keys: ['american tourister', 'tourister'] },
    { brand: 'Nike', keys: ['nike'] },
    { brand: 'Puma', keys: ['puma'] },
    { brand: 'Hydro Flask', keys: ['hydro flask', 'hydroflask'] },
    { brand: 'Milton', keys: ['milton'] },
    { brand: 'Cello', keys: ['cello'] },
    { brand: 'Titan', keys: ['titan', 'fastrack'] },
    { brand: 'Fossil', keys: ['fossil'] },
    { brand: 'Woodland', keys: ['woodland'] },
    { brand: 'Classmate', keys: ['classmate'] }
  ];

  /**
   * Validates an uploaded File object for supported MIME types and maximum size (5 MB).
   * @param {File|{type: string, size: number}} file - Uploaded file metadata.
   * @returns {{ valid: boolean, error: string }} Validation result.
   */
  function validateImageFile(file) {
    if (!file) {
      return { valid: false, error: 'No image file selected.' };
    }
    const type = String(file.type || '').toLowerCase();
    if (LIMITS.ALLOWED_IMAGE_TYPES.indexOf(type) === -1) {
      return { valid: false, error: 'Only JPEG, PNG, or WebP images are allowed.' };
    }
    if (typeof file.size !== 'number' || file.size <= 0) {
      return { valid: false, error: 'Selected image file is empty.' };
    }
    if (file.size > LIMITS.MAX_UPLOAD_BYTES) {
      return { valid: false, error: 'Image size must not exceed 5 MB.' };
    }
    return { valid: true, error: '' };
  }

  /**
   * Computes squared Euclidean distance between two RGB triplets.
   * @param {number[]} a - First RGB array.
   * @param {number[]} b - Second RGB array.
   * @returns {number} Squared distance.
   */
  function colorDistanceSq(a, b) {
    const dr = a[0] - b[0];
    const dg = a[1] - b[1];
    const db = a[2] - b[2];
    return dr * dr + dg * dg + db * db;
  }

  /**
   * Finds the nearest named color index for an RGB pixel.
   * @param {number[]} rgb - RGB triplet.
   * @returns {number} Index in NAMED_COLORS.
   */
  function nearestNamedColorIndex(rgb) {
    let bestIdx = 0;
    let bestDist = Infinity;
    for (let i = 0; i < NAMED_COLORS.length; i++) {
      const d = colorDistanceSq(rgb, NAMED_COLORS[i].rgb);
      if (d < bestDist) {
        bestDist = d;
        bestIdx = i;
      }
    }
    return bestIdx;
  }

  /**
   * Normalizes a histogram array so its bins sum to 1.
   * @param {number[]} hist - Raw bin counts.
   * @returns {number[]} Normalized probabilities.
   */
  function normalizeHistogram(hist) {
    let sum = 0;
    for (let i = 0; i < hist.length; i++) sum += hist[i];
    if (sum <= 0) return hist;
    return hist.map(function (v) {
      return Number((v / sum).toFixed(4));
    });
  }

  /**
   * Extracts color and histogram from inline generated SVG data URIs without needing canvas rasterization.
   * @param {string} svgDataUrl - Inline SVG data URI.
   * @returns {{ color: string, histogram: number[] }} Color and normalized histogram.
   */
  function parseSvgHexFallback(svgDataUrl) {
    const hist = new Array(NAMED_COLORS.length).fill(0);
    const decoded = decodeURIComponent(svgDataUrl.split(',')[1] || '');
    const matches = decoded.match(/#[0-9a-fA-F]{6}/g) || [];
    const counts = new Array(NAMED_COLORS.length).fill(0);
    for (let i = 0; i < matches.length; i++) {
      const hex = matches[i].slice(1);
      const r = parseInt(hex.slice(0, 2), 16);
      const g = parseInt(hex.slice(2, 4), 16);
      const b = parseInt(hex.slice(4, 6), 16);
      const idx = nearestNamedColorIndex([r, g, b]);
      const isBg = r > 235 && g > 235 && b > 235;
      counts[idx] += isBg ? 0.25 : 2;
      hist[idx] += isBg ? 0.25 : 2;
    }
    let bestIdx = 3;
    let bestVal = -1;
    for (let j = 0; j < counts.length; j++) {
      if (counts[j] > bestVal) {
        bestVal = counts[j];
        bestIdx = j;
      }
    }
    return {
      color: NAMED_COLORS[bestIdx].name,
      histogram: normalizeHistogram(hist)
    };
  }

  /**
   * Quantizes pixels on an HTMLImageElement via a 48x48 offscreen canvas.
   * @param {HTMLImageElement} img - Loaded image element.
   * @returns {{ color: string, histogram: number[] }} Dominant named color and histogram.
   */
  function extractFromCanvas(img) {
    const size = 48;
    const canvas = document.createElement('canvas');
    canvas.width = size;
    canvas.height = size;
    const ctx = canvas.getContext('2d');
    ctx.drawImage(img, 0, 0, size, size);
    const data = ctx.getImageData(0, 0, size, size).data;

    const hist = new Array(NAMED_COLORS.length).fill(0);
    const nonBgCounts = new Array(NAMED_COLORS.length).fill(0);
    let totalNonBg = 0;

    for (let i = 0; i < data.length; i += 4) {
      const a = data[i + 3];
      if (a < 32) continue;
      const r = data[i];
      const g = data[i + 1];
      const b = data[i + 2];
      const idx = nearestNamedColorIndex([r, g, b]);
      hist[idx] += 1;

      const isBackdrop = r > 238 && g > 238 && b > 238;
      if (!isBackdrop) {
        nonBgCounts[idx] += 1;
        totalNonBg += 1;
      }
    }

    const sourceCounts = totalNonBg >= 20 ? nonBgCounts : hist;
    let bestIdx = 0;
    let bestCount = -1;
    for (let j = 0; j < sourceCounts.length; j++) {
      if (sourceCounts[j] > bestCount) {
        bestCount = sourceCounts[j];
        bestIdx = j;
      }
    }

    return {
      color: bestCount > 0 ? NAMED_COLORS[bestIdx].name : 'Grey',
      histogram: normalizeHistogram(hist)
    };
  }

  /**
   * Extracts dominant color and normalized color histogram from a data URI.
   * @param {string} dataUrl - Image data URI.
   * @returns {Promise<{ color: string, histogram: number[]|null }>} Extracted visual features.
   */
  function extractColorAndHistogram(dataUrl) {
    return new Promise(function (resolve) {
      if (!dataUrl) {
        resolve({ color: '', histogram: null });
        return;
      }
      if (dataUrl.indexOf('data:image/svg+xml') === 0) {
        resolve(parseSvgHexFallback(dataUrl));
        return;
      }
      const img = new Image();
      img.onload = function () {
        try {
          resolve(extractFromCanvas(img));
        } catch (err) {
          resolve({ color: 'Grey', histogram: null });
        }
      };
      img.onerror = function () {
        resolve({ color: '', histogram: null });
      };
      img.src = dataUrl;
    });
  }

  /**
   * Validates, resizes (max 400px), and compresses an uploaded photo to JPEG (quality 0.7).
   * @param {File} file - Uploaded image file.
   * @param {number} [maxDim=400] - Maximum width or height.
   * @param {number} [quality=0.7] - JPEG quality between 0 and 1.
   * @returns {Promise<{ dataUrl: string, width: number, height: number }>} Compressed JPEG output.
   */
  function compressImageFile(file, maxDim, quality) {
    const targetMax = maxDim || LIMITS.PHOTO_MAX_DIM;
    const targetQuality = quality || LIMITS.PHOTO_QUALITY;

    return new Promise(function (resolve, reject) {
      const check = validateImageFile(file);
      if (!check.valid) {
        reject(new Error(check.error));
        return;
      }
      const reader = new FileReader();
      reader.onerror = function () {
        reject(new Error('Failed to read image file.'));
      };
      reader.onload = function (evt) {
        const img = new Image();
        img.onerror = function () {
          reject(new Error('Invalid image format.'));
        };
        img.onload = function () {
          try {
            let w = img.naturalWidth || img.width || targetMax;
            let h = img.naturalHeight || img.height || targetMax;
            if (w > targetMax || h > targetMax) {
              if (w >= h) {
                h = Math.round((h * targetMax) / w);
                w = targetMax;
              } else {
                w = Math.round((w * targetMax) / h);
                h = targetMax;
              }
            }
            const canvas = document.createElement('canvas');
            canvas.width = Math.max(1, w);
            canvas.height = Math.max(1, h);
            const ctx = canvas.getContext('2d');
            ctx.fillStyle = '#ffffff';
            ctx.fillRect(0, 0, canvas.width, canvas.height);
            ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
            const compressedDataUrl = canvas.toDataURL('image/jpeg', targetQuality);
            resolve({
              dataUrl: compressedDataUrl,
              width: canvas.width,
              height: canvas.height
            });
          } catch (err) {
            reject(err);
          }
        };
        img.src = evt.target.result;
      };
      reader.readAsDataURL(file);
    });
  }

  /**
   * Infers a campus item category from filename and description text.
   * @param {string} text - Combined text string.
   * @returns {string} Matched campus category or empty string.
   */
  function guessCategoryFromText(text) {
    const clean = (text || '').toLowerCase();
    if (!clean) return '';
    let bestCategory = '';
    let bestScore = 0;

    for (let i = 0; i < CAMPUS_CATEGORIES.length; i++) {
      const cat = CAMPUS_CATEGORIES[i];
      const keywords = CATEGORY_KEYWORDS[cat] || [];
      let score = 0;
      for (let j = 0; j < keywords.length; j++) {
        if (clean.indexOf(keywords[j]) !== -1) {
          score += keywords[j].length > 4 ? 2 : 1;
        }
      }
      if (score > bestScore) {
        bestScore = score;
        bestCategory = cat;
      }
    }
    return bestCategory;
  }

  /**
   * Infers a common brand name from filename and description keywords.
   * @param {string} text - Combined text string.
   * @returns {string} Matched brand or empty string.
   */
  function guessBrandFromText(text) {
    const clean = (text || '').toLowerCase();
    if (!clean) return '';
    for (let i = 0; i < BRAND_KEYWORDS.length; i++) {
      const entry = BRAND_KEYWORDS[i];
      for (let j = 0; j < entry.keys.length; j++) {
        if (clean.indexOf(entry.keys[j]) !== -1) {
          return entry.brand;
        }
      }
    }
    return '';
  }

  /**
   * Normalizes a raw category string onto the canonical CAMPUS_CATEGORIES list.
   * @param {string} raw - Raw category candidate.
   * @returns {string} Canonical category or empty string.
   */
  function normalizeCategory(raw) {
    if (!raw) return '';
    const lower = String(raw).trim().toLowerCase();
    for (let i = 0; i < CAMPUS_CATEGORIES.length; i++) {
      if (CAMPUS_CATEGORIES[i].toLowerCase() === lower) {
        return CAMPUS_CATEGORIES[i];
      }
    }
    return guessCategoryFromText(lower);
  }

  /**
   * Normalizes a raw color string onto the NAMED_COLORS palette.
   * @param {string} raw - Raw color candidate.
   * @returns {string} Canonical color name or empty string.
   */
  function normalizeColor(raw) {
    if (!raw) return '';
    const lower = String(raw).trim().toLowerCase();
    for (let i = 0; i < NAMED_COLORS.length; i++) {
      if (NAMED_COLORS[i].name.toLowerCase() === lower) {
        return NAMED_COLORS[i].name;
      }
    }
    for (let j = 0; j < NAMED_COLORS.length; j++) {
      if (lower.indexOf(NAMED_COLORS[j].name.toLowerCase()) !== -1) {
        return NAMED_COLORS[j].name;
      }
    }
    return '';
  }

  /**
   * Calls Gemini Vision API if an API key is provided; returns null silently on any failure.
   * @param {string} dataUrl - Compressed raster image data URI.
   * @param {string} apiKey - User-supplied Gemini API key.
   * @returns {Promise<Object|null>} Parsed vision result or null.
   */
  async function analyzeWithGemini(dataUrl, apiKey) {
    if (!apiKey || !dataUrl) return null;
    try {
      const parts = dataUrl.split(',');
      if (parts.length < 2) return null;
      const mimeMatch = parts[0].match(/data:([^;]+);base64/);
      if (!mimeMatch) return null;
      const mimeType = mimeMatch[1];
      const base64Data = parts[1];

      const prompt =
        'Analyze this lost/found campus item photo. Return ONLY valid JSON with keys: ' +
        '"category" (must be one of: ' +
        CAMPUS_CATEGORIES.join(', ') +
        '), "color" (single primary color name), "brand" (brand name or empty string), "features" (brief visible distinguishing features).';

      const endpoint =
        'https://generativelanguage.googleapis.com/v1beta/models/' +
        encodeURIComponent(GEMINI_MODEL) +
        ':generateContent?key=' +
        encodeURIComponent(apiKey.trim());

      const response = await fetch(endpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          contents: [
            {
              parts: [
                { text: prompt },
                { inline_data: { mime_type: mimeType, data: base64Data } }
              ]
            }
          ],
          generationConfig: {
            temperature: 0.1,
            maxOutputTokens: 256
          }
        })
      });

      if (!response.ok) return null;
      const payload = await response.json();
      const text =
        payload &&
        payload.candidates &&
        payload.candidates[0] &&
        payload.candidates[0].content &&
        payload.candidates[0].content.parts &&
        payload.candidates[0].content.parts[0] &&
        payload.candidates[0].content.parts[0].text;

      if (!text) return null;
      const cleaned = text.replace(/```json|```/gi, '').trim();
      const parsed = JSON.parse(cleaned);
      return {
        category: normalizeCategory(parsed.category),
        color: normalizeColor(parsed.color) || (parsed.color ? String(parsed.color).trim() : ''),
        brand: parsed.brand ? String(parsed.brand).trim() : '',
        features: parsed.features ? String(parsed.features).trim() : '',
        source: 'gemini'
      };
    } catch (err) {
      return null;
    }
  }

  /**
   * Analyzes an uploaded photo locally via canvas and optionally enhances via Gemini Vision.
   * @param {Object} options - Analysis options ({ fileName, description, dataUrl, apiKey }).
   * @returns {Promise<Object>} Detected { category, color, brand, features, histogram, source }.
   */
  async function analyzePhoto(options) {
    const fileName = (options && options.fileName) || '';
    const description = (options && options.description) || '';
    const dataUrl = (options && options.dataUrl) || '';
    const apiKey = (options && options.apiKey) || '';

    const combinedText = (fileName + ' ' + description).replace(/[_.\-/]+/g, ' ');
    const pixelInfo = await extractColorAndHistogram(dataUrl);

    const localResult = {
      category: guessCategoryFromText(combinedText),
      color: pixelInfo.color || '',
      brand: guessBrandFromText(combinedText),
      features: '',
      histogram: pixelInfo.histogram,
      source: 'local'
    };

    if (apiKey && apiKey.trim()) {
      const geminiResult = await analyzeWithGemini(dataUrl, apiKey.trim());
      if (geminiResult) {
        return {
          category: geminiResult.category || localResult.category,
          color: geminiResult.color || localResult.color,
          brand: geminiResult.brand || localResult.brand,
          features: geminiResult.features || '',
          histogram: localResult.histogram,
          source: 'gemini'
        };
      }
    }

    return localResult;
  }

  LFD.ImageAgent = {
    GEMINI_MODEL: GEMINI_MODEL,
    CAMPUS_CATEGORIES: CAMPUS_CATEGORIES,
    NAMED_COLORS: NAMED_COLORS,
    validateImageFile: validateImageFile,
    compressImageFile: compressImageFile,
    extractColorAndHistogram: extractColorAndHistogram,
    guessCategoryFromText: guessCategoryFromText,
    guessBrandFromText: guessBrandFromText,
    analyzePhoto: analyzePhoto
  };
})(window);
