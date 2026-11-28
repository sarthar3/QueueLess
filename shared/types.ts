export type LanguageCode = 'en' | 'ta' | 'hi' | 'te';

export type LocationCategory = 'hospital' | 'government' | 'bank' | 'restaurant';

export type ConfidenceLevel = 'high' | 'medium' | 'low';

export type CrowdLevel = 'short' | 'moderate' | 'heavy' | 'unknown';

export type CounterStatus = 'open' | 'closed' | 'break';

export type DataSourceType = 'staff' | 'community' | 'historical' | 'none';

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

export interface StaffCounterUpdate {
  id: string;
  locationId: string;
  locationName?: string;
  counterName: string;
  department: string;
  currentToken: number | null;
  status: CounterStatus;
  statusNote: string | null;
  avgServiceMinutes: number;
  isDemo: boolean;
  updatedAt: string; // ISO timestamp
}

export interface HistoricalPattern {
  locationId: string;
  department: string;
  dayOfWeek: number; // 0 = Sun .. 6 = Sat
  hourOfDay: number; // 0 .. 23
  avgWaitMinutes: number;
  sampleCount: number;
}

export interface CalculationInputs {
  dataSource: DataSourceType;
  staffToken?: number | null;
  avgServiceMinutes?: number | null;
  validReports: number;
  freshestMinutesAgo: number | null;
  historicalAvg?: number | null;
  formula: string;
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
  confidenceReason: string;
  crowdLevel: CrowdLevel;
  estimated30Min: number | null;
  estimated60Min: number | null;
  estimateConfidence: ConfidenceLevel;
  estimateNote: string;
  trend: 'rising' | 'falling' | 'steady' | 'unknown';
  bestVisitWindow: string;
  // Staff token fields (Task 1 & 5)
  staffToken: number | null;
  staffCounterName: string | null;
  staffStatus: CounterStatus | null;
  staffStatusNote: string | null;
  staffUpdatedAt: string | null;
  avgServiceMinutes: number | null;
  dataSource: DataSourceType;
  calculationInputs: CalculationInputs;
}

export interface NearbyAlternative {
  locationId: string;
  name: string;
  category: LocationCategory;
  distanceKm: number;
  reportedWaitMinutes: number | null;
  estimated30Min: number | null;
  crowdLevel: CrowdLevel;
  confidenceLevel: ConfidenceLevel;
  timeSavedMinutes: number | null;
}

export interface LocationSummary extends LocationRecord {
  overallWaitMinutes: number | null;
  overallQueueSize: number | null;
  crowdLevel: CrowdLevel;
  confidenceLevel: ConfidenceLevel;
  freshestMinutesAgo: number | null;
  totalValidReports: number;
  totalFlaggedReports: number;
  totalExpiredReports: number;
  estimated30Min: number | null;
  estimated60Min: number | null;
  estimateConfidence: ConfidenceLevel;
  estimateNote: string;
  trend: 'rising' | 'falling' | 'steady' | 'unknown';
  bestVisitWindow: string;
  distanceKm: number;
  // Staff live token summary
  nowServingToken: number | null;
  staffStatus: CounterStatus | null;
  staffStatusNote: string | null;
  staffUpdatedAt: string | null;
  avgServiceMinutes: number | null;
  dataSource: DataSourceType;
  departmentsDetail: DepartmentAggregate[];
  alternatives: NearbyAlternative[];
}

export interface CitizenTokenEstimate {
  locationId: string;
  locationName: string;
  department: string;
  myToken: number;
  currentToken: number;
  tokensAhead: number;
  avgServiceMinutes: number;
  minMinutes: number;
  maxMinutes: number;
  rangeText: string;
  staffStatus: CounterStatus | null;
  dataSource: DataSourceType;
}

export interface RtoChecklistTranslation {
  title: string;
  documents: string[];
  steps: string[];
  feesNote: string;
}

export interface RtoChecklistItem {
  id: string;
  keywords: string[];
  translations: Record<LanguageCode, RtoChecklistTranslation>;
}

export type VoiceFlowStep =
  | 'greeting'
  | 'report_place'
  | 'report_department'
  | 'report_metrics'
  | 'report_disambiguate'
  | 'report_confirm'
  | 'check_query';

export interface VoiceDraftReport {
  locationId?: string;
  locationName?: string;
  department?: string;
  ambiguousOptions?: string[];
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
  staffMode?: boolean;
  userLat?: number;
  userLng?: number;
}

export interface VoiceInterpretResponse {
  nextStep: VoiceFlowStep;
  replyText: string;
  draft: VoiceDraftReport;
  needsRepeat?: boolean;
  needsClarification?: boolean;
  needsDisambiguation?: boolean;
  disambiguationOptions?: string[];
  confirmationRequired?: boolean;
  submittedReport?: QueueReport;
  staffUpdate?: StaffCounterUpdate;
  citizenEstimate?: CitizenTokenEstimate;
  checklist?: RtoChecklistItem;
  matchedLocations?: LocationSummary[];
  detectedIntent?:
    | 'report'
    | 'check'
    | 'citizen_token'
    | 'staff_update'
    | 'checklist'
    | 'confirm'
    | 'cancel'
    | 'out_of_scope'
    | 'unclear'
    | 'unknown';
  detectedLanguages?: string[];
}
