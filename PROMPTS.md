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
