import { CaptionSegment, CaptionWord, classifyWord } from '@/stores/captionsStore';
import { useAiStore, AI_MODELS, AI_PROVIDER_META, type AiProvider } from '@/stores/aiStore';

export interface TranscriptionPlan {
  primaryProvider: AiProvider;
  primaryModelId: string;
  apiKey: string;
  consentedFallbackProvider: AiProvider | null;
}

/**
 * Resolve which provider will be used for cloud transcription based on current keys and consent.
 */
export function resolveTranscriptionProvider(): {
  provider: AiProvider;
  modelId: string;
  apiKey: string;
  hasKey: boolean;
  consented: boolean;
  providerApiName: string;
} {
  const aiState = useAiStore.getState();
  const modelId = aiState.selectedModel;
  const model = AI_MODELS.find((m) => m.id === modelId);
  let provider: AiProvider =
    model?.provider ||
    (modelId.toLowerCase().startsWith('gemini') ? 'gemini' : 'openai');

  if (provider !== 'gemini' && provider !== 'openai') {
    provider = aiState.getKey('gemini') ? 'gemini' : 'openai';
  }

  const effectiveModelId =
    provider === model?.provider
      ? modelId
      : AI_MODELS.find((m) => m.provider === provider)?.id || (provider === 'gemini' ? 'gemini-2.5-flash' : 'gpt-4o');

  const apiKey = aiState.getKey(provider);
  const meta = AI_PROVIDER_META[provider];

  return {
    provider,
    modelId: effectiveModelId,
    apiKey,
    hasKey: Boolean(apiKey),
    consented: Boolean(aiState.transcriptionConsent[provider]),
    providerApiName: meta.transcriptionApiName || meta.apiName,
  };
}

/**
 * Transcribe audio/video using the configured AI provider.
 * Requires explicit per-provider transcription consent before any network request.
 * Blocks silent cross-provider failover unless the fallback provider is also consented.
 */
export async function transcribeMedia(
  mediaUrl: string,
  fileName: string,
  abortSignal?: AbortSignal,
): Promise<CaptionSegment[]> {
  if (abortSignal?.aborted) {
    throw new Error('Transcription cancelled');
  }

  const aiState = useAiStore.getState();
  const resolved = resolveTranscriptionProvider();

  if (!resolved.apiKey) {
    throw new Error('No AI API key configured. Go to the AI panel and set your Gemini or OpenAI API key to enable transcription.');
  }

  if (!aiState.transcriptionConsent[resolved.provider]) {
    throw new Error(
      `Cloud transcription requires explicit user consent before sending audio to ${resolved.providerApiName}.`,
    );
  }

  // Build attempt chain: only include consented providers (blocks silent cross-provider failover)
  const attempts: { provider: AiProvider; modelId: string; key: string }[] = [
    { provider: resolved.provider, modelId: resolved.modelId, key: resolved.apiKey },
  ];

  const fallbackProvider: AiProvider = resolved.provider === 'gemini' ? 'openai' : 'gemini';
  if (aiState.transcriptionConsent[fallbackProvider]) {
    const fallbackKey = aiState.getKey(fallbackProvider);
    if (fallbackKey) {
      const m = AI_MODELS.find((x) => x.provider === fallbackProvider);
      if (m) attempts.push({ provider: fallbackProvider, modelId: m.id, key: fallbackKey });
    }
  }

  if (abortSignal?.aborted) {
    throw new Error('Transcription cancelled');
  }

  const wavBuffer = await extractAudioWav(mediaUrl);

  if (!wavBuffer || wavBuffer.byteLength === 0) {
    throw new Error('Could not extract audio from media file');
  }

  let lastError: Error | null = null;

  for (const attempt of attempts) {
    if (abortSignal?.aborted) throw new Error('Transcription cancelled');

    try {
      if (attempt.provider === 'gemini') {
        return await transcribeWithGemini(wavBuffer, attempt.key, attempt.modelId, fileName, abortSignal);
      } else {
        return await transcribeWithOpenAI(wavBuffer, attempt.key, fileName, abortSignal);
      }
    } catch (err) {
      lastError = err as Error;
      const msg = (err as Error).message || '';
      const isTransient = msg.includes('503') || msg.includes('429') || msg.includes('UNAVAILABLE') || msg.includes('overloaded');
      if (!isTransient) throw err; // non-transient = don't retry
      console.warn(`[Transcribe] ${attempt.provider}/${attempt.modelId} failed (transient), trying consented fallback...`, err);
    }
  }

  throw lastError || new Error('Transcription failed after all attempts');
}

async function extractAudioWav(mediaUrl: string): Promise<ArrayBuffer | null> {
  try {
    const response = await fetch(mediaUrl);
    const arrayBuffer = await response.arrayBuffer();

    const audioCtx = new AudioContext({ sampleRate: 16000 });
    let audioBuffer: AudioBuffer;
    try {
      audioBuffer = await audioCtx.decodeAudioData(arrayBuffer.slice(0));
    } catch {
      const altCtx = new AudioContext();
      audioBuffer = await altCtx.decodeAudioData(arrayBuffer.slice(0));
      await altCtx.close();
    }

    const channelData = audioBuffer.getChannelData(0);
    const wavBuffer = encodeWAV(channelData, audioBuffer.sampleRate);
    await audioCtx.close();

    return wavBuffer;
  } catch (err) {
    console.error('Audio extraction failed:', err);
    return null;
  }
}

/**
 * Encodes an ArrayBuffer as a base64 string asynchronously using FileReader
 * so large WAV payloads do not block the main UI thread.
 */
export function arrayBufferToBase64(
  buffer: ArrayBuffer,
  abortSignal?: AbortSignal,
): Promise<string> {
  return new Promise((resolve, reject) => {
    if (abortSignal?.aborted) {
      reject(new Error('Transcription cancelled'));
      return;
    }

    const reader = new FileReader();

    const cleanup = () => {
      abortSignal?.removeEventListener('abort', onAbort);
    };

    const onAbort = () => {
      cleanup();
      reader.abort();
      reject(new Error('Transcription cancelled'));
    };

    abortSignal?.addEventListener('abort', onAbort, { once: true });

    reader.onload = () => {
      cleanup();
      if (typeof reader.result !== 'string') {
        reject(new Error('Failed to encode audio as base64: unexpected FileReader result'));
        return;
      }
      const commaIndex = reader.result.indexOf(',');
      if (commaIndex === -1) {
        reject(new Error('Failed to encode audio as base64: invalid data URL format'));
        return;
      }
      resolve(reader.result.slice(commaIndex + 1));
    };

    reader.onerror = () => {
      cleanup();
      reject(reader.error || new Error('Failed to encode audio as base64'));
    };

    reader.onabort = () => {
      cleanup();
      reject(new Error('Transcription cancelled'));
    };

    reader.readAsDataURL(new Blob([buffer], { type: 'audio/wav' }));
  });
}

function encodeWAV(samples: Float32Array, sampleRate: number): ArrayBuffer {
  const buffer = new ArrayBuffer(44 + samples.length * 2);
  const view = new DataView(buffer);

  const writeString = (offset: number, str: string) => {
    for (let i = 0; i < str.length; i++) view.setUint8(offset + i, str.charCodeAt(i));
  };

  writeString(0, 'RIFF');
  view.setUint32(4, 36 + samples.length * 2, true);
  writeString(8, 'WAVE');
  writeString(12, 'fmt ');
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true);
  view.setUint16(22, 1, true);
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, sampleRate * 2, true);
  view.setUint16(32, 2, true);
  view.setUint16(34, 16, true);
  writeString(36, 'data');
  view.setUint32(40, samples.length * 2, true);

  for (let i = 0; i < samples.length; i++) {
    const s = Math.max(-1, Math.min(1, samples[i]));
    view.setInt16(44 + i * 2, s < 0 ? s * 0x8000 : s * 0x7FFF, true);
  }

  return buffer;
}

async function transcribeWithGemini(
  wavBuffer: ArrayBuffer,
  apiKey: string,
  modelId: string,
  _fileName: string,
  abortSignal?: AbortSignal,
): Promise<CaptionSegment[]> {
  const audioBase64 = await arrayBufferToBase64(wavBuffer, abortSignal);
  const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(modelId)}:generateContent`;

  const response = await fetch(url, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'x-goog-api-key': apiKey,
    },
    signal: abortSignal,
    body: JSON.stringify({
      contents: [{
        parts: [
          {
            inlineData: {
              mimeType: 'audio/wav',
              data: audioBase64,
            },
          },
          {
            text: `Transcribe this audio with precise word-level timestamps and speaker identification. Return ONLY valid JSON (no markdown, no code blocks) in this exact format:
{
  "segments": [
    {
      "speaker": "Speaker 1",
      "words": [
        {"text": "hello", "start": 0.0, "end": 0.5, "confidence": 0.95},
        {"text": "everyone", "start": 0.6, "end": 1.1, "confidence": 0.92}
      ]
    }
  ]
}

Rules:
- Every word must have start and end timestamps in seconds
- Identify different speakers (Speaker 1, Speaker 2, etc.)
- Include filler words like "um", "uh", "like" etc.
- Include confidence scores 0-1
- If there is no speech, return {"segments": []}
- Return ONLY the JSON, nothing else`,
          },
        ],
      }],
      generationConfig: {
        temperature: 0.1,
      },
    }),
  });

  if (!response.ok) {
    const err = await response.text();
    throw new Error(`Gemini API error: ${response.status} - ${err}`);
  }

  const data = await response.json();
  const text = data.candidates?.[0]?.content?.parts?.[0]?.text || '';
  return parseTranscriptionJSON(text);
}

async function transcribeWithOpenAI(
  wavBuffer: ArrayBuffer,
  apiKey: string,
  _fileName: string,
  abortSignal?: AbortSignal,
): Promise<CaptionSegment[]> {
  const blob = new Blob([wavBuffer], { type: 'audio/wav' });

  const formData = new FormData();
  formData.append('file', blob, 'audio.wav');
  formData.append('model', 'whisper-1');
  formData.append('response_format', 'verbose_json');
  formData.append('timestamp_granularities[]', 'word');

  const response = await fetch('https://api.openai.com/v1/audio/transcriptions', {
    method: 'POST',
    headers: { 'Authorization': `Bearer ${apiKey}` },
    body: formData,
    signal: abortSignal,
  });

  if (!response.ok) {
    const err = await response.text();
    throw new Error(`OpenAI Whisper error: ${response.status} - ${err}`);
  }

  const data = await response.json();
  return parseWhisperResponse(data);
}

function parseTranscriptionJSON(text: string): CaptionSegment[] {
  let cleaned = text.trim();
  if (cleaned.startsWith('```json')) cleaned = cleaned.slice(7);
  else if (cleaned.startsWith('```')) cleaned = cleaned.slice(3);
  if (cleaned.endsWith('```')) cleaned = cleaned.slice(0, -3);
  cleaned = cleaned.trim();

  let parsed: { segments?: Array<{ words?: Array<{ text?: string; start?: number; end?: number; confidence?: number }>; speaker?: string }> };
  try {
    parsed = JSON.parse(cleaned);
  } catch {
    console.error('Failed to parse transcription JSON:', cleaned);
    throw new Error('AI returned invalid transcription format. Please try again.');
  }

  const rawSegments = parsed.segments || [];
  if (rawSegments.length === 0) return [];

  return rawSegments.map((seg: { words?: Array<{ text?: string; start?: number; end?: number; confidence?: number }>; speaker?: string }, si: number) => {
    const words: CaptionWord[] = (seg.words || []).map((w: { text?: string; start?: number; end?: number; confidence?: number }, wi: number) => ({
      id: `w-${si}-${wi}-${crypto.randomUUID().slice(0, 8)}`,
      text: w.text || '',
      start: w.start || 0,
      end: w.end || 0,
      speaker: seg.speaker || `Speaker ${si + 1}`,
      confidence: w.confidence || 0.5,
      type: classifyWord(w.text || ''),
      deleted: false,
    }));

    const wordsWithSilences: CaptionWord[] = [];
    for (let i = 0; i < words.length; i++) {
      if (i > 0) {
        const gap = words[i].start - words[i - 1].end;
        if (gap > 0.5) {
          wordsWithSilences.push({
            id: `silence-${si}-${i}-${crypto.randomUUID().slice(0, 8)}`,
            text: `[${gap.toFixed(1)}s]`,
            start: words[i - 1].end,
            end: words[i].start,
            speaker: seg.speaker,
            confidence: 1,
            type: 'silence',
            deleted: false,
          });
        }
      }
      wordsWithSilences.push(words[i]);
    }

    const allWords = wordsWithSilences;
    return {
      id: `seg-${si}-${crypto.randomUUID().slice(0, 8)}`,
      speaker: seg.speaker || `Speaker ${si + 1}`,
      words: allWords,
      start: allWords[0]?.start || 0,
      end: allWords[allWords.length - 1]?.end || 0,
    };
  });
}

function parseWhisperResponse(data: { words?: { word: string; start: number; end: number }[] }): CaptionSegment[] {
  const words: CaptionWord[] = (data.words || []).map((w: { word: string; start: number; end: number }, i: number) => ({
    id: `w-0-${i}-${crypto.randomUUID().slice(0, 8)}`,
    text: w.word || '',
    start: w.start || 0,
    end: w.end || 0,
    confidence: 1,
    type: classifyWord(w.word || ''),
    deleted: false,
  }));

  if (words.length === 0) return [];

  const wordsWithSilences: CaptionWord[] = [];
  for (let i = 0; i < words.length; i++) {
    if (i > 0) {
      const gap = words[i].start - words[i - 1].end;
      if (gap > 0.5) {
        wordsWithSilences.push({
          id: `silence-0-${i}-${crypto.randomUUID().slice(0, 8)}`,
          text: `[${gap.toFixed(1)}s]`,
          start: words[i - 1].end,
          end: words[i].start,
          confidence: 1,
          type: 'silence',
          deleted: false,
        });
      }
    }
    wordsWithSilences.push(words[i]);
  }

  return [{
    id: `seg-0-${crypto.randomUUID().slice(0, 8)}`,
    speaker: 'Speaker 1',
    words: wordsWithSilences,
    start: wordsWithSilences[0]?.start || 0,
    end: wordsWithSilences[wordsWithSilences.length - 1]?.end || 0,
  }];
}
