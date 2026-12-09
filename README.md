# Lost & Found Detective

**Reunite people with their belongings, autonomously.**

**Live demo:** https://lost-and-found-171173310258.asia-south1.run.app
---

## Chosen Vertical

**Campus Lost & Found Detective** — a zero-dependency, browser-only Lost & Found platform tailored for university and college campuses (`12` common student item categories and `8` interconnected campus zones).

---

## Problem

Campus lost-and-found workflows typically rely on fragmented chat channels, notice boards, or manual spreadsheets at security desks. Because descriptions vary across reporters ("earbuds" vs "AirPods", "Library" vs "Main Block"), genuine matches go unnoticed while finders lack a safe way to verify ownership without exposing personal contact details.

---

## Approach and Logic

All configuration weights, thresholds, and limits are centralized in `js/constants.js` under `window.LFD.CONSTANTS`. When a new report is submitted, `Matcher` compares **only** the new report against unrecovered opposite-type reports across 7 weighted dimensions summing to **100 points**:

| Dimension | Max Weight | Scoring Rule |
| --- | ---: | --- |
| Text Similarity | 25 | Synonym-expanded token overlap + Levenshtein fuzzy matching (threshold `>= 0.75`) |
| Category | 20 | Exact category (`20`), related pair such as Phone/Earphones or Wallet/ID card (`6`), mismatch (`0`) |
| Color | 15 | Exact named color (`15`), close color family such as Blue/Navy or Silver/Grey (`10`), mismatch (`0`) |
| Location | 15 | Same zone (`15`), directly adjacent zone via `LOCATION_ADJACENCY` (`10`), 2-hop zone (`4`), distant (`0`) |
| Timestamp | 10 | Found must follow Lost (15-min grace); `<=2h` (`10`), `<=6h` (`8`), `<=24h` (`6`), `<=3d` (`4`), `<=7d` (`2`), older (`1`), found before lost (`0`) |
| Brand | 10 | Exact/fuzzy brand match (`10`), unspecified on both (`4`) or one (`3`), conflicting brands (`0`) |
| Image Histogram | 5 | Cosine similarity of 15-bucket quantized color histograms scaled `0–5` |

### Decision Rules

- **Strong Match**: `score >= 70` — triggers immediate `Matcher → Verifier` hand-off.
- **Possible Match**: `45 <= score <= 69` — surfaced for review (`Matcher → Notifier`).
- **No Match**: `score < 45` — filtered out to avoid noise.
- **Verification Pass**: Claimant answers 3 generated ownership questions; passes at `>= 2 of 3` using fuzzy token/Levenshtein comparison (`>= 0.72`).
- **Verification Lock**: `3` failed verification attempts permanently lock the claim (`locked = true`) and direct the claimant to Campus Security in person.

---

## How the Solution Works

All modules share a single global namespace (`window.LFD`) and communicate through `AgentBus` (`js/agents.js`), orchestrated by `CoordinatorAgent`:

```text
  [Photo Upload] ---> 1. Image Agent (400px JPEG @ 0.7 + canvas color/keywords + optional Gemini Vision)
                           |
                           v
  [New Report] -----> Coordinator Agent
                           |
                           v
                      2. Matcher Agent (7-factor weighted scoring against opposite reports)
                      /              \
        (Possible 45-69%)          (Strong >= 70%)
                    /                  \
                   v                    v
            4. Notifier Agent <--- 3. Verifier Agent (3 questions, pass >= 2/3, lock @ 3 fails)
                   |
                   v
            5. Recovery Agent (Library Help Desk / Security Desk, slot, LFD-XXXX code)
                   |
                   v
        [Reported -> Matched -> Verified -> Notified -> Ready for pickup -> Recovered]
```

1. **Image Agent** (`js/imageAgent.js`): Validates uploads, compresses photos to max 400px JPEG, extracts dominant color + 15-bin histogram, guesses category/brand from keywords, and optionally calls Gemini Vision (`gemini-2.5-flash`).
2. **Matcher Agent** (`js/matcher.js` + `js/agents.js`): Scores new reports against opposite-type active reports and emits explainable match cards.
3. **Verifier Agent** (`js/agents.js`): Generates 3 ownership questions from the finder's hidden details and item context, fuzzy-scores responses, and enforces the 3-attempt lock.
4. **Notifier Agent** (`js/agents.js`): Dispatches in-app notifications with masked contacts (e.g. `98••••••12`) until ownership verification passes, then unlocks contact details.
5. **Recovery Agent** (`js/agents.js`): Assigns `Library Help Desk` or `Security Desk`, suggests a pickup window, issues a claim code (`LFD-XXXX`), and tracks the 6-stage timeline through **Recovered**.

---

## Assumptions

- Users operate within the 8 modeled campus zones and 12 common campus item categories.
- Local browser `localStorage` is used for single-device demonstration without a backend server.
- System clocks between reporters are reasonably aligned (a 15-minute grace window handles minor skew).

---

## Security

- **XSS Prevention**: All user-provided strings are escaped via `LFD.Storage.escapeHTML()` or rendered via `textContent`; inline event handlers are never used, and image sources are checked with `isSafeDataImageUrl()`.
- **Strict Content Security Policy**: `default-src 'self'; script-src 'self'; style-src 'self'; img-src 'self' data:; connect-src https://generativelanguage.googleapis.com;` with zero inline scripts or inline styles.
- **Upload & Input Validation**: Photo uploads accept only `JPEG`, `PNG`, and `WebP` up to `5 MB`; all form fields are trimmed and length-bounded (`LFD.CONSTANTS.LIMITS`).
- **API Key Isolation**: Optional Gemini API keys are never logged, committed, or displayed in notifications/UI text; Settings warns that the key stays strictly in this browser's `localStorage`.
- **Resilient Persistence**: Every `localStorage` read, write, and delete is wrapped in `try/catch`.

---

## Accessibility

- **Semantic Landmarks & Skip Link**: `<header>`, `<nav>`, `<main>`, plus a keyboard-focusable **Skip to main content** link.
- **WAI-ARIA Tablist**: `role="tablist"`, `role="tab"`, and `role="tabpanel"` with full `ArrowLeft`/`ArrowRight`/`ArrowUp`/`ArrowDown`/`Home`/`End` keyboard navigation.
- **Live Regions & Labels**: Every input has an explicit `<label for="...">`, every image has descriptive `alt` text, and toasts plus the Agent Activity Log use `aria-live="polite"`.
- **Contrast & Reduced Motion**: WCAG AA contrast across both Light and Dark themes, clear `:focus-visible` outlines, and `@media (prefers-reduced-motion: reduce)` support.

---

## Testing

The repository includes a zero-dependency client-side test suite (`tests/tests.html` + `tests/tests.js`) with **24 unit and integration tests** covering matcher scoring (strong, near-miss, no-match, time order, synonyms, adjacency, opposite-type filtering), fuzzy answer matching, verifier pass/lock rules, contact masking, `escapeHTML` sanitization, upload/form validation, duplicate detection, status transitions, notifications, recovery codes, and 200-entry log capping.

### How to run tests

1. Double-click `tests/tests.html` (or open it in any browser via `file://`).
2. All 24 tests run automatically and display green **PASS** / red **FAIL** results without modifying your saved app data.
3. Click **Re-run Tests** at any time to re-execute the suite.

---

## How to Run

1. Download or clone this repository.
2. Double-click `index.html` to open it directly in a web browser (`file://`) — no npm, build step, or server required.
3. Click **Load Demo Data** (10 realistic items) or **Run Guided Demo** on the Dashboard to watch the autonomous workflow live.

---

## How AI Was Used

- **Local Offline Intelligence**: Canvas pixel quantization, 15-bin histogram cosine similarity, synonym expansion, and Levenshtein fuzzy matching power photo analysis, matching, and ownership verification 100% offline.
- **Optional Gemini Vision**: When a user enters their own Gemini API key in Settings, `ImageAgent` queries `gemini-2.5-flash` for `{category, color, brand, features}` and silently falls back to local analysis on any failure.

---

## Future Scope

- Campus SSO login and shared backend persistence across student devices.
- QR-code claim verification at Campus Security and Library Help Desks.
- Multilingual semantic embeddings for item descriptions.
