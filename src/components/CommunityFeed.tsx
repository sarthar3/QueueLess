import { CheckCircle2, Clock, ShieldAlert } from 'lucide-react';
import type { QueueReport } from '../../shared/types';

interface CommunityFeedProps {
  reports: QueueReport[];
  title: string;
}

function formatAge(iso: string): string {
  const mins = Math.max(0, Math.round((Date.now() - new Date(iso).getTime()) / 60_000));
  if (mins < 1) return 'Just now';
  if (mins < 60) return `${mins}m ago`;
  const hrs = Math.floor(mins / 60);
  return `${hrs}h ${mins % 60}m ago`;
}

export function CommunityFeed({ reports, title }: CommunityFeedProps) {
  return (
    <section className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
      <div className="flex items-center justify-between mb-3">
        <h3 className="text-sm font-bold text-slate-900">{title}</h3>
        <span className="text-[11px] text-slate-500">
          Duplicate, outlier &amp; expiry (&gt;120m) checks active
        </span>
      </div>

      <div className="space-y-2 max-h-72 overflow-y-auto pr-1">
        {reports.map((r) => {
          const isExpired =
            r.status === 'expired' ||
            (Date.now() - new Date(r.createdAt).getTime()) / 60_000 > 120;
          const isFlagged =
            r.status === 'flagged_duplicate' || r.status === 'flagged_suspicious';

          return (
            <div
              key={r.id}
              className={`rounded-xl border p-2.5 text-xs ${
                isFlagged
                  ? 'border-rose-200 bg-rose-50/60'
                  : isExpired
                    ? 'border-slate-200 bg-slate-50 opacity-70'
                    : 'border-slate-200 bg-white'
              }`}
            >
              <div className="flex flex-wrap items-center justify-between gap-1.5">
                <span className="font-bold text-slate-900">
                  {r.locationName ?? r.locationId} · {r.department}
                </span>
                <div className="flex items-center gap-1.5">
                  <span
                    className={`rounded px-1.5 py-0.5 text-[10px] font-bold uppercase ${
                      r.isDemo
                        ? 'bg-[#F2EFEA] text-[#5B626E]'
                        : 'bg-[#B9572F]/12 text-[#B9572F]'
                    }`}
                  >
                    {r.isDemo ? 'Demo Data' : `Live (${r.source})`}
                  </span>

                  {isFlagged ? (
                    <span className="inline-flex items-center gap-0.5 rounded bg-rose-100 px-1.5 py-0.5 text-[10px] font-bold text-rose-800">
                      <ShieldAlert className="h-3 w-3" />
                      {r.status === 'flagged_duplicate' ? 'Duplicate' : 'Suspicious'}
                    </span>
                  ) : isExpired ? (
                    <span className="inline-flex items-center gap-0.5 rounded bg-slate-200 px-1.5 py-0.5 text-[10px] font-bold text-slate-700">
                      <Clock className="h-3 w-3" /> Expired
                    </span>
                  ) : (
                    <span className="inline-flex items-center gap-0.5 rounded bg-emerald-100 px-1.5 py-0.5 text-[10px] font-bold text-emerald-800">
                      <CheckCircle2 className="h-3 w-3" /> Valid
                    </span>
                  )}
                </div>
              </div>

              <div className="mt-1 flex flex-wrap items-center justify-between gap-2 text-slate-600">
                <span>
                  ~{r.queueSize} people · <strong>{r.waitMinutes} mins</strong>
                </span>
                <span>{formatAge(r.createdAt)}</span>
              </div>

              {r.flagReason && (
                <p className="mt-1 text-[11px] font-medium text-rose-700">
                  Excluded from median: {r.flagReason}
                </p>
              )}
            </div>
          );
        })}
      </div>
    </section>
  );
}
