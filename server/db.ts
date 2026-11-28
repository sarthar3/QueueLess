import fs from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import type {
  CounterStatus,
  HistoricalPattern,
  LocationCategory,
  LocationRecord,
  QueueReport,
  StaffCounterUpdate,
} from '../shared/types.js';

const DATA_DIR = path.resolve(process.cwd(), 'data');
if (!fs.existsSync(DATA_DIR)) {
  fs.mkdirSync(DATA_DIR, { recursive: true });
}

const DB_PATH = path.join(DATA_DIR, 'queueless.db');
export const db = new DatabaseSync(DB_PATH);

db.exec(`
  PRAGMA journal_mode = WAL;
  PRAGMA foreign_keys = ON;

  CREATE TABLE IF NOT EXISTS locations (
    id TEXT PRIMARY KEY,
    name TEXT NOT NULL,
    aliases_json TEXT NOT NULL,
    category TEXT NOT NULL,
    address TEXT NOT NULL,
    city TEXT NOT NULL,
    lat REAL NOT NULL,
    lng REAL NOT NULL,
    departments_json TEXT NOT NULL,
    is_demo INTEGER NOT NULL DEFAULT 1
  );

  CREATE TABLE IF NOT EXISTS queue_reports (
    id TEXT PRIMARY KEY,
    location_id TEXT NOT NULL,
    department TEXT NOT NULL,
    queue_size INTEGER NOT NULL,
    wait_minutes INTEGER NOT NULL,
    language TEXT NOT NULL DEFAULT 'en',
    raw_text TEXT NOT NULL DEFAULT '',
    source TEXT NOT NULL DEFAULT 'manual',
    session_id TEXT NOT NULL DEFAULT 'anon',
    status TEXT NOT NULL DEFAULT 'valid',
    flag_reason TEXT,
    is_demo INTEGER NOT NULL DEFAULT 0,
    created_at TEXT NOT NULL,
    FOREIGN KEY (location_id) REFERENCES locations(id) ON DELETE CASCADE
  );

  CREATE INDEX IF NOT EXISTS idx_reports_loc_created
    ON queue_reports (location_id, created_at DESC);

  CREATE TABLE IF NOT EXISTS staff_counters (
    id TEXT PRIMARY KEY,
    location_id TEXT NOT NULL,
    counter_name TEXT NOT NULL,
    department TEXT NOT NULL,
    current_token INTEGER,
    status TEXT NOT NULL DEFAULT 'open',
    status_note TEXT,
    avg_service_minutes REAL NOT NULL DEFAULT 4.0,
    is_demo INTEGER NOT NULL DEFAULT 0,
    updated_at TEXT NOT NULL,
    FOREIGN KEY (location_id) REFERENCES locations(id) ON DELETE CASCADE
  );

  CREATE INDEX IF NOT EXISTS idx_staff_loc_dept
    ON staff_counters (location_id, department);

  CREATE TABLE IF NOT EXISTS staff_token_history (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    location_id TEXT NOT NULL,
    department TEXT NOT NULL,
    token_number INTEGER NOT NULL,
    recorded_at TEXT NOT NULL,
    FOREIGN KEY (location_id) REFERENCES locations(id) ON DELETE CASCADE
  );

  CREATE TABLE IF NOT EXISTS historical_patterns (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    location_id TEXT NOT NULL,
    department TEXT NOT NULL,
    day_of_week INTEGER NOT NULL,
    hour_of_day INTEGER NOT NULL,
    avg_wait_minutes REAL NOT NULL,
    sample_count INTEGER NOT NULL,
    FOREIGN KEY (location_id) REFERENCES locations(id) ON DELETE CASCADE
  );

  CREATE INDEX IF NOT EXISTS idx_hist_loc_dept_time
    ON historical_patterns (location_id, department, day_of_week, hour_of_day);
`);

interface SeedLocation {
  id: string;
  name: string;
  aliases: string[];
  category: LocationCategory;
  address: string;
  city: string;
  lat: number;
  lng: number;
  departments: string[];
  baseCurve: (hour: number, isWeekend: boolean) => number;
  sparseHistory?: boolean;
}

const SEED_LOCATIONS: SeedLocation[] = [
  {
    id: 'coimbatore-gh',
    name: 'Coimbatore Government Hospital',
    aliases: [
      'Coimbatore GH',
      'GH',
      'Government Hospital',
      'CMCH',
      'Coimbatore Medical College Hospital',
      'அரசு மருத்துவமனை',
      'கோவை அரசு மருத்துவமனை',
      'सरकारी अस्पताल',
      'ప్రభుత్వ ఆసుపత్రి',
    ],
    category: 'hospital',
    address: 'Trichy Road, Gopalapuram, Coimbatore 641018',
    city: 'Coimbatore',
    lat: 10.9968,
    lng: 76.9685,
    departments: ['Registration counter', 'General OPD', 'Pharmacy', 'X-Ray & Lab'],
    baseCurve: (h, wknd) => {
      const factor = wknd ? 0.72 : 1;
      if (h >= 8 && h <= 12) return Math.round((38 + (12 - Math.abs(10 - h)) * 3) * factor);
      if (h >= 13 && h <= 16) return Math.round(24 * factor);
      if (h >= 17 && h <= 20) return Math.round(18 * factor);
      return 10;
    },
  },
  {
    id: 'psg-hospital',
    name: 'PSG Hospitals',
    aliases: ['PSG', 'PSG Hospital', 'Peelamedu Hospital', 'பிஎஸ்ஜி மருத்துவமனை'],
    category: 'hospital',
    address: 'Avinashi Road, Peelamedu, Coimbatore 641004',
    city: 'Coimbatore',
    lat: 11.0183,
    lng: 77.0072,
    departments: ['Registration counter', 'General OPD', 'Pharmacy', 'Diagnostics'],
    baseCurve: (h, wknd) => {
      const factor = wknd ? 0.75 : 1;
      if (h >= 9 && h <= 13) return Math.round(24 * factor);
      if (h >= 14 && h <= 17) return Math.round(14 * factor);
      return 9;
    },
  },
  {
    id: 'ganga-hospital',
    name: 'Ganga Hospital',
    aliases: ['Ganga', 'Ganga Hospital', 'Mettupalayam Road Hospital'],
    category: 'hospital',
    address: '313 Mettupalayam Road, Saibaba Colony, Coimbatore 641043',
    city: 'Coimbatore',
    lat: 11.0247,
    lng: 76.9516,
    departments: ['Registration counter', 'Orthopaedics OPD', 'Pharmacy'],
    baseCurve: (h, wknd) => {
      const factor = wknd ? 0.8 : 1;
      if (h >= 9 && h <= 12) return Math.round(18 * factor);
      if (h >= 13 && h <= 17) return Math.round(11 * factor);
      return 7;
    },
  },
  {
    id: 'kmch-hospital',
    name: 'Kovai Medical Center (KMCH)',
    aliases: ['KMCH', 'Kovai Medical', 'Kovai Medical Center'],
    category: 'hospital',
    address: '99 Avinashi Road, Civil Aerodrome Post, Coimbatore 641014',
    city: 'Coimbatore',
    lat: 11.0324,
    lng: 77.0398,
    departments: ['Registration counter', 'General OPD', 'Pharmacy'],
    baseCurve: (h, wknd) => {
      const factor = wknd ? 0.7 : 1;
      if (h >= 9 && h <= 12) return Math.round(21 * factor);
      if (h >= 14 && h <= 18) return Math.round(13 * factor);
      return 8;
    },
  },
  {
    id: 'coimbatore-rto',
    name: 'Coimbatore Central RTO',
    aliases: [
      'RTO',
      'Central RTO',
      'Coimbatore RTO',
      'Regional Transport Office',
      'ஆர்.டி.ஓ',
      'आरटीओ',
      'ఆర్టీఓ',
    ],
    category: 'government',
    address: 'Balasundaram Road, ATT Colony, Coimbatore 641018',
    city: 'Coimbatore',
    lat: 11.0034,
    lng: 76.9736,
    departments: ['License Renewal', 'Vehicle Registration', 'Driving Test'],
    baseCurve: (h, wknd) => {
      if (wknd) return 5;
      if (h >= 10 && h <= 13) return 46;
      if (h >= 14 && h <= 16) return 34;
      return 12;
    },
  },
  {
    id: 'passport-seva',
    name: 'Passport Seva Kendra (Gandhipuram)',
    aliases: ['Passport Office', 'PSK', 'Passport Seva', 'Gandhipuram Passport'],
    category: 'government',
    address: 'Dr Nanjappa Road, Gandhipuram, Coimbatore 641018',
    city: 'Coimbatore',
    lat: 11.0168,
    lng: 76.9674,
    departments: ['Document Verification', 'Biometrics Counter', 'Query Desk'],
    baseCurve: (h, wknd) => {
      if (wknd) return 6;
      if (h >= 9 && h <= 12) return 29;
      if (h >= 13 && h <= 16) return 19;
      return 10;
    },
  },
  {
    id: 'taluk-office',
    name: 'Taluk Office (Coimbatore North)',
    aliases: ['Taluk', 'Taluk Office', 'Tahsildar Office', 'வட்டாட்சியர் அலுவலகம்'],
    category: 'government',
    address: 'Balasundaram Road, Pappanaickenpalayam, Coimbatore 641037',
    city: 'Coimbatore',
    lat: 11.0079,
    lng: 76.9781,
    departments: ['Certificate Counter', 'Revenue Desk'],
    baseCurve: (h, wknd) => {
      if (wknd) return 4;
      if (h >= 10 && h <= 13) return 32;
      return 15;
    },
  },
  {
    id: 'sbi-townhall',
    name: 'SBI Main Branch (Town Hall)',
    aliases: ['SBI', 'State Bank', 'SBI Town Hall', 'State Bank of India'],
    category: 'bank',
    address: 'State Bank Road, Town Hall, Coimbatore 641001',
    city: 'Coimbatore',
    lat: 10.9942,
    lng: 76.9612,
    departments: ['Cash Counter', 'Passbook & KYC', 'Loan Desk'],
    baseCurve: (h, wknd) => {
      if (wknd) return 5;
      if (h >= 10 && h <= 13) return 27;
      if (h >= 14 && h <= 16) return 17;
      return 8;
    },
  },
  {
    id: 'indian-bank-rspuram',
    name: 'Indian Bank (RS Puram)',
    aliases: ['Indian Bank', 'Indian Bank RS Puram'],
    category: 'bank',
    address: 'DB Road, RS Puram, Coimbatore 641002',
    city: 'Coimbatore',
    lat: 11.0085,
    lng: 76.9502,
    departments: ['Cash Counter', 'Customer Service'],
    baseCurve: (h, wknd) => (wknd ? 4 : h >= 10 && h <= 13 ? 16 : 9),
    sparseHistory: true,
  },
  {
    id: 'annapoorna-rspuram',
    name: 'Sree Annapoorna (RS Puram)',
    aliases: ['Annapoorna', 'Sree Annapoorna', 'Annapoorna RS Puram'],
    category: 'restaurant',
    address: 'East Arokiasamy Road, RS Puram, Coimbatore 641002',
    city: 'Coimbatore',
    lat: 11.0061,
    lng: 76.9529,
    departments: ['Family Dining', 'Parcel Counter'],
    baseCurve: (h, wknd) => {
      const boost = wknd ? 1.35 : 1;
      if (h >= 8 && h <= 10) return Math.round(18 * boost);
      if (h >= 12 && h <= 14) return Math.round(24 * boost);
      if (h >= 19 && h <= 21) return Math.round(28 * boost);
      return 6;
    },
  },
  {
    id: 'haribhavanam-peelamedu',
    name: 'Haribhavanam (Peelamedu)',
    aliases: ['Haribhavanam', 'Hari Bhavanam', 'Haribhavanam Peelamedu'],
    category: 'restaurant',
    address: 'Avinashi Road, Peelamedu, Coimbatore 641004',
    city: 'Coimbatore',
    lat: 11.0235,
    lng: 77.0124,
    departments: ['Dine-in', 'Takeaway'],
    baseCurve: (h, wknd) => {
      const boost = wknd ? 1.3 : 1;
      if (h >= 12 && h <= 14) return Math.round(19 * boost);
      if (h >= 19 && h <= 21) return Math.round(22 * boost);
      return 5;
    },
  },
];

function minutesAgoISO(mins: number): string {
  return new Date(Date.now() - mins * 60_000).toISOString();
}

export function seedDatabaseIfEmpty(): void {
  const countRow = db.prepare('SELECT COUNT(*) as cnt FROM locations').get() as {
    cnt: number;
  };
  const staffCountRow = db.prepare('SELECT COUNT(*) as cnt FROM staff_counters').get() as {
    cnt: number;
  };
  if (countRow.cnt > 0 && staffCountRow.cnt > 0) return;
  if (countRow.cnt > 0 && staffCountRow.cnt === 0) {
    // Upgrade existing DB from pre-token schema
    db.exec('DELETE FROM queue_reports; DELETE FROM historical_patterns; DELETE FROM locations;');
  }

  const insertLoc = db.prepare(`
    INSERT INTO locations (id, name, aliases_json, category, address, city, lat, lng, departments_json, is_demo)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 1)
  `);

  const insertHist = db.prepare(`
    INSERT INTO historical_patterns (location_id, department, day_of_week, hour_of_day, avg_wait_minutes, sample_count)
    VALUES (?, ?, ?, ?, ?, ?)
  `);

  const insertReport = db.prepare(`
    INSERT INTO queue_reports (id, location_id, department, queue_size, wait_minutes, language, raw_text, source, session_id, status, flag_reason, is_demo, created_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, 'demo', ?, ?, ?, 1, ?)
  `);

  const insertStaff = db.prepare(`
    INSERT INTO staff_counters (id, location_id, counter_name, department, current_token, status, status_note, avg_service_minutes, is_demo, updated_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, 1, ?)
  `);

  const insertTokenHist = db.prepare(`
    INSERT INTO staff_token_history (location_id, department, token_number, recorded_at)
    VALUES (?, ?, ?, ?)
  `);

  db.exec('BEGIN');
  try {
    for (const loc of SEED_LOCATIONS) {
      insertLoc.run(
        loc.id,
        loc.name,
        JSON.stringify(loc.aliases),
        loc.category,
        loc.address,
        loc.city,
        loc.lat,
        loc.lng,
        JSON.stringify(loc.departments)
      );

      if (!loc.sparseHistory) {
        for (let day = 0; day < 7; day++) {
          const isWeekend = day === 0 || day === 6;
          for (let hour = 7; hour <= 22; hour++) {
            for (const dept of loc.departments) {
              const deptOffset =
                dept.toLowerCase().includes('pharmacy') ||
                dept.toLowerCase().includes('parcel')
                  ? -4
                  : dept.toLowerCase().includes('registration') ||
                      dept.toLowerCase().includes('license')
                    ? 4
                    : 0;
              const avg = Math.max(4, loc.baseCurve(hour, isWeekend) + deptOffset);
              insertHist.run(loc.id, dept, day, hour, avg, 18 + ((day + hour) % 14));
            }
          }
        }
      } else {
        insertHist.run(loc.id, loc.departments[0], 1, 11, 15, 2);
      }
    }

    // Seed DEMO staff counter token states
    const demoStaff: Array<{
      id: string;
      locationId: string;
      counterName: string;
      department: string;
      token: number;
      status: CounterStatus;
      note: string | null;
      avgMins: number;
      minsAgo: number;
    }> = [
      {
        id: 'staff-rto-lr',
        locationId: 'coimbatore-rto',
        counterName: 'Counter 3',
        department: 'License Renewal',
        token: 42,
        status: 'open',
        note: null,
        avgMins: 4.5,
        minsAgo: 3,
      },
      {
        id: 'staff-rto-vr',
        locationId: 'coimbatore-rto',
        counterName: 'Counter 2',
        department: 'Vehicle Registration',
        token: 18,
        status: 'break',
        note: 'Closed for lunch (reopens 2:30 PM)',
        avgMins: 5.0,
        minsAgo: 12,
      },
      {
        id: 'staff-gh-reg',
        locationId: 'coimbatore-gh',
        counterName: 'Counter 1',
        department: 'Registration counter',
        token: 64,
        status: 'open',
        note: null,
        avgMins: 2.2,
        minsAgo: 4,
      },
      {
        id: 'staff-psg-opd',
        locationId: 'psg-hospital',
        counterName: 'Counter 1',
        department: 'General OPD',
        token: 28,
        status: 'open',
        note: null,
        avgMins: 3.5,
        minsAgo: 6,
      },
      {
        id: 'staff-psk-doc',
        locationId: 'passport-seva',
        counterName: 'Counter 4',
        department: 'Document Verification',
        token: 31,
        status: 'open',
        note: null,
        avgMins: 3.0,
        minsAgo: 5,
      },
      {
        id: 'staff-sbi-cash',
        locationId: 'sbi-townhall',
        counterName: 'Counter 2',
        department: 'Cash Counter',
        token: 19,
        status: 'open',
        note: null,
        avgMins: 3.0,
        minsAgo: 7,
      },
    ];

    for (const s of demoStaff) {
      insertStaff.run(
        s.id,
        s.locationId,
        s.counterName,
        s.department,
        s.token,
        s.status,
        s.note,
        s.avgMins,
        minutesAgoISO(s.minsAgo)
      );
      // Seed 3 historical token ticks for rolling average calculation
      insertTokenHist.run(s.locationId, s.department, s.token - 2, minutesAgoISO(s.minsAgo + s.avgMins * 2));
      insertTokenHist.run(s.locationId, s.department, s.token - 1, minutesAgoISO(s.minsAgo + s.avgMins));
      insertTokenHist.run(s.locationId, s.department, s.token, minutesAgoISO(s.minsAgo));
    }

    // Seed DEMO community reports (secondary fallback & trust demo)
    const demoReports: Array<{
      id: string;
      locationId: string;
      department: string;
      queueSize: number;
      waitMinutes: number;
      language: string;
      rawText: string;
      minsAgo: number;
    }> = [
      {
        id: 'demo-r1',
        locationId: 'coimbatore-gh',
        department: 'Registration counter',
        queueSize: 28,
        waitMinutes: 38,
        language: 'ta',
        rawText: 'DEMO DATA: GH registration counter-la 28 peru irukanga, 38 mins wait.',
        minsAgo: 12,
      },
      {
        id: 'demo-r2',
        locationId: 'coimbatore-gh',
        department: 'Pharmacy',
        queueSize: 16,
        waitMinutes: 20,
        language: 'ta',
        rawText: 'DEMO DATA: GH pharmacy 20 mins wait.',
        minsAgo: 18,
      },
      {
        id: 'demo-r3',
        locationId: 'ganga-hospital',
        department: 'Registration counter',
        queueSize: 6,
        waitMinutes: 9,
        language: 'en',
        rawText: 'DEMO DATA: Ganga Hospital registration is fast, 9 mins.',
        minsAgo: 9,
      },
      {
        id: 'demo-r4',
        locationId: 'ganga-hospital',
        department: 'Registration counter',
        queueSize: 8,
        waitMinutes: 11,
        language: 'ta',
        rawText: 'DEMO DATA: Ganga hospital-la 8 peru dhaan, 11 mins.',
        minsAgo: 22,
      },
      {
        id: 'demo-r5',
        locationId: 'kmch-hospital',
        department: 'Registration counter',
        queueSize: 12,
        waitMinutes: 16,
        language: 'en',
        rawText: 'DEMO DATA: KMCH registration 16 min wait.',
        minsAgo: 19,
      },
      {
        id: 'demo-r6',
        locationId: 'taluk-office',
        department: 'Certificate Counter',
        queueSize: 25,
        waitMinutes: 35,
        language: 'en',
        rawText: 'DEMO DATA: Morning report (expired) at Taluk Office.',
        minsAgo: 185,
      },
      {
        id: 'demo-r7',
        locationId: 'indian-bank-rspuram',
        department: 'Cash Counter',
        queueSize: 9,
        waitMinutes: 14,
        language: 'en',
        rawText: 'DEMO DATA: Single report at Indian Bank RS Puram.',
        minsAgo: 14,
      },
      {
        id: 'demo-r8',
        locationId: 'annapoorna-rspuram',
        department: 'Family Dining',
        queueSize: 14,
        waitMinutes: 18,
        language: 'en',
        rawText: 'DEMO DATA: Annapoorna RS Puram waiting ~18 mins.',
        minsAgo: 8,
      },
      {
        id: 'demo-r9',
        locationId: 'haribhavanam-peelamedu',
        department: 'Dine-in',
        queueSize: 7,
        waitMinutes: 10,
        language: 'en',
        rawText: 'DEMO DATA: Haribhavanam Peelamedu 10 mins wait.',
        minsAgo: 15,
      },
    ];

    for (const r of demoReports) {
      insertReport.run(
        r.id,
        r.locationId,
        r.department,
        r.queueSize,
        r.waitMinutes,
        r.language,
        r.rawText,
        'demo-seed',
        'valid',
        null,
        minutesAgoISO(r.minsAgo)
      );
    }

    db.exec('COMMIT');
  } catch (err) {
    db.exec('ROLLBACK');
    throw err;
  }
}

export function getAllLocations(): LocationRecord[] {
  const rows = db.prepare('SELECT * FROM locations ORDER BY name ASC').all() as Array<{
    id: string;
    name: string;
    aliases_json: string;
    category: LocationCategory;
    address: string;
    city: string;
    lat: number;
    lng: number;
    departments_json: string;
    is_demo: number;
  }>;

  return rows.map((row) => ({
    id: row.id,
    name: row.name,
    aliases: JSON.parse(row.aliases_json) as string[],
    category: row.category,
    address: row.address,
    city: row.city,
    lat: row.lat,
    lng: row.lng,
    departments: JSON.parse(row.departments_json) as string[],
    isDemo: Boolean(row.is_demo),
  }));
}

export function getReportsForLocation(locationId: string): QueueReport[] {
  const rows = db
    .prepare(
      `SELECT r.*, l.name as location_name
       FROM queue_reports r
       JOIN locations l ON l.id = r.location_id
       WHERE r.location_id = ?
       ORDER BY r.created_at DESC`
    )
    .all(locationId) as Array<{
    id: string;
    location_id: string;
    location_name: string;
    department: string;
    queue_size: number;
    wait_minutes: number;
    language: string;
    raw_text: string;
    source: 'voice' | 'manual' | 'demo';
    session_id: string;
    status: QueueReport['status'];
    flag_reason: string | null;
    is_demo: number;
    created_at: string;
  }>;

  return rows.map((row) => ({
    id: row.id,
    locationId: row.location_id,
    locationName: row.location_name,
    department: row.department,
    queueSize: row.queue_size,
    waitMinutes: row.wait_minutes,
    language: row.language as QueueReport['language'],
    rawText: row.raw_text,
    source: row.source,
    sessionId: row.session_id,
    status: row.status,
    flagReason: row.flag_reason,
    isDemo: Boolean(row.is_demo),
    createdAt: row.created_at,
  }));
}

export function getRecentReports(limit = 30): QueueReport[] {
  const rows = db
    .prepare(
      `SELECT r.*, l.name as location_name
       FROM queue_reports r
       JOIN locations l ON l.id = r.location_id
       ORDER BY r.created_at DESC
       LIMIT ?`
    )
    .all(limit) as Array<{
    id: string;
    location_id: string;
    location_name: string;
    department: string;
    queue_size: number;
    wait_minutes: number;
    language: string;
    raw_text: string;
    source: 'voice' | 'manual' | 'demo';
    session_id: string;
    status: QueueReport['status'];
    flag_reason: string | null;
    is_demo: number;
    created_at: string;
  }>;

  return rows.map((row) => ({
    id: row.id,
    locationId: row.location_id,
    locationName: row.location_name,
    department: row.department,
    queueSize: row.queue_size,
    waitMinutes: row.wait_minutes,
    language: row.language as QueueReport['language'],
    rawText: row.raw_text,
    source: row.source,
    sessionId: row.session_id,
    status: row.status,
    flagReason: row.flag_reason,
    isDemo: Boolean(row.is_demo),
    createdAt: row.created_at,
  }));
}

export function getStaffCountersForLocation(locationId: string): StaffCounterUpdate[] {
  const rows = db
    .prepare(
      `SELECT s.*, l.name as location_name
       FROM staff_counters s
       JOIN locations l ON l.id = s.location_id
       WHERE s.location_id = ?
       ORDER BY s.updated_at DESC`
    )
    .all(locationId) as Array<{
    id: string;
    location_id: string;
    location_name: string;
    counter_name: string;
    department: string;
    current_token: number | null;
    status: CounterStatus;
    status_note: string | null;
    avg_service_minutes: number;
    is_demo: number;
    updated_at: string;
  }>;

  return rows.map((row) => ({
    id: row.id,
    locationId: row.location_id,
    locationName: row.location_name,
    counterName: row.counter_name,
    department: row.department,
    currentToken: row.current_token,
    status: row.status,
    statusNote: row.status_note,
    avgServiceMinutes: row.avg_service_minutes,
    isDemo: Boolean(row.is_demo),
    updatedAt: row.updated_at,
  }));
}

export function upsertStaffCounterUpdate(params: {
  locationId: string;
  counterName: string;
  department: string;
  currentToken: number | null;
  status: CounterStatus;
  statusNote: string | null;
}): StaffCounterUpdate {
  const { locationId, counterName, department, currentToken, status, statusNote } = params;
  const nowIso = new Date().toISOString();

  const existing = db
    .prepare(
      `SELECT * FROM staff_counters
       WHERE location_id = ? AND lower(department) = lower(?)
       LIMIT 1`
    )
    .get(locationId, department) as
    | { id: string; current_token: number | null; avg_service_minutes: number }
    | undefined;

  let avgServiceMinutes = existing?.avg_service_minutes ?? 4.0;

  if (currentToken !== null) {
    db.prepare(
      `INSERT INTO staff_token_history (location_id, department, token_number, recorded_at)
       VALUES (?, ?, ?, ?)`
    ).run(locationId, department, currentToken, nowIso);

    const histRows = db
      .prepare(
        `SELECT token_number, recorded_at FROM staff_token_history
         WHERE location_id = ? AND lower(department) = lower(?)
         ORDER BY recorded_at DESC
         LIMIT 6`
      )
      .all(locationId, department) as Array<{ token_number: number; recorded_at: string }>;

    if (histRows.length >= 2) {
      const intervals: number[] = [];
      for (let i = 0; i < histRows.length - 1; i++) {
        const newer = histRows[i];
        const older = histRows[i + 1];
        const tokenDiff = newer.token_number - older.token_number;
        const minsDiff =
          (new Date(newer.recorded_at).getTime() - new Date(older.recorded_at).getTime()) /
          60_000;
        if (tokenDiff > 0 && minsDiff >= 0.2 && minsDiff <= 120) {
          intervals.push(minsDiff / tokenDiff);
        }
      }
      if (intervals.length > 0) {
        const rolling = intervals.reduce((a, b) => a + b, 0) / intervals.length;
        avgServiceMinutes = Math.round(Math.min(20, Math.max(1.5, rolling)) * 10) / 10;
      }
    }
  }

  const finalToken = currentToken ?? existing?.current_token ?? null;
  const id = existing?.id ?? `staff-${locationId}-${department.toLowerCase().replace(/[^a-z0-9]/g, '')}`;

  if (existing) {
    db.prepare(
      `UPDATE staff_counters
       SET counter_name = ?, current_token = ?, status = ?, status_note = ?,
           avg_service_minutes = ?, is_demo = 0, updated_at = ?
       WHERE id = ?`
    ).run(counterName, finalToken, status, statusNote, avgServiceMinutes, nowIso, id);
  } else {
    db.prepare(
      `INSERT INTO staff_counters
       (id, location_id, counter_name, department, current_token, status, status_note, avg_service_minutes, is_demo, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, 0, ?)`
    ).run(id, locationId, counterName, department, finalToken, status, statusNote, avgServiceMinutes, nowIso);
  }

  const loc = db
    .prepare('SELECT name FROM locations WHERE id = ?')
    .get(locationId) as { name: string } | undefined;

  return {
    id,
    locationId,
    locationName: loc?.name,
    counterName,
    department,
    currentToken: finalToken,
    status,
    statusNote,
    avgServiceMinutes,
    isDemo: false,
    updatedAt: nowIso,
  };
}

export function getHistoricalPatterns(locationId: string): HistoricalPattern[] {
  const rows = db
    .prepare(
      `SELECT location_id, department, day_of_week, hour_of_day, avg_wait_minutes, sample_count
       FROM historical_patterns
       WHERE location_id = ?`
    )
    .all(locationId) as Array<{
    location_id: string;
    department: string;
    day_of_week: number;
    hour_of_day: number;
    avg_wait_minutes: number;
    sample_count: number;
  }>;

  return rows.map((row) => ({
    locationId: row.location_id,
    department: row.department,
    dayOfWeek: row.day_of_week,
    hourOfDay: row.hour_of_day,
    avgWaitMinutes: row.avg_wait_minutes,
    sampleCount: row.sample_count,
  }));
}
