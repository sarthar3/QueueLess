import type {
  CitizenTokenEstimate,
  ConfidenceLevel,
  CrowdLevel,
  DataSourceType,
  DepartmentAggregate,
  HistoricalPattern,
  LocationRecord,
  LocationSummary,
  NearbyAlternative,
  QueueReport,
  StaffCounterUpdate,
} from '../shared/types.js';
import {
  getAllLocations,
  getHistoricalPatterns,
  getReportsForLocation,
  getStaffCountersForLocation,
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

  if (
    waitMinutes < 0 ||
    waitMinutes > 480 ||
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

  const recentSameSession = existing.find((r) => {
    const ageMins = (now - new Date(r.createdAt).getTime()) / 60_000;
    return r.sessionId === sessionId && ageMins <= DUPLICATE_WINDOW_MINUTES;
  });

  if (recentSameSession) {
    return {
      status: 'flagged_duplicate',
      flagReason: `Duplicate submission within ${DUPLICATE_WINDOW_MINUTES} minutes from same device`,
    };
  }

  const recentValid = existing.filter(
    (r) => (now - new Date(r.createdAt).getTime()) / 60_000 <= REPORT_EXPIRY_MINUTES
  );

  if (recentValid.length >= 2) {
    const waits = recentValid.map((r) => r.waitMinutes).sort((a, b) => a - b);
    const med = waits[Math.floor(waits.length / 2)];
    if (med > 0 && (waitMinutes > med * 2.8 + 20 || (med > 20 && waitMinutes < med * 0.2))) {
      return {
        status: 'flagged_suspicious',
        flagReason: `Outlier vs recent community median (${med} mins)`,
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
  staffCounters: StaffCounterUpdate[],
  patterns: HistoricalPattern[],
  nowMs: number
): DepartmentAggregate {
  const staff = staffCounters.find(
    (s) => s.department.toLowerCase() === department.toLowerCase()
  );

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

  const communityWait = weightedMedian(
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

  // Determine authoritative source: Staff data ALWAYS outranks community reports
  const staffAgeMins = staff
    ? Math.max(0, Math.round((nowMs - new Date(staff.updatedAt).getTime()) / 60_000))
    : null;
  const hasActiveStaff = Boolean(staff && staffAgeMins !== null && staffAgeMins <= 180);

  let dataSource: DataSourceType = 'none';
  if (hasActiveStaff) dataSource = 'staff';
  else if (validRecent.length > 0) dataSource = 'community';

  // Honest confidence from real signals (no arbitrary percentages)
  let confidenceLevel: ConfidenceLevel = 'low';
  let confidenceReason = 'No active reports';

  if (hasActiveStaff && staff) {
    confidenceLevel = staffAgeMins !== null && staffAgeMins <= 60 ? 'high' : 'medium';
    confidenceReason = `Verified by staff (${staff.counterName}, updated ${staffAgeMins}m ago)`;
  } else if (validRecent.length >= 2) {
    const waits = validRecent.map((r) => r.waitMinutes);
    const spread = Math.max(...waits) - Math.min(...waits);
    if (freshestMinutesAgo !== null && freshestMinutesAgo <= 45 && spread <= 25) {
      confidenceLevel = 'high';
      confidenceReason = `Based on ${validRecent.length} consistent reports (freshest ${freshestMinutesAgo}m ago)`;
    } else {
      confidenceLevel = 'medium';
      confidenceReason = `Based on ${validRecent.length} reports (spread ${spread}m)`;
    }
  } else if (validRecent.length === 1) {
    confidenceLevel = 'low';
    confidenceReason = `Low confidence – based on 1 report (${freshestMinutesAgo}m ago)`;
  } else if (expiredCount > 0) {
    confidenceLevel = 'low';
    confidenceReason = `Previous reports expired (>${REPORT_EXPIRY_MINUTES}m old)`;
  }

  // Trend detection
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

  // Estimate (+30m and +60m) — honest formula, never contradicts input without explanation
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

  // Staff baseline wait if staff exists (e.g., ~6 tokens typical buffer * avgServiceMinutes)
  const staffBaselineWait =
    hasActiveStaff && staff
      ? staff.status === 'open'
        ? Math.round(staff.avgServiceMinutes * 6)
        : Math.round(staff.avgServiceMinutes * 8 + 15)
      : null;

  const effectiveCurrentWait =
    hasActiveStaff && staffBaselineWait !== null
      ? communityWait !== null
        ? Math.round(staffBaselineWait * 0.65 + communityWait * 0.35)
        : staffBaselineWait
      : communityWait;

  let estimated30Min: number | null = null;
  let estimated60Min: number | null = null;
  let estimateConfidence: ConfidenceLevel = confidenceLevel;
  let estimateNote = confidenceReason;
  let formula = 'No live or historical inputs available';

  const trendSlope = trend === 'rising' ? 5 : trend === 'falling' ? -5 : 0;

  if (effectiveCurrentWait !== null && hasSufficientHistory && histNow && histNext) {
    const seasonalDelta = histNext.avgWaitMinutes - histNow.avgWaitMinutes;
    estimated30Min = Math.max(
      2,
      Math.round(effectiveCurrentWait + seasonalDelta * 0.35 + trendSlope * 0.5)
    );
    estimated60Min = Math.max(
      2,
      Math.round(effectiveCurrentWait * 0.5 + histNext.avgWaitMinutes * 0.5 + trendSlope * 0.7)
    );
    estimateNote = hasActiveStaff
      ? `Anchored on live staff counter (${staff?.avgServiceMinutes}m/token) + historical hour curve`
      : `Based on ${validRecent.length} recent report(s) + historical hour curve`;
    formula = hasActiveStaff
      ? `Staff avg (${staff?.avgServiceMinutes}m/token) + historical delta (${Math.round(seasonalDelta)}m)`
      : `Weighted median (${communityWait}m) + historical delta (${Math.round(seasonalDelta)}m)`;
  } else if (effectiveCurrentWait !== null) {
    estimated30Min = Math.max(2, Math.round(effectiveCurrentWait + trendSlope * 0.5));
    estimated60Min = Math.max(2, Math.round(effectiveCurrentWait + trendSlope));
    estimateConfidence = hasActiveStaff ? confidenceLevel : 'low';
    estimateNote = hasActiveStaff
      ? `Based on live staff counter (${staff?.avgServiceMinutes}m/token)`
      : `Low confidence – based on ${validRecent.length} report(s) only (sparse history)`;
    formula = `Direct projection from current ${hasActiveStaff ? 'staff rate' : 'community median'}`;
  } else if (hasSufficientHistory && histNow && histNext) {
    dataSource = 'historical';
    estimated30Min = Math.round((histNow.avgWaitMinutes + histNext.avgWaitMinutes) / 2);
    estimated60Min = Math.round(histNext.avgWaitMinutes);
    estimateConfidence = 'low';
    estimateNote = 'Low confidence – historical day/hour average only (no live report)';
    formula = `Historical average for ${day}:${hour}:00 (${Math.round(histNow.avgWaitMinutes)}m)`;
  }

  return {
    department,
    reportedWaitMinutes: communityWait,
    reportedQueueSize,
    validReportCount: validRecent.length,
    flaggedCount,
    expiredCount,
    freshestMinutesAgo,
    confidenceLevel,
    confidenceReason,
    crowdLevel: classifyCrowd(effectiveCurrentWait),
    estimated30Min,
    estimated60Min,
    estimateConfidence,
    estimateNote,
    trend,
    bestVisitWindow: computeBestVisitWindow(patterns, department, day),
    staffToken: staff?.currentToken ?? null,
    staffCounterName: staff?.counterName ?? null,
    staffStatus: staff?.status ?? null,
    staffStatusNote: staff?.statusNote ?? null,
    staffUpdatedAt: staff?.updatedAt ?? null,
    avgServiceMinutes: staff?.avgServiceMinutes ?? null,
    dataSource,
    calculationInputs: {
      dataSource,
      staffToken: staff?.currentToken ?? null,
      avgServiceMinutes: staff?.avgServiceMinutes ?? null,
      validReports: validRecent.length,
      freshestMinutesAgo,
      historicalAvg: histNow ? Math.round(histNow.avgWaitMinutes) : null,
      formula,
    },
  };
}

export function computeCitizenTokenEstimate(params: {
  locationId: string;
  department?: string;
  myToken: number;
}): CitizenTokenEstimate | null {
  const locations = getAllLocations();
  const loc = locations.find((l) => l.id === params.locationId);
  if (!loc) return null;

  const counters = getStaffCountersForLocation(loc.id);
  const matchedCounter =
    (params.department
      ? counters.find((c) => c.department.toLowerCase() === params.department!.toLowerCase())
      : undefined) ?? counters[0];

  const currentToken = matchedCounter?.currentToken ?? 1;
  const avgServiceMinutes = matchedCounter?.avgServiceMinutes ?? 4.0;
  const department = matchedCounter?.department ?? params.department ?? loc.departments[0] ?? 'Counter';
  const tokensAhead = Math.max(0, params.myToken - currentToken);

  const minMinutes =
    tokensAhead === 0 ? 0 : Math.max(1, Math.round(tokensAhead * avgServiceMinutes * 0.8));
  const maxMinutes =
    tokensAhead === 0
      ? 5
      : Math.max(minMinutes + 3, Math.round(tokensAhead * avgServiceMinutes * 1.2));

  return {
    locationId: loc.id,
    locationName: loc.name,
    department,
    myToken: params.myToken,
    currentToken,
    tokensAhead,
    avgServiceMinutes,
    minMinutes,
    maxMinutes,
    rangeText: `${minMinutes}–${maxMinutes} min`,
    staffStatus: matchedCounter?.status ?? null,
    dataSource: matchedCounter ? 'staff' : 'historical',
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
    const staffCounters = getStaffCountersForLocation(loc.id);
    const patterns = getHistoricalPatterns(loc.id);

    const departmentsDetail = loc.departments.map((dept) =>
      aggregateDepartment(dept, reports, staffCounters, patterns, nowMs)
    );

    const activeDepts = departmentsDetail.filter(
      (d) => d.reportedWaitMinutes !== null || d.staffToken !== null
    );

    const reportedDepts = departmentsDetail.filter(
      (d) => d.reportedWaitMinutes !== null
    );

    const overallWaitMinutes =
      reportedDepts.length > 0
        ? Math.round(
            reportedDepts.reduce((s, d) => s + (d.reportedWaitMinutes ?? 0), 0) /
              reportedDepts.length
          )
        : null;

    const overallQueueSize =
      reportedDepts.length > 0
        ? Math.round(
            reportedDepts.reduce((s, d) => s + (d.reportedQueueSize ?? 0), 0) /
              reportedDepts.length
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

    const staffDept =
      departmentsDetail.find((d) => d.dataSource === 'staff') ?? null;
    const primaryDept = staffDept ?? activeDepts[0] ?? departmentsDetail[0];

    return {
      ...loc,
      overallWaitMinutes,
      overallQueueSize,
      crowdLevel: primaryDept?.crowdLevel ?? 'unknown',
      confidenceLevel: primaryDept?.confidenceLevel ?? 'low',
      freshestMinutesAgo,
      totalValidReports,
      totalFlaggedReports,
      totalExpiredReports,
      estimated30Min: primaryDept?.estimated30Min ?? null,
      estimated60Min: primaryDept?.estimated60Min ?? null,
      estimateConfidence: primaryDept?.estimateConfidence ?? 'low',
      estimateNote:
        primaryDept?.estimateNote ?? 'No recent reports or staff updates',
      trend: primaryDept?.trend ?? 'unknown',
      bestVisitWindow: primaryDept?.bestVisitWindow ?? 'Insufficient historical data',
      distanceKm: haversineKm(userLat, userLng, loc.lat, loc.lng),
      nowServingToken: staffDept?.staffToken ?? null,
      staffStatus: staffDept?.staffStatus ?? null,
      staffStatusNote: staffDept?.staffStatusNote ?? null,
      staffUpdatedAt: staffDept?.staffUpdatedAt ?? null,
      avgServiceMinutes: staffDept?.avgServiceMinutes ?? null,
      dataSource: primaryDept?.dataSource ?? 'none',
      departmentsDetail,
      alternatives: [],
    };
  });

  for (const loc of summaries) {
    const currentEffectiveWait =
      loc.overallWaitMinutes ?? loc.estimated30Min ?? 999;

    const candidates: NearbyAlternative[] = summaries
      .filter((other) => other.id !== loc.id && other.category === loc.category)
      .map((other) => {
        const otherWait = other.overallWaitMinutes ?? other.estimated30Min;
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
          estimated30Min: other.estimated30Min,
          crowdLevel: other.crowdLevel,
          confidenceLevel: other.confidenceLevel,
          timeSavedMinutes: timeSaved,
        };
      })
      .filter((alt) => (alt.timeSavedMinutes ?? 0) > 2 || alt.crowdLevel === 'short')
      .sort((a, b) => {
        const scoreA = (a.reportedWaitMinutes ?? a.estimated30Min ?? 30) + a.distanceKm * 3;
        const scoreB = (b.reportedWaitMinutes ?? b.estimated30Min ?? 30) + b.distanceKm * 3;
        return scoreA - scoreB;
      })
      .slice(0, 2);

    loc.alternatives = candidates;
  }

  return summaries;
}
