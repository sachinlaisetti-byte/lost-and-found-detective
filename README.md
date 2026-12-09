# Lost & Found Detective

**Reunite people with their belongings, autonomously.**

Lost & Found Detective is a zero-dependency, browser-only campus Lost & Found platform featuring a visible multi-agent workflow built with plain HTML, CSS, and vanilla JavaScript.

---

## Problem

Campus lost-and-found processes usually rely on scattered chat groups, bulletin boards, or manual logs at security desks. Owners struggle to describe items consistently, finders fear handing items to the wrong person, and contact details are often exposed publicly.

## Features

- **Campus-Tailored Reporting**: Lost and Found forms supporting 12 campus categories (`ID card`, `Phone`, `Laptop`, `Wallet`, `Keys`, `Books`, `Bottle`, `Bag`, `Earphones`, `Watch`, `Calculator`, `Umbrella`) and 8 campus zones (`Library`, `Canteen`, `Main Block`, `Hostel`, `Sports Ground`, `Parking`, `Auditorium`, `Bus Stop`), with duplicate report detection (`name + location + time`).
- **Client-Side Photo Compression & Analysis**: Uploaded images are compressed in-browser to max `400px` JPEG (quality `0.7`) before storing in `localStorage`.
- **Explainable Match Cards**: Side-by-side comparisons with a circular match `%` ring, 7-dimension score breakdown, and plain-English reasons.
- **Anti-Fraud Ownership Verification**: Generates 3 ownership questions from the finder's hidden details and item metadata; passes at `2/3`, and locks claims after `3` wrong attempts.
- **Privacy-First Notifications**: Contact info stays masked (e.g., `98••••••12`) until ownership verification succeeds.
- **Live Agent Activity Log**: Color-coded, sequential `aria-live` stream showing real-time agent hand-offs (persists the last 200 entries).
- **One-Click Demos**: **Load Demo Data** populates 10 realistic campus items (3 strong matches, 1 near-miss, 1 non-match); **Run Guided Demo** plays a full autonomous recovery story end to end.
- **Dark & Light Modes**: Accessible CSS-variable theming with keyboard focus rings.

---

## Agent Architecture

All agents communicate through `AgentBus` in `js/agents.js`, orchestrated by the `CoordinatorAgent`:

```text
  [Photo Upload] ---> Image Agent (Canvas quantization + optional Gemini Vision)
                           |
                           v
  [New Report] -----> Coordinator Agent
                           |
                           v
                      Matcher Agent (7-factor weighted scoring + campus adjacency)
                      /          \
        (Possible 45-69%)       (Strong >= 70%)
                    /              \
                   v                v
            Notifier Agent <--- Verifier Agent (3 questions, pass >= 2/3, lock @ 3 fails)
                   |
                   v
            Recovery Agent (Desk: Security / Library Help Desk, slot, LFD-XXXX code)
                   |
                   v
        [Reported -> Matched -> Verified -> Notified -> Ready for pickup -> Recovered]
```

---

## How the Matching Score Works

Every Lost ↔ Found pair is scored out of **100 points**:

| Dimension | Max Points | Method |
| --- | ---: | --- |
| Text Similarity | 25 | Token overlap with campus synonym expansion & Levenshtein fuzzy matching |
| Category | 20 | Exact category match (20) or related category pair (6) |
| Color | 15 | Exact named color (15) or close color family (10) |
| Location | 15 | Same zone (15), adjacent campus zone (10), 2-hop zone (4) |
| Timestamp | 10 | Found must follow Lost (with 15m tolerance); closer time yields higher score |
| Brand | 10 | Exact/fuzzy brand match (10), unspecified (3–4), mismatch (0) |
| Image Histogram | 5 | Cosine similarity of 15-bucket quantized color histograms |

- **Strong Match**: `>= 70%`
- **Possible Match**: `45% – 69%`
- **Below 45%**: Filtered out

---

## How to Run

1. Clone or download this repository.
2. Double-click `index.html` to open it directly in any modern web browser (`file://`).
3. No `npm install`, build step, server, or external CDN is required.
4. Click **Load Demo Data** or **Run Guided Demo** on the Dashboard to explore immediately.

---

## How AI Was Used

- **Local Vision & NLP Heuristics (Always Available Offline)**: Canvas pixel quantization maps uploaded photos to named colors and color histograms; keyword dictionaries and fuzzy Levenshtein/synonym matching infer categories, brands, and match scores without external APIs.
- **Optional Gemini Vision Enhancement**: If the user adds their own Gemini API key in **Settings**, `ImageAgent` (`js/imageAgent.js`, model `gemini-2.5-flash`) sends the compressed image to Gemini Vision for structured `{category, color, brand, features}` extraction and silently falls back to local analysis on any error.

---

## Privacy Note

- **No API key is stored in this repository.**
- Any optional Gemini API key entered in Settings is saved strictly in the user's browser `localStorage` and is only sent directly to Google's Gemini API when analyzing a photo.
- User contact details remain masked across notifications and match cards until ownership verification passes.

---

## Future Scope

- Optional campus SSO authentication and multi-device sync via a lightweight backend.
- QR-code claim receipts for physical Campus Security and Library Help Desks.
- Semantic embeddings for multi-language item descriptions.
