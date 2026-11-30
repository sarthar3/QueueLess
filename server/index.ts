import fs from 'node:fs';
import path from 'node:path';
import cors from 'cors';
import express from 'express';
import type { CrowdLevel, VoiceInterpretRequest } from '../shared/types.js';
import {
  addCrowdReport,
  clearAllCrowdData,
  getAllLocations,
  seedDatabaseIfEmpty,
} from './db.js';
import {
  getGroqApiKey,
  loadEnvFile,
  transcribeAudioWithGroq,
} from './groq.js';
import {
  buildAllLocationSummaries,
  buildLocationSummary,
} from './intelligence.js';
import { interpretVoiceTurn } from './nlu.js';
import {
  getSarvamApiKey,
  synthesizeSpeechWithSarvam,
  transcribeAudioWithSarvam,
} from './sarvam.js';

loadEnvFile();
seedDatabaseIfEmpty();

const app = express();
app.use(cors());
app.use(express.json({ limit: '10mb' }));

const PORT = Number(process.env.PORT ?? 3000);

app.get('/api/health', (_req, res) => {
  const groqConfigured = Boolean(getGroqApiKey());
  const sarvamConfigured = Boolean(getSarvamApiKey());
  res.json({
    ok: true,
    groqConfigured,
    sarvamConfigured,
    voiceInputConfigured: sarvamConfigured || groqConfigured,
    timestamp: new Date().toISOString(),
  });
});

app.get('/api/locations', (_req, res) => {
  const summaries = buildAllLocationSummaries();
  res.json({ locations: summaries });
});

app.get('/api/locations/:id/summary', (req, res) => {
  const loc = getAllLocations().find((l) => l.id === req.params.id);
  if (!loc) {
    res.status(404).json({ error: 'Location not found.' });
    return;
  }
  res.json({ summary: buildLocationSummary(loc) });
});

app.post('/api/reports', (req, res) => {
  const { locationId, crowdLevel, waitMinutes, note = '' } = req.body as {
    locationId?: string;
    crowdLevel?: CrowdLevel;
    waitMinutes?: number;
    note?: string;
  };

  if (
    !locationId ||
    !crowdLevel ||
    !['less', 'moderate', 'heavy'].includes(crowdLevel) ||
    typeof waitMinutes !== 'number' ||
    Number.isNaN(waitMinutes) ||
    waitMinutes < 0
  ) {
    res.status(400).json({
      error: 'Valid locationId, crowdLevel (less|moderate|heavy), and waitMinutes are required.',
    });
    return;
  }

  const loc = getAllLocations().find((l) => l.id === locationId);
  if (!loc) {
    res.status(404).json({ error: 'Location not found.' });
    return;
  }

  const report = addCrowdReport({
    locationId,
    crowdLevel,
    waitMinutes,
    note,
    source: 'manual',
  });

  const summary = buildLocationSummary(loc);
  res.status(201).json({ report, summary });
});

app.post(
  '/api/voice/transcribe',
  express.raw({ type: ['audio/*', 'application/octet-stream'], limit: '10mb' }),
  async (req, res) => {
    const buf = req.body as Buffer;
    if (!Buffer.isBuffer(buf) || buf.length < 100) {
      res.status(400).json({ error: 'Empty audio recording.' });
      return;
    }

    const mimeType =
      (typeof req.headers['x-audio-mime'] === 'string' && req.headers['x-audio-mime']) ||
      (typeof req.headers['content-type'] === 'string' && req.headers['content-type']) ||
      'audio/wav';

    // Try Sarvam AI first for Indian English; fall back to Groq Whisper if missing or failed
    if (getSarvamApiKey()) {
      try {
        const sarvamRes = await transcribeAudioWithSarvam({
          audioBuffer: buf,
          mimeType,
        });
        res.json({ ...sarvamRes, provider: 'sarvam' });
        return;
      } catch (err) {
        console.warn('Sarvam STT failed, falling back to Groq Whisper:', err);
      }
    }

    try {
      const groqRes = await transcribeAudioWithGroq({
        audioBuffer: buf,
        mimeType,
      });
      res.json({ ...groqRes, provider: 'groq' });
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Transcription failed';
      res.status(502).json({ error: message });
    }
  }
);

app.post('/api/voice/speak', async (req, res) => {
  const { text } = req.body as { text?: string };
  if (!text || typeof text !== 'string' || !text.trim()) {
    res.status(400).json({ error: 'text is required.' });
    return;
  }

  const audio = await synthesizeSpeechWithSarvam(text.trim());
  if (!audio) {
    res.status(502).json({ error: 'Sarvam TTS unavailable' });
    return;
  }

  res.setHeader('Content-Type', audio.contentType);
  res.send(audio.audioBuffer);
});

app.post('/api/voice/interpret', async (req, res) => {
  const payload = req.body as VoiceInterpretRequest;
  if (!payload || typeof payload.text !== 'string') {
    res.status(400).json({ error: 'text is required.' });
    return;
  }

  const result = await interpretVoiceTurn(payload);
  res.json(result);
});

app.post('/api/demo/reset', (_req, res) => {
  clearAllCrowdData();
  res.json({ ok: true, locations: buildAllLocationSummaries() });
});

const distDir = path.resolve(process.cwd(), 'dist');
if (fs.existsSync(path.join(distDir, 'index.html'))) {
  app.use(express.static(distDir));
  app.use((_req, res) => {
    res.sendFile(path.join(distDir, 'index.html'));
  });
}

app.listen(PORT, () => {
  console.log(`QueueLess server listening on http://localhost:${PORT}`);
});
