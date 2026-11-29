import type {
  CrowdLevel,
  CrowdReport,
  HistoricalHourPattern,
  LocationCrowdSummary,
  LocationRecord,
} from '../shared/types.js';
import {
  getAllLocations,
  getHourlyHistoryForLocation,
  getReportsForLocation,
} from './db.js';

export function formatTime12h(isoOrDate: string | Date): string {
  const d = typeof isoOrDate === 'string' ? new Date(isoOrDate) : isoOrDate;
  return d.toLocaleTimeString('en-US', {
    hour: 'numeric',
    minute: '2-digit',
    hour12: true,
    timeZone: 'Asia/Kolkata',
  });
}

function getCurrentHourIST(nowMs: number): number {
  const hourStr = new Date(nowMs).toLocaleString('en-US', {
    hour: 'numeric',
    hour12: false,
    timeZone: 'Asia/Kolkata',
  });
  return Number(hourStr) % 24;
}

export function formatHourLabel(hour24: number): string {
  const h = ((hour24 % 24) + 24) % 24;
  const suffix = h >= 12 ? 'PM' : 'AM';
  const h12 = h % 12 === 0 ? 12 : h % 12;
  return `${h12} ${suffix}`;
}

export function classifyCrowdFromWait(waitMinutes: number): CrowdLevel {
  if (waitMinutes <= 15) return 'less';
  if (waitMinutes <= 30) return 'moderate';
  return 'heavy';
}

function describeCrowdPhrase(level: CrowdLevel): string {
  switch (level) {
    case 'less':
      return 'not very crowded';
    case 'moderate':
      return 'moderately crowded';
    case 'heavy':
      return 'very crowded';
  }
}

function describeHistoricalLabel(avgWait: number): string {
  if (avgWait <= 15) return 'less crowd';
  if (avgWait <= 30) return 'moderate crowd';
  return 'severe crowd';
}

function detectOutlierNote(recentReports: CrowdReport[]): string | null {
  if (recentReports.length === 1) {
    const r = recentReports[0];
    if (r.waitMinutes >= 180) {
      return `Possible outlier: the reported wait time of ${r.waitMinutes} min is unusually high.`;
    }
    return null;
  }

  if (recentReports.length < 2) return null;

  for (let i = 0; i < recentReports.length; i++) {
    const target = recentReports[i];
    const others = recentReports
      .filter((_, idx) => idx !== i)
      .map((r) => r.waitMinutes)
      .sort((a, b) => a - b);
    const otherMedian = others[Math.floor(others.length / 2)];

    const isHighOutlier = target.waitMinutes > otherMedian * 2.2 + 15;
    const isLowOutlier = otherMedian >= 25 && target.waitMinutes < otherMedian * 0.25;

    if (isHighOutlier || isLowOutlier) {
      return `Possible outlier: one report mentioned ${target.waitMinutes} min, which differs sharply from other reports this hour.`;
    }
  }

  return null;
}

function buildGeneralTrendsText(history: HistoricalHourPattern[]): string {
  if (history.length === 0) {
    return 'No required data found.';
  }

  const sorted = [...history].sort((a, b) => a.hourOfDay - b.hourOfDay);

  if (sorted.length <= 2) {
    const windows = sorted
      .map((h) => `${formatHourLabel(h.hourOfDay)} to ${formatHourLabel(h.hourOfDay + 1)}`)
      .join(' and ');
    const avg = sorted.reduce((sum, h) => sum + h.avgWaitMinutes, 0) / sorted.length;
    const label = avg <= 15 ? 'less' : avg <= 30 ? 'moderate' : 'heavy';
    return `Historical crowd data is collected only from ${windows}. At this hour crowd is ${label}. Data for other hours is not available.`;
  }

  let lowest = sorted[0];
  let peak = sorted[0];
  for (const h of sorted) {
    if (h.avgWaitMinutes < lowest.avgWaitMinutes) lowest = h;
    if (h.avgWaitMinutes > peak.avgWaitMinutes) peak = h;
  }

  const lowestWindow = `${formatHourLabel(lowest.hourOfDay)} to ${formatHourLabel(lowest.hourOfDay + 1)}`;
  const peakLabel = formatHourLabel(peak.hourOfDay);

  const afterPeak = sorted.filter(
    (h) => h.hourOfDay > peak.hourOfDay && h.avgWaitMinutes <= peak.avgWaitMinutes - 6
  );

  let tailClause = '';
  if (afterPeak.length > 0) {
    tailClause = `, and after ${formatHourLabel(afterPeak[0].hourOfDay)} it slowly decreases`;
  }

  const surgeClause =
    peak.hourOfDay > lowest.hourOfDay
      ? `from ${formatHourLabel(lowest.hourOfDay + 1)} it slowly rises to its peak around ${peakLabel}`
      : `its peak is around ${peakLabel}`;

  return `From the reports collected, the lowest crowd was from ${lowestWindow} with estimated waiting times around ${Math.round(lowest.avgWaitMinutes)} min, and ${surgeClause} with waiting times up to ${Math.round(peak.avgWaitMinutes)} min${tailClause}.`;
}

export function buildLocationSummary(
  loc: LocationRecord,
  nowMs = Date.now()
): LocationCrowdSummary {
  const allReports = getReportsForLocation(loc.id);
  const history = getHourlyHistoryForLocation(loc.id);

  const oneHourMs = 60 * 60_000;
  const recentReports = allReports.filter(
    (r) => nowMs - new Date(r.createdAt).getTime() <= oneHourMs
  );

  const reportsLastHour = recentReports.length;
  const lastReportedTime =
    allReports.length > 0 ? formatTime12h(allReports[0].createdAt) : null;

  let currentCrowdLevel: CrowdLevel | 'unknown' = 'unknown';
  let presentStatusText = 'No data has been collected in the past one hour.';
  let outlierNote: string | null = null;

  if (recentReports.length > 0) {
    const waits = recentReports.map((r) => r.waitMinutes).sort((a, b) => a - b);
    const mid = Math.floor(waits.length / 2);
    const medianWait =
      waits.length % 2 === 1
        ? waits[mid]
        : Math.round((waits[mid - 1] + waits[mid]) / 2);
    currentCrowdLevel = classifyCrowdFromWait(medianWait);

    const subject = recentReports.length === 1 ? 'A user mentioned' : 'Users mention';
    const crowdPhrase = describeCrowdPhrase(currentCrowdLevel);

    presentStatusText =
      medianWait > 0
        ? `${subject} the place is ${crowdPhrase} at this hour, with a likely waiting time of around ${medianWait} min.`
        : `${subject} the place is ${crowdPhrase} at this hour with almost no waiting time.`;

    outlierNote = detectOutlierNote(recentReports);
  }

  const currentHour = getCurrentHourIST(nowMs);
  const thisHourHistory = history.find((h) => h.hourOfDay === currentHour);

  let historicalHourText = 'No historical data found for this hour.';
  if (thisHourHistory) {
    const avg = Math.round(thisHourHistory.avgWaitMinutes);
    const label = describeHistoricalLabel(avg);
    if (avg <= 15) {
      historicalHourText = `According to past data, ${label} is expected at this hour with wait times up to ${Math.max(5, avg)} min only.`;
    } else {
      const alsoWord = currentCrowdLevel === 'heavy' && avg > 30 ? ' also' : '';
      historicalHourText = `According to past data${alsoWord}, ${label} is expected at this hour with wait times around ${avg} min.`;
    }
  }

  const generalTrendsText = buildGeneralTrendsText(history);

  const spokenLastPart = lastReportedTime
    ? `Last reported at ${lastReportedTime}.`
    : 'Last reported time is null.';
  const spokenOutlier = outlierNote ? ` ${outlierNote}` : '';
  const spokenSummary =
    `${loc.name}. ${reportsLastHour} ${reportsLastHour === 1 ? 'report' : 'reports'} in the past one hour. ${spokenLastPart} ` +
    `Present crowd status at this hour: ${presentStatusText}${spokenOutlier} ` +
    `Historical crowd data for this hour: ${historicalHourText} ` +
    `General crowd trends: ${generalTrendsText}`;

  return {
    locationId: loc.id,
    locationName: loc.name,
    category: loc.category,
    address: loc.address,
    reportsLastHour,
    lastReportedTime,
    presentStatusText,
    outlierNote,
    historicalHourText,
    generalTrendsText,
    spokenSummary,
    currentCrowdLevel,
  };
}

export function buildAllLocationSummaries(nowMs = Date.now()): LocationCrowdSummary[] {
  return getAllLocations().map((loc) => buildLocationSummary(loc, nowMs));
}
