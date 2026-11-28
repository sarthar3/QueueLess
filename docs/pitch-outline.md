# QueueLess – Pitch Outline (India Runs on Voice)

## 1. Problem
- Indian public offices (RTOs, government hospitals, taluk offices, banks) run on physical queues and local token boards.
- Citizens waste 1–4 hours waiting blindly, often discovering at the counter that a document is missing or the counter closed for lunch.
- Text-heavy English apps exclude senior citizens and regional-language speakers.

## 2. Users
- **Citizens:** Patients, commuters, senior citizens, and daily-wage workers who need fast answers in English, Tamil, Hindi, Telugu, or Tanglish/Hinglish.
- **Counter Staff:** Busy clerks and hospital receptionists who cannot type long forms but can speak one sentence between tokens.

## 3. Solution (Voice-First Flow)
- **Staff Voice Update:** Clerk speaks *"Counter 3 serving token 45"* or *"Counter 2 closed for lunch"* → real-time broadcast updates all waiting citizens and recalculates rolling service time per token.
- **Citizen Token Check:** Citizen speaks *"I'm token 78 at Coimbatore RTO, licence renewal"* → hears an honest wait **range** (e.g., `about 35–50 min`) in their chosen language and can enable a spoken/in-app **"Notify me"** alert.
- **Voice Document Checklist:** Citizen asks *"What do I need for licence renewal?"* → hears required documents and steps in English, Tamil, Hindi, or Telugu before even joining the line.
- **Community Fallback + Trust Layer:** Where staff haven't onboarded yet, community reports fill the gap with outlier/duplicate filtering, expiry (>120m), and clear `Verified by staff` vs `Community report` badges.

## 4. What It Depends On
- Browser Web Speech API (`en-IN`, `ta-IN`, `hi-IN`, `te-IN`) on `localhost` or `HTTPS`, with instant typed fallback when mic is unavailable.
- Staff adoption at pilot counters (incentivized by fewer "When is my turn?" interruptions at the desk).
- Internet connectivity for live sync and map tiles.

## 5. Launch Plan
1. **Pilot (Weeks 1–4):** Deploy at one high-footfall site in Coimbatore (Coimbatore Central RTO or Coimbatore Government Hospital OPD) with 2–3 counter clerks using Staff Mode on a desk tablet/phone.
2. **Staff Onboarding & Posters:** Place QR/voice-prompt posters in Tamil & English at the waiting area so citizens check their turn without crowding the counter.
3. **City Scale (Months 2–4):** Expand across Coimbatore taluk offices, banks, and partner clinics.
4. **Phase 2 – Feature-Phone & IVR:** Add missed-call / IVR voice-bot and WhatsApp voice-note alerts for citizens without smartphones.

## 6. Honest Risks
- **Noisy environments:** Crowded hospitals/RTOs reduce mic accuracy → mitigated via confidence threshold checks, repeat prompts, and one-tap transcript editing.
- **Staff fatigue:** Clerks forgetting to update tokens → mitigated by 1-sentence voice updates and automatic fallback to community reports.
- **Browser speech support variance:** Non-Chromium browsers may lack `SpeechRecognition` → mitigated by automatic detection and seamless typed input.
