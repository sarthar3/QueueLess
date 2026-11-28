import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  BellRing,
  Building2,
  Hospital,
  Landmark,
  Lock,
  Play,
  RefreshCw,
  Search,
  ShieldCheck,
  Sparkles,
  Ticket,
  Unlock,
  Utensils,
} from 'lucide-react';
import type {
  CitizenTokenEstimate,
  LanguageCode,
  LocationCategory,
  LocationSummary,
  QueueReport,
  StaffCounterUpdate,
} from '../shared/types';
import { CommunityFeed } from './components/CommunityFeed';
import { LocationDetailPanel } from './components/LocationDetailPanel';
import { QueueMap } from './components/QueueMap';
import { VoiceAssistant } from './components/VoiceAssistant';
import { LANGUAGES, UI_TEXT } from './i18n';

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
  const [selectedId, setSelectedId] = useState<string | null>('coimbatore-rto');
  const [matchedIds, setMatchedIds] = useState<string[]>([]);
  const [categoryFilter, setCategoryFilter] = useState<'all' | LocationCategory>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [lastUpdateBanner, setLastUpdateBanner] = useState<string | null>(null);

  // Staff Mode state (Task 1)
  const [staffMode, setStaffMode] = useState(false);
  const [showPinPrompt, setShowPinPrompt] = useState(false);
  const [pinInput, setPinInput] = useState('');
  const [pinError, setPinError] = useState<string | null>(null);

  // Citizen Token "Notify me" state (Task 2)
  const [watchedToken, setWatchedToken] = useState<CitizenTokenEstimate | null>(null);
  const [notifyArmed, setNotifyArmed] = useState(false);
  const [turnAlertText, setTurnAlertText] = useState<string | null>(null);
  const alertFiredRef = useRef(false);

  const t = UI_TEXT[language];

  const categoryOptions: Array<{ id: 'all' | LocationCategory; label: string }> = [
    { id: 'all', label: t.allPlaces },
    { id: 'hospital', label: t.hospitals },
    { id: 'government', label: t.govtOffices },
    { id: 'bank', label: t.banks },
    { id: 'restaurant', label: t.restaurants },
  ];

  const fetchAllData = useCallback(async () => {
    try {
      const [locRes, repRes] = await Promise.all([
        fetch('/api/locations'),
        fetch('/api/reports?limit=25'),
      ]);
      const locJson = (await locRes.json()) as { locations: LocationSummary[] };
      const repJson = (await repRes.json()) as { reports: QueueReport[] };
      setLocations(locJson.locations);
      setReports(repJson.reports);
    } catch {
      // Keep existing state if transient network hiccup occurs
    }
  }, []);

  const triggerTurnAlert = useCallback(
    (est: CitizenTokenEstimate) => {
      if (alertFiredRef.current) return;
      alertFiredRef.current = true;
      const msg = t.notifyAlertSpoken(est.myToken, est.locationName, est.rangeText);
      setTurnAlertText(msg);

      try {
        if ('speechSynthesis' in window) {
          const u = new SpeechSynthesisUtterance(msg);
          u.lang = LANGUAGES.find((l) => l.code === language)?.speechLocale ?? 'en-IN';
          window.speechSynthesis.speak(u);
        }
      } catch {
        // ignore TTS error
      }

      try {
        if ('Notification' in window && Notification.permission === 'granted') {
          new Notification(t.notifyAlertTitle, { body: msg, icon: '/logo.png' });
        }
      } catch {
        // ignore Notification error
      }
    },
    [language, t]
  );

  // Re-evaluate watched token whenever SSE updates arrive
  const refreshWatchedToken = useCallback(
    async (currentWatched: CitizenTokenEstimate, armed: boolean) => {
      try {
        const params = new URLSearchParams({
          locationId: currentWatched.locationId,
          department: currentWatched.department,
          myToken: String(currentWatched.myToken),
        });
        const res = await fetch(`/api/token-estimate?${params.toString()}`);
        if (!res.ok) return;
        const data = (await res.json()) as { estimate: CitizenTokenEstimate };
        setWatchedToken(data.estimate);

        if (
          armed &&
          (data.estimate.tokensAhead <= 5 || data.estimate.minMinutes <= 10)
        ) {
          triggerTurnAlert(data.estimate);
        }
      } catch {
        // ignore
      }
    },
    [triggerTurnAlert]
  );

  useEffect(() => {
    void fetchAllData();
  }, [fetchAllData]);

  // Real-time SSE subscription (Task 1 & 2)
  useEffect(() => {
    const es = new EventSource('/api/events');
    es.addEventListener('queue_update', () => {
      void fetchAllData();
      if (watchedToken && notifyArmed) {
        void refreshWatchedToken(watchedToken, notifyArmed);
      }
    });
    return () => es.close();
  }, [fetchAllData, watchedToken, notifyArmed, refreshWatchedToken]);

  const handleArmNotify = (est: CitizenTokenEstimate) => {
    setWatchedToken(est);
    setNotifyArmed(true);
    alertFiredRef.current = false;
    setTurnAlertText(null);
    if ('Notification' in window && Notification.permission === 'default') {
      void Notification.requestPermission();
    }
    if (est.tokensAhead <= 5 || est.minMinutes <= 10) {
      triggerTurnAlert(est);
    }
  };

  const handleReportSubmitted = useCallback(
    (report: QueueReport) => {
      setSelectedId(report.locationId);
      setLastUpdateBanner(
        `Report saved: ${report.locationName ?? report.locationId} (${report.department}).`
      );
      void fetchAllData();
    },
    [fetchAllData]
  );

  const handleStaffUpdated = useCallback(
    (update: StaffCounterUpdate) => {
      setSelectedId(update.locationId);
      setLastUpdateBanner(
        `${update.locationName ?? update.locationId} · ${update.counterName}: Token #${update.currentToken ?? '-'} (${update.status})`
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

  const handleVerifyPin = async (e: React.FormEvent) => {
    e.preventDefault();
    setPinError(null);
    try {
      const res = await fetch('/api/staff/verify-pin', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ pin: pinInput }),
      });
      if (res.ok) {
        setStaffMode(true);
        setShowPinPrompt(false);
        setPinInput('');
      } else {
        setPinError(t.invalidPin);
      }
    } catch {
      setPinError(t.serverError);
    }
  };

  const handleResetDemo = async () => {
    await fetch('/api/demo/reset', { method: 'POST' });
    setWatchedToken(null);
    setNotifyArmed(false);
    setTurnAlertText(null);
    alertFiredRef.current = false;
    setLastUpdateBanner('Demo dataset restored.');
    setMatchedIds([]);
    await fetchAllData();
  };

  // Scripted 1-click Live Demo Scenario (Task 6)
  const handleRunDemoScenario = async () => {
    setSelectedId('coimbatore-rto');
    setTurnAlertText(null);
    alertFiredRef.current = false;

    // 1. Citizen watches Token 48 at Coimbatore RTO (currently 42 -> 6 ahead, ~22-32m)
    const initialRes = await fetch(
      '/api/token-estimate?locationId=coimbatore-rto&department=License+Renewal&myToken=48'
    );
    const initialData = (await initialRes.json()) as { estimate: CitizenTokenEstimate };
    setWatchedToken(initialData.estimate);
    setNotifyArmed(true);
    setLastUpdateBanner(
      `Demo Step 1: Citizen Token #48 armed (${initialData.estimate.tokensAhead} ahead, ~${initialData.estimate.rangeText}). Staff updating...`
    );

    // 2. Staff updates Counter 3 to Token 46 -> drops to 2 tokens ahead -> Alert fires!
    setTimeout(async () => {
      await fetch('/api/staff/update', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          locationId: 'coimbatore-rto',
          counterName: 'Counter 3',
          department: 'License Renewal',
          currentToken: 46,
          status: 'open',
        }),
      });
      setLastUpdateBanner(
        'Demo Step 2: Staff updated Counter 3 to Token #46 → Citizen estimate dropped & alert fired!'
      );
    }, 1200);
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
    <div className="min-h-screen bg-[#F2EFEA] text-[#2E3440]">
      {/* Top Navbar */}
      <header className="sticky top-0 z-20 border-b border-[#A9A39A]/40 bg-white/95 backdrop-blur">
        <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-2.5 px-3 sm:px-4 py-2.5">
          <div className="flex items-center gap-2.5">
            <img
              src="/logo.png"
              alt="QueueLess logo"
              className="h-9 w-9 sm:h-10 sm:w-10 object-contain"
            />
            <div>
              <h1 className="text-base sm:text-lg font-extrabold tracking-tight text-[#2E3440]">
                QueueLess
              </h1>
              <p className="text-[11px] sm:text-xs font-medium text-[#5B626E]">
                {t.tagline}
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {/* Language Selector */}
            <div
              role="group"
              aria-label="Preferred language"
              className="flex items-center rounded-xl border border-[#A9A39A]/50 bg-[#F2EFEA] p-0.5"
            >
              {LANGUAGES.map((lang) => (
                <button
                  key={lang.code}
                  type="button"
                  onClick={() => setLanguage(lang.code)}
                  className={`rounded-lg px-2 sm:px-2.5 py-1 text-xs font-semibold transition ${
                    language === lang.code
                      ? 'bg-white text-[#B9572F] shadow-xs'
                      : 'text-[#2E3440]/75 hover:text-[#2E3440]'
                  }`}
                >
                  {lang.nativeLabel}
                </button>
              ))}
            </div>

            {/* Staff Mode Toggle (Task 1) */}
            {staffMode ? (
              <button
                type="button"
                onClick={() => setStaffMode(false)}
                className="inline-flex items-center gap-1.5 rounded-xl bg-[#2E3440] px-3 py-1.5 text-xs font-semibold text-white hover:bg-[#1f242d] transition"
              >
                <Unlock className="h-3.5 w-3.5" />
                {t.staffLock}
              </button>
            ) : (
              <button
                type="button"
                onClick={() => setShowPinPrompt((v) => !v)}
                className="inline-flex items-center gap-1.5 rounded-xl border border-[#2E3440]/30 bg-white px-3 py-1.5 text-xs font-semibold text-[#2E3440] hover:bg-[#F2EFEA] transition"
              >
                <Lock className="h-3.5 w-3.5 text-[#B9572F]" />
                {t.staffMode}
              </button>
            )}

            <button
              type="button"
              onClick={() => void handleRunDemoScenario()}
              className="inline-flex items-center gap-1.5 rounded-xl bg-[#B9572F] px-3 py-1.5 text-xs font-semibold text-white hover:bg-[#9e4724] transition"
            >
              <Play className="h-3.5 w-3.5" />
              {t.runDemoScenario}
            </button>

            <button
              type="button"
              onClick={() => void handleResetDemo()}
              className="inline-flex items-center gap-1.5 rounded-xl border border-[#A9A39A]/60 bg-white px-3 py-1.5 text-xs font-semibold text-[#2E3440] hover:bg-[#F2EFEA] transition"
            >
              <RefreshCw className="h-3.5 w-3.5" />
              {t.resetDemo}
            </button>
          </div>
        </div>

        {/* Staff PIN Bar */}
        {showPinPrompt && !staffMode && (
          <form
            onSubmit={handleVerifyPin}
            className="border-t border-[#A9A39A]/30 bg-[#F2EFEA] px-4 py-2 flex flex-wrap items-center justify-end gap-2 text-xs"
          >
            <input
              type="password"
              value={pinInput}
              onChange={(e) => setPinInput(e.target.value)}
              placeholder={t.enterPin}
              className="rounded-lg border border-[#A9A39A]/60 bg-white px-3 py-1.5 text-xs text-[#2E3440]"
            />
            <button
              type="submit"
              className="rounded-lg bg-[#B9572F] px-3 py-1.5 text-xs font-semibold text-white hover:bg-[#9e4724]"
            >
              {t.unlock}
            </button>
            {pinError && <span className="text-rose-700 font-semibold">{pinError}</span>}
          </form>
        )}
      </header>

      <main className="mx-auto max-w-7xl px-3 sm:px-4 py-4 sm:py-5 space-y-4">
        {/* Turn Approaching Spoken & Visual Alert (Task 2) */}
        {turnAlertText && (
          <div className="flex items-center justify-between gap-3 rounded-xl border-2 border-emerald-600 bg-emerald-50 px-4 py-3 text-sm font-semibold text-emerald-950 shadow-sm">
            <div className="flex items-center gap-2.5">
              <BellRing className="h-5 w-5 text-emerald-700 shrink-0 animate-bounce" />
              <div>
                <div className="text-xs font-bold uppercase tracking-wider text-emerald-700">
                  {t.notifyAlertTitle}
                </div>
                <div>{turnAlertText}</div>
              </div>
            </div>
            <button
              type="button"
              onClick={() => setTurnAlertText(null)}
              className="rounded-lg bg-emerald-700 px-3 py-1 text-xs font-semibold text-white"
            >
              OK
            </button>
          </div>
        )}

        {lastUpdateBanner && (
          <div className="flex items-center justify-end">
            <span className="inline-flex items-center gap-1.5 rounded-lg bg-[#B9572F] px-3 py-1.5 text-xs font-semibold text-white">
              <Sparkles className="h-3.5 w-3.5" />
              {lastUpdateBanner}
            </span>
          </div>
        )}

        {/* Main 2-Column Workspace */}
        <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
          {/* Left Column: Voice Assistant (Primary) + Places Explorer */}
          <div className="space-y-5 lg:col-span-5">
            <VoiceAssistant
              language={language}
              sessionId={sessionId}
              staffMode={staffMode}
              watchedToken={watchedToken}
              notifyArmed={notifyArmed}
              onArmNotify={handleArmNotify}
              onReportSubmitted={handleReportSubmitted}
              onStaffUpdated={handleStaffUpdated}
              onMatchedLocations={handleMatchedLocations}
            />

            {/* Nearby Places Explorer */}
            <section className="rounded-2xl border border-[#A9A39A]/45 bg-white p-4 shadow-sm space-y-3">
              <div className="flex items-center justify-between">
                <h2 className="text-sm font-bold text-[#2E3440]">{t.nearbyPlaces}</h2>
                <span className="text-[11px] text-[#5B626E]">
                  {filteredLocations.length} places
                </span>
              </div>

              <div className="relative">
                <Search className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-[#A9A39A]" />
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder={t.searchPlaceholder}
                  className="w-full rounded-xl border border-[#A9A39A]/50 bg-[#F2EFEA]/60 pl-9 pr-3 py-2 text-xs text-[#2E3440] focus:border-[#B9572F] focus:bg-white focus:outline-none"
                />
              </div>

              <div className="flex flex-wrap gap-1.5">
                {categoryOptions.map((cat) => (
                  <button
                    key={cat.id}
                    type="button"
                    onClick={() => setCategoryFilter(cat.id)}
                    className={`rounded-full px-3 py-1 text-[11px] font-semibold transition ${
                      categoryFilter === cat.id
                        ? 'bg-[#2E3440] text-white'
                        : 'bg-[#F2EFEA] text-[#2E3440]/80 hover:bg-[#A9A39A]/25'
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
                          ? 'border-[#B9572F] bg-[#B9572F]/8 ring-1 ring-[#B9572F]'
                          : isMatched
                            ? 'border-[#B9572F]/50 bg-[#B9572F]/5'
                            : 'border-[#A9A39A]/40 bg-white hover:border-[#A9A39A]'
                      }`}
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="flex items-start gap-2">
                          <div className="mt-0.5">
                            <CategoryIcon category={loc.category} />
                          </div>
                          <div>
                            <div className="flex flex-wrap items-center gap-1.5">
                              <span className="text-sm font-bold text-[#2E3440]">
                                {loc.name}
                              </span>
                              {loc.dataSource === 'staff' && (
                                <ShieldCheck
                                  className="h-3.5 w-3.5 text-emerald-700"
                                  aria-label={t.verifiedByStaff}
                                />
                              )}
                            </div>
                            <div className="text-[11px] text-[#5B626E] mt-0.5">
                              {loc.nowServingToken !== null ? (
                                <span className="inline-flex items-center gap-1 font-semibold text-emerald-800">
                                  <Ticket className="h-3 w-3" />
                                  {t.nowServing} #{loc.nowServingToken} · {loc.staffStatus}
                                </span>
                              ) : loc.freshestMinutesAgo !== null ? (
                                `Updated ${loc.freshestMinutesAgo}m ago`
                              ) : (
                                'Historical estimate'
                              )}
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
                              : loc.estimated30Min !== null
                                ? `~${loc.estimated30Min}m`
                                : 'Est.'}
                          </div>
                          <div className="text-[10px] font-semibold text-[#B9572F]">
                            {loc.estimated30Min !== null
                              ? `+30m: ~${loc.estimated30Min}m`
                              : 'Low conf.'}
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
