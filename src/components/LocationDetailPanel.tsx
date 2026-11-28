import { useState } from 'react';
import {
  AlertTriangle,
  ArrowDownRight,
  ArrowRight,
  ArrowUpRight,
  ChevronDown,
  ChevronUp,
  Clock,
  HelpCircle,
  MapPin,
  Navigation,
  PlusCircle,
  ShieldCheck,
  Ticket,
  Users,
} from 'lucide-react';
import type {
  ConfidenceLevel,
  LanguageCode,
  LocationSummary,
  QueueReport,
} from '../../shared/types';
import { UI_TEXT } from '../i18n';

interface LocationDetailPanelProps {
  location: LocationSummary | null;
  language: LanguageCode;
  sessionId: string;
  onReportSubmitted: (report: QueueReport) => void;
  onSelectLocation: (id: string) => void;
}

function ConfidenceBadge({ level }: { level: ConfidenceLevel }) {
  const styles =
    level === 'high'
      ? 'bg-emerald-50 text-emerald-800 border-emerald-200'
      : level === 'medium'
        ? 'bg-amber-50 text-amber-800 border-amber-200'
        : 'bg-rose-50 text-rose-800 border-rose-200';

  return (
    <span
      className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[11px] font-semibold capitalize ${styles}`}
    >
      <ShieldCheck className="h-3 w-3" />
      {level} confidence
    </span>
  );
}

function formatUpdatedAge(iso: string | null, justNowLabel: string): string {
  if (!iso) return '';
  const mins = Math.max(0, Math.round((Date.now() - new Date(iso).getTime()) / 60_000));
  if (mins <= 1) return justNowLabel;
  return `Updated ${mins}m ago`;
}

export function LocationDetailPanel({
  location,
  language,
  sessionId,
  onReportSubmitted,
  onSelectLocation,
}: LocationDetailPanelProps) {
  const t = UI_TEXT[language];
  const [dept, setDept] = useState('');
  const [queueSize, setQueueSize] = useState('20');
  const [waitMinutes, setWaitMinutes] = useState('25');
  const [submitting, setSubmitting] = useState(false);
  const [feedback, setFeedback] = useState<string | null>(null);
  const [showCalc, setShowCalc] = useState(false);

  if (!location) {
    return (
      <div className="rounded-2xl border border-[#A9A39A]/45 bg-white p-6 text-center text-sm text-[#5B626E]">
        Select a place on the map or list to view live token status, estimates, and alternatives.
      </div>
    );
  }

  const selectedDept =
    dept && location.departments.includes(dept)
      ? dept
      : location.departments[0] ?? 'General';

  const primaryDept =
    location.departmentsDetail.find((d) => d.dataSource === 'staff') ??
    location.departmentsDetail[0];

  const handleManualSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    setFeedback(null);
    try {
      const res = await fetch('/api/reports', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          locationId: location.id,
          department: selectedDept,
          queueSize: Number(queueSize),
          waitMinutes: Number(waitMinutes),
          language,
          source: 'manual',
          sessionId,
        }),
      });
      const data = (await res.json()) as { report?: QueueReport; error?: string };
      if (data.report) {
        onReportSubmitted(data.report);
        setFeedback(
          data.report.status === 'valid'
            ? 'Report saved! Estimate updated.'
            : `Flagged (${data.report.status.replace('_', ' ')}): ${data.report.flagReason}`
        );
      } else {
        setFeedback(data.error ?? 'Failed to submit report.');
      }
    } catch {
      setFeedback(t.serverError);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="space-y-4 rounded-2xl border border-[#A9A39A]/45 bg-white p-4 shadow-sm">
      {/* Header */}
      <div className="flex flex-wrap items-start justify-between gap-2 border-b border-[#A9A39A]/30 pb-3">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <h3 className="text-lg font-bold text-[#2E3440]">{location.name}</h3>
            {location.isDemo && (
              <span className="rounded-md bg-[#F2EFEA] px-2 py-0.5 text-[10px] font-bold uppercase tracking-wide text-[#5B626E]">
                {t.demoData}
              </span>
            )}
            <span
              className={`inline-flex items-center gap-1 rounded-md px-2 py-0.5 text-[10px] font-bold uppercase ${
                location.dataSource === 'staff'
                  ? 'bg-emerald-100 text-emerald-800'
                  : 'bg-amber-100 text-amber-800'
              }`}
            >
              {location.dataSource === 'staff' ? t.verifiedByStaff : t.communityReport}
            </span>
          </div>
          <p className="mt-0.5 flex items-center gap-1.5 text-xs text-[#5B626E]">
            <MapPin className="h-3.5 w-3.5 text-[#A9A39A]" />
            {location.address} · {location.distanceKm} km
          </p>
        </div>
        <ConfidenceBadge level={location.confidenceLevel} />
      </div>

      {/* Live Staff Token Banner (Task 1) */}
      {location.nowServingToken !== null && (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-emerald-200 bg-emerald-50/70 px-3.5 py-2.5 text-xs text-emerald-950">
          <div className="flex items-center gap-2 font-bold">
            <Ticket className="h-4 w-4 text-emerald-700" />
            <span>
              {t.nowServing} #{location.nowServingToken}
            </span>
            {location.avgServiceMinutes && (
              <span className="font-normal text-emerald-800">
                (~{location.avgServiceMinutes} min/token)
              </span>
            )}
          </div>
          <div className="flex items-center gap-2">
            <span
              className={`rounded-full px-2 py-0.5 text-[10px] font-bold uppercase ${
                location.staffStatus === 'open'
                  ? 'bg-emerald-700 text-white'
                  : 'bg-amber-600 text-white'
              }`}
            >
              {location.staffStatus ?? 'open'}
            </span>
            <span className="text-[11px] text-emerald-800">
              {formatUpdatedAge(location.staffUpdatedAt, t.updatedJustNow)}
            </span>
          </div>
        </div>
      )}

      {/* Community Reported vs Honest Estimate */}
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        <div className="rounded-xl border border-[#A9A39A]/40 bg-[#F2EFEA]/70 p-3.5">
          <div className="flex items-center justify-between">
            <span className="text-xs font-bold uppercase tracking-wider text-[#5B626E]">
              {t.communityReport}
            </span>
            <Users className="h-4 w-4 text-[#5B626E]" />
          </div>
          <div className="mt-2 flex items-baseline gap-2">
            <span className="text-2xl font-extrabold text-[#2E3440]">
              {location.overallWaitMinutes !== null
                ? `${location.overallWaitMinutes} mins`
                : 'No active report'}
            </span>
            {location.overallQueueSize !== null && (
              <span className="text-xs font-medium text-[#5B626E]">
                (~{location.overallQueueSize} people)
              </span>
            )}
          </div>
          <p className="mt-1.5 text-xs text-[#5B626E]">
            {location.freshestMinutesAgo !== null
              ? `Freshest ${location.freshestMinutesAgo}m ago · ${location.totalValidReports} valid`
              : location.totalExpiredReports > 0
                ? `${location.totalExpiredReports} expired report(s) hidden (>120m)`
                : 'No recent crowd report'}
          </p>
        </div>

        <div className="rounded-xl border border-[#B9572F]/30 bg-[#B9572F]/6 p-3.5">
          <div className="flex items-center justify-between">
            <span className="text-xs font-bold uppercase tracking-wider text-[#B9572F]">
              {t.estimateLabel}
            </span>
            <button
              type="button"
              onClick={() => setShowCalc((v) => !v)}
              className="inline-flex items-center gap-1 text-[11px] font-semibold text-[#B9572F] hover:underline"
            >
              <HelpCircle className="h-3.5 w-3.5" />
              {t.howCalculated}
              {showCalc ? <ChevronUp className="h-3 w-3" /> : <ChevronDown className="h-3 w-3" />}
            </button>
          </div>
          <div className="mt-2 flex items-center gap-4">
            <div>
              <span className="block text-[11px] text-[#B9572F]">In 30 mins</span>
              <span className="text-xl font-extrabold text-[#2E3440]">
                {location.estimated30Min !== null ? `~${location.estimated30Min}m` : 'N/A'}
              </span>
            </div>
            <div className="h-7 w-px bg-[#A9A39A]/40" />
            <div>
              <span className="block text-[11px] text-[#B9572F]">In 60 mins</span>
              <span className="text-xl font-extrabold text-[#2E3440]">
                {location.estimated60Min !== null ? `~${location.estimated60Min}m` : 'N/A'}
              </span>
            </div>
            <div className="ml-auto flex items-center gap-1 rounded-lg bg-white px-2 py-1 text-xs font-semibold text-[#2E3440] border border-[#A9A39A]/40">
              {location.trend === 'rising' && (
                <>
                  <ArrowUpRight className="h-3.5 w-3.5 text-rose-600" /> Rising
                </>
              )}
              {location.trend === 'falling' && (
                <>
                  <ArrowDownRight className="h-3.5 w-3.5 text-emerald-600" /> Falling
                </>
              )}
              {(location.trend === 'steady' || location.trend === 'unknown') && (
                <>
                  <ArrowRight className="h-3.5 w-3.5 text-slate-500" />{' '}
                  {location.trend === 'steady' ? 'Steady' : 'Limited'}
                </>
              )}
            </div>
          </div>
          <p className="mt-1.5 text-[11px] text-[#2E3440]/85">
            {location.estimateNote}
          </p>
        </div>
      </div>

      {/* How is this calculated? Expander (Task 5) */}
      {showCalc && primaryDept && (
        <div className="rounded-xl border border-[#A9A39A]/50 bg-[#F2EFEA] p-3 text-xs text-[#2E3440] space-y-1">
          <div className="font-bold">Calculation Inputs ({primaryDept.department})</div>
          <div>
            <strong>Formula:</strong> {primaryDept.calculationInputs.formula}
          </div>
          <div className="flex flex-wrap gap-3 text-[11px] text-[#5B626E]">
            <span>Source: {primaryDept.calculationInputs.dataSource}</span>
            <span>Valid reports: {primaryDept.calculationInputs.validReports}</span>
            {primaryDept.calculationInputs.staffToken !== null && (
              <span>Staff token: #{primaryDept.calculationInputs.staffToken}</span>
            )}
            {primaryDept.calculationInputs.historicalAvg !== null && (
              <span>Historical hour avg: {primaryDept.calculationInputs.historicalAvg}m</span>
            )}
          </div>
        </div>
      )}

      {/* Best Visiting Window */}
      <div className="flex items-center gap-2 rounded-xl bg-emerald-50 border border-emerald-200 px-3.5 py-2.5 text-xs text-emerald-900">
        <Clock className="h-4 w-4 text-emerald-700 shrink-0" />
        <span>
          <strong>Less Crowded Window Today:</strong> {location.bestVisitWindow}
        </span>
      </div>

      {/* Department & Counter Breakdown */}
      <div>
        <h4 className="text-xs font-bold uppercase tracking-wider text-[#5B626E] mb-2">
          Counters &amp; Departments
        </h4>
        <div className="divide-y divide-[#A9A39A]/25 rounded-xl border border-[#A9A39A]/40">
          {location.departmentsDetail.map((d) => (
            <div
              key={d.department}
              className="flex flex-wrap items-center justify-between gap-2 px-3 py-2 text-xs"
            >
              <div>
                <span className="font-semibold text-[#2E3440]">{d.department}</span>
                {d.staffToken !== null && (
                  <span className="ml-2 rounded bg-emerald-100 px-1.5 py-0.5 text-[10px] font-bold text-emerald-800">
                    Token #{d.staffToken} ({d.staffStatus ?? 'open'})
                  </span>
                )}
              </div>
              <div className="flex items-center gap-3 text-[#5B626E]">
                <span>
                  Est +30m:{' '}
                  <strong className="text-[#B9572F]">
                    {d.estimated30Min !== null ? `~${d.estimated30Min}m` : 'N/A'}
                  </strong>
                </span>
                <ConfidenceBadge level={d.confidenceLevel} />
              </div>
            </div>
          ))}
        </div>
      </div>

      {/* Smart Nearby Alternatives */}
      {location.alternatives.length > 0 && (
        <div>
          <h4 className="text-xs font-bold uppercase tracking-wider text-[#5B626E] mb-2">
            Nearby Alternatives
          </h4>
          <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
            {location.alternatives.map((alt) => (
              <button
                key={alt.locationId}
                type="button"
                onClick={() => onSelectLocation(alt.locationId)}
                className="flex items-center justify-between rounded-xl border border-[#A9A39A]/40 bg-[#F2EFEA]/60 p-2.5 text-left hover:border-[#B9572F] transition"
              >
                <div>
                  <div className="text-xs font-bold text-[#2E3440]">{alt.name}</div>
                  <div className="mt-0.5 flex items-center gap-1 text-[11px] text-[#5B626E]">
                    <Navigation className="h-3 w-3" /> {alt.distanceKm} km ·{' '}
                    {alt.reportedWaitMinutes ?? alt.estimated30Min}m wait
                  </div>
                </div>
                {alt.timeSavedMinutes !== null && alt.timeSavedMinutes > 0 && (
                  <span className="rounded-lg bg-emerald-100 px-2 py-1 text-[11px] font-bold text-emerald-800">
                    Save ~{alt.timeSavedMinutes}m
                  </span>
                )}
              </button>
            ))}
          </div>
        </div>
      )}

      {/* Quick Manual Report Form (Fallback) */}
      <form
        onSubmit={handleManualSubmit}
        className="rounded-xl border border-[#A9A39A]/40 bg-[#F2EFEA]/60 p-3 space-y-2.5"
      >
        <div className="flex items-center justify-between">
          <span className="text-xs font-bold text-[#2E3440] flex items-center gap-1.5">
            <PlusCircle className="h-4 w-4 text-[#B9572F]" />
            {t.manualReportTitle}
          </span>
        </div>
        <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
          <select
            value={selectedDept}
            onChange={(e) => setDept(e.target.value)}
            aria-label="Department"
            className="rounded-lg border border-[#A9A39A]/60 bg-white px-2.5 py-2 text-xs text-[#2E3440]"
          >
            {location.departments.map((d) => (
              <option key={d} value={d}>
                {d}
              </option>
            ))}
          </select>
          <input
            type="number"
            min={0}
            max={800}
            value={queueSize}
            onChange={(e) => setQueueSize(e.target.value)}
            placeholder="People"
            aria-label="People waiting"
            className="rounded-lg border border-[#A9A39A]/60 bg-white px-2.5 py-2 text-xs text-[#2E3440]"
          />
          <input
            type="number"
            min={0}
            max={480}
            value={waitMinutes}
            onChange={(e) => setWaitMinutes(e.target.value)}
            placeholder="Wait (mins)"
            aria-label="Estimated wait minutes"
            className="rounded-lg border border-[#A9A39A]/60 bg-white px-2.5 py-2 text-xs text-[#2E3440]"
          />
        </div>
        <div className="flex items-center justify-between gap-2">
          <button
            type="submit"
            disabled={submitting}
            className="rounded-lg bg-[#B9572F] px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-[#9e4724] disabled:opacity-50 transition"
          >
            {submitting ? t.processing : t.submitUpdate}
          </button>
          {feedback && (
            <span className="flex items-center gap-1 text-[11px] font-medium text-[#2E3440]">
              <AlertTriangle className="h-3.5 w-3.5 text-[#B9572F] shrink-0" />
              {feedback}
            </span>
          )}
        </div>
      </form>
    </div>
  );
}
