import { useState } from 'react';
import { Square, Volume2 } from 'lucide-react';
import type {
  CrowdLevel,
  LocationCategory,
  LocationCrowdSummary,
} from '../../shared/types';

interface CrowdSummaryCardProps {
  summary: LocationCrowdSummary | null;
  isSpeaking: boolean;
  onReadAloud: (text: string) => void;
  onStopReading: () => void;
  onSubmitReport: (params: {
    locationId: string;
    crowdLevel: CrowdLevel;
    waitMinutes: number;
    note: string;
  }) => Promise<void>;
}

const CATEGORY_LABELS: Record<LocationCategory, string> = {
  hospital: 'Hospital',
  public_office: 'Public Office',
  restaurant: 'Restaurant',
};

const LEVEL_OPTIONS: Array<{
  id: CrowdLevel;
  label: string;
}> = [
  { id: 'less', label: 'Less Crowd' },
  { id: 'moderate', label: 'Moderate Crowd' },
  { id: 'heavy', label: 'Very Crowded' },
];

export function CrowdSummaryCard({
  summary,
  isSpeaking,
  onReadAloud,
  onStopReading,
  onSubmitReport,
}: CrowdSummaryCardProps) {
  const [crowdLevel, setCrowdLevel] = useState<CrowdLevel>('moderate');
  const [waitMinutes, setWaitMinutes] = useState('');
  const [note, setNote] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [feedback, setFeedback] = useState<string | null>(null);

  if (!summary) {
    return (
      <section className="rounded-2xl border border-[#A9A39A]/45 bg-white p-8 text-center text-sm text-[#5B626E]">
        Select a Coimbatore location above or use voice input to view its crowd summary.
      </section>
    );
  }

  const handleFormSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const parsedWait = Number(waitMinutes);
    if (!waitMinutes.trim() || Number.isNaN(parsedWait) || parsedWait < 0) {
      setFeedback('Please enter the waiting time in minutes.');
      return;
    }

    setSubmitting(true);
    setFeedback(null);
    try {
      await onSubmitReport({
        locationId: summary.locationId,
        crowdLevel,
        waitMinutes: Math.round(parsedWait),
        note,
      });
      setWaitMinutes('');
      setNote('');
      setFeedback('Report added. Summary updated.');
    } catch {
      setFeedback('Could not save report. Please try again.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <section className="rounded-2xl border border-[#A9A39A]/45 bg-white p-5 sm:p-6 shadow-sm space-y-6">
      {/* Header */}
      <div className="flex flex-wrap items-start justify-between gap-3 border-b border-[#A9A39A]/30 pb-4">
        <div>
          <span className="inline-block rounded-full bg-[#F2EFEA] px-2.5 py-0.5 text-[11px] font-semibold text-[#5B626E] mb-1.5">
            {CATEGORY_LABELS[summary.category]}
          </span>
          <h2 className="text-xl sm:text-2xl font-bold text-[#2E3440]">
            {summary.locationName}
          </h2>
          <p className="text-xs text-[#5B626E] mt-0.5">{summary.address}</p>
        </div>

        {isSpeaking ? (
          <button
            type="button"
            onClick={onStopReading}
            className="inline-flex items-center gap-2 rounded-xl border border-rose-300 bg-rose-50 px-3.5 py-2 text-xs font-semibold text-rose-700 hover:bg-rose-600 hover:text-white transition"
          >
            <Square className="h-3.5 w-3.5 fill-current" />
            Stop Reading
          </button>
        ) : (
          <button
            type="button"
            onClick={() => onReadAloud(summary.spokenSummary)}
            className="inline-flex items-center gap-2 rounded-xl border border-[#B9572F]/40 bg-[#B9572F]/10 px-3.5 py-2 text-xs font-semibold text-[#B9572F] hover:bg-[#B9572F] hover:text-white transition"
          >
            <Volume2 className="h-4 w-4" />
            Read Summary Aloud
          </button>
        )}
      </div>

      {/* Report Count & Last Reported Time */}
      <div className="rounded-xl bg-[#F2EFEA] px-4 py-3 text-sm font-medium text-[#2E3440]">
        No of total reports in the past one hour:{' '}
        <strong className="font-bold">{summary.reportsLastHour}</strong>
        {' , '}
        last reported time:{' '}
        <strong className="font-bold">{summary.lastReportedTime ?? 'null'}</strong>
      </div>

      {/* 3-Part Crowd Summary */}
      <div className="space-y-5 text-sm leading-relaxed">
        <div>
          <h3 className="text-xs font-bold uppercase tracking-wider text-[#B9572F] mb-1">
            Present crowd status at this hour
          </h3>
          <p className="text-[#2E3440] text-base">{summary.presentStatusText}</p>
          {summary.outlierNote && (
            <p className="mt-2 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-xs font-medium text-amber-900">
              {summary.outlierNote}
            </p>
          )}
        </div>

        <div>
          <h3 className="text-xs font-bold uppercase tracking-wider text-[#5B626E] mb-1">
            Historical crowd data for this hour
          </h3>
          <p className="text-[#2E3440] text-base">{summary.historicalHourText}</p>
        </div>

        <div>
          <h3 className="text-xs font-bold uppercase tracking-wider text-[#5B626E] mb-1">
            General crowd trends
          </h3>
          <p className="text-[#2E3440] text-base">{summary.generalTrendsText}</p>
        </div>
      </div>

      {/* Simple Crowd Input Form */}
      <form
        onSubmit={handleFormSubmit}
        className="border-t border-[#A9A39A]/30 pt-5 space-y-3"
      >
        <div className="text-xs font-bold uppercase tracking-wider text-[#5B626E]">
          Update crowd status for {summary.locationName}
        </div>

        <div className="flex flex-wrap gap-2">
          {LEVEL_OPTIONS.map((opt) => (
            <button
              key={opt.id}
              type="button"
              onClick={() => setCrowdLevel(opt.id)}
              className={`rounded-xl px-3.5 py-2 text-xs font-semibold border transition ${
                crowdLevel === opt.id
                  ? 'border-[#B9572F] bg-[#B9572F] text-white'
                  : 'border-[#A9A39A]/50 bg-[#F2EFEA]/60 text-[#2E3440] hover:bg-[#F2EFEA]'
              }`}
            >
              {opt.label}
            </button>
          ))}
        </div>

        <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-4 items-end">
          <div>
            <label
              htmlFor="wait-minutes-input"
              className="block text-[11px] font-semibold text-[#5B626E] mb-1"
            >
              Waiting time in minutes
            </label>
            <input
              id="wait-minutes-input"
              type="number"
              min={0}
              max={480}
              required
              value={waitMinutes}
              onChange={(e) => setWaitMinutes(e.target.value)}
              placeholder="e.g. 30"
              className="w-full rounded-xl border border-[#A9A39A]/50 bg-[#F2EFEA]/50 px-3 py-2 text-sm text-[#2E3440] focus:border-[#B9572F] focus:bg-white focus:outline-none"
            />
          </div>

          <div className="sm:col-span-2">
            <label
              htmlFor="report-note-input"
              className="block text-[11px] font-semibold text-[#5B626E] mb-1"
            >
              Note (optional)
            </label>
            <input
              id="report-note-input"
              type="text"
              value={note}
              onChange={(e) => setNote(e.target.value)}
              placeholder="Optional short note (e.g. long line outside)"
              className="w-full rounded-xl border border-[#A9A39A]/50 bg-[#F2EFEA]/50 px-3 py-2 text-sm text-[#2E3440] focus:border-[#B9572F] focus:bg-white focus:outline-none"
            />
          </div>

          <button
            type="submit"
            disabled={submitting}
            className="rounded-xl bg-[#2E3440] px-4 py-2 text-sm font-semibold text-white hover:bg-[#1e232b] disabled:opacity-50 transition"
          >
            {submitting ? 'Saving...' : 'Submit Report'}
          </button>
        </div>

        {feedback && (
          <p className="text-xs font-medium text-[#B9572F]">{feedback}</p>
        )}
      </form>
    </section>
  );
}
