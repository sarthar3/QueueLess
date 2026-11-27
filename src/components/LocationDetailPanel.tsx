import { useState } from 'react';
import {
  AlertTriangle,
  ArrowDownRight,
  ArrowRight,
  ArrowUpRight,
  Clock,
  MapPin,
  Navigation,
  PlusCircle,
  ShieldCheck,
  Sparkles,
  Users,
} from 'lucide-react';
import type {
  ConfidenceLevel,
  LanguageCode,
  LocationSummary,
  QueueReport,
} from '../../shared/types';

interface LocationDetailPanelProps {
  location: LocationSummary | null;
  language: LanguageCode;
  sessionId: string;
  onReportSubmitted: (report: QueueReport) => void;
  onSelectLocation: (id: string) => void;
}

function ConfidenceBadge({ level, score }: { level: ConfidenceLevel; score?: number }) {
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
      {level} confidence{score !== undefined ? ` (${score}%)` : ''}
    </span>
  );
}

export function LocationDetailPanel({
  location,
  language,
  sessionId,
  onReportSubmitted,
  onSelectLocation,
}: LocationDetailPanelProps) {
  const [dept, setDept] = useState('');
  const [queueSize, setQueueSize] = useState('20');
  const [waitMinutes, setWaitMinutes] = useState('25');
  const [submitting, setSubmitting] = useState(false);
  const [feedback, setFeedback] = useState<string | null>(null);

  if (!location) {
    return (
      <div className="rounded-2xl border border-slate-200 bg-white p-6 text-center text-sm text-slate-500">
        Select a hospital, office, bank, or restaurant on the map or list to view live queue intelligence and AI predictions.
      </div>
    );
  }

  const selectedDept = dept && location.departments.includes(dept)
    ? dept
    : location.departments[0] ?? 'General';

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
            ? 'Report saved! Community median and AI predictions updated.'
            : `Report saved but flagged (${data.report.status.replace('_', ' ')}): ${data.report.flagReason}`
        );
      } else {
        setFeedback(data.error ?? 'Failed to submit report.');
      }
    } catch {
      setFeedback('Network error while submitting report.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="space-y-4 rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
      {/* Header */}
      <div className="flex flex-wrap items-start justify-between gap-2 border-b border-slate-100 pb-3">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <h3 className="text-lg font-bold text-slate-900">{location.name}</h3>
            {location.isDemo && (
              <span className="rounded-md bg-slate-100 px-2 py-0.5 text-[10px] font-bold uppercase tracking-wide text-slate-600">
                Demo Location
              </span>
            )}
          </div>
          <p className="mt-0.5 flex items-center gap-1.5 text-xs text-slate-500">
            <MapPin className="h-3.5 w-3.5 text-slate-400" />
            {location.address} · {location.distanceKm} km away
          </p>
        </div>
        <ConfidenceBadge level={location.confidenceLevel} score={location.confidenceScore} />
      </div>

      {/* Community Reported vs AI Predicted */}
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        <div className="rounded-xl border border-slate-200 bg-slate-50 p-3.5">
          <div className="flex items-center justify-between">
            <span className="text-xs font-bold uppercase tracking-wider text-slate-600">
              Community Reported
            </span>
            <Users className="h-4 w-4 text-slate-500" />
          </div>
          <div className="mt-2 flex items-baseline gap-2">
            <span className="text-2xl font-extrabold text-slate-900">
              {location.overallWaitMinutes !== null
                ? `${location.overallWaitMinutes} mins`
                : 'No active report'}
            </span>
            {location.overallQueueSize !== null && (
              <span className="text-xs font-medium text-slate-600">
                (~{location.overallQueueSize} people)
              </span>
            )}
          </div>
          <p className="mt-1.5 text-xs text-slate-600">
            {location.freshestMinutesAgo !== null
              ? `Freshest report ${location.freshestMinutesAgo}m ago · ${location.totalValidReports} valid`
              : location.totalExpiredReports > 0
                ? `${location.totalExpiredReports} expired report(s) hidden (>120m)`
                : 'Waiting for first live report'}
          </p>
        </div>

        <div className="rounded-xl border border-[#B9572F]/30 bg-[#B9572F]/6 p-3.5">
          <div className="flex items-center justify-between">
            <span className="text-xs font-bold uppercase tracking-wider text-[#B9572F]">
              AI Predicted Wait
            </span>
            <Sparkles className="h-4 w-4 text-[#B9572F]" />
          </div>
          <div className="mt-2 flex items-center gap-4">
            <div>
              <span className="block text-[11px] text-[#B9572F]">In 30 mins</span>
              <span className="text-xl font-extrabold text-[#2E3440]">
                {location.predicted30Min !== null ? `~${location.predicted30Min}m` : 'N/A'}
              </span>
            </div>
            <div className="h-7 w-px bg-[#A9A39A]/40" />
            <div>
              <span className="block text-[11px] text-[#B9572F]">In 60 mins</span>
              <span className="text-xl font-extrabold text-[#2E3440]">
                {location.predicted60Min !== null ? `~${location.predicted60Min}m` : 'N/A'}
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
            <strong className="capitalize">{location.predictionConfidence} confidence:</strong>{' '}
            {location.predictionNote}
          </p>
        </div>
      </div>

      {/* Best Visiting Window */}
      <div className="flex items-center gap-2 rounded-xl bg-emerald-50 border border-emerald-200 px-3.5 py-2.5 text-xs text-emerald-900">
        <Clock className="h-4 w-4 text-emerald-700 shrink-0" />
        <span>
          <strong>Less Crowded Window Today:</strong> {location.bestVisitWindow}
        </span>
      </div>

      {/* Department Breakdown */}
      <div>
        <h4 className="text-xs font-bold uppercase tracking-wider text-slate-500 mb-2">
          Departments & Counters
        </h4>
        <div className="divide-y divide-slate-100 rounded-xl border border-slate-200">
          {location.departmentsDetail.map((d) => (
            <div
              key={d.department}
              className="flex flex-wrap items-center justify-between gap-2 px-3 py-2 text-xs"
            >
              <span className="font-semibold text-slate-800">{d.department}</span>
              <div className="flex items-center gap-3 text-slate-600">
                <span>
                  Reported:{' '}
                  <strong className="text-slate-900">
                    {d.reportedWaitMinutes !== null ? `${d.reportedWaitMinutes}m` : 'Expired/None'}
                  </strong>
                </span>
                <span>
                  AI +30m:{' '}
                  <strong className="text-[#B9572F]">
                    {d.predicted30Min !== null ? `~${d.predicted30Min}m` : 'N/A'}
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
          <h4 className="text-xs font-bold uppercase tracking-wider text-slate-500 mb-2">
            Smart Nearby Alternatives
          </h4>
          <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
            {location.alternatives.map((alt) => (
              <button
                key={alt.locationId}
                type="button"
                onClick={() => onSelectLocation(alt.locationId)}
                className="flex items-center justify-between rounded-xl border border-slate-200 bg-slate-50 p-2.5 text-left hover:border-teal-400 hover:bg-teal-50/40 transition"
              >
                <div>
                  <div className="text-xs font-bold text-slate-900">{alt.name}</div>
                  <div className="mt-0.5 flex items-center gap-1 text-[11px] text-slate-500">
                    <Navigation className="h-3 w-3" /> {alt.distanceKm} km ·{' '}
                    {alt.reportedWaitMinutes ?? alt.predicted30Min} mins wait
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

      {/* Quick Manual Report Form */}
      <form
        onSubmit={handleManualSubmit}
        className="rounded-xl border border-slate-200 bg-slate-50 p-3 space-y-2.5"
      >
        <div className="flex items-center justify-between">
          <span className="text-xs font-bold text-[#2E3440] flex items-center gap-1.5">
            <PlusCircle className="h-4 w-4 text-[#B9572F]" />
            Submit Manual Queue Report (No Mic Needed)
          </span>
        </div>
        <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
          <select
            value={selectedDept}
            onChange={(e) => setDept(e.target.value)}
            aria-label="Department"
            className="rounded-lg border border-slate-300 bg-white px-2.5 py-2 text-xs text-slate-800"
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
            className="rounded-lg border border-slate-300 bg-white px-2.5 py-2 text-xs text-slate-800"
          />
          <input
            type="number"
            min={0}
            max={360}
            value={waitMinutes}
            onChange={(e) => setWaitMinutes(e.target.value)}
            placeholder="Wait (mins)"
            aria-label="Estimated wait minutes"
            className="rounded-lg border border-slate-300 bg-white px-2.5 py-2 text-xs text-slate-800"
          />
        </div>
        <div className="flex items-center justify-between gap-2">
          <button
            type="submit"
            disabled={submitting}
            className="rounded-lg bg-[#B9572F] px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-[#9e4724] disabled:opacity-50 transition"
          >
            {submitting ? 'Saving...' : 'Submit & Update AI'}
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
