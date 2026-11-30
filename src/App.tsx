import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Mic, MicOff, RefreshCw, RotateCcw, Send, Square, Volume2, VolumeX } from 'lucide-react';
import type {
  ChatTurn,
  CrowdLevel,
  LocationCrowdSummary,
  VoiceInterpretResponse,
  VoicePendingState,
} from '../shared/types';
import { computeFrameMetrics, encodeWav16k, splitIntoSpeechChunks } from './audio';
import { CrowdSummaryCard } from './components/CrowdSummaryCard';
import { LocationDropdown } from './components/LocationDropdown';

interface UiMessage extends ChatTurn {
  id: string;
}

const SAMPLE_PROMPTS = [
  'How is the crowd at Coimbatore RTO?',
  'Coimbatore GH is very crowded, 40 minutes wait',
  'The hospital is super packed, 35 mins wait',
  'How is Tirupur Govt Hospital?',
];

const MIN_RECORDING_MS = 600;
const SILENCE_AUTO_STOP_MS = 2000;
const NO_SPEECH_TIMEOUT_MS = 4500;
const SPEECH_PEAK_THRESHOLD = 0.025;
const SPEECH_RMS_THRESHOLD = 0.008;

export default function App() {
  const [locations, setLocations] = useState<LocationCrowdSummary[]>([]);
  const [selectedId, setSelectedId] = useState<string | null>('coimbatore-rto');
  const [inputText, setInputText] = useState('');
  const [messages, setMessages] = useState<UiMessage[]>([
    {
      id: 'welcome',
      role: 'assistant',
      text: 'No crowd reports yet. Ask about any of the 10 Coimbatore places or share a live crowd update.',
    },
  ]);
  const [candidateLocations, setCandidateLocations] = useState<
    Array<{ id: string; name: string }>
  >([]);
  const [pending, setPending] = useState<VoicePendingState | undefined>();

  const [micState, setMicState] = useState<'idle' | 'listening' | 'processing' | 'error'>('idle');
  const [micError, setMicError] = useState<string | null>(null);
  const [voiceInputConfigured, setVoiceInputConfigured] = useState<boolean>(true);
  const [voiceOutputEnabled, setVoiceOutputEnabled] = useState(true);
  const [isSpeaking, setIsSpeaking] = useState(false);

  const streamRef = useRef<MediaStream | null>(null);
  const audioCtxRef = useRef<AudioContext | null>(null);
  const processorRef = useRef<ScriptProcessorNode | null>(null);
  const gainRef = useRef<GainNode | null>(null);
  const chunksRef = useRef<Float32Array[]>([]);
  const sampleRateRef = useRef<number>(16000);
  const recordStartRef = useRef<number>(0);
  const hasSpokenRef = useRef<boolean>(false);
  const lastSpeechAtRef = useRef<number>(0);
  const peakLevelRef = useRef<number>(0);
  const stoppingRef = useRef<boolean>(false);
  const activeAudioRef = useRef<HTMLAudioElement | null>(null);
  const speechRunIdRef = useRef<number>(0);
  const speechAbortRef = useRef<AbortController | null>(null);
  const chatEndRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    chatEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages, candidateLocations]);

  const fetchLocations = useCallback(async () => {
    try {
      const res = await fetch('/api/locations');
      if (!res.ok) return;
      const data = (await res.json()) as { locations: LocationCrowdSummary[] };
      setLocations(data.locations);
    } catch {
      // Keep existing locations if transient error occurs
    }
  }, []);

  useEffect(() => {
    void fetchLocations();
    fetch('/api/health')
      .then((r) => (r.ok ? r.json() : null))
      .then((data: { voiceInputConfigured?: boolean } | null) => {
        if (data && typeof data.voiceInputConfigured === 'boolean') {
          setVoiceInputConfigured(data.voiceInputConfigured);
        }
      })
      .catch(() => {});
  }, [fetchLocations]);

  const stopSpeaking = useCallback(() => {
    speechRunIdRef.current += 1;
    if (speechAbortRef.current) {
      speechAbortRef.current.abort();
      speechAbortRef.current = null;
    }
    setIsSpeaking(false);
    if (activeAudioRef.current) {
      activeAudioRef.current.onended = null;
      activeAudioRef.current.onerror = null;
      activeAudioRef.current.pause();
      activeAudioRef.current.currentTime = 0;
    }
    if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
      try {
        window.speechSynthesis.cancel();
      } catch {
        // ignore
      }
    }
  }, []);

  const speakBrowserFallback = useCallback((text: string) => {
    if (typeof window === 'undefined' || !('speechSynthesis' in window)) return;
    try {
      window.speechSynthesis.cancel();
      const utterance = new SpeechSynthesisUtterance(text);
      utterance.lang = 'en-IN';
      utterance.rate = 0.96;
      utterance.onstart = () => setIsSpeaking(true);
      utterance.onend = () => setIsSpeaking(false);
      utterance.onerror = () => setIsSpeaking(false);
      setIsSpeaking(true);
      window.speechSynthesis.speak(utterance);
    } catch {
      setIsSpeaking(false);
    }
  }, []);

  const fetchTtsBlob = useCallback(async (chunk: string, signal: AbortSignal): Promise<Blob | null> => {
    try {
      const res = await fetch('/api/voice/speak', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ text: chunk }),
        signal,
      });
      if (!res.ok) return null;
      return await res.blob();
    } catch {
      return null;
    }
  }, []);

  const playAudioBlob = useCallback((blob: Blob, runId: number): Promise<boolean> => {
    return new Promise((resolve) => {
      if (speechRunIdRef.current !== runId) {
        resolve(false);
        return;
      }
      const url = URL.createObjectURL(blob);
      const audio = activeAudioRef.current ?? new Audio();
      activeAudioRef.current = audio;

      const finish = (ok: boolean) => {
        audio.onended = null;
        audio.onerror = null;
        URL.revokeObjectURL(url);
        resolve(ok);
      };

      audio.onended = () => finish(true);
      audio.onerror = () => finish(false);
      audio.src = url;
      audio.play().catch(() => finish(false));
    });
  }, []);

  const speak = useCallback(
    async (text: string, force = false) => {
      if (!force && !voiceOutputEnabled) return;
      stopSpeaking();

      const chunks = splitIntoSpeechChunks(text);
      if (chunks.length === 0) return;

      const runId = ++speechRunIdRef.current;
      const controller = new AbortController();
      speechAbortRef.current = controller;
      setIsSpeaking(true);

      let nextPromise: Promise<Blob | null> | null = fetchTtsBlob(chunks[0], controller.signal);

      for (let i = 0; i < chunks.length; i++) {
        if (speechRunIdRef.current !== runId) return;

        const blob = await nextPromise;
        if (speechRunIdRef.current !== runId) return;

        // Prefetch only 1 chunk ahead while current chunk plays
        nextPromise =
          i + 1 < chunks.length ? fetchTtsBlob(chunks[i + 1], controller.signal) : null;

        if (!blob) {
          controller.abort();
          speakBrowserFallback(chunks.slice(i).join(' '));
          return;
        }

        const played = await playAudioBlob(blob, runId);
        if (!played) {
          if (speechRunIdRef.current === runId) {
            controller.abort();
            speakBrowserFallback(chunks.slice(i).join(' '));
          }
          return;
        }
      }

      if (speechRunIdRef.current === runId) {
        setIsSpeaking(false);
      }
    },
    [fetchTtsBlob, playAudioBlob, speakBrowserFallback, stopSpeaking, voiceOutputEnabled]
  );

  const sendToChatbot = useCallback(
    async (rawText: string) => {
      const trimmed = rawText.trim();
      if (!trimmed) return;

      const userTurn: UiMessage = {
        id: `u-${Date.now()}`,
        role: 'user',
        text: trimmed,
      };
      const historySnapshot: ChatTurn[] = messages.slice(-6).map((m) => ({
        role: m.role,
        text: m.text,
      }));

      setMessages((prev) => [...prev, userTurn]);
      setMicState('processing');
      setInputText('');
      setMicError(null);

      try {
        const res = await fetch('/api/voice/interpret', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            text: trimmed,
            pending,
            history: historySnapshot,
          }),
        });
        if (!res.ok) throw new Error('Server error');

        const data = (await res.json()) as VoiceInterpretResponse;
        setPending(data.pending);
        setCandidateLocations(data.candidateLocations ?? []);

        setMessages((prev) => [
          ...prev,
          {
            id: `a-${Date.now()}`,
            role: 'assistant',
            text: data.replyText,
          },
        ]);

        if (data.matchedLocationId) {
          setSelectedId(data.matchedLocationId);
        }
        if (data.summary) {
          setLocations((prev) =>
            prev.map((loc) =>
              loc.locationId === data.summary!.locationId ? data.summary! : loc
            )
          );
        }

        speak(data.speakText);
        setMicState('idle');
      } catch {
        setMicState('error');
        setMessages((prev) => [
          ...prev,
          {
            id: `err-${Date.now()}`,
            role: 'assistant',
            text: 'Could not reach the QueueLess server. Please try again.',
          },
        ]);
      }
    },
    [messages, pending, speak]
  );

  const cleanupAudioResources = useCallback(() => {
    if (processorRef.current) {
      processorRef.current.onaudioprocess = null;
      try {
        processorRef.current.disconnect();
      } catch {
        // ignore
      }
      processorRef.current = null;
    }
    if (gainRef.current) {
      try {
        gainRef.current.disconnect();
      } catch {
        // ignore
      }
      gainRef.current = null;
    }
    if (audioCtxRef.current) {
      void audioCtxRef.current.close().catch(() => {});
      audioCtxRef.current = null;
    }
    if (streamRef.current) {
      for (const track of streamRef.current.getTracks()) {
        track.stop();
      }
      streamRef.current = null;
    }
    chunksRef.current = [];
  }, []);

  useEffect(() => {
    return () => {
      cleanupAudioResources();
      stopSpeaking();
    };
  }, [cleanupAudioResources, stopSpeaking]);

  const finishRecordingAndTranscribe = useCallback(async () => {
    if (stoppingRef.current) return;
    stoppingRef.current = true;

    const durationMs = Date.now() - recordStartRef.current;
    const peak = peakLevelRef.current;
    const hasSpoken = hasSpokenRef.current;
    const capturedChunks = chunksRef.current;
    const sampleRate = sampleRateRef.current;

    cleanupAudioResources();

    if (durationMs < MIN_RECORDING_MS) {
      setMicState('idle');
      setMicError('Tap was too short. Tap to speak and say your message.');
      return;
    }

    if (!hasSpoken || peak < SPEECH_PEAK_THRESHOLD || capturedChunks.length === 0) {
      setMicState('idle');
      setMicError('No speech detected. Please speak clearly into the microphone.');
      return;
    }

    const wavBytes = encodeWav16k(capturedChunks, sampleRate);
    const wavBlob = new Blob([wavBytes], { type: 'audio/wav' });

    setMicState('processing');
    try {
      const res = await fetch('/api/voice/transcribe', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/octet-stream',
          'x-audio-mime': 'audio/wav',
        },
        body: wavBlob,
      });

      if (!res.ok) {
        let reason = 'Voice transcription failed.';
        try {
          const errBody = (await res.json()) as { error?: string };
          if (errBody.error) reason = errBody.error;
        } catch {
          // ignore
        }
        throw new Error(reason);
      }

      const data = (await res.json()) as { text: string; filteredSilence: boolean };
      if (data.filteredSilence || !data.text.trim()) {
        setMicState('idle');
        setMicError('Could not hear clear speech. Please try again.');
        return;
      }

      await sendToChatbot(data.text);
    } catch (err) {
      setMicState('error');
      const msg = err instanceof Error ? err.message : 'Voice transcription failed.';
      setMicError(`${msg} Please try again or type below.`);
    }
  }, [cleanupAudioResources, sendToChatbot]);

  const toggleMic = async () => {
    if (micState === 'listening') {
      void finishRecordingAndTranscribe();
      return;
    }

    if (!voiceInputConfigured) {
      setMicState('error');
      setMicError(
        'SARVAM_API_KEY / GROQ_API_KEY is not set. Add a key to .env for voice transcription, or type your message below.'
      );
      return;
    }

    if (!navigator.mediaDevices?.getUserMedia) {
      setMicState('error');
      setMicError(
        'Microphone recording is unavailable here (requires localhost or HTTPS). You can type below.'
      );
      return;
    }

    stopSpeaking();
    cleanupAudioResources();
    stoppingRef.current = false;

    try {
      setMicError(null);
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      streamRef.current = stream;

      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      const ctx = new AudioCtx();
      if (ctx.state === 'suspended') {
        await ctx.resume();
      }

      audioCtxRef.current = ctx;
      sampleRateRef.current = ctx.sampleRate || 48000;
      chunksRef.current = [];
      hasSpokenRef.current = false;
      peakLevelRef.current = 0;
      const now = Date.now();
      recordStartRef.current = now;
      lastSpeechAtRef.current = now;

      const source = ctx.createMediaStreamSource(stream);
      const processor = ctx.createScriptProcessor(4096, 1, 1);
      const mutedGain = ctx.createGain();
      mutedGain.gain.value = 0;

      processor.onaudioprocess = (event) => {
        if (stoppingRef.current) return;
        const input = event.inputBuffer.getChannelData(0);
        chunksRef.current.push(new Float32Array(input));

        const { peak, rms } = computeFrameMetrics(input);
        if (peak > peakLevelRef.current) peakLevelRef.current = peak;

        const tickNow = Date.now();
        if (peak >= SPEECH_PEAK_THRESHOLD || rms >= SPEECH_RMS_THRESHOLD) {
          hasSpokenRef.current = true;
          lastSpeechAtRef.current = tickNow;
        } else if (
          hasSpokenRef.current &&
          tickNow - lastSpeechAtRef.current >= SILENCE_AUTO_STOP_MS
        ) {
          void finishRecordingAndTranscribe();
        } else if (
          !hasSpokenRef.current &&
          tickNow - recordStartRef.current >= NO_SPEECH_TIMEOUT_MS
        ) {
          void finishRecordingAndTranscribe();
        }
      };

      source.connect(processor);
      processor.connect(mutedGain);
      mutedGain.connect(ctx.destination);

      processorRef.current = processor;
      gainRef.current = mutedGain;
      setMicState('listening');
    } catch {
      cleanupAudioResources();
      setMicState('error');
      setMicError('Microphone access is blocked. Allow permission or type below.');
    }
  };

  const handleManualReport = async (params: {
    locationId: string;
    crowdLevel: CrowdLevel;
    waitMinutes: number;
    note: string;
  }) => {
    const res = await fetch('/api/reports', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(params),
    });
    if (!res.ok) throw new Error('Submit failed');
    const data = (await res.json()) as { summary: LocationCrowdSummary };
    setLocations((prev) =>
      prev.map((loc) => (loc.locationId === data.summary.locationId ? data.summary : loc))
    );
    setCandidateLocations([]);
    setPending(undefined);
    setMessages((prev) => [
      ...prev,
      {
        id: `m-${Date.now()}`,
        role: 'assistant',
        text: `Updated crowd summary for ${data.summary.locationName}.`,
      },
    ]);
  };

  const handleClearData = async () => {
    stopSpeaking();
    const res = await fetch('/api/demo/reset', { method: 'POST' });
    if (!res.ok) return;
    const data = (await res.json()) as { locations: LocationCrowdSummary[] };
    setLocations(data.locations);
    setPending(undefined);
    setCandidateLocations([]);
    setMessages([
      {
        id: `reset-${Date.now()}`,
        role: 'assistant',
        text: 'All crowd data cleared. Ready for fresh user reports.',
      },
    ]);
  };

  const clearChat = () => {
    setPending(undefined);
    setCandidateLocations([]);
    setMessages([
      {
        id: `clr-${Date.now()}`,
        role: 'assistant',
        text: 'Started a fresh chat. Which Coimbatore location are you checking or reporting?',
      },
    ]);
  };

  const selectedSummary = useMemo(
    () => locations.find((l) => l.locationId === selectedId) ?? locations[0] ?? null,
    [locations, selectedId]
  );

  return (
    <div className="min-h-screen bg-[#F2EFEA] text-[#2E3440]">
      {/* Simple Top Bar */}
      <header className="border-b border-[#A9A39A]/40 bg-white">
        <div className="mx-auto flex max-w-4xl items-center justify-between gap-3 px-4 py-3">
          <div className="flex items-center gap-2.5">
            <img src="/logo.png" alt="QueueLess" className="h-8 w-8 object-contain" />
            <div>
              <h1 className="text-lg font-extrabold tracking-tight text-[#2E3440]">
                QueueLess
              </h1>
              <p className="text-xs text-[#5B626E]">
                Don&apos;t wait in line. Know the line.
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            {isSpeaking && (
              <button
                type="button"
                onClick={stopSpeaking}
                className="inline-flex items-center gap-1.5 rounded-xl border border-rose-300 bg-rose-50 px-3 py-1.5 text-xs font-semibold text-rose-700 hover:bg-rose-600 hover:text-white transition"
              >
                <Square className="h-3 w-3 fill-current" />
                Stop Reading
              </button>
            )}

            <button
              type="button"
              onClick={() => {
                if (voiceOutputEnabled) stopSpeaking();
                setVoiceOutputEnabled((v) => !v);
              }}
              className="inline-flex items-center gap-1.5 rounded-xl border border-[#A9A39A]/50 bg-[#F2EFEA]/70 px-3 py-1.5 text-xs font-semibold text-[#2E3440] hover:bg-[#F2EFEA] transition"
            >
              {voiceOutputEnabled ? (
                <Volume2 className="h-3.5 w-3.5 text-[#B9572F]" />
              ) : (
                <VolumeX className="h-3.5 w-3.5 text-[#5B626E]" />
              )}
              {voiceOutputEnabled ? 'Voice On' : 'Voice Muted'}
            </button>

            <button
              type="button"
              onClick={() => void handleClearData()}
              className="inline-flex items-center gap-1.5 rounded-xl border border-[#A9A39A]/50 bg-white px-3 py-1.5 text-xs font-semibold text-[#2E3440] hover:bg-[#F2EFEA] transition"
            >
              <RefreshCw className="h-3.5 w-3.5" />
              Clear All Data
            </button>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-4xl px-4 py-6 space-y-5">
        {/* Voice & Multi-Turn Chatbot */}
        <section className="rounded-2xl border border-[#A9A39A]/45 bg-white p-5 shadow-sm space-y-4">
          <div className="flex items-center justify-between">
            <span className="text-xs font-bold uppercase tracking-wider text-[#5B626E]">
              Voice &amp; Chat Assistant
            </span>
            <button
              type="button"
              onClick={clearChat}
              className="inline-flex items-center gap-1 text-xs font-medium text-[#5B626E] hover:text-[#B9572F] transition"
            >
              <RotateCcw className="h-3.5 w-3.5" />
              New Chat
            </button>
          </div>

          {/* Conversation Thread */}
          <div className="max-h-56 overflow-y-auto space-y-2.5 rounded-xl bg-[#F2EFEA]/55 p-3.5">
            {messages.map((m) => (
              <div
                key={m.id}
                className={`flex ${m.role === 'user' ? 'justify-end' : 'justify-start'}`}
              >
                <div
                  className={`max-w-[85%] rounded-2xl px-3.5 py-2 text-xs sm:text-sm leading-relaxed ${
                    m.role === 'user'
                      ? 'bg-[#B9572F] text-white rounded-br-sm'
                      : 'bg-white border border-[#A9A39A]/35 text-[#2E3440] rounded-bl-sm'
                  }`}
                >
                  {m.text}
                </div>
              </div>
            ))}

            {candidateLocations.length > 0 && (
              <div className="flex flex-wrap gap-1.5 pt-1">
                {candidateLocations.map((cand) => (
                  <button
                    key={cand.id}
                    type="button"
                    onClick={() => void sendToChatbot(cand.name)}
                    className="rounded-lg border border-[#B9572F] bg-white px-2.5 py-1 text-xs font-semibold text-[#B9572F] hover:bg-[#B9572F] hover:text-white transition"
                  >
                    {cand.name}
                  </button>
                ))}
              </div>
            )}
            <div ref={chatEndRef} />
          </div>

          {/* Mic Button + Text Input */}
          <div className="flex flex-col sm:flex-row sm:items-center gap-3">
            <button
              type="button"
              onClick={() => void toggleMic()}
              disabled={micState === 'processing'}
              className={`inline-flex items-center justify-center gap-2.5 rounded-xl px-5 py-3.5 text-sm font-bold text-white shadow-xs transition shrink-0 ${
                micState === 'listening'
                  ? 'bg-rose-600 animate-pulse'
                  : micState === 'processing'
                    ? 'bg-[#2E3440] opacity-75'
                    : 'bg-[#B9572F] hover:bg-[#9e4724]'
              }`}
            >
              {micState === 'listening' ? (
                <MicOff className="h-4 w-4" />
              ) : (
                <Mic className="h-4 w-4" />
              )}
              {micState === 'listening'
                ? 'Listening...'
                : micState === 'processing'
                  ? 'Thinking...'
                  : 'Tap to Speak'}
            </button>

            <form
              onSubmit={(e) => {
                e.preventDefault();
                void sendToChatbot(inputText);
              }}
              className="flex flex-1 items-center gap-2"
            >
              <input
                type="text"
                value={inputText}
                onChange={(e) => setInputText(e.target.value)}
                placeholder='Ask "How is the crowd at Coimbatore RTO?" or report a crowd...'
                className="flex-1 rounded-xl border border-[#A9A39A]/60 bg-[#F2EFEA]/60 px-3.5 py-3 text-sm text-[#2E3440] placeholder:text-[#5B626E] focus:border-[#B9572F] focus:bg-white focus:outline-none"
              />
              <button
                type="submit"
                disabled={micState === 'processing' || !inputText.trim()}
                className="inline-flex items-center gap-1.5 rounded-xl bg-[#2E3440] px-4 py-3 text-sm font-semibold text-white hover:bg-[#1f242d] disabled:opacity-40 transition"
              >
                <Send className="h-4 w-4" />
                Send
              </button>
            </form>
          </div>

          {!voiceInputConfigured && !micError && (
            <div className="rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2 text-xs text-slate-700">
              No speech API key is set — voice transcription is disabled, while text chat and crowd summaries work normally.
            </div>
          )}

          {micError && (
            <div className="rounded-xl border border-amber-200 bg-amber-50 px-3.5 py-2 text-xs text-amber-900">
              {micError}
            </div>
          )}

          <div className="flex flex-wrap items-center gap-1.5">
            <span className="text-[11px] font-medium text-[#5B626E] mr-1">Try:</span>
            {SAMPLE_PROMPTS.map((sample) => (
              <button
                key={sample}
                type="button"
                onClick={() => void sendToChatbot(sample)}
                className="rounded-full border border-[#A9A39A]/50 bg-[#F2EFEA]/70 px-3 py-1 text-xs font-medium text-[#2E3440] hover:border-[#B9572F] hover:text-[#B9572F] transition"
              >
                {sample}
              </button>
            ))}
          </div>
        </section>

        {/* Searchable Dropdown for the 10 Coimbatore Locations */}
        <LocationDropdown
          locations={locations}
          selectedId={selectedSummary?.locationId ?? null}
          onSelect={(id) => {
            setSelectedId(id);
            setPending(undefined);
            setCandidateLocations([]);
          }}
        />

        {/* Spacious Results Area */}
        <CrowdSummaryCard
          summary={selectedSummary}
          isSpeaking={isSpeaking}
          onReadAloud={(text) => speak(text, true)}
          onStopReading={stopSpeaking}
          onSubmitReport={handleManualReport}
        />
      </main>
    </div>
  );
}
