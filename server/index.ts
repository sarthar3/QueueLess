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

loadEnvFile();
seedDatabaseIfEmpty();

const app = express();
app.use(cors());
app.use(express.json({ limit: '10mb' }));

const PORT = Number(process.env.PORT ?? 3000);

app.get('/api/health', (_req, res) => {
  res.json({
    ok: true,
    groqConfigured: Boolean(getGroqApiKey()),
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
    try {
      const buf = req.body as Buffer;
      if (!Buffer.isBuffer(buf) || buf.length < 100) {
        res.status(400).json({ error: 'Empty audio recording.' });
        return;
      }

      const mimeType =
        (typeof req.headers['x-audio-mime'] === 'string' && req.headers['x-audio-mime']) ||
        (typeof req.headers['content-type'] === 'string' && req.headers['content-type']) ||
        'audio/webm';

      const result = await transcribeAudioWithGroq({
        audioBuffer: buf,
        mimeType,
      });

      res.json(result);
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Transcription failed';
      res.status(502).json({ error: message });
    }
  }
);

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
