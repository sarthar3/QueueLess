import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import type {
  CrowdLevel,
  CrowdReport,
  HistoricalHourPattern,
  LocationCategory,
  LocationRecord,
} from '../shared/types.js';

const customDbPath = process.env.QUEUELESS_DB_PATH?.trim();
const DATA_DIR = path.resolve(process.cwd(), 'data');

if (!customDbPath && !fs.existsSync(DATA_DIR)) {
  fs.mkdirSync(DATA_DIR, { recursive: true });
}

const DB_PATH = customDbPath || path.join(DATA_DIR, 'queueless.db');
export const db = new DatabaseSync(DB_PATH);

db.exec(`
  PRAGMA journal_mode = WAL;
  PRAGMA foreign_keys = ON;

  CREATE TABLE IF NOT EXISTS places (
    id TEXT PRIMARY KEY,
    name TEXT NOT NULL,
    aliases_json TEXT NOT NULL,
    category TEXT NOT NULL,
    address TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS crowd_reports (
    id TEXT PRIMARY KEY,
    location_id TEXT NOT NULL,
    crowd_level TEXT NOT NULL,
    wait_minutes INTEGER NOT NULL,
    note TEXT NOT NULL DEFAULT '',
    source TEXT NOT NULL DEFAULT 'manual',
    created_at TEXT NOT NULL,
    FOREIGN KEY (location_id) REFERENCES places(id) ON DELETE CASCADE
  );

  CREATE INDEX IF NOT EXISTS idx_crowd_reports_loc_time
    ON crowd_reports (location_id, created_at DESC);

  CREATE TABLE IF NOT EXISTS hourly_history (
    location_id TEXT NOT NULL,
    hour_of_day INTEGER NOT NULL,
    avg_wait_minutes REAL NOT NULL,
    sample_count INTEGER NOT NULL,
    PRIMARY KEY (location_id, hour_of_day),
    FOREIGN KEY (location_id) REFERENCES places(id) ON DELETE CASCADE
  );
`);

interface SeedPlace {
  id: string;
  name: string;
  aliases: string[];
  category: LocationCategory;
  address: string;
}

const SEED_PLACES: SeedPlace[] = [
  {
    id: 'coimbatore-gh',
    name: 'Coimbatore Government Hospital',
    aliases: ['Coimbatore GH', 'GH', 'Coimbatore Govt Hospital', 'CMCH'],
    category: 'hospital',
    address: 'Trichy Road, Gopalapuram, Coimbatore',
  },
  {
    id: 'psg-hospital',
    name: 'PSG Hospitals',
    aliases: ['PSG', 'PSG Hospital', 'Peelamedu Hospital'],
    category: 'hospital',
    address: 'Avinashi Road, Peelamedu, Coimbatore',
  },
  {
    id: 'ganga-hospital',
    name: 'Ganga Hospital',
    aliases: ['Ganga', 'Ganga Hospital'],
    category: 'hospital',
    address: 'Mettupalayam Road, Saibaba Colony, Coimbatore',
  },
  {
    id: 'coimbatore-rto',
    name: 'Coimbatore Central RTO',
    aliases: ['RTO', 'Central RTO', 'Coimbatore RTO', 'Regional Transport Office'],
    category: 'public_office',
    address: 'Balasundaram Road, ATT Colony, Coimbatore',
  },
  {
    id: 'passport-seva',
    name: 'Passport Seva Kendra (Gandhipuram)',
    aliases: ['Passport Office', 'PSK', 'Passport Seva', 'Gandhipuram Passport'],
    category: 'public_office',
    address: 'Dr Nanjappa Road, Gandhipuram, Coimbatore',
  },
  {
    id: 'taluk-office',
    name: 'Taluk Office (Coimbatore North)',
    aliases: ['Taluk', 'Taluk Office', 'Tahsildar Office'],
    category: 'public_office',
    address: 'Balasundaram Road, Pappanaickenpalayam, Coimbatore',
  },
  {
    id: 'coimbatore-corporation',
    name: 'Coimbatore Corporation Office',
    aliases: ['Corporation Office', 'CCMC', 'Town Hall Corporation', 'Corporation'],
    category: 'public_office',
    address: 'Big Bazaar Street, Town Hall, Coimbatore',
  },
  {
    id: 'annapoorna-rspuram',
    name: 'Sree Annapoorna (RS Puram)',
    aliases: ['Annapoorna', 'Sree Annapoorna', 'Annapoorna RS Puram'],
    category: 'restaurant',
    address: 'East Arokiasamy Road, RS Puram, Coimbatore',
  },
  {
    id: 'haribhavanam-peelamedu',
    name: 'Haribhavanam (Peelamedu)',
    aliases: ['Haribhavanam', 'Hari Bhavanam', 'Haribhavanam Peelamedu'],
    category: 'restaurant',
    address: 'Avinashi Road, Peelamedu, Coimbatore',
  },
  {
    id: 'anandhaas-gandhipuram',
    name: 'Shree Anandhaas (Gandhipuram)',
    aliases: ['Anandhaas', 'Shree Anandhaas', 'Anandas'],
    category: 'restaurant',
    address: 'Cross Cut Road, Gandhipuram, Coimbatore',
  },
];

export function seedDatabaseIfEmpty(): void {
  // Clean up any legacy pre-seeded demo reports/history so the app starts blank
  const demoRow = db
    .prepare("SELECT COUNT(*) as cnt FROM crowd_reports WHERE source = 'demo'")
    .get() as { cnt: number };
  if (demoRow.cnt > 0) {
    db.exec('DELETE FROM crowd_reports; DELETE FROM hourly_history;');
  }

  const row = db.prepare('SELECT COUNT(*) as cnt FROM places').get() as { cnt: number };
  if (row.cnt > 0) return;

  const insertPlace = db.prepare(`
    INSERT INTO places (id, name, aliases_json, category, address)
    VALUES (?, ?, ?, ?, ?)
  `);

  db.exec('BEGIN');
  try {
    for (const p of SEED_PLACES) {
      insertPlace.run(p.id, p.name, JSON.stringify(p.aliases), p.category, p.address);
    }
    db.exec('COMMIT');
  } catch (err) {
    db.exec('ROLLBACK');
    throw err;
  }
}

export function clearAllCrowdData(): void {
  db.exec(`
    DELETE FROM crowd_reports;
    DELETE FROM hourly_history;
  `);
  seedDatabaseIfEmpty();
}

export function getAllLocations(): LocationRecord[] {
  const rows = db.prepare('SELECT * FROM places ORDER BY name ASC').all() as Array<{
    id: string;
    name: string;
    aliases_json: string;
    category: LocationCategory;
    address: string;
  }>;

  return rows.map((row) => ({
    id: row.id,
    name: row.name,
    aliases: JSON.parse(row.aliases_json) as string[],
    category: row.category,
    address: row.address,
  }));
}

export function getReportsForLocation(locationId: string): CrowdReport[] {
  const rows = db
    .prepare(
      `SELECT r.*, p.name as location_name
       FROM crowd_reports r
       JOIN places p ON p.id = r.location_id
       WHERE r.location_id = ?
       ORDER BY r.created_at DESC`
    )
    .all(locationId) as Array<{
    id: string;
    location_id: string;
    location_name: string;
    crowd_level: CrowdLevel;
    wait_minutes: number;
    note: string;
    source: 'voice' | 'manual' | 'demo';
    created_at: string;
  }>;

  return rows.map((row) => ({
    id: row.id,
    locationId: row.location_id,
    locationName: row.location_name,
    crowdLevel: row.crowd_level,
    waitMinutes: row.wait_minutes,
    note: row.note,
    source: row.source,
    createdAt: row.created_at,
  }));
}

export function getHourlyHistoryForLocation(locationId: string): HistoricalHourPattern[] {
  const rows = db
    .prepare(
      `SELECT location_id, hour_of_day, avg_wait_minutes, sample_count
       FROM hourly_history
       WHERE location_id = ?
       ORDER BY hour_of_day ASC`
    )
    .all(locationId) as Array<{
    location_id: string;
    hour_of_day: number;
    avg_wait_minutes: number;
    sample_count: number;
  }>;

  return rows.map((row) => ({
    locationId: row.location_id,
    hourOfDay: row.hour_of_day,
    avgWaitMinutes: row.avg_wait_minutes,
    sampleCount: row.sample_count,
  }));
}

export function addCrowdReport(params: {
  locationId: string;
  crowdLevel: CrowdLevel;
  waitMinutes: number;
  note?: string;
  source: 'voice' | 'manual';
}): CrowdReport {
  const id = `rep-${crypto.randomUUID().slice(0, 8)}`;
  const now = new Date();
  const createdAt = now.toISOString();
  const currentHour = Number(
    now.toLocaleString('en-US', {
      hour: 'numeric',
      hour12: false,
      timeZone: 'Asia/Kolkata',
    })
  ) % 24;
  const wait = Math.max(0, Math.round(params.waitMinutes));
  const note = (params.note ?? '').trim();

  db.prepare(
    `INSERT INTO crowd_reports (id, location_id, crowd_level, wait_minutes, note, source, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?)`
  ).run(id, params.locationId, params.crowdLevel, wait, note, params.source, createdAt);

  // Update the hourly historical bucket so historical & general trends build from user reports
  const existingHour = db
    .prepare(
      `SELECT avg_wait_minutes, sample_count
       FROM hourly_history
       WHERE location_id = ? AND hour_of_day = ?`
    )
    .get(params.locationId, currentHour) as
    | { avg_wait_minutes: number; sample_count: number }
    | undefined;

  if (existingHour) {
    const newCount = existingHour.sample_count + 1;
    const newAvg =
      (existingHour.avg_wait_minutes * existingHour.sample_count + wait) / newCount;
    db.prepare(
      `UPDATE hourly_history
       SET avg_wait_minutes = ?, sample_count = ?
       WHERE location_id = ? AND hour_of_day = ?`
    ).run(Math.round(newAvg * 10) / 10, newCount, params.locationId, currentHour);
  } else {
    db.prepare(
      `INSERT INTO hourly_history (location_id, hour_of_day, avg_wait_minutes, sample_count)
       VALUES (?, ?, ?, 1)`
    ).run(params.locationId, currentHour, wait);
  }

  const place = db
    .prepare('SELECT name FROM places WHERE id = ?')
    .get(params.locationId) as { name: string } | undefined;

  return {
    id,
    locationId: params.locationId,
    locationName: place?.name,
    crowdLevel: params.crowdLevel,
    waitMinutes: wait,
    note,
    source: params.source,
    createdAt,
  };
}
