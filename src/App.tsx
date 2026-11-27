import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Building2,
  Hospital,
  Landmark,
  RefreshCw,
  Search,
  Sparkles,
  Utensils,
} from 'lucide-react';
import type {
  LanguageCode,
  LocationCategory,
  LocationSummary,
  QueueReport,
} from '../shared/types';
import { CommunityFeed } from './components/CommunityFeed';
import { LocationDetailPanel } from './components/LocationDetailPanel';
import { QueueMap } from './components/QueueMap';
import { VoiceAssistant } from './components/VoiceAssistant';
import { LANGUAGES, UI_TEXT } from './i18n';

const CATEGORY_OPTIONS: Array<{
  id: 'all' | LocationCategory;
  label: string;
}> = [
  { id: 'all', label: 'All Places' },
  { id: 'hospital', label: 'Hospitals' },
  { id: 'government', label: 'Govt Offices' },
  { id: 'bank', label: 'Banks' },
  { id: 'restaurant', label: 'Restaurants' },
];

function CategoryIcon({ category }: { category: LocationCategory }) {
  switch (category) {
    case 'hospital':
      return <Hospital className="h-4 w-4 text-rose-600" />;
    case 'government':
      return <Building2 className="h-4 w-4 text-indigo-600" />;
    case 'bank':
      return <Landmark className="h-4 w-4 text-amber-600" />;
    case 'restaurant':
      return <Utensils className="h-4 w-4 text-emerald-600" />;
  }
}

export default function App() {
  const [language, setLanguage] = useState<LanguageCode>('en');
  const [sessionId] = useState(() => 'sess-' + Math.random().toString(36).slice(2, 10));
  const [locations, setLocations] = useState<LocationSummary[]>([]);
  const [reports, setReports] = useState<QueueReport[]>([]);
  const [selectedId, setSelectedId] = useState<string | null>('coimbatore-gh');
  const [matchedIds, setMatchedIds] = useState<string[]>([]);
  const [categoryFilter, setCategoryFilter] = useState<'all' | LocationCategory>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [lastUpdateBanner, setLastUpdateBanner] = useState<string | null>(null);

  const t = UI_TEXT[language];

  const fetchAllData = useCallback(async () => {
    const [locRes, repRes] = await Promise.all([
      fetch('/api/locations'),
      fetch('/api/reports?limit=25'),
    ]);
    const locJson = (await locRes.json()) as { locations: LocationSummary[] };
    const repJson = (await repRes.json()) as { reports: QueueReport[] };
    setLocations(locJson.locations);
    setReports(repJson.reports);
  }, []);

  useEffect(() => {
    void fetchAllData();
  }, [fetchAllData]);

  const handleReportSubmitted = useCallback(
    (report: QueueReport) => {
      setSelectedId(report.locationId);
      setLastUpdateBanner(
        `Live update: New report for ${report.locationName ?? report.locationId} (${report.department}) recalculated community median & AI predictions.`
      );
      void fetchAllData();
    },
    [fetchAllData]
  );

  const handleMatchedLocations = useCallback((matched: LocationSummary[]) => {
    setMatchedIds(matched.map((m) => m.id));
    if (matched.length > 0) {
      setSelectedId(matched[0].id);
    }
  }, []);

  const handleResetDemo = async () => {
    await fetch('/api/demo/reset', { method: 'POST' });
    setLastUpdateBanner('Demo dataset restored to initial state.');
    setMatchedIds([]);
    await fetchAllData();
  };

  const filteredLocations = useMemo(() => {
    return locations.filter((loc) => {
      if (categoryFilter !== 'all' && loc.category !== categoryFilter) return false;
      if (searchQuery.trim()) {
        const q = searchQuery.trim().toLowerCase();
        return (
          loc.name.toLowerCase().includes(q) ||
          loc.address.toLowerCase().includes(q) ||
          loc.aliases.some((a) => a.toLowerCase().includes(q))
        );
      }
      return true;
    });
  }, [locations, categoryFilter, searchQuery]);

  const selectedLocation = useMemo(
    () => locations.find((l) => l.id === selectedId) ?? null,
    [locations, selectedId]
  );

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900">
      {/* Top Navbar */}
      <header className="sticky top-0 z-20 border-b border-slate-200 bg-white/95 backdrop-blur">
        <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-3 px-4 py-3">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-teal-700 text-white font-display font-extrabold text-lg shadow-xs">
              Q
            </div>
            <div>
              <h1 className="text-lg font-extrabold tracking-tight text-slate-900">
                QueueLess
              </h1>
              <p className="text-xs font-medium text-slate-500">{t.tagline}</p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {/* Language Selector */}
            <div
              role="group"
              aria-label="Preferred language"
              className="flex items-center rounded-xl border border-slate-200 bg-slate-100 p-0.5"
            >
              {LANGUAGES.map((lang) => (
                <button
                  key={lang.code}
                  type="button"
                  onClick={() => setLanguage(lang.code)}
                  className={`rounded-lg px-2.5 py-1.5 text-xs font-semibold transition ${
                    language === lang.code
                      ? 'bg-white text-teal-800 shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {lang.nativeLabel}
                </button>
              ))}
            </div>

            <button
              type="button"
              onClick={() => void handleResetDemo()}
              title="Reset demonstration data"
              className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 transition"
            >
              <RefreshCw className="h-3.5 w-3.5" />
              Reset Demo
            </button>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-7xl px-4 py-5 space-y-4">
        {/* Demo Data & Live Update Notice */}
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-teal-200 bg-teal-50/70 px-4 py-2.5 text-xs text-teal-900">
          <span>
            <strong>Prototype Notice:</strong> {t.demoBanner}
          </span>
          {lastUpdateBanner && (
            <span className="inline-flex items-center gap-1 rounded-lg bg-teal-700 px-2.5 py-1 text-[11px] font-semibold text-white">
              <Sparkles className="h-3 w-3" />
              {lastUpdateBanner}
            </span>
          )}
        </div>

        {/* Main 2-Column Workspace */}
        <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
          {/* Left Column: Voice Assistant + Nearby Places List */}
          <div className="space-y-5 lg:col-span-5">
            <VoiceAssistant
              language={language}
              sessionId={sessionId}
              onReportSubmitted={handleReportSubmitted}
              onMatchedLocations={handleMatchedLocations}
            />

            {/* Nearby Places Explorer */}
            <section className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm space-y-3">
              <div className="flex items-center justify-between">
                <h2 className="text-sm font-bold text-slate-900">{t.nearbyPlaces}</h2>
                <span className="text-[11px] text-slate-500">
                  {filteredLocations.length} places
                </span>
              </div>

              <div className="relative">
                <Search className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-slate-400" />
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Search hospital, RTO, bank, restaurant..."
                  className="w-full rounded-xl border border-slate-200 bg-slate-50 pl-9 pr-3 py-2 text-xs text-slate-900 focus:border-teal-600 focus:bg-white focus:outline-none"
                />
              </div>

              <div className="flex flex-wrap gap-1.5">
                {CATEGORY_OPTIONS.map((cat) => (
                  <button
                    key={cat.id}
                    type="button"
                    onClick={() => setCategoryFilter(cat.id)}
                    className={`rounded-full px-3 py-1 text-[11px] font-semibold transition ${
                      categoryFilter === cat.id
                        ? 'bg-slate-900 text-white'
                        : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
                    }`}
                  >
                    {cat.label}
                  </button>
                ))}
              </div>

              <div className="space-y-2 max-h-[380px] overflow-y-auto pr-1">
                {filteredLocations.map((loc) => {
                  const isSelected = loc.id === selectedId;
                  const isMatched = matchedIds.includes(loc.id);
                  return (
                    <button
                      key={loc.id}
                      type="button"
                      onClick={() => setSelectedId(loc.id)}
                      className={`w-full rounded-xl border p-3 text-left transition ${
                        isSelected
                          ? 'border-teal-600 bg-teal-50/50 ring-1 ring-teal-600'
                          : isMatched
                            ? 'border-teal-300 bg-teal-50/20'
                            : 'border-slate-200 bg-white hover:border-slate-300'
                      }`}
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="flex items-center gap-2">
                          <CategoryIcon category={loc.category} />
                          <div>
                            <div className="text-sm font-bold text-slate-900">
                              {loc.name}
                            </div>
                            <div className="text-[11px] text-slate-500">
                              {loc.distanceKm} km away ·{' '}
                              {loc.freshestMinutesAgo !== null
                                ? `Updated ${loc.freshestMinutesAgo}m ago`
                                : 'No fresh report'}
                            </div>
                          </div>
                        </div>

                        <div className="text-right shrink-0">
                          <div
                            className={`text-sm font-extrabold ${
                              loc.crowdLevel === 'short'
                                ? 'text-emerald-700'
                                : loc.crowdLevel === 'moderate'
                                  ? 'text-amber-700'
                                  : loc.crowdLevel === 'heavy'
                                    ? 'text-rose-700'
                                    : 'text-slate-500'
                            }`}
                          >
                            {loc.overallWaitMinutes !== null
                              ? `${loc.overallWaitMinutes}m`
                              : 'No data'}
                          </div>
                          <div className="text-[10px] font-medium text-teal-700">
                            {loc.predicted30Min !== null
                              ? `AI +30m: ~${loc.predicted30Min}m`
                              : 'AI: Low conf.'}
                          </div>
                        </div>
                      </div>
                    </button>
                  );
                })}
              </div>
            </section>
          </div>

          {/* Right Column: Interactive Map + Selected Location Intelligence + Community Feed */}
          <div className="space-y-5 lg:col-span-7">
            <QueueMap
              locations={locations}
              selectedId={selectedId}
              matchedIds={matchedIds}
              onSelect={setSelectedId}
            />

            <LocationDetailPanel
              location={selectedLocation}
              language={language}
              sessionId={sessionId}
              onReportSubmitted={handleReportSubmitted}
              onSelectLocation={setSelectedId}
            />

            <CommunityFeed reports={reports} title={t.recentReports} />
          </div>
        </div>
      </main>
    </div>
  );
}
