export type LanguageCode = 'en' | 'ta' | 'hi' | 'te';

export type LocationCategory = 'hospital' | 'government' | 'bank' | 'restaurant';

export type ConfidenceLevel = 'high' | 'medium' | 'low';

export type CrowdLevel = 'short' | 'moderate' | 'heavy' | 'unknown';

export type ReportStatus =
  | 'valid'
  | 'flagged_duplicate'
  | 'flagged_suspicious'
  | 'expired';

export interface LocationRecord {
  id: string;
  name: string;
  aliases: string[];
  category: LocationCategory;
  address: string;
  city: string;
  lat: number;
  lng: number;
  departments: string[];
  isDemo: boolean;
}

export interface QueueReport {
  id: string;
  locationId: string;
  locationName?: string;
  department: string;
  queueSize: number;
  waitMinutes: number;
  language: LanguageCode;
  rawText: string;
  source: 'voice' | 'manual' | 'demo';
  sessionId: string;
  status: ReportStatus;
  flagReason: string | null;
  isDemo: boolean;
  createdAt: string; // ISO timestamp
}

export interface HistoricalPattern {
  locationId: string;
  department: string;
  dayOfWeek: number; // 0 = Sun .. 6 = Sat
  hourOfDay: number; // 0 .. 23
  avgWaitMinutes: number;
  sampleCount: number;
}

export interface DepartmentAggregate {
  department: string;
  reportedWaitMinutes: number | null; // Community median (null if expired/none)
  reportedQueueSize: number | null;
  validReportCount: number;
  flaggedCount: number;
  expiredCount: number;
  freshestMinutesAgo: number | null;
  confidenceLevel: ConfidenceLevel;
  confidenceScore: number; // 0 - 100
  confidenceReason: string;
  crowdLevel: CrowdLevel;
  predicted30Min: number | null;
  predicted60Min: number | null;
  predictionConfidence: ConfidenceLevel;
  predictionNote: string;
  trend: 'rising' | 'falling' | 'steady' | 'unknown';
  bestVisitWindow: string;
}

export interface NearbyAlternative {
  locationId: string;
  name: string;
  category: LocationCategory;
  distanceKm: number;
  reportedWaitMinutes: number | null;
  predicted30Min: number | null;
  crowdLevel: CrowdLevel;
  confidenceLevel: ConfidenceLevel;
  timeSavedMinutes: number | null;
}

export interface LocationSummary extends LocationRecord {
  overallWaitMinutes: number | null;
  overallQueueSize: number | null;
  crowdLevel: CrowdLevel;
  confidenceLevel: ConfidenceLevel;
  confidenceScore: number;
  freshestMinutesAgo: number | null;
  totalValidReports: number;
  totalFlaggedReports: number;
  totalExpiredReports: number;
  predicted30Min: number | null;
  predicted60Min: number | null;
  predictionConfidence: ConfidenceLevel;
  predictionNote: string;
  trend: 'rising' | 'falling' | 'steady' | 'unknown';
  bestVisitWindow: string;
  distanceKm: number;
  departmentsDetail: DepartmentAggregate[];
  alternatives: NearbyAlternative[];
}

export type VoiceFlowStep =
  | 'greeting'
  | 'report_place'
  | 'report_department'
  | 'report_metrics'
  | 'report_confirm'
  | 'check_query';

export interface VoiceDraftReport {
  locationId?: string;
  locationName?: string;
  department?: string;
  queueSize?: number;
  waitMinutes?: number;
  rawText?: string;
}

export interface VoiceInterpretRequest {
  text: string;
  language: LanguageCode;
  step: VoiceFlowStep;
  draft: VoiceDraftReport;
  sessionId: string;
  speechConfidence?: number;
  userLat?: number;
  userLng?: number;
}

export interface VoiceInterpretResponse {
  nextStep: VoiceFlowStep;
  replyText: string;
  draft: VoiceDraftReport;
  needsRepeat?: boolean;
  needsClarification?: boolean;
  confirmationRequired?: boolean;
  submittedReport?: QueueReport;
  matchedLocations?: LocationSummary[];
  detectedIntent?: 'report' | 'check' | 'confirm' | 'cancel' | 'unclear' | 'unknown';
  detectedLanguages?: string[];
}
