# QueueLess – Voice-First Token & Queue Intelligence

> **Don't wait in line. Know the line.**

## Problem Statement

Every day, millions of Indian citizens—patients at government hospitals, applicants at RTOs, bank customers, and commuters—lose hours standing in unpredictable queues without knowing which token is currently being served, whether a counter is closed for lunch, or what documents they need before reaching the desk. Existing queue boards are physical and local to the building, while text-heavy apps exclude senior citizens and regional-language speakers.

## Users

- **Citizens (Patients, Commuters, Applicants, Senior Citizens):** Check their live turn estimate by speaking naturally in English, Tamil, Hindi, Telugu, or mixed code-switching (Tanglish/Hinglish), set a spoken/in-app "Notify me" alert when their turn approaches, and ask for required RTO document checklists by voice.
- **Office & Hospital Staff:** Update the current serving token or counter status hands-free in seconds by speaking (e.g., *"Counter 3 serving token 45"* or *"Counter 2 closed for lunch"*), broadcasting live updates to all citizens.
- **Community Contributors (Fallback):** When staff updates are unavailable at a location, citizens can still submit crowd reports with outlier, duplicate, and expiry checks.

## Voice as the Primary Interface

- **Zero API keys required:** Built on the browser's Web Speech API (`SpeechRecognition` & `SpeechSynthesis`) with `en-IN`, `ta-IN`, `hi-IN`, and `te-IN` locales, paired with a local multilingual rule-based + fuzzy NLU engine.
- **Works on `localhost` and `HTTPS`:** Browser microphone access is supported on `http://localhost:3000` and HTTPS origins. If the microphone is blocked or unsupported, a clear status banner and typed fallback are always available.
- **Voice-first flows:** Staff token updates, citizen token wait estimates, RTO document checklists, and one-shot queue reporting all work end-to-end by voice.

## How to Run (Docker Compose)

```bash
docker compose up --build
```

Then open **http://localhost:3000**.

- No manual `npm install`, no `.env` file creation, and no manual database seeding required.
- SQLite (`data/queueless.db`) is automatically initialized and seeded with clearly labelled **DEMO DATA** on first start.
- Default Staff Mode demo PIN: `1234` (configurable via `STAFF_PIN` env var; see `.env.example`).

## 2-Minute Demo Script

1. **Open `http://localhost:3000`:** Point out the prominent microphone button, language selector (`English`, `தமிழ்`, `हिन्दी`, `తెలుగు`), and **Coimbatore Central RTO** showing `Now serving: Token 42`.
2. **Citizen Voice Check (30s):** Tap the mic (or click the sample prompt) and say: *"I'm token 50 at Coimbatore RTO, licence renewal"*. QueueLess calculates `(50 - 42) × avg service time`, displays an estimate range (e.g., `~24–36 min`), speaks it back, and lets you tap **Notify me** (threshold: `10 min` or `5 tokens`).
3. **Staff Voice Update & Live Alert (45s):** Toggle **Staff Mode** (PIN `1234`), tap the mic, and say: *"License Renewal counter serving token 46"* (or click **Run Live Demo Scenario**). Citizens see `Now serving: Token 46` update in real time, the estimate drops, and the **Notify me** spoken + visual alert fires.
4. **Voice Document Checklist (25s):** Switch language to Tamil or keep English and ask: *"What do I need for licence renewal?"*. QueueLess reads out and displays the Coimbatore RTO checklist.
5. **One-Shot Crowd Fallback & Trust (20s):** Say *"85 people waiting at Coimbatore GH registration counter, 40 minutes"*, review the confirmation card, and inspect the **How is this calculated?** expander and **Community Reliability Feed**.

## Honest Limitations

- **Demonstration Data:** Pre-seeded locations, historical hourly curves, and initial token/crowd records are clearly labelled `DEMO DATA` for Coimbatore.
- **Estimate Formula:** Wait ranges use `(your token - current token) × rolling average service time per token` when staff data exists, or a recency-weighted median + historical hour blend for community reports. Real-world counters can still stall due to system outages or lunch breaks.
- **RTO Fees & Rules:** Document checklists mark fees as approximate and advise verifying on the official Parivahan / state transport portal.

## Dependencies & Future Work

- **Current Dependencies:** Browser Web Speech API support (best in Chromium/Chrome on `localhost` or `HTTPS`), staff adoption at pilot counters, and internet access for OpenStreetMap map tiles.
- **Future Work:**
  - Feature-phone / IVR voice call & WhatsApp voice-note gateway for citizens without smartphones (hooked into the notification & NLU layer).
  - Direct integration with official hospital/RTO token-dispenser APIs.
