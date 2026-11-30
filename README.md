# QueueLess – Voice-First Crowd Summary Intelligence

> **Don't wait in line. Know the line.**

## What QueueLess Does

QueueLess lets citizens check and report live waiting times across **10 Coimbatore locations** (hospitals, public offices, and restaurants) through natural voice or chat—returning a clear, 4-part summary instead of cluttered charts:

1. **Past-hour report count & last reported time**
2. **Present crowd status at this hour** (using median wait time to resist outliers, plus a separate outlier note when a report sharply diverges)
3. **Historical crowd data for this hour**
4. **General crowd trends** (built dynamically from collected hourly patterns, honestly stating when data for other hours is unavailable)

## Key Features

* **Voice-First + Multi-Turn Chatbot:** Ask *"How is the crowd at Coimbatore RTO?"* to display and hear the 4-part summary aloud, or report updates like *"Coimbatore GH is very crowded, 40 minutes wait"*. If details are vague or missing (e.g., *"hospital"* or *"heavily crowded"* without waiting minutes), the bot asks follow-up questions before saving.
* **16kHz `.wav` Voice Recorder with 2s Silence Auto-Stop:** Records clean PCM `.wav` audio in the browser, filters accidental short/silent taps, and automatically stops 2 seconds after you finish speaking.
* **Searchable 10-Location Dropdown + Manual Form:** Quickly search/pick any of the 10 Coimbatore locations and submit crowd updates directly.
* **Starts Completely Blank:** Initializes SQLite (`data/queueless.db`) with the 10 Coimbatore locations and zero fake crowd/history data.

## How to Run (Docker Compose)

```bash
docker compose up --build
```

Then open **http://localhost:3000**.

* **No `.env` or secret keys required to start:** The app starts, serves the UI on port `3000`, and runs text chat, crowd reporting, outlier checks, SQLite persistence, and browser voice output with zero API keys.
* **Optional Voice AI Keys:** See [`.env.example`](.env.example). If `SARVAM_API_KEY` or `GROQ_API_KEY` is not set, the UI displays a clear notice for voice transcription while text chat and all crowd summary features continue working using the built-in rule-based fallback.

## Local Development

```bash
npm install
npm run dev
```

* Frontend runs on `http://localhost:5173` (proxying `/api` to `http://localhost:3000`).
* Run unit tests (isolated in-memory SQLite): `npm test`
* Build for production: `npm run build`
