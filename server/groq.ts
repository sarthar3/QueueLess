import fs from 'node:fs';
import path from 'node:path';
import type {
  ChatTurn,
  CrowdLevel,
  LocationRecord,
  VoicePendingState,
} from '../shared/types.js';

const GROQ_CHAT_URL = 'https://api.groq.com/openai/v1/chat/completions';
const GROQ_TRANSCRIBE_URL = 'https://api.groq.com/openai/v1/audio/transcriptions';

const PRIMARY_LLM_MODEL = 'openai/gpt-oss-120b';
const FALLBACK_LLM_MODEL = 'openai/gpt-oss-20b';
const PRIMARY_WHISPER_MODEL = 'whisper-large-v3-turbo';
const FALLBACK_WHISPER_MODEL = 'whisper-large-v3';

const SILENCE_HALLUCINATIONS = new Set([
  'thank you',
  'thank you.',
  'thanks for watching',
  'thanks for watching.',
  'bye',
  'bye.',
  'you',
  'you.',
  '...',
  '.',
]);

export function loadEnvFile(): void {
  const envPath = path.resolve(process.cwd(), '.env');
  if (!fs.existsSync(envPath)) return;
  const lines = fs.readFileSync(envPath, 'utf-8').split(/\r?\n/);
  for (const line of lines) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith('#')) continue;
    const eqIdx = trimmed.indexOf('=');
    if (eqIdx === -1) continue;
    const key = trimmed.slice(0, eqIdx).trim();
    const val = trimmed.slice(eqIdx + 1).trim();
    if (key && !(key in process.env)) {
      process.env[key] = val;
    }
  }
}

export function getGroqApiKey(): string | undefined {
  loadEnvFile();
  const key = process.env.GROQ_API_KEY?.trim();
  return key && key.startsWith('gsk_') && key.length > 20 ? key : undefined;
}

function extensionFromMime(mimeType: string): string {
  const lower = mimeType.toLowerCase();
  if (lower.includes('mp4') || lower.includes('m4a')) return 'mp4';
  if (lower.includes('ogg')) return 'ogg';
  if (lower.includes('wav')) return 'wav';
  if (lower.includes('mpeg') || lower.includes('mp3')) return 'mp3';
  return 'webm';
}

async function callWhisper(
  apiKey: string,
  model: string,
  audioBuffer: Buffer,
  mimeType: string
): Promise<{ ok: boolean; status: number; text?: string; errorText?: string }> {
  try {
    const cleanMime = mimeType.split(';')[0].trim() || 'audio/wav';
    const ext = extensionFromMime(cleanMime);
    const form = new FormData();
    const blob = new Blob([new Uint8Array(audioBuffer)], {
      type: cleanMime,
    });
    form.append('file', blob, `recording.${ext}`);
    form.append('model', model);
    form.append('language', 'en');
    form.append('temperature', '0');

    const res = await fetch(GROQ_TRANSCRIBE_URL, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${apiKey}`,
      },
      body: form,
    });

    if (!res.ok) {
      const errText = await res.text();
      return { ok: false, status: res.status, errorText: errText };
    }

    const data = (await res.json()) as { text?: string };
    return { ok: true, status: res.status, text: (data.text ?? '').trim() };
  } catch (err) {
    return {
      ok: false,
      status: 0,
      errorText: err instanceof Error ? err.message : 'Network error',
    };
  }
}

export async function transcribeAudioWithGroq(params: {
  audioBuffer: Buffer;
  mimeType: string;
}): Promise<{ text: string; filteredSilence: boolean }> {
  const apiKey = getGroqApiKey();
  if (!apiKey) {
    throw new Error('GROQ_API_KEY is not configured');
  }

  let res = await callWhisper(
    apiKey,
    PRIMARY_WHISPER_MODEL,
    params.audioBuffer,
    params.mimeType
  );

  if (!res.ok && (res.status === 429 || res.status >= 500 || res.status === 0)) {
    await new Promise((r) => setTimeout(r, 700));
    res = await callWhisper(
      apiKey,
      FALLBACK_WHISPER_MODEL,
      params.audioBuffer,
      params.mimeType
    );
  }

  if (!res.ok) {
    let detail = '';
    if (res.errorText) {
      try {
        const parsed = JSON.parse(res.errorText) as { error?: { message?: string } };
        detail = parsed.error?.message ?? '';
      } catch {
        detail = res.errorText.slice(0, 120);
      }
    }
    console.error(`Groq Whisper failed (${res.status}):`, res.errorText);
    throw new Error(
      detail ? `Groq Whisper error (${res.status}): ${detail}` : `Groq Whisper error (${res.status})`
    );
  }

  const text = res.text ?? '';
  const normalized = text.toLowerCase();

  if (text.length < 2 || SILENCE_HALLUCINATIONS.has(normalized)) {
    return { text: '', filteredSilence: true };
  }

  return { text, filteredSilence: false };
}

export interface GroqNluOutput {
  intent: 'ask' | 'report' | 'clarify' | 'out_of_scope';
  locationId: string | null;
  candidateLocationIds: string[];
  crowdLevel: CrowdLevel | null;
  waitMinutes: number | null;
  replyText: string;
  usedModel: string;
}

async function callGroqChat(
  apiKey: string,
  model: string,
  messages: Array<{ role: 'system' | 'user' | 'assistant'; content: string }>
): Promise<{ status: number; content?: string }> {
  try {
    const res = await fetch(GROQ_CHAT_URL, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${apiKey}`,
      },
      body: JSON.stringify({
        model,
        temperature: 0.1,
        max_tokens: 300,
        response_format: { type: 'json_object' },
        messages,
      }),
    });

    if (!res.ok) {
      return { status: res.status };
    }

    const data = (await res.json()) as {
      choices?: Array<{ message?: { content?: string } }>;
    };
    return {
      status: res.status,
      content: data.choices?.[0]?.message?.content,
    };
  } catch {
    return { status: 0 };
  }
}

export async function interpretWithGroq(params: {
  text: string;
  locations: LocationRecord[];
  pending?: VoicePendingState;
  history?: ChatTurn[];
}): Promise<GroqNluOutput | null> {
  const apiKey = getGroqApiKey();
  if (!apiKey) return null;

  const locationCatalog = params.locations
    .map((l) => `- ${l.id}: "${l.name}" (aliases: ${l.aliases.join(', ')}; area: ${l.address})`)
    .join('\n');

  const systemPrompt = `You are QueueLess, a concise English assistant for crowd status at ONLY 10 Coimbatore locations.
Valid locations (ONLY use these exact locationId strings):
${locationCatalog}

Important context: Locations start with ZERO reports and ZERO historical data until users submit reports. You do NOT invent crowd status; when intent="ask" with a valid locationId, the backend looks up live SQLite data (or states no data is collected yet).

Output ONLY valid JSON with these keys:
- "intent": "ask" | "report" | "clarify" | "out_of_scope"
- "locationId": exact ID from the list above, or null
- "candidateLocationIds": array of matching IDs when user is vague, else []
- "crowdLevel": "less" | "moderate" | "heavy" | null
- "waitMinutes": integer minutes (e.g. 40) or null
- "replyText": short, polite English response or follow-up question

STRICT Rules:
1. UNLISTED OR OTHER-CITY PLACES (CRITICAL): Only if the user specifically asks about or reports CROWD / WAITING TIME for a place in a different city (e.g. "Tirupur Govt Hospital", "Erode RTO") or an unlisted hospital/office/restaurant (e.g. "KMCH", "Ramakrishna Hospital"), NEVER map it to a similar-sounding Coimbatore place. Set intent="out_of_scope", locationId=null, candidateLocationIds=[], and replyText="Sorry, that location is not available in QueueLess. I currently only support the 10 listed locations in Coimbatore."
2. ASKING: If user asks about crowd/wait at one clear listed Coimbatore location -> intent="ask", set locationId.
3. REPORTING: Only set intent="report" when BOTH a clear locationId AND an explicit waiting time in minutes (waitMinutes) are given (either in this message or in [Pending context]). NEVER assume or invent default waitMinutes (like 10, 20, or 40) just because the user said "less crowded", "moderate", or "very crowded".
4. CLARIFY:
   - If the user gives crowdLevel (e.g., "heavily crowded", "moderately crowded", "less crowd") WITHOUT giving waitMinutes -> set intent="clarify", keep locationId and crowdLevel, set waitMinutes=null, and ask in replyText approximately how many minutes the waiting time is.
   - If the location is vague (matches multiple places like "hospital", "the restaurant", "Gandhipuram", "Peelamedu") or missing -> set intent="clarify", ask a follow-up question in replyText, and return candidateLocationIds if applicable.
5. ANY OTHER OFF-TOPIC REQUEST (CRITICAL): If the user asks ANYTHING that is not about checking or reporting crowd/waiting times (for example: booking an appointment, applying for a passport/license, required documents, fees, phone numbers, directions, weather, jokes, or general questions—even if they mention a listed place like PSG or Passport Seva), set intent="out_of_scope", locationId=null, candidateLocationIds=[], and replyText="I can only share crowd summaries and accept crowd reports for the 10 Coimbatore locations."`;

  const messages: Array<{ role: 'system' | 'user' | 'assistant'; content: string }> = [
    { role: 'system', content: systemPrompt },
  ];

  const recentHistory = (params.history ?? []).slice(-6);
  for (const turn of recentHistory) {
    messages.push({ role: turn.role, content: turn.text });
  }

  const pendingNote =
    params.pending &&
    (params.pending.locationId ||
      params.pending.crowdLevel ||
      params.pending.waitMinutes !== undefined ||
      params.pending.intent)
      ? `\n[Pending context: ${JSON.stringify(params.pending)}]`
      : '';

  messages.push({
    role: 'user',
    content: `${params.text}${pendingNote}`,
  });

  let modelUsed = PRIMARY_LLM_MODEL;
  let result = await callGroqChat(apiKey, PRIMARY_LLM_MODEL, messages);

  if (result.status !== 200 || !result.content) {
    modelUsed = FALLBACK_LLM_MODEL;
    result = await callGroqChat(apiKey, FALLBACK_LLM_MODEL, messages);
  }

  if (result.status !== 200 || !result.content) {
    return null;
  }

  try {
    const parsed = JSON.parse(result.content) as Partial<GroqNluOutput>;
    const validIds = new Set(params.locations.map((l) => l.id));

    const locationId =
      typeof parsed.locationId === 'string' && validIds.has(parsed.locationId)
        ? parsed.locationId
        : null;

    const candidateLocationIds = Array.isArray(parsed.candidateLocationIds)
      ? parsed.candidateLocationIds.filter((id): id is string => typeof id === 'string' && validIds.has(id))
      : [];

    const crowdLevel: CrowdLevel | null =
      parsed.crowdLevel === 'less' ||
      parsed.crowdLevel === 'moderate' ||
      parsed.crowdLevel === 'heavy'
        ? parsed.crowdLevel
        : null;

    const waitMinutes =
      typeof parsed.waitMinutes === 'number' && !Number.isNaN(parsed.waitMinutes)
        ? Math.max(0, Math.round(parsed.waitMinutes))
        : null;

    const intent =
      parsed.intent === 'ask' ||
      parsed.intent === 'report' ||
      parsed.intent === 'clarify' ||
      parsed.intent === 'out_of_scope'
        ? parsed.intent
        : 'clarify';

    return {
      intent,
      locationId,
      candidateLocationIds,
      crowdLevel,
      waitMinutes,
      replyText:
        typeof parsed.replyText === 'string' && parsed.replyText.trim()
          ? parsed.replyText.trim()
          : 'Could you please clarify which Coimbatore location you mean?',
      usedModel: modelUsed,
    };
  } catch {
    return null;
  }
}
