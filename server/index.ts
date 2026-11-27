import crypto from 'node:crypto';
import path from 'node:path';
import cors from 'cors';
import express from 'express';
import type { LanguageCode, QueueReport, VoiceInterpretRequest } from '../shared/types.js';
import { db, getAllLocations, getRecentReports, seedDatabaseIfEmpty } from './db.js';
import { buildLocationSummaries, evaluateNewReport } from './intelligence.js';
import { interpretVoiceInput } from './nlu.js';

seedDatabaseIfEmpty();

const app = express();
app.use(cors());
app.use(express.json());

const PORT = Number(process.env.PORT ?? 3001);

app.get('/api/health', (_req, res) => {
  res.json({ ok: true, timestamp: new Date().toISOString() });
});

app.get('/api/locations', (req, res) => {
  const lat = req.query.lat ? Number(req.query.lat) : 11.0168;
  const lng = req.query.lng ? Number(req.query.lng) : 76.9558;
  const category = typeof req.query.category === 'string' ? req.query.category : '';
  const q = typeof req.query.q === 'string' ? req.query.q.trim().toLowerCase() : '';

  let summaries = buildLocationSummaries(lat, lng);

  if (category && category !== 'all') {
    summaries = summaries.filter((s) => s.category === category);
  }

  if (q) {
    summaries = summaries.filter(
      (s) =>
        s.name.toLowerCase().includes(q) ||
        s.address.toLowerCase().includes(q) ||
        s.aliases.some((a) => a.toLowerCase().includes(q)) ||
        s.departments.some((d) => d.toLowerCase().includes(q))
    );
  }

  res.json({ locations: summaries });
});

app.get('/api/reports', (req, res) => {
  const limit = req.query.limit ? Math.min(100, Number(req.query.limit)) : 30;
  const reports = getRecentReports(limit);
  res.json({ reports });
});

app.post('/api/reports', (req, res) => {
  const {
    locationId,
    department,
    queueSize,
    waitMinutes,
    language = 'en',
    rawText = '',
    source = 'manual',
    sessionId = 'web-user',
  } = req.body as {
    locationId?: string;
    department?: string;
    queueSize?: number;
    waitMinutes?: number;
    language?: LanguageCode;
    rawText?: string;
    source?: 'voice' | 'manual';
    sessionId?: string;
  };

  if (
    !locationId ||
    !department ||
    typeof queueSize !== 'number' ||
    typeof waitMinutes !== 'number' ||
    Number.isNaN(queueSize) ||
    Number.isNaN(waitMinutes)
  ) {
    res.status(400).json({
      error: 'locationId, department, queueSize, and waitMinutes are required.',
    });
    return;
  }

  const locations = getAllLocations();
  const loc = locations.find((l) => l.id === locationId);
  if (!loc) {
    res.status(404).json({ error: 'Location not found.' });
    return;
  }

  const evalRes = evaluateNewReport({
    locationId,
    department,
    queueSize,
    waitMinutes,
    sessionId,
  });

  const id = `rep-${crypto.randomUUID().slice(0, 8)}`;
  const createdAt = new Date().toISOString();

  db.prepare(
    `INSERT INTO queue_reports
     (id, location_id, department, queue_size, wait_minutes, language, raw_text, source, session_id, status, flag_reason, is_demo, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, ?)`
  ).run(
    id,
    locationId,
    department,
    Math.round(queueSize),
    Math.round(waitMinutes),
    language,
    rawText || `Submitted via ${source}`,
    source,
    sessionId,
    evalRes.status,
    evalRes.flagReason,
    createdAt
  );

  const report: QueueReport = {
    id,
    locationId,
    locationName: loc.name,
    department,
    queueSize: Math.round(queueSize),
    waitMinutes: Math.round(waitMinutes),
    language,
    rawText: rawText || `Submitted via ${source}`,
    source,
    sessionId,
    status: evalRes.status,
    flagReason: evalRes.flagReason,
    isDemo: false,
    createdAt,
  };

  const updatedLocation = buildLocationSummaries().find((s) => s.id === locationId);

  res.status(201).json({ report, updatedLocation });
});

app.post('/api/voice/interpret', (req, res) => {
  const payload = req.body as VoiceInterpretRequest;
  if (!payload || typeof payload.text !== 'string') {
    res.status(400).json({ error: 'text is required' });
    return;
  }

  const response = interpretVoiceInput(payload);
  res.json(response);
});

app.post('/api/demo/reset', (_req, res) => {
  db.exec('DELETE FROM queue_reports; DELETE FROM historical_patterns; DELETE FROM locations;');
  seedDatabaseIfEmpty();
  res.json({ ok: true });
});

if (process.env.NODE_ENV === 'production') {
  const distDir = path.resolve(process.cwd(), 'dist');
  app.use(express.static(distDir));
  app.get('/{*splat}', (_req, res) => {
    res.sendFile(path.join(distDir, 'index.html'));
  });
}

app.listen(PORT, () => {
  console.log(`QueueLess API listening on http://localhost:${PORT}`);
});
