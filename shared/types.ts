export type LocationCategory = 'hospital' | 'public_office' | 'restaurant';

export type CrowdLevel = 'less' | 'moderate' | 'heavy';

export interface LocationRecord {
  id: string;
  name: string;
  aliases: string[];
  category: LocationCategory;
  address: string;
}

export interface CrowdReport {
  id: string;
  locationId: string;
  locationName?: string;
  crowdLevel: CrowdLevel;
  waitMinutes: number;
  note: string;
  source: 'voice' | 'manual' | 'demo';
  createdAt: string; // ISO timestamp
}

export interface HistoricalHourPattern {
  locationId: string;
  hourOfDay: number; // 0 .. 23
  avgWaitMinutes: number;
  sampleCount: number;
}

export interface LocationCrowdSummary {
  locationId: string;
  locationName: string;
  category: LocationCategory;
  address: string;
  reportsLastHour: number;
  lastReportedTime: string | null; // Formatted local time, e.g. "5:08 PM"
  presentStatusText: string;
  outlierNote: string | null;
  historicalHourText: string;
  generalTrendsText: string;
  spokenSummary: string;
  currentCrowdLevel: CrowdLevel | 'unknown';
}

export interface VoicePendingState {
  locationId?: string;
  intent?: 'ask' | 'report';
  crowdLevel?: CrowdLevel;
  waitMinutes?: number;
  note?: string;
}

export interface ChatTurn {
  role: 'user' | 'assistant';
  text: string;
}

export interface VoiceInterpretRequest {
  text: string;
  pending?: VoicePendingState;
  history?: ChatTurn[];
}

export interface VoiceInterpretResponse {
  intent: 'ask' | 'report' | 'clarify' | 'out_of_scope' | 'unclear';
  replyText: string;
  speakText: string;
  matchedLocationId?: string;
  candidateLocations?: Array<{ id: string; name: string }>;
  summary?: LocationCrowdSummary;
  submittedReport?: CrowdReport;
  pending?: VoicePendingState;
  usedModel?: string;
}
