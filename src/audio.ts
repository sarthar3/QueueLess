const TARGET_SAMPLE_RATE = 16000;

export function computeFrameMetrics(samples: Float32Array): {
  peak: number;
  rms: number;
} {
  if (samples.length === 0) return { peak: 0, rms: 0 };
  let sumSq = 0;
  let peak = 0;
  for (let i = 0; i < samples.length; i++) {
    const abs = Math.abs(samples[i]);
    if (abs > peak) peak = abs;
    sumSq += samples[i] * samples[i];
  }
  return {
    peak,
    rms: Math.sqrt(sumSq / samples.length),
  };
}

export function mergeAndDownsampleTo16k(
  chunks: Float32Array[],
  inputSampleRate: number
): Float32Array {
  let totalLen = 0;
  for (const c of chunks) totalLen += c.length;

  const merged = new Float32Array(totalLen);
  let offset = 0;
  for (const c of chunks) {
    merged.set(c, offset);
    offset += c.length;
  }

  if (inputSampleRate === TARGET_SAMPLE_RATE || totalLen === 0) {
    return merged;
  }

  const ratio = inputSampleRate / TARGET_SAMPLE_RATE;
  const newLength = Math.max(1, Math.round(totalLen / ratio));
  const result = new Float32Array(newLength);

  for (let i = 0; i < newLength; i++) {
    const start = Math.floor(i * ratio);
    const end = Math.min(totalLen, Math.floor((i + 1) * ratio));
    if (end <= start) {
      result[i] = merged[Math.min(start, totalLen - 1)];
    } else {
      let sum = 0;
      for (let j = start; j < end; j++) {
        sum += merged[j];
      }
      result[i] = sum / (end - start);
    }
  }

  return result;
}

export function encodeWav16k(
  chunks: Float32Array[],
  inputSampleRate: number
): Uint8Array<ArrayBuffer> {
  const samples = mergeAndDownsampleTo16k(chunks, inputSampleRate);
  const dataByteLength = samples.length * 2;
  const buffer = new ArrayBuffer(44 + dataByteLength);
  const view = new DataView(buffer);

  const writeStr = (pos: number, str: string) => {
    for (let i = 0; i < str.length; i++) {
      view.setUint8(pos + i, str.charCodeAt(i));
    }
  };

  // Standard RIFF/WAVE 16-bit mono PCM header
  writeStr(0, 'RIFF');
  view.setUint32(4, 36 + dataByteLength, true);
  writeStr(8, 'WAVE');
  writeStr(12, 'fmt ');
  view.setUint32(16, 16, true); // PCM chunk size
  view.setUint16(20, 1, true); // Audio format = PCM
  view.setUint16(22, 1, true); // Channels = 1 (mono)
  view.setUint32(24, TARGET_SAMPLE_RATE, true);
  view.setUint32(28, TARGET_SAMPLE_RATE * 2, true); // Byte rate
  view.setUint16(32, 2, true); // Block align
  view.setUint16(34, 16, true); // Bits per sample
  writeStr(36, 'data');
  view.setUint32(40, dataByteLength, true);

  let offset = 44;
  for (let i = 0; i < samples.length; i++) {
    const clamped = Math.max(-1, Math.min(1, samples[i]));
    view.setInt16(
      offset,
      clamped < 0 ? clamped * 0x8000 : clamped * 0x7fff,
      true
    );
    offset += 2;
  }

  return new Uint8Array(buffer);
}

/**
 * Splits long text into 3-4 balanced sentence chunks for low-latency TTS pipelining,
 * avoiding splits on abbreviations (Dr., Mr., P.M.) or decimal numbers.
 */
export function splitIntoSpeechChunks(rawText: string): string[] {
  const text = rawText.replace(/\s+/g, ' ').trim();
  if (!text) return [];
  if (text.length <= 120) return [text];

  const sentences = text
    .split(/(?<!\bDr|\bMr|\bMs|\bMrs|\bSt|\bNo)(?<=[.!?])\s+(?=[A-Z0-9])/g)
    .map((s) => s.trim())
    .filter(Boolean);

  if (sentences.length <= 1) return [text];

  // Merge tiny leading/adjacent fragments so Chunk 1 starts quickly (~60-140 chars)
  const merged: string[] = [];
  for (const s of sentences) {
    if (merged.length === 0) {
      merged.push(s);
    } else if (merged[merged.length - 1].length < 55 || s.length < 30) {
      merged[merged.length - 1] = `${merged[merged.length - 1]} ${s}`;
    } else {
      merged.push(s);
    }
  }

  // Cap at 4 chunks max to avoid unnecessary pauses or extra requests
  while (merged.length > 4) {
    const last = merged.pop()!;
    merged[merged.length - 1] = `${merged[merged.length - 1]} ${last}`;
  }

  return merged;
}
