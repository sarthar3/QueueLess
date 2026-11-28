import { useEffect, useRef, useState } from 'react';
import {
  Bell,
  BellRing,
  CheckCircle2,
  Edit3,
  FileText,
  Mic,
  MicOff,
  RotateCcw,
  Send,
  ShieldCheck,
  Sparkles,
  Volume2,
  VolumeX,
  XCircle,
} from 'lucide-react';
import type {
  CitizenTokenEstimate,
  LanguageCode,
  LocationSummary,
  QueueReport,
  RtoChecklistItem,
  StaffCounterUpdate,
  VoiceDraftReport,
  VoiceFlowStep,
  VoiceInterpretResponse,
} from '../../shared/types';
import { LANGUAGES, SAMPLE_PROMPTS, UI_TEXT } from '../i18n';

interface ChatMessage {
  id: string;
  sender: 'assistant' | 'user';
  text: string;
  detectedLanguages?: string[];
  needsRepeat?: boolean;
}

interface VoiceAssistantProps {
  language: LanguageCode;
  sessionId: string;
  staffMode: boolean;
  watchedToken: CitizenTokenEstimate | null;
  notifyArmed: boolean;
  onArmNotify: (est: CitizenTokenEstimate) => void;
  onReportSubmitted: (report: QueueReport) => void;
  onStaffUpdated: (update: StaffCounterUpdate) => void;
  onMatchedLocations: (locations: LocationSummary[]) => void;
}

interface SpeechRecognitionInstance {
  lang: string;
  interimResults: boolean;
  maxAlternatives: number;
  onresult: ((event: { results: ArrayLike<ArrayLike<{ transcript: string; confidence: number }>> }) => void) | null;
  onerror: ((event: { error: string }) => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
}

function getSpeechRecognitionCtor(): (new () => SpeechRecognitionInstance) | null {
  if (typeof window === 'undefined') return null;
  const win = window as unknown as {
    SpeechRecognition?: new () => SpeechRecognitionInstance;
    webkitSpeechRecognition?: new () => SpeechRecognitionInstance;
  };
  return win.SpeechRecognition ?? win.webkitSpeechRecognition ?? null;
}

export function VoiceAssistant({
  language,
  sessionId,
  staffMode,
  watchedToken,
  notifyArmed,
  onArmNotify,
  onReportSubmitted,
  onStaffUpdated,
  onMatchedLocations,
}: VoiceAssistantProps) {
  const t = UI_TEXT[language];
  const [step, setStep] = useState<VoiceFlowStep>('greeting');
  const [draft, setDraft] = useState<VoiceDraftReport>({});
  const [confirmationRequired, setConfirmationRequired] = useState(false);
  const [disambigOptions, setDisambigOptions] = useState<string[]>([]);
  const [activeChecklist, setActiveChecklist] = useState<RtoChecklistItem | null>(null);
  const [latestEstimate, setLatestEstimate] = useState<CitizenTokenEstimate | null>(null);

  const [messages, setMessages] = useState<ChatMessage[]>([
    { id: 'init', sender: 'assistant', text: t.greeting },
  ]);
  const [inputText, setInputText] = useState('');
  const [micState, setMicState] = useState<'idle' | 'listening' | 'processing' | 'error'>('idle');
  const [voiceOutputEnabled, setVoiceOutputEnabled] = useState(true);
  const [micAvailable, setMicAvailable] = useState(() => Boolean(getSpeechRecognitionCtor()));
  const [micError, setMicError] = useState<string | null>(null);

  const recognitionRef = useRef<SpeechRecognitionInstance | null>(null);
  const chatEndRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    chatEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages, confirmationRequired, activeChecklist, latestEstimate, disambigOptions]);

  useEffect(() => {
    if (step === 'greeting' && messages.length <= 1) {
      setMessages([
        {
          id: 'init-' + language + '-' + String(staffMode),
          sender: 'assistant',
          text: staffMode ? UI_TEXT[language].staffGreeting : UI_TEXT[language].greeting,
        },
      ]);
    }
  }, [language, staffMode, step, messages.length]);

  const speakText = (text: string) => {
    try {
      if (!voiceOutputEnabled || typeof window === 'undefined' || !('speechSynthesis' in window)) {
        return;
      }
      window.speechSynthesis.cancel();
      const utterance = new SpeechSynthesisUtterance(text);
      const locale = LANGUAGES.find((l) => l.code === language)?.speechLocale ?? 'en-IN';
      utterance.lang = locale;
      utterance.rate = 0.96;
      window.speechSynthesis.speak(utterance);
    } catch {
      // Ignore TTS failures gracefully
    }
  };

  const sendToAssistant = async (textToSend: string, speechConfidence?: number) => {
    const trimmed = textToSend.trim();
    if (!trimmed && speechConfidence === undefined) return;

    const userMsg: ChatMessage = {
      id: 'u-' + Date.now(),
      sender: 'user',
      text: trimmed || '(inaudible)',
    };
    setMessages((prev) => [...prev, userMsg]);
    setInputText('');
    setMicState('processing');
    setDisambigOptions([]);

    try {
      const res = await fetch('/api/voice/interpret', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          text: trimmed,
          language,
          step,
          draft,
          sessionId,
          speechConfidence,
          staffMode,
        }),
      });
      if (!res.ok) {
        throw new Error('Server error');
      }
      const data = (await res.json()) as VoiceInterpretResponse;

      setStep(data.nextStep);
      setDraft(data.draft);
      setConfirmationRequired(Boolean(data.confirmationRequired));
      setDisambigOptions(data.disambiguationOptions ?? []);

      if (data.checklist) {
        setActiveChecklist(data.checklist);
      }
      if (data.citizenEstimate) {
        setLatestEstimate(data.citizenEstimate);
      }

      setMessages((prev) => [
        ...prev,
        {
          id: 'a-' + Date.now(),
          sender: 'assistant',
          text: data.replyText,
          detectedLanguages: data.detectedLanguages,
          needsRepeat: data.needsRepeat,
        },
      ]);

      speakText(data.replyText);

      if (data.submittedReport) {
        onReportSubmitted(data.submittedReport);
      }
      if (data.staffUpdate) {
        onStaffUpdated(data.staffUpdate);
      }
      if (data.matchedLocations) {
        onMatchedLocations(data.matchedLocations);
      }
      setMicState('idle');
    } catch {
      setMicState('error');
      setMessages((prev) => [
        ...prev,
        {
          id: 'err-' + Date.now(),
          sender: 'assistant',
          text: t.serverError,
        },
      ]);
    }
  };

  const toggleListening = () => {
    const Ctor = getSpeechRecognitionCtor();
    if (!Ctor) {
      setMicAvailable(false);
      setMicState('error');
      setMicError(t.micUnavailable);
      return;
    }

    if (micState === 'listening' && recognitionRef.current) {
      recognitionRef.current.stop();
      setMicState('idle');
      return;
    }

    try {
      setMicError(null);
      const recognition = new Ctor();
      recognition.lang = LANGUAGES.find((l) => l.code === language)?.speechLocale ?? 'en-IN';
      recognition.interimResults = false;
      recognition.maxAlternatives = 1;

      recognition.onresult = (event) => {
        const result = event.results[0]?.[0];
        const transcript = result?.transcript ?? '';
        const confidence = result?.confidence ?? 0.9;
        setInputText(transcript);
        setMicState('idle');
        void sendToAssistant(transcript, confidence);
      };

      recognition.onerror = (event) => {
        if (event.error === 'not-allowed' || event.error === 'service-not-allowed') {
          setMicAvailable(false);
          setMicState('error');
          setMicError(t.micUnavailable);
        } else if (event.error === 'no-speech') {
          setMicState('idle');
          void sendToAssistant('', 0.1);
        } else {
          setMicState('error');
          setMicError(`${t.micErrorLabel} (${event.error}).`);
        }
      };

      recognition.onend = () => {
        setMicState((prev) => (prev === 'listening' ? 'idle' : prev));
      };

      recognitionRef.current = recognition;
      setMicState('listening');
      recognition.start();
    } catch {
      setMicState('error');
      setMicError(t.micUnavailable);
    }
  };

  const resetConversation = () => {
    setStep('greeting');
    setDraft({});
    setConfirmationRequired(false);
    setDisambigOptions([]);
    setActiveChecklist(null);
    setLatestEstimate(null);
    setMicState('idle');
    setMessages([
      {
        id: 'reset-' + Date.now(),
        sender: 'assistant',
        text: staffMode ? t.staffGreeting : t.greeting,
      },
    ]);
    onMatchedLocations([]);
  };

  const displayedEstimate =
    watchedToken && latestEstimate && watchedToken.locationId === latestEstimate.locationId
      ? watchedToken
      : latestEstimate;

  const checklistTrans = activeChecklist
    ? activeChecklist.translations[language] ?? activeChecklist.translations.en
    : null;

  return (
    <section
      aria-label="Voice Assistant"
      className="flex flex-col rounded-2xl border border-[#A9A39A]/45 bg-white shadow-sm overflow-hidden"
    >
      {/* Header */}
      <div className="flex items-center justify-between gap-3 border-b border-[#2E3440]/15 bg-[#2E3440] px-4 py-3 text-white">
        <div className="flex items-center gap-2.5">
          <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-[#B9572F] text-white">
            <Sparkles className="h-5 w-5" />
          </div>
          <div>
            <div className="flex items-center gap-2">
              <h2 className="text-base font-bold leading-tight">QueueLess Voice</h2>
              <span
                className={`rounded-full px-2 py-0.5 text-[10px] font-bold uppercase ${
                  staffMode ? 'bg-[#B9572F] text-white' : 'bg-white/15 text-[#F2EFEA]'
                }`}
              >
                {staffMode ? t.staffMode : t.citizenMode}
              </span>
            </div>
            <p className="text-xs text-[#F2EFEA]/75">
              English · தமிழ் · हिन्दी · తెలుగు
            </p>
          </div>
        </div>

        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={() => setVoiceOutputEnabled((v) => !v)}
            title={voiceOutputEnabled ? 'Mute voice replies' : 'Enable voice replies'}
            className="rounded-lg bg-white/15 p-2 text-white hover:bg-white/25 transition"
          >
            {voiceOutputEnabled ? <Volume2 className="h-4 w-4" /> : <VolumeX className="h-4 w-4" />}
          </button>
          <button
            type="button"
            onClick={resetConversation}
            title="Start new conversation"
            className="rounded-lg bg-white/15 p-2 text-white hover:bg-white/25 transition"
          >
            <RotateCcw className="h-4 w-4" />
          </button>
        </div>
      </div>

      {/* Prominent Voice-First Microphone Hero Control */}
      <div className="border-b border-[#A9A39A]/35 bg-[#F2EFEA] px-4 py-3 flex flex-col items-center gap-2">
        <button
          type="button"
          onClick={toggleListening}
          disabled={micState === 'processing'}
          className={`w-full sm:w-auto min-w-[220px] inline-flex items-center justify-center gap-2.5 rounded-2xl px-6 py-3.5 text-base font-bold shadow-sm transition ${
            micState === 'listening'
              ? 'bg-rose-600 text-white animate-pulse'
              : micState === 'processing'
                ? 'bg-[#2E3440] text-white opacity-80'
                : 'bg-[#B9572F] text-white hover:bg-[#9e4724]'
          }`}
        >
          {micState === 'listening' ? (
            <MicOff className="h-5 w-5" />
          ) : (
            <Mic className="h-5 w-5" />
          )}
          {micState === 'listening'
            ? t.listening
            : micState === 'processing'
              ? t.processing
              : t.tapToSpeak}
        </button>

        {staffMode && (
          <p className="text-[11px] font-medium text-[#2E3440]/80 text-center">
            {t.staffHint}
          </p>
        )}

        {(!micAvailable || micError || micState === 'error') && (
          <div className="w-full rounded-lg bg-amber-50 border border-amber-200 px-3 py-1.5 text-xs text-amber-900 text-center">
            {micError ?? t.micUnavailable}
          </div>
        )}
      </div>

      {/* Conversation Feed */}
      <div className="flex-1 space-y-3 overflow-y-auto bg-[#F2EFEA]/55 p-4 max-h-80 min-h-[220px]">
        {messages.map((m) => (
          <div
            key={m.id}
            className={`flex flex-col ${m.sender === 'user' ? 'items-end' : 'items-start'}`}
          >
            <div
              className={`max-w-[90%] rounded-2xl px-3.5 py-2.5 text-sm leading-relaxed shadow-xs ${
                m.sender === 'user'
                  ? 'bg-[#B9572F] text-white rounded-br-sm'
                  : m.needsRepeat
                    ? 'bg-amber-50 border border-amber-200 text-amber-950 rounded-bl-sm'
                    : 'bg-white border border-[#A9A39A]/40 text-[#2E3440] rounded-bl-sm'
              }`}
            >
              {m.text}
            </div>
            {m.detectedLanguages && m.detectedLanguages.length > 0 && (
              <span className="mt-1 text-[11px] font-medium text-[#5B626E]">
                {m.detectedLanguages.join(' + ')}
              </span>
            )}
          </div>
        ))}

        {/* Disambiguation quick-pick buttons (Task 4) */}
        {disambigOptions.length > 0 && (
          <div className="flex flex-wrap gap-2">
            {disambigOptions.map((opt) => (
              <button
                key={opt}
                type="button"
                onClick={() => void sendToAssistant(opt)}
                className="rounded-xl border border-[#B9572F] bg-white px-3 py-1.5 text-xs font-semibold text-[#B9572F] hover:bg-[#B9572F] hover:text-white transition"
              >
                {opt}
              </button>
            ))}
          </div>
        )}

        {/* Citizen Token Estimate Card + Notify Me (Task 2) */}
        {displayedEstimate && (
          <div className="rounded-xl border border-[#B9572F]/40 bg-white p-3.5 shadow-xs space-y-2.5">
            <div className="flex items-center justify-between gap-2">
              <div>
                <div className="text-xs font-bold text-[#2E3440]">
                  {displayedEstimate.locationName} · {displayedEstimate.department}
                </div>
                <div className="text-[11px] text-[#5B626E] flex items-center gap-1 mt-0.5">
                  <ShieldCheck className="h-3.5 w-3.5 text-emerald-700" />
                  {displayedEstimate.dataSource === 'staff'
                    ? t.verifiedByStaff
                    : t.communityReport}
                </div>
              </div>
              <span className="rounded-lg bg-[#B9572F]/12 px-2.5 py-1 text-xs font-extrabold text-[#B9572F]">
                ~{displayedEstimate.rangeText}
              </span>
            </div>

            <div className="grid grid-cols-3 gap-2 text-center text-xs">
              <div className="rounded-lg bg-[#F2EFEA] p-2">
                <span className="block text-[10px] text-[#5B626E]">Your Token</span>
                <strong className="text-sm text-[#2E3440]">#{displayedEstimate.myToken}</strong>
              </div>
              <div className="rounded-lg bg-[#F2EFEA] p-2">
                <span className="block text-[10px] text-[#5B626E]">Now Serving</span>
                <strong className="text-sm text-emerald-700">#{displayedEstimate.currentToken}</strong>
              </div>
              <div className="rounded-lg bg-[#F2EFEA] p-2">
                <span className="block text-[10px] text-[#5B626E]">Ahead</span>
                <strong className="text-sm text-[#2E3440]">{displayedEstimate.tokensAhead}</strong>
              </div>
            </div>

            <button
              type="button"
              onClick={() => onArmNotify(displayedEstimate)}
              className={`w-full inline-flex items-center justify-center gap-1.5 rounded-xl px-3 py-2 text-xs font-semibold transition ${
                notifyArmed
                  ? 'bg-emerald-700 text-white'
                  : 'border border-[#B9572F] bg-[#B9572F]/10 text-[#B9572F] hover:bg-[#B9572F] hover:text-white'
              }`}
            >
              {notifyArmed ? <BellRing className="h-4 w-4" /> : <Bell className="h-4 w-4" />}
              {notifyArmed ? t.notifyActive : t.notifyMe}
            </button>
          </div>
        )}

        {/* Voice Document Checklist Card (Task 3) */}
        {checklistTrans && (
          <div className="rounded-xl border border-[#A9A39A]/50 bg-white p-3.5 shadow-xs space-y-2 text-xs">
            <div className="flex items-center gap-1.5 font-bold text-[#2E3440]">
              <FileText className="h-4 w-4 text-[#B9572F]" />
              {checklistTrans.title}
            </div>
            <div>
              <span className="font-semibold text-[#B9572F]">{t.requiredDocs}:</span>
              <ul className="mt-1 list-disc pl-4 space-y-0.5 text-[#2E3440]">
                {checklistTrans.documents.map((doc) => (
                  <li key={doc}>{doc}</li>
                ))}
              </ul>
            </div>
            <div>
              <span className="font-semibold text-[#2E3440]">{t.typicalSteps}:</span>
              <ol className="mt-1 list-decimal pl-4 space-y-0.5 text-[#5B626E]">
                {checklistTrans.steps.map((s) => (
                  <li key={s}>{s}</li>
                ))}
              </ol>
            </div>
            <p className="rounded-lg bg-[#F2EFEA] px-2.5 py-1.5 text-[11px] text-[#5B626E]">
              {checklistTrans.feesNote}
            </p>
          </div>
        )}

        {/* Step 4 Confirmation Card */}
        {confirmationRequired && draft.locationName && (
          <div className="rounded-xl border-2 border-[#B9572F] bg-[#F2EFEA] p-3.5 shadow-xs">
            <p className="text-xs font-bold uppercase tracking-wider text-[#B9572F] mb-2">
              {t.confirmDetails}
            </p>
            <div className="grid grid-cols-2 gap-2 text-sm text-[#2E3440] mb-3">
              <div className="rounded-lg bg-white p-2 border border-[#A9A39A]/35">
                <span className="block text-[11px] text-[#5B626E]">Place</span>
                <span className="font-semibold">{draft.locationName}</span>
              </div>
              <div className="rounded-lg bg-white p-2 border border-[#A9A39A]/35">
                <span className="block text-[11px] text-[#5B626E]">Department</span>
                <span className="font-semibold">{draft.department}</span>
              </div>
              <div className="rounded-lg bg-white p-2 border border-[#A9A39A]/35">
                <span className="block text-[11px] text-[#5B626E]">People Waiting</span>
                <span className="font-semibold">~{draft.queueSize}</span>
              </div>
              <div className="rounded-lg bg-white p-2 border border-[#A9A39A]/35">
                <span className="block text-[11px] text-[#5B626E]">Wait Time</span>
                <span className="font-semibold">{draft.waitMinutes} mins</span>
              </div>
            </div>
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                disabled={micState === 'processing'}
                onClick={() => void sendToAssistant('Yes, submit')}
                className="inline-flex items-center gap-1.5 rounded-lg bg-[#B9572F] px-3.5 py-2 text-xs font-semibold text-white hover:bg-[#9e4724] transition"
              >
                <CheckCircle2 className="h-4 w-4" />
                {t.confirmSubmit}
              </button>
              <button
                type="button"
                disabled={micState === 'processing'}
                onClick={() => {
                  setConfirmationRequired(false);
                  setStep('report_metrics');
                  setInputText(
                    `${draft.queueSize ?? ''} people, ${draft.waitMinutes ?? ''} minutes`
                  );
                }}
                className="inline-flex items-center gap-1.5 rounded-lg border border-[#A9A39A]/60 bg-white px-3 py-2 text-xs font-semibold text-[#2E3440] hover:bg-[#F2EFEA] transition"
              >
                <Edit3 className="h-3.5 w-3.5" />
                {t.editNumbers}
              </button>
              <button
                type="button"
                disabled={micState === 'processing'}
                onClick={() => void sendToAssistant('No, cancel')}
                className="inline-flex items-center gap-1.5 rounded-lg border border-rose-200 bg-white px-3 py-2 text-xs font-semibold text-rose-700 hover:bg-rose-50 transition"
              >
                <XCircle className="h-3.5 w-3.5" />
                {t.cancel}
              </button>
            </div>
          </div>
        )}
        <div ref={chatEndRef} />
      </div>

      {/* Fallback Text Input & Quick Actions */}
      <div className="border-t border-[#A9A39A]/35 bg-white p-3.5 space-y-2.5">
        {!staffMode && (
          <div className="flex flex-wrap items-center gap-1.5">
            <button
              type="button"
              onClick={() =>
                void sendToAssistant("I'm token 47 at Coimbatore RTO, licence renewal")
              }
              className="rounded-xl border border-[#B9572F]/35 bg-[#B9572F]/10 px-2.5 py-1.5 text-xs font-semibold text-[#B9572F] hover:bg-[#B9572F]/20 transition"
            >
              {t.checkTokenBtn}
            </button>
            <button
              type="button"
              onClick={() => void sendToAssistant('What do I need for licence renewal?')}
              className="rounded-xl border border-[#A9A39A]/50 bg-[#F2EFEA] px-2.5 py-1.5 text-xs font-semibold text-[#2E3440] hover:bg-[#A9A39A]/25 transition"
            >
              {t.rtoDocsBtn}
            </button>
            <button
              type="button"
              onClick={() => void sendToAssistant('I want to report a queue')}
              className="rounded-xl border border-[#A9A39A]/50 bg-[#F2EFEA] px-2.5 py-1.5 text-xs font-semibold text-[#2E3440] hover:bg-[#A9A39A]/25 transition"
            >
              {t.reportQueueBtn}
            </button>
          </div>
        )}

        <form
          onSubmit={(e) => {
            e.preventDefault();
            void sendToAssistant(inputText);
          }}
          className="flex items-center gap-2"
        >
          <input
            type="text"
            value={inputText}
            onChange={(e) => setInputText(e.target.value)}
            placeholder={t.typePlaceholder}
            aria-label="Type or edit voice message"
            className="flex-1 rounded-xl border border-[#A9A39A]/60 bg-[#F2EFEA]/60 px-3 py-2 text-sm text-[#2E3440] placeholder:text-[#5B626E] focus:border-[#B9572F] focus:bg-white focus:outline-none"
          />
          <button
            type="submit"
            disabled={micState === 'processing' || !inputText.trim()}
            className="inline-flex items-center gap-1.5 rounded-xl bg-[#2E3440] px-3.5 py-2 text-sm font-semibold text-white hover:bg-[#1f242d] disabled:opacity-40 transition"
          >
            <Send className="h-4 w-4" />
            {t.send}
          </button>
        </form>

        <div className="flex flex-wrap items-center gap-1.5">
          <span className="text-[11px] font-medium text-[#5B626E] mr-1">Try sample:</span>
          {SAMPLE_PROMPTS.map((sample) => (
            <button
              key={sample.label}
              type="button"
              onClick={() => void sendToAssistant(sample.text)}
              className="rounded-full border border-[#A9A39A]/50 bg-[#F2EFEA]/70 px-2.5 py-1 text-[11px] font-medium text-[#2E3440] hover:border-[#B9572F] hover:bg-[#B9572F]/10 hover:text-[#B9572F] transition"
            >
              {sample.label}
            </button>
          ))}
        </div>
      </div>
    </section>
  );
}
