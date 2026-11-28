import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import cors from 'cors';
import express from 'express';
import type {
  CounterStatus,
  LanguageCode,
  QueueReport,
  VoiceInterpretRequest,
} from '../shared/types.js';
import {
  db,
  getAllLocations,
  getRecentReports,
  seedDatabaseIfEmpty,
  upsertStaffCounterUpdate,
} from './db.js';
import {
  buildLocationSummaries,
  computeCitizenTokenEstimate,
  evaluateNewReport,
} from './intelligence.js';
import { interpretVoiceInput, loadChecklists } from './nlu.js';

seedDatabaseIfEmpty();

const app = express();
app.use(cors());
app.use(express.json());

const PORT = Number(process.env.PORT ?? 3000);
const STAFF_PIN = process.env.STAFF_PIN ?? '1234';

// Server-Sent Events (SSE) clients for real-time staff/citizen updates
const sseClients = new Set<express.Response>();

function broadcastEvent(event: string, data: unknown): void {
  const payload = `event: ${event}\ndata: ${JSON.stringify(data)}\n\n`;
  for (const client of sseClients) {
    try {
      client.write(payload);
    } catch {
      sseClients.delete(client);
    }
  }
}

app.get('/api/health', (_req, res) => {
  res.json({ ok: true, timestamp: new Date().toISOString() });
});

app.get('/api/events', (req, res) => {
  res.setHeader('Content-Type', 'text/event-stream');
  res.setHeader('Cache-Control', 'no-cache');
  res.setHeader('Connection', 'keep-alive');
  res.flushHeaders?.();
  res.write(`event: connected\ndata: ${JSON.stringify({ ok: true })}\n\n`);

  sseClients.add(res);
  req.on('close', () => {
    sseClients.delete(res);
  });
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

app.get('/api/checklists', (_req, res) => {
  res.json({ checklists: loadChecklists() });
});

app.get('/api/token-estimate', (req, res) => {
  const locationId = typeof req.query.locationId === 'string' ? req.query.locationId : '';
  const department = typeof req.query.department === 'string' ? req.query.department : undefined;
  const myToken = Number(req.query.myToken);

  if (!locationId || Number.isNaN(myToken) || myToken < 0) {
    res.status(400).json({ error: 'Valid locationId and myToken are required.' });
    return;
  }

  const estimate = computeCitizenTokenEstimate({ locationId, department, myToken });
  if (!estimate) {
    res.status(404).json({ error: 'Location not found.' });
    return;
  }

  res.json({ estimate });
});

app.post('/api/staff/verify-pin', (req, res) => {
  const { pin } = req.body as { pin?: string };
  if (pin === STAFF_PIN) {
    res.json({ ok: true });
    return;
  }
  res.status(401).json({ ok: false, error: 'Invalid staff PIN' });
});

app.post('/api/staff/update', (req, res) => {
  const {
    locationId,
    counterName = 'Counter 1',
    department,
    currentToken = null,
    status = 'open',
    statusNote = null,
  } = req.body as {
    locationId?: string;
    counterName?: string;
    department?: string;
    currentToken?: number | null;
    status?: CounterStatus;
    statusNote?: string | null;
  };

  if (!locationId || !department) {
    res.status(400).json({ error: 'locationId and department are required.' });
    return;
  }

  const update = upsertStaffCounterUpdate({
    locationId,
    counterName,
    department,
    currentToken: typeof currentToken === 'number' ? currentToken : null,
    status,
    statusNote,
  });

  broadcastEvent('queue_update', { type: 'staff_update', update });
  res.status(201).json({ update });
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
  broadcastEvent('queue_update', { type: 'community_report', report });

  res.status(201).json({ report, updatedLocation });
});

app.post('/api/voice/interpret', (req, res) => {
  const payload = req.body as VoiceInterpretRequest;
  if (!payload || typeof payload.text !== 'string') {
    res.status(400).json({ error: 'text is required' });
    return;
  }

  const response = interpretVoiceInput(payload);
  if (response.staffUpdate) {
    broadcastEvent('queue_update', { type: 'staff_update', update: response.staffUpdate });
  } else if (response.submittedReport) {
    broadcastEvent('queue_update', { type: 'community_report', report: response.submittedReport });
  }

  res.json(response);
});

app.post('/api/demo/reset', (_req, res) => {
  db.exec(`
    DELETE FROM staff_token_history;
    DELETE FROM staff_counters;
    DELETE FROM queue_reports;
    DELETE FROM historical_patterns;
    DELETE FROM locations;
  `);
  seedDatabaseIfEmpty();
  broadcastEvent('queue_update', { type: 'demo_reset' });
  res.json({ ok: true });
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
