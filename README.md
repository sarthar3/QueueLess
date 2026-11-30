# QueueLess – Voice-First Crowd Intelligence

> **Don't wait in line. Know the line.**

QueueLess is a voice-first crowd intelligence platform that lets citizens check and report live waiting times across public offices, hospitals, and restaurants in Coimbatore through natural voice or text conversations.

Instead of cluttered charts or outdated estimations, QueueLess generates a structured **4-part crowd intelligence summary** that computes real-time crowd levels using median wait times, isolates outliers, and builds dynamic historical patterns directly from community reports.

---

## The 4-Part Crowd Intelligence Summary

For any supported location, QueueLess delivers an honest, structured 4-part summary:

1. **Past-Hour Activity & Latest Timestamp:**
   Reports the total count of user submissions in the past 60 minutes and the exact time of the latest update (e.g., `5:08 PM IST`), or explicitly marks `null` when no data is recorded.
2. **Present Crowd Status (Median-Driven):**
   Calculates the expected waiting time using the **median** of recent reports to eliminate distortion from extreme claims, classifies the crowd level (`less`, `moderate`, or `very crowded`), and flags a separate **outlier alert** if an individual report sharply disagrees with the consensus.
3. **Historical Crowd Baseline for the Hour:**
   Dynamically aggregates hourly wait times across past submissions to report the expected crowd pattern for the current hour of the day.
4. **General Crowd Trends:**
   Identifies the venue's typical peak and low-crowd time windows across the day, or transparently reports *"No required data found"* when data for other hours is still being gathered.

---

## Key Features

### 1. Voice-First Conversational Interface
* **In-Browser Audio Capture:** Records 16kHz mono PCM `.wav` audio directly in the browser via Web Audio API.
* **Smart Voice Activity Detection (VAD):** Employs peak amplitude and RMS energy thresholds to automatically stop recording after 2 seconds of silence, or after 4.5 seconds if no speech is detected.
* **Accidental Tap Guardrails:** Filters out micro-taps (<600ms) and silent clicks with helpful feedback.

### 2. Dual-Engine Speech-to-Text (STT)
* **Sarvam AI (`saarika:v2.5`):** High-precision speech recognition optimized for Indian English accents and regional nuances.
* **Groq Whisper (`whisper-large-v3-turbo` / `whisper-large-v3`):** Automatic failover provider if Sarvam is unavailable or encounters an error.
* **Hallucination Filtering:** Automatically drops common silent-audio hallucination artifacts (e.g., *"thank you"*, *"thanks for watching"*).

### 3. Multi-Turn Conversational NLU & Disambiguation
* **Dual NLU Pipeline:** Seamlessly uses Groq LLM (`openai/gpt-oss-120b` / `openai/gpt-oss-20b`) for advanced multi-turn dialogue, or an internal rule-based and fuzzy keyword matching engine when running without API keys.
* **Ambiguity Resolution:** When a location is vague (e.g., *"How is the hospital?"*), the assistant asks for clarification and displays interactive candidate selection chips.
* **Guided Reporting:** If a user reports a crowd level without specifying wait time (e.g., *"Coimbatore GH is super crowded"*), the bot asks for the estimated waiting minutes while preserving context across turns.
* **Out-of-Scope Protection:** Politely declines non-crowd queries (e.g., appointment bookings, document requirements, weather, general trivia) and gently guides users back to crowd status checks.
* **Concise Voice Confirmation:** When a crowd report is submitted, the assistant responds with a short confirmation without reading out lengthy general trends aloud.

### 4. Low-Latency Neural Text-to-Speech (TTS) & Pipelining
* **Sarvam AI Neural TTS (`bulbul:v3`):** Clear, natural-sounding Indian English voice (`priya`).
* **Sentence-Chunked Audio Pipelining:** Splits longer summaries into natural sentence chunks and prefetches the next chunk while the current chunk plays, eliminating initial response lag.
* **Browser Speech Synthesis Fallback:** Automatically switches to native browser `speechSynthesis` (`en-IN`) when running in keyless mode or if network requests fail.
* **Full Audio Control:** Includes a dedicated **Read Summary Aloud** button, an instant **Stop Reading** button, and a global **Voice On / Muted** toggle.

### 5. Searchable Location Directory & Status Badges
* Instant search and filtering across the 10 Coimbatore locations by venue name, address, or category.
* Real-time visual status badges indicating live conditions: `Less crowd`, `Moderate`, `Very crowded`, or `No recent data`.

### 6. Interactive Direct Reporting Form
* Alternative manual reporting form on every location card to select crowd levels (`Less Crowd`, `Moderate Crowd`, `Very Crowded`), enter waiting time in minutes, and submit optional observational notes.

### 7. Clean-Slate SQLite Persistence
* Built on Node.js native `node:sqlite` (`DatabaseSync`) with Write-Ahead Logging (WAL) enabled for fast, reliable storage.
* **Zero Fake Data:** Starts cleanly with the 10 real Coimbatore locations and zero pre-filled crowd reports, ensuring historical trends reflect genuine user input.
* **One-Click Reset:** Header includes a **Clear All Data** button to reset SQLite records to a clean slate at any time.

### 8. Keyless Mode Out of the Box
* Starts and functions completely without requiring an `.env` file or external API keys.
* The directory, manual reports, 4-part crowd summaries, median calculations, outlier detection, text chat NLU, and browser voice synthesis are fully operational in keyless mode.

---

## Supported Locations (Coimbatore)

QueueLess covers 10 prominent public locations across three categories:

| Category | Location Name | Address |
|---|---|---|
| **Hospitals** | Coimbatore Government Hospital | Trichy Road, Gopalapuram, Coimbatore |
| **Hospitals** | PSG Hospitals | Avinashi Road, Peelamedu, Coimbatore |
| **Hospitals** | Ganga Hospital | Mettupalayam Road, Saibaba Colony, Coimbatore |
| **Public Offices** | Coimbatore Central RTO | Balasundaram Road, ATT Colony, Coimbatore |
| **Public Offices** | Passport Seva Kendra (Gandhipuram) | Dr Nanjappa Road, Gandhipuram, Coimbatore |
| **Public Offices** | Taluk Office (Coimbatore North) | Balasundaram Road, Pappanaickenpalayam, Coimbatore |
| **Public Offices** | Coimbatore Corporation Office | Big Bazaar Street, Town Hall, Coimbatore |
| **Restaurants** | Sree Annapoorna (RS Puram) | East Arokiasamy Road, RS Puram, Coimbatore |
| **Restaurants** | Haribhavanam (Peelamedu) | Avinashi Road, Peelamedu, Coimbatore |
| **Restaurants** | Shree Anandhaas (Gandhipuram) | Cross Cut Road, Gandhipuram, Coimbatore |

---

## Operating Modes & API Configuration

QueueLess works out of the box with zero external dependencies, or can be augmented with cloud AI keys:

| Mode | Configuration | Capabilities |
|---|---|---|
| **Keyless Mode** *(Default)* | Zero `.env` or keys required | Full UI, 10-location directory, manual reports, 4-part crowd summaries, median calculations, outlier detection, text chat assistant (rule-based NLU), browser speech synthesis (`en-IN`), SQLite persistence. |
| **Full AI Mode** | Add `SARVAM_API_KEY` and/or `GROQ_API_KEY` | Everything above plus **Sarvam AI** Indian-English voice input (`saarika:v2.5`) & neural voice synthesis (`bulbul:v3`), and **Groq** conversational LLM (`openai/gpt-oss-120b`) + Whisper STT fallback. |

### Adding API Keys (Optional)

Create a `.env` file in the root directory:

```bash
# Copy example configuration
cp .env.example .env
```

Set your keys inside `.env`:
```env
PORT=3000
SARVAM_API_KEY=your_sarvam_api_key_here
GROQ_API_KEY=your_groq_api_key_here
```

---

## Getting Started

### Option 1: Run with Docker Compose (Recommended)

**Prerequisite:** Docker Desktop installed and running.

1. **Clone the repository:**
   ```bash
   git clone https://github.com/sarthar3/QueueLess
   cd QueueLess
   ```
2. *(Optional)* Create `.env` and add API keys if using cloud voice AI.
3. **Build and start the container:**
   ```bash
   docker compose up --build
   ```
4. **Open in browser:** Access the app at **http://localhost:3000**.

---

### Option 2: Run Locally with Node.js

**Prerequisite:** Node.js **22+** installed.

1. **Clone and install dependencies:**
   ```bash
   git clone https://github.com/sarthar3/QueueLess
   cd QueueLess
   npm install
   ```
2. *(Optional)* Configure `.env` with API keys.
3. **Start development mode:**
   ```bash
   npm run dev
   ```
   * App UI: **http://localhost:5173** (proxies `/api` requests to backend on port 3000).
4. **Production build and start:**
   ```bash
   npm run build
   npm start
   ```
   * Production server runs at **http://localhost:3000**.

---

## Testing

The project includes an automated test suite verifying NLU parsing, location matching, summary generation, outlier detection, multi-turn state retention, audio encoders, and speech chunking. Tests execute against an isolated in-memory SQLite database (`:memory:`) to protect persistent data:

```bash
npm test
```
