# Prompts Used

## Primary Build Prompt

> Build "Lost & Found Detective": an AI-powered campus Lost & Found web app with a visible multi-agent workflow. This is for a hackathon challenge: "Develop an AI-powered Lost & Found platform that matches lost and found items using images, descriptions, timestamps and locations. The system should autonomously identify potential matches, verify ownership through relevant questions, notify users, and facilitate item recovery through an agentic workflow."
>
> **HARD RULES**
> - Plain HTML, CSS and vanilla JavaScript only. No frameworks, no npm, no build step, no backend, no CDN or external requests (except the optional Gemini call).
> - Must work by double-clicking `index.html` (`file://`), using normal `<script src>` tags loaded in the correct order without ES modules or `fetch()` of local files.
> - Files: `index.html`, `style.css`, and `js/` folder with `storage.js`, `agents.js`, `matcher.js`, `imageAgent.js`, `demo.js`, `app.js`. Also `.gitignore`, `README.md`, `PROMPTS.md`.
> - Data in `localStorage`, wrapped in `try/catch`. Compress uploaded photos to max 400px JPEG (quality 0.7) before saving. Never commit API keys. Total repo size must stay far under 10 MB.
>
> **CONTEXT**
> Campus items: ID card, phone, laptop, wallet, keys, books, bottle, bag, earphones, watch, calculator, umbrella. Locations: Library, Canteen, Main Block, Hostel, Sports Ground, Parking, Auditorium, Bus Stop. Include a small location-adjacency map used for scoring.
>
> **SCREENS**
> 1. Dashboard (counts of Lost, Found, Matched, Recovered; recent activity; Load Demo Data, Run Guided Demo, Reset All).
> 2. Report Lost and Report Found forms (photo upload with preview, item fields, hidden details on Found form, friendly validation, duplicate detection).
> 3. Matches (side-by-side items, match % ring, score breakdown, plain-English reasons, Verify Ownership button).
> 4. Verification (3 ownership questions, pass at 2 of 3, 3 wrong attempts lock claim).
> 5. Notifications inbox (bell icon, unread badge, masked contacts until verified).
> 6. Agent Activity Log (live colour-coded feed, timestamps, sequential delays, `aria-live`, last 200 entries persisted).
> 7. Settings (optional Gemini API key in `localStorage` only, dark/light toggle).
>
> **AGENTS**
> - Image Agent (`js/imageAgent.js`)
> - Matcher Agent (`js/matcher.js`)
> - Verifier Agent (`js/agents.js`)
> - Notifier Agent (`js/agents.js`)
> - Recovery Agent (`js/agents.js`)
> - Coordinator Agent (`js/agents.js`)

## Refactoring & Evaluation Hardening Prompt

> Improve the project to meet these evaluation areas. Do not rewrite working features; only add or refactor. Keep it plain HTML/CSS/JS with no npm, and do not run git commands.
>
> 1. **TESTING**: create `tests/tests.html` (open by double-click) with a tiny built-in assert runner that loads the project's js files and shows green/red pass/fail results on the page. Write at least 20 tests covering: matcher scoring (strong match, near-miss, no match, time order, synonyms), fuzzy answer comparison, verifier pass/lock rules (2 of 3 passes, 3 wrong attempts lock), contact masking, input sanitization, duplicate detection, and status transitions. Add a "How to run tests" section to the README.
> 2. **SECURITY**: escape all user-provided text before rendering (use `textContent` or an `escapeHTML` helper; never put user data into `innerHTML` or inline event handlers). Validate uploads (only jpeg/png/webp, max 5 MB) and form fields (length limits, trimmed). Add a Content-Security-Policy meta tag (`script-src 'self'; img-src 'self' data:; connect-src https://generativelanguage.googleapis.com`). Never log or display the API key. Settings must warn that the key stays only in this browser. Wrap all `localStorage` access in `try/catch`.
> 3. **ACCESSIBILITY**: semantic landmarks (`header`, `nav`, `main`), skip-to-content link, `role=tablist/tab/tabpanel` with arrow-key navigation, a label on every input, `aria-live` for the agent log and toasts, visible focus styles, WCAG AA contrast in both themes, `alt` text on images, `prefers-reduced-motion` support, and every feature usable by keyboard only.
> 4. **EFFICIENCY AND CODE QUALITY**: the matcher compares only the new report against opposite-type reports; debounce text inputs; cap the log at 200 entries; keep one global namespace (`window.LFD`); put all weights and thresholds in a `constants.js` file; add short JSDoc comments to every function; no dead code.
> 5. **README.md & PROMPTS.md**: `README.md` must have Chosen Vertical, Problem, Approach and Logic, How the Solution Works, Assumptions, Security, Accessibility, Testing, How to Run, How AI Was Used, Future Scope. Update `PROMPTS.md` with this prompt.

## Final Polish & Image Color Fix Prompt

> Improve the project without changing the tech stack (plain HTML/CSS/JS) and without breaking anything that works now:
> 1. Image Agent: fix color detection so it ignores background and picks the dominant item color (the gold Titan watch was read as "Red"). Show a confidence value.
> 2. Security: escape all user input before rendering it (no XSS), validate file type and size for photos, never store API keys in code, and add a Content-Security-Policy meta tag.
> 3. Accessibility: labels on all inputs, keyboard navigation, visible focus, ARIA live region for the Agent Activity Log, alt text, good contrast.
> 4. Testing: expand `tests/tests.html` with tests for matching scores, synonyms, verifier (3 wrong answers locks the claim), and input escaping. Show pass/fail counts.
> 5. Code quality: split large functions, add comments, remove dead code, and use constants for thresholds.
> 6. Efficiency: debounce the log rendering and avoid re-rendering unchanged items.
> 7. Update `README.md` and `PROMPTS.md`. Keep the repo under 10 MB.


