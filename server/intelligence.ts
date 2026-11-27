import type {
  ConfidenceLevel,
  CrowdLevel,
  DepartmentAggregate,
  HistoricalPattern,
  LocationRecord,
  LocationSummary,
  NearbyAlternative,
  QueueReport,
} from '../shared/types.js';
import {
  getAllLocations,
  getHistoricalPatterns,
  getReportsForLocation,
} from './db.js';

export const REPORT_EXPIRY_MINUTES = 120;
const DUPLICATE_WINDOW_MINUTES = 5;

export function haversineKm(
  lat1: number,
  lng1: number,
  lat2: number,
  lng2: number
): number {
  const R = 6371;
  const dLat = ((lat2 - lat1) * Math.PI) / 180;
  const dLng = ((lng2 - lng1) * Math.PI) / 180;
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos((lat1 * Math.PI) / 180) *
      Math.cos((lat2 * Math.PI) / 180) *
      Math.sin(dLng / 2) ** 2;
  return Math.round(R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a)) * 10) / 10;
}

export function classifyCrowd(waitMinutes: number | null): CrowdLevel {
  if (waitMinutes === null) return 'unknown';
  if (waitMinutes <= 15) return 'short';
  if (waitMinutes <= 30) return 'moderate';
  return 'heavy';
}

export function weightedMedian(
  items: Array<{ value: number; weight: number }>
): number | null {
  if (items.length === 0) return null;
  const sorted = [...items].sort((a, b) => a.value - b.value);
  const totalWeight = sorted.reduce((acc, i) => acc + i.weight, 0);
  if (totalWeight <= 0) return sorted[Math.floor(sorted.length / 2)].value;

  let cumulative = 0;
  for (const item of sorted) {
    cumulative += item.weight;
    if (cumulative >= totalWeight / 2) {
      return Math.round(item.value);
    }
  }
  return Math.round(sorted[sorted.length - 1].value);
}

export function evaluateNewReport(params: {
  locationId: string;
  department: string;
  queueSize: number;
  waitMinutes: number;
  sessionId: string;
}): { status: QueueReport['status']; flagReason: string | null } {
  const { locationId, department, queueSize, waitMinutes, sessionId } = params;

  // 1. Sanity / plausibility bounds
  if (
    waitMinutes < 0 ||
    waitMinutes > 360 ||
    queueSize < 0 ||
    queueSize > 800 ||
    (queueSize === 0 && waitMinutes > 25) ||
    (queueSize > 120 && waitMinutes < 3)
  ) {
    return {
      status: 'flagged_suspicious',
      flagReason: 'Implausible queue size or waiting time ratio',
    };
  }

  const existing = getReportsForLocation(locationId).filter(
    (r) =>
      r.department.toLowerCase() === department.toLowerCase() &&
      r.status === 'valid'
  );

  const now = Date.now();

  // 2. Duplicate check within short window from same session
  const recentSameSession = existing.find((r) => {
    const ageMins = (now - new Date(r.createdAt).getTime()) / 60_000;
    return r.sessionId === sessionId && ageMins <= DUPLICATE_WINDOW_MINUTES;
  });

  if (recentSameSession) {
    return {
      status: 'flagged_duplicate',
      flagReason: `Duplicate submission within ${DUPLICATE_WINDOW_MINUTES} minutes from same session`,
    };
  }

  // 3. Statistical outlier check against recent valid reports
  const recentValid = existing.filter(
    (r) => (now - new Date(r.createdAt).getTime()) / 60_000 <= REPORT_EXPIRY_MINUTES
  );

  if (recentValid.length >= 2) {
    const waits = recentValid.map((r) => r.waitMinutes).sort((a, b) => a - b);
    const med = waits[Math.floor(waits.length / 2)];
    if (med > 0 && (waitMinutes > med * 2.8 + 20 || (med > 20 && waitMinutes < med * 0.2))) {
      return {
        status: 'flagged_suspicious',
        flagReason: `Deviates sharply from recent community median (${med} mins)`,
      };
    }
  }

  return { status: 'valid', flagReason: null };
}

function formatHourRange(hour: number): string {
  const fmt = (h: number) => {
    const normalized = ((h % 24) + 24) % 24;
    const suffix = normalized >= 12 ? 'PM' : 'AM';
    const h12 = normalized % 12 === 0 ? 12 : normalized % 12;
    return `${h12}:00 ${suffix}`;
  };
  return `${fmt(hour)} – ${fmt(hour + 2)}`;
}

function computeBestVisitWindow(
  patterns: HistoricalPattern[],
  department: string,
  dayOfWeek: number
): string {
  const deptPatterns = patterns.filter(
    (p) =>
      p.department.toLowerCase() === department.toLowerCase() &&
      p.dayOfWeek === dayOfWeek &&
      p.hourOfDay >= 8 &&
      p.hourOfDay <= 20
  );

  if (deptPatterns.length < 3) {
    return 'Insufficient historical data';
  }

  let bestHour = deptPatterns[0].hourOfDay;
  let bestAvg = deptPatterns[0].avgWaitMinutes;
  for (const p of deptPatterns) {
    if (p.avgWaitMinutes < bestAvg) {
      bestAvg = p.avgWaitMinutes;
      bestHour = p.hourOfDay;
    }
  }
  return `${formatHourRange(bestHour)} (~${Math.round(bestAvg)} min avg)`;
}

function aggregateDepartment(
  department: string,
  allReports: QueueReport[],
  patterns: HistoricalPattern[],
  nowMs: number
): DepartmentAggregate {
  const deptReports = allReports.filter(
    (r) => r.department.toLowerCase() === department.toLowerCase()
  );

  const validRecent: Array<QueueReport & { ageMinutes: number }> = [];
  let flaggedCount = 0;
  let expiredCount = 0;

  for (const r of deptReports) {
    const ageMinutes = Math.max(0, (nowMs - new Date(r.createdAt).getTime()) / 60_000);
    if (r.status === 'flagged_duplicate' || r.status === 'flagged_suspicious') {
      flaggedCount++;
      continue;
    }
    if (r.status === 'expired' || ageMinutes > REPORT_EXPIRY_MINUTES) {
      expiredCount++;
      continue;
    }
    validRecent.push({ ...r, ageMinutes });
  }

  const freshestMinutesAgo =
    validRecent.length > 0
      ? Math.round(Math.min(...validRecent.map((r) => r.ageMinutes)))
      : null;

  const reportedWaitMinutes = weightedMedian(
    validRecent.map((r) => ({
      value: r.waitMinutes,
      weight: Math.exp(-r.ageMinutes / 45),
    }))
  );

  const reportedQueueSize = weightedMedian(
    validRecent.map((r) => ({
      value: r.queueSize,
      weight: Math.exp(-r.ageMinutes / 45),
    }))
  );

  // Confidence scoring (0-100)
  let confidenceScore = 0;
  const reasons: string[] = [];

  if (validRecent.length > 0 && freshestMinutesAgo !== null) {
    const freshnessPts = Math.max(0, 40 - freshestMinutesAgo * 0.4);
    const volumePts = Math.min(30, validRecent.length * 12);

    let consistencyPts = 20;
    if (validRecent.length >= 2) {
      const waits = validRecent.map((r) => r.waitMinutes);
      const spread = Math.max(...waits) - Math.min(...waits);
      consistencyPts = Math.max(5, 30 - spread * 0.7);
    }

    confidenceScore = Math.round(freshnessPts + volumePts + consistencyPts);
    reasons.push(
      `${validRecent.length} recent report${validRecent.length > 1 ? 's' : ''}`,
      `freshest ${freshestMinutesAgo}m ago`
    );
  } else {
    confidenceScore = 15;
    reasons.push(
      expiredCount > 0
        ? `only expired reports (>${REPORT_EXPIRY_MINUTES}m old)`
        : 'no recent community reports'
    );
  }

  const confidenceLevel: ConfidenceLevel =
    confidenceScore >= 70 ? 'high' : confidenceScore >= 40 ? 'medium' : 'low';

  // Trend detection from valid recent reports
  let trend: DepartmentAggregate['trend'] = 'unknown';
  if (validRecent.length >= 2) {
    const sortedByTime = [...validRecent].sort((a, b) => a.ageMinutes - b.ageMinutes);
    const newest = sortedByTime[0].waitMinutes;
    const older = sortedByTime[sortedByTime.length - 1].waitMinutes;
    const diff = newest - older;
    if (diff >= 5) trend = 'rising';
    else if (diff <= -5) trend = 'falling';
    else trend = 'steady';
  }

  // Forecasting (+30 min and +60 min)
  const nowDate = new Date(nowMs);
  const day = nowDate.getDay();
  const hour = nowDate.getHours();
  const nextHour = (hour + 1) % 24;

  const histNow = patterns.find(
    (p) =>
      p.department.toLowerCase() === department.toLowerCase() &&
      p.dayOfWeek === day &&
      p.hourOfDay === hour
  );
  const histNext = patterns.find(
    (p) =>
      p.department.toLowerCase() === department.toLowerCase() &&
      p.dayOfWeek === day &&
      p.hourOfDay === nextHour
  );

  const hasSufficientHistory =
    (histNow?.sampleCount ?? 0) >= 5 && (histNext?.sampleCount ?? 0) >= 5;

  let predicted30Min: number | null = null;
  let predicted60Min: number | null = null;
  let predictionConfidence: ConfidenceLevel = 'low';
  let predictionNote = 'Low confidence – limited historical and recent data';

  const trendSlope =
    trend === 'rising' ? 6 : trend === 'falling' ? -5 : 0;

  if (reportedWaitMinutes !== null && hasSufficientHistory && histNow && histNext) {
    const seasonalDelta = histNext.avgWaitMinutes - histNow.avgWaitMinutes;
    predicted30Min = Math.max(
      2,
      Math.round(reportedWaitMinutes * 0.7 + (histNow.avgWaitMinutes + seasonalDelta * 0.5) * 0.3 + trendSlope * 0.6)
    );
    predicted60Min = Math.max(
      2,
      Math.round(reportedWaitMinutes * 0.45 + histNext.avgWaitMinutes * 0.55 + trendSlope * 0.8)
    );
    predictionConfidence = confidenceLevel === 'high' ? 'high' : 'medium';
    predictionNote =
      'Blended from live community median, recent momentum, and day/hour historical patterns';
  } else if (hasSufficientHistory && histNow && histNext) {
    predicted30Min = Math.round((histNow.avgWaitMinutes + histNext.avgWaitMinutes) / 2);
    predicted60Min = Math.round(histNext.avgWaitMinutes);
    predictionConfidence = 'medium';
    predictionNote =
      'Estimated from historical day/hour crowd patterns (no recent live report)';
  } else if (reportedWaitMinutes !== null) {
    predicted30Min = Math.max(2, Math.round(reportedWaitMinutes + trendSlope * 0.5));
    predicted60Min = Math.max(2, Math.round(reportedWaitMinutes + trendSlope));
    predictionConfidence = 'low';
    predictionNote =
      'Low confidence estimate – limited historical data; projected from recent report only';
  } else if (histNow) {
    predicted30Min = Math.round(histNow.avgWaitMinutes);
    predicted60Min = Math.round(histNow.avgWaitMinutes);
    predictionConfidence = 'low';
    predictionNote = 'Low confidence estimate – sparse historical data';
  }

  return {
    department,
    reportedWaitMinutes,
    reportedQueueSize,
    validReportCount: validRecent.length,
    flaggedCount,
    expiredCount,
    freshestMinutesAgo,
    confidenceLevel,
    confidenceScore,
    confidenceReason: reasons.join(', '),
    crowdLevel: classifyCrowd(reportedWaitMinutes),
    predicted30Min,
    predicted60Min,
    predictionConfidence,
    predictionNote,
    trend,
    bestVisitWindow: computeBestVisitWindow(patterns, department, day),
  };
}

export function buildLocationSummaries(
  userLat = 11.0168,
  userLng = 76.9558
): LocationSummary[] {
  const locations = getAllLocations();
  const nowMs = Date.now();

  const summaries: LocationSummary[] = locations.map((loc: LocationRecord) => {
    const reports = getReportsForLocation(loc.id);
    const patterns = getHistoricalPatterns(loc.id);

    const departmentsDetail = loc.departments.map((dept) =>
      aggregateDepartment(dept, reports, patterns, nowMs)
    );

    const activeDepts = departmentsDetail.filter(
      (d) => d.reportedWaitMinutes !== null
    );

    const overallWaitMinutes =
      activeDepts.length > 0
        ? Math.round(
            activeDepts.reduce((s, d) => s + (d.reportedWaitMinutes ?? 0), 0) /
              activeDepts.length
          )
        : null;

    const overallQueueSize =
      activeDepts.length > 0
        ? Math.round(
            activeDepts.reduce((s, d) => s + (d.reportedQueueSize ?? 0), 0) /
              activeDepts.length
          )
        : null;

    const totalValidReports = departmentsDetail.reduce(
      (s, d) => s + d.validReportCount,
      0
    );
    const totalFlaggedReports = departmentsDetail.reduce(
      (s, d) => s + d.flaggedCount,
      0
    );
    const totalExpiredReports = departmentsDetail.reduce(
      (s, d) => s + d.expiredCount,
      0
    );

    const freshestValues = departmentsDetail
      .map((d) => d.freshestMinutesAgo)
      .filter((v): v is number => v !== null);
    const freshestMinutesAgo =
      freshestValues.length > 0 ? Math.min(...freshestValues) : null;

    const primaryDept =
      activeDepts[0] ?? departmentsDetail[0];

    const confidenceScore = primaryDept ? primaryDept.confidenceScore : 15;
    const confidenceLevel: ConfidenceLevel =
      confidenceScore >= 70 ? 'high' : confidenceScore >= 40 ? 'medium' : 'low';

    return {
      ...loc,
      overallWaitMinutes,
      overallQueueSize,
      crowdLevel: classifyCrowd(overallWaitMinutes),
      confidenceLevel,
      confidenceScore,
      freshestMinutesAgo,
      totalValidReports,
      totalFlaggedReports,
      totalExpiredReports,
      predicted30Min: primaryDept?.predicted30Min ?? null,
      predicted60Min: primaryDept?.predicted60Min ?? null,
      predictionConfidence: primaryDept?.predictionConfidence ?? 'low',
      predictionNote:
        primaryDept?.predictionNote ??
        'Low confidence – insufficient recent or historical data',
      trend: primaryDept?.trend ?? 'unknown',
      bestVisitWindow: primaryDept?.bestVisitWindow ?? 'Insufficient historical data',
      distanceKm: haversineKm(userLat, userLng, loc.lat, loc.lng),
      departmentsDetail,
      alternatives: [],
    };
  });

  // Populate smart nearby alternatives for each location
  for (const loc of summaries) {
    const currentEffectiveWait =
      loc.overallWaitMinutes ?? loc.predicted30Min ?? 999;

    const candidates: NearbyAlternative[] = summaries
      .filter((other) => other.id !== loc.id && other.category === loc.category)
      .map((other) => {
        const otherWait = other.overallWaitMinutes ?? other.predicted30Min;
        const timeSaved =
          otherWait !== null && currentEffectiveWait < 999
            ? currentEffectiveWait - otherWait
            : null;
        return {
          locationId: other.id,
          name: other.name,
          category: other.category,
          distanceKm: haversineKm(loc.lat, loc.lng, other.lat, other.lng),
          reportedWaitMinutes: other.overallWaitMinutes,
          predicted30Min: other.predicted30Min,
          crowdLevel: other.crowdLevel,
          confidenceLevel: other.confidenceLevel,
          timeSavedMinutes: timeSaved,
        };
      })
      .filter((alt) => (alt.timeSavedMinutes ?? 0) > 2 || alt.crowdLevel === 'short')
      .sort((a, b) => {
        const scoreA = (a.reportedWaitMinutes ?? a.predicted30Min ?? 30) + a.distanceKm * 3;
        const scoreB = (b.reportedWaitMinutes ?? b.predicted30Min ?? 30) + b.distanceKm * 3;
        return scoreA - scoreB;
      })
      .slice(0, 2);

    loc.alternatives = candidates;
  }

  return summaries;
}
