import { useEffect, useRef, useState } from 'react';
import {
  CheckCircle2,
  Edit3,
  Mic,
  MicOff,
  RotateCcw,
  Send,
  Sparkles,
  Volume2,
  VolumeX,
  XCircle,
} from 'lucide-react';
import type {
  LanguageCode,
  LocationSummary,
  QueueReport,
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
  onReportSubmitted: (report: QueueReport) => void;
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
  onReportSubmitted,
  onMatchedLocations,
}: VoiceAssistantProps) {
  const t = UI_TEXT[language];
  const [step, setStep] = useState<VoiceFlowStep>('greeting');
  const [draft, setDraft] = useState<VoiceDraftReport>({});
  const [confirmationRequired, setConfirmationRequired] = useState(false);
  const [messages, setMessages] = useState<ChatMessage[]>([
    { id: 'init', sender: 'assistant', text: t.greeting },
  ]);
  const [inputText, setInputText] = useState('');
  const [isListening, setIsListening] = useState(false);
  const [isLoading, setIsLoading] = useState(false);
  const [voiceOutputEnabled, setVoiceOutputEnabled] = useState(true);
  const [micAvailable, setMicAvailable] = useState(() => Boolean(getSpeechRecognitionCtor()));
  const [micError, setMicError] = useState<string | null>(null);

  const recognitionRef = useRef<SpeechRecognitionInstance | null>(null);
  const chatEndRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    chatEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages, confirmationRequired]);

  // Reset greeting when language changes while idle in greeting
  useEffect(() => {
    if (step === 'greeting' && messages.length === 1) {
      setMessages([{ id: 'init-' + language, sender: 'assistant', text: UI_TEXT[language].greeting }]);
    }
  }, [language, step, messages.length]);

  const speakText = (text: string) => {
    if (!voiceOutputEnabled || typeof window === 'undefined' || !('speechSynthesis' in window)) {
      return;
    }
    window.speechSynthesis.cancel();
    const utterance = new SpeechSynthesisUtterance(text);
    const locale = LANGUAGES.find((l) => l.code === language)?.speechLocale ?? 'en-IN';
    utterance.lang = locale;
    utterance.rate = 0.96;
    window.speechSynthesis.speak(utterance);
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
    setIsLoading(true);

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
        }),
      });
      const data = (await res.json()) as VoiceInterpretResponse;

      setStep(data.nextStep);
      setDraft(data.draft);
      setConfirmationRequired(Boolean(data.confirmationRequired));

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
      if (data.matchedLocations) {
        onMatchedLocations(data.matchedLocations);
      }
    } catch {
      setMessages((prev) => [
        ...prev,
        {
          id: 'err-' + Date.now(),
          sender: 'assistant',
          text: 'Could not reach the QueueLess server. Please try again.',
        },
      ]);
    } finally {
      setIsLoading(false);
    }
  };

  const toggleListening = () => {
    const Ctor = getSpeechRecognitionCtor();
    if (!Ctor) {
      setMicAvailable(false);
      return;
    }

    if (isListening && recognitionRef.current) {
      recognitionRef.current.stop();
      setIsListening(false);
      return;
    }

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
      setIsListening(false);
      void sendToAssistant(transcript, confidence);
    };

    recognition.onerror = (event) => {
      setIsListening(false);
      if (event.error === 'not-allowed' || event.error === 'service-not-allowed') {
        setMicAvailable(false);
        setMicError(t.micUnavailable);
      } else if (event.error === 'no-speech') {
        void sendToAssistant('', 0.1);
      } else {
        setMicError(`Voice input issue (${event.error}). You can type or edit below.`);
      }
    };

    recognition.onend = () => {
      setIsListening(false);
    };

    recognitionRef.current = recognition;
    setIsListening(true);
    recognition.start();
  };

  const resetConversation = () => {
    setStep('greeting');
    setDraft({});
    setConfirmationRequired(false);
    setMessages([{ id: 'reset-' + Date.now(), sender: 'assistant', text: t.greeting }]);
    onMatchedLocations([]);
  };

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
            <h2 className="text-base font-bold leading-tight">QueueLess Voice Assistant</h2>
            <p className="text-xs text-[#F2EFEA]/75">
              English · தமிழ் · हिन्दी · తెలుగు · Code-switching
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

      {/* Conversation Feed */}
      <div className="flex-1 space-y-3 overflow-y-auto bg-[#F2EFEA]/55 p-4 max-h-80 min-h-[240px]">
        {messages.map((m) => (
          <div
            key={m.id}
            className={`flex flex-col ${m.sender === 'user' ? 'items-end' : 'items-start'}`}
          >
            <div
              className={`max-w-[88%] rounded-2xl px-3.5 py-2.5 text-sm leading-relaxed shadow-xs ${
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
                Understood: {m.detectedLanguages.join(' + ')}
              </span>
            )}
          </div>
        ))}

        {/* Step 4 Confirmation Card */}
        {confirmationRequired && draft.locationName && (
          <div className="rounded-xl border-2 border-[#B9572F] bg-[#F2EFEA] p-3.5 shadow-xs">
            <p className="text-xs font-bold uppercase tracking-wider text-[#B9572F] mb-2">
              Confirm Extracted Queue Details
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
                <span className="font-semibold">~{draft.queueSize} people</span>
              </div>
              <div className="rounded-lg bg-white p-2 border border-[#A9A39A]/35">
                <span className="block text-[11px] text-[#5B626E]">Estimated Wait</span>
                <span className="font-semibold">{draft.waitMinutes} mins</span>
              </div>
            </div>
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                disabled={isLoading}
                onClick={() => void sendToAssistant('Yes, submit')}
                className="inline-flex items-center gap-1.5 rounded-lg bg-[#B9572F] px-3.5 py-2 text-xs font-semibold text-white hover:bg-[#9e4724] transition"
              >
                <CheckCircle2 className="h-4 w-4" />
                Confirm & Submit
              </button>
              <button
                type="button"
                disabled={isLoading}
                onClick={() => {
                  setConfirmationRequired(false);
                  setStep('report_metrics');
                  setInputText(
                    `${draft.queueSize ?? ''} people, ${draft.waitMinutes ?? ''} minutes`
                  );
                }}
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 transition"
              >
                <Edit3 className="h-3.5 w-3.5" />
                Edit Numbers
              </button>
              <button
                type="button"
                disabled={isLoading}
                onClick={() => void sendToAssistant('No, cancel')}
                className="inline-flex items-center gap-1.5 rounded-lg border border-rose-200 bg-white px-3 py-2 text-xs font-semibold text-rose-700 hover:bg-rose-50 transition"
              >
                <XCircle className="h-3.5 w-3.5" />
                Cancel
              </button>
            </div>
          </div>
        )}
        <div ref={chatEndRef} />
      </div>

      {/* Controls */}
      <div className="border-t border-slate-200 bg-white p-3.5 space-y-3">
        {(!micAvailable || micError) && (
          <div className="rounded-lg bg-amber-50 border border-amber-200 px-3 py-2 text-xs text-amber-900">
            {micError ?? t.micUnavailable}
          </div>
        )}

        {/* Primary Mic + Quick Actions */}
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={toggleListening}
            className={`inline-flex items-center gap-2 rounded-xl px-4 py-2.5 text-sm font-semibold shadow-xs transition ${
              isListening
                ? 'bg-rose-600 text-white animate-pulse'
                : 'bg-[#B9572F] text-white hover:bg-[#9e4724]'
            }`}
          >
            {isListening ? <MicOff className="h-4 w-4" /> : <Mic className="h-4 w-4" />}
            {isListening ? t.listening : t.tapToSpeak}
          </button>

          <button
            type="button"
            onClick={() => void sendToAssistant('I want to report a queue')}
            className="rounded-xl border border-[#B9572F]/35 bg-[#B9572F]/10 px-3 py-2.5 text-xs font-semibold text-[#B9572F] hover:bg-[#B9572F]/20 transition"
          >
            {t.reportQueueBtn}
          </button>

          <button
            type="button"
            onClick={() =>
              void sendToAssistant('Which hospital nearby has the shortest waiting time?')
            }
            className="rounded-xl border border-[#A9A39A]/50 bg-[#F2EFEA] px-3 py-2.5 text-xs font-semibold text-[#2E3440] hover:bg-[#A9A39A]/25 transition"
          >
            {t.checkWaitBtn}
          </button>
        </div>

        {/* Manual Text Entry / Transcript Correction */}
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
            className="flex-1 rounded-xl border border-[#A9A39A]/60 bg-[#F2EFEA]/60 px-3.5 py-2.5 text-sm text-[#2E3440] placeholder:text-[#5B626E] focus:border-[#B9572F] focus:bg-white focus:outline-none"
          />
          <button
            type="submit"
            disabled={isLoading || !inputText.trim()}
            className="inline-flex items-center gap-1.5 rounded-xl bg-[#2E3440] px-4 py-2.5 text-sm font-semibold text-white hover:bg-[#1f242d] disabled:opacity-40 transition"
          >
            <Send className="h-4 w-4" />
            {t.send}
          </button>
        </form>

        {/* Sample Voice / Code-Switching Chips */}
        <div className="flex flex-wrap items-center gap-1.5 pt-1">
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
