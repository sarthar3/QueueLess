import { loadEnvFile } from './groq.js';

const SARVAM_STT_URL = 'https://api.sarvam.ai/speech-to-text';
const SARVAM_TTS_URL = 'https://api.sarvam.ai/text-to-speech';

const SARVAM_STT_MODEL = 'saarika:v2.5';
const SARVAM_TTS_MODEL = 'bulbul:v3';
const SARVAM_TTS_SPEAKER = 'priya';

export function getSarvamApiKey(): string | undefined {
  loadEnvFile();
  const key = process.env.SARVAM_API_KEY?.trim();
  return key && key.startsWith('sk_') && key.length > 15 ? key : undefined;
}

export async function transcribeAudioWithSarvam(params: {
  audioBuffer: Buffer;
  mimeType: string;
}): Promise<{ text: string; filteredSilence: boolean }> {
  const apiKey = getSarvamApiKey();
  if (!apiKey) {
    throw new Error('SARVAM_API_KEY is not configured');
  }

  const cleanMime = params.mimeType.split(';')[0].trim() || 'audio/wav';
  const form = new FormData();
  const blob = new Blob([new Uint8Array(params.audioBuffer)], { type: cleanMime });
  form.append('file', blob, 'recording.wav');
  form.append('model', SARVAM_STT_MODEL);
  form.append('language_code', 'en-IN');

  const res = await fetch(SARVAM_STT_URL, {
    method: 'POST',
    headers: {
      'api-subscription-key': apiKey,
    },
    body: form,
  });

  if (!res.ok) {
    const errText = await res.text();
    throw new Error(`Sarvam STT error (${res.status}): ${errText.slice(0, 150)}`);
  }

  const data = (await res.json()) as { transcript?: string };
  const text = (data.transcript ?? '').trim();
  if (text.length < 2) {
    return { text: '', filteredSilence: true };
  }

  return { text, filteredSilence: false };
}

export async function synthesizeSpeechWithSarvam(
  text: string
): Promise<{ audioBuffer: Buffer; contentType: string } | null> {
  const apiKey = getSarvamApiKey();
  if (!apiKey) return null;

  try {
    const res = await fetch(SARVAM_TTS_URL, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'api-subscription-key': apiKey,
      },
      body: JSON.stringify({
        text: text.slice(0, 1500),
        target_language_code: 'en-IN',
        speaker: SARVAM_TTS_SPEAKER,
        model: SARVAM_TTS_MODEL,
      }),
    });

    if (!res.ok) {
      return null;
    }

    const data = (await res.json()) as { audios?: string[] };
    const b64 = data.audios?.[0];
    if (!b64) return null;

    return {
      audioBuffer: Buffer.from(b64, 'base64'),
      contentType: 'audio/wav',
    };
  } catch {
    return null;
  }
}
