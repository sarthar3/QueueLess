# QueueLess – Voice-First Crowd Summary Intelligence

> **Don't wait in line. Know the line.**

> **Prototype Note:** This is an early working prototype currently limited to **10 locations in Coimbatore** (hospitals, public offices, and restaurants) in **English**. It starts completely blank (no pre-filled fake reports) and is designed to be extended to more cities, venues, and regional languages (such as Tamil and Hindi) in the full version.

---

## What QueueLess Does

Instead of cluttered charts or static token math, QueueLess lets citizens check and report live waiting times through natural voice or chat and returns a concise **4-part summary** for each place:

1. **Past-hour report count & last reported time**
2. **Present crowd status at this hour** (using the **median** waiting time so outliers don't skew the headline, plus a separate outlier note if a report sharply disagrees)
3. **Historical crowd data for this hour** (built dynamically as user reports are collected)
4. **General crowd trends** (honestly states when data for other hours is not available yet)

### Key Features
* **Voice-First + Multi-Turn Chatbot:** Ask *"How is the crowd at Coimbatore RTO?"* to see and hear the summary aloud, or report *"Coimbatore GH is very crowded, 40 minutes wait"*. If details are vague or missing (e.g., *"the hospital"* or *"heavily crowded"* without waiting minutes), the bot asks follow-up questions before saving.
* **Smart Audio Capture:** Records 16kHz `.wav` audio in the browser, ignores accidental short/silent taps, and automatically stops 2 seconds after you finish speaking.
* **Low-Latency Pipelined Speech:** Splits long summaries into sentence chunks and prefetches ahead so voice playback starts quickly, with a **Stop Reading** button to silence playback anytime.
* **Searchable Location Dropdown & Manual Form:** Filter the 10 Coimbatore locations and submit crowd updates directly.

---

## API Keys & `.env` Setup (Read This First)

QueueLess **starts and runs out of the box with zero `.env` file and zero API keys**, or you can add keys for full Sarvam AI + Groq AI voice & chat:

| Mode | What Works |
|---|---|
| **Without `.env` / API Keys** *(Default)* | Main UI, 10-location search dropdown, 4-part crowd summaries, SQLite persistence, manual crowd reporting, outlier checks, **text chat** (using built-in rule-based NLU fallback), and browser voice output (`speechSynthesis`). Clicking **Tap to Speak** shows a `"No speech API key is set"` notice. |
| **With `.env` API Keys** *(Full AI)* | Everything above **plus** **Sarvam AI** (`saarika:v2.5` Indian-English voice input & `bulbul:v3` neural voice output) and **Groq** (`openai/gpt-oss-120b` multi-turn chatbot + Whisper STT fallback). |

### How to Add API Keys (Optional)
Inside the cloned `QueueLess` folder (next to `package.json` and `docker-compose.yml`), create a `.env` file from `.env.example`:

**Windows (PowerShell):**
```powershell
Copy-Item .env.example .env
```

**macOS / Linux:**
```bash
cp .env.example .env
```

Open `.env` and add your keys (even adding just one of them enables voice input):
```env
PORT=3000
SARVAM_API_KEY=your_sarvam_api_key_here
GROQ_API_KEY=your_groq_api_key_here
```

---

## How to Run the Prototype

### Approach 1: Run with Docker Compose (Recommended)
**Prerequisite:** Docker Desktop installed and running.

1. **Clone the repository:**
   ```bash
   git clone https://github.com/sarthar3/QueueLess
   cd QueueLess
   ```
2. *(Optional)* Create `.env` and add your `SARVAM_API_KEY` / `GROQ_API_KEY` (see above). Skip this step to run in keyless mode.
3. **Build and start the container:**
   ```bash
   docker compose up --build
   ```
4. **Open the app:** Go to **http://localhost:3000** in your browser.

---

### Approach 2: Run Locally with Node.js (Without Docker)
**Prerequisite:** Node.js **22+** installed.

1. **Clone the repository:**
   ```bash
   git clone https://github.com/sarthar3/QueueLess
   cd QueueLess
   ```
2. **Install dependencies:**
   ```bash
   npm install
   ```
3. *(Optional)* Create `.env` and add your `SARVAM_API_KEY` / `GROQ_API_KEY` (see above). Skip this step to run in keyless mode.
4. **Start the app in development mode:**
   ```bash
   npm run dev
   ```
5. **Open the app:** Go to **http://localhost:5173** in your browser.

*(Optional)* Other useful commands:
* **Run production build locally on port 3000:**
  ```bash
  npm run build
  npm start
  ```
* **Run unit tests (uses an isolated in-memory SQLite DB):**
  ```bash
  npm test
  ```

---

## Currently Supported Prototype Locations (10 in Coimbatore)

* **Hospitals:** Coimbatore Government Hospital, PSG Hospitals, Ganga Hospital
* **Public Offices:** Coimbatore Central RTO, Passport Seva Kendra (Gandhipuram), Taluk Office (Coimbatore North), Coimbatore Corporation Office
* **Restaurants:** Sree Annapoorna (RS Puram), Haribhavanam (Peelamedu), Shree Anandhaas (Gandhipuram)

*Future full-app roadmap: expand location coverage beyond 10 venues, add Tamil/Hindi/Tanglish/Hinglish voice support, and separate weekday/weekend/holiday crowd curves.*
