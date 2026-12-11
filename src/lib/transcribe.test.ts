import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { transcribeMedia, arrayBufferToBase64 } from '@/lib/transcribe';
import { AI_MODELS, useAiStore } from '@/stores/aiStore';

class MockAudioContext {
  async decodeAudioData(): Promise<AudioBuffer> {
    return {
      sampleRate: 16000,
      getChannelData: () => new Float32Array([0, 0.25, -0.25, 0]),
    } as unknown as AudioBuffer;
  }

  async close(): Promise<void> {
    // no-op
  }
}

function makeGeminiSuccessResponse() {
  return {
    ok: true,
    status: 200,
    json: async () => ({
      candidates: [
        {
          content: {
            parts: [
              {
                text: JSON.stringify({
                  segments: [
                    {
                      speaker: 'Speaker 1',
                      words: [
                        { text: 'hello', start: 0.0, end: 0.4, confidence: 0.98 },
                      ],
                    },
                  ],
                }),
              },
            ],
          },
        },
      ],
    }),
  } as unknown as Response;
}

describe('transcribeMedia', () => {
  beforeEach(() => {
    localStorage.clear();
    useAiStore.setState({
      keys: { openai: '', gemini: '', anthropic: '', openrouter: '', custom: '' },
      transcriptionConsent: { openai: true, gemini: true, anthropic: false, openrouter: false, custom: false },
      selectedModel: 'gemini-3-flash-preview',
    });
    vi.stubGlobal('AudioContext', MockAudioContext);
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it('sends the Gemini API key in the x-goog-api-key header instead of the URL query string', async () => {
    const markerKey = 'TEST_API_KEY_MARKER';
    const capturedCalls: Array<{ url: string; init?: RequestInit }> = [];

    const fetchMock = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = typeof input === 'string' ? input : input.toString();
      capturedCalls.push({ url, init });

      if (url.startsWith('blob:')) {
        return {
          ok: true,
          arrayBuffer: async () => new ArrayBuffer(16),
        } as unknown as Response;
      }

      return makeGeminiSuccessResponse();
    });

    vi.stubGlobal('fetch', fetchMock);

    useAiStore.getState().setSelectedModel('gemini-3-flash-preview');
    useAiStore.getState().setKey('gemini', markerKey);

    const segments = await transcribeMedia('blob:http://localhost/test-audio.wav', 'test-audio.wav');

    expect(segments).toHaveLength(1);
    expect(segments[0].words[0].text).toBe('hello');

    const geminiCall = capturedCalls.find((c) =>
      c.url.startsWith('https://generativelanguage.googleapis.com/'),
    );
    expect(geminiCall).toBeDefined();
    expect(geminiCall!.url).toBe(
      'https://generativelanguage.googleapis.com/v1beta/models/gemini-3-flash-preview:generateContent',
    );
    expect(geminiCall!.url).not.toContain(markerKey);
    expect(geminiCall!.url).not.toContain('?key=');
    expect(geminiCall!.init?.headers).toEqual({
      'Content-Type': 'application/json',
      'x-goog-api-key': markerKey,
    });
  });

  it('URL-encodes the Gemini modelId in the request path', async () => {
    const customModelId = 'gemini/custom model?foo=bar';
    const markerKey = 'TEST_ENCODED_MODEL_KEY';
    const capturedUrls: string[] = [];

    const fetchMock = vi.fn(async (input: RequestInfo | URL) => {
      const url = typeof input === 'string' ? input : input.toString();
      capturedUrls.push(url);

      if (url.startsWith('blob:')) {
        return {
          ok: true,
          arrayBuffer: async () => new ArrayBuffer(16),
        } as unknown as Response;
      }

      return makeGeminiSuccessResponse();
    });

    vi.stubGlobal('fetch', fetchMock);

    AI_MODELS.push({
      id: customModelId,
      name: 'Custom Gemini',
      provider: 'gemini',
      contextWindow: 1048576,
    });

    try {
      useAiStore.getState().setSelectedModel(customModelId);
      useAiStore.getState().setKey('gemini', markerKey);

      await transcribeMedia('blob:http://localhost/test-audio.wav', 'test-audio.wav');

      const geminiUrl = capturedUrls.find((u) =>
        u.startsWith('https://generativelanguage.googleapis.com/'),
      );
      expect(geminiUrl).toBe(
        `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(customModelId)}:generateContent`,
      );
    } finally {
      AI_MODELS.pop();
    }
  });

  it('uses header authentication when failing over from OpenAI to Gemini on a transient error', async () => {
    const geminiKey = 'FALLBACK_GEMINI_KEY_MARKER';
    const capturedCalls: Array<{ url: string; init?: RequestInit }> = [];

    const fetchMock = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = typeof input === 'string' ? input : input.toString();
      capturedCalls.push({ url, init });

      if (url.startsWith('blob:')) {
        return {
          ok: true,
          arrayBuffer: async () => new ArrayBuffer(16),
        } as unknown as Response;
      }

      if (url.startsWith('https://api.openai.com/')) {
        return {
          ok: false,
          status: 503,
          text: async () => 'Service Unavailable',
        } as unknown as Response;
      }

      return makeGeminiSuccessResponse();
    });

    vi.stubGlobal('fetch', fetchMock);
    vi.spyOn(console, 'warn').mockImplementation(() => {});

    useAiStore.getState().setSelectedModel('gpt-4o');
    useAiStore.getState().setKey('openai', 'TEST_OPENAI_KEY');
    useAiStore.getState().setKey('gemini', geminiKey);

    const segments = await transcribeMedia('blob:http://localhost/test-audio.wav', 'test-audio.wav');

    expect(segments).toHaveLength(1);
    const geminiCall = capturedCalls.find((c) =>
      c.url.startsWith('https://generativelanguage.googleapis.com/'),
    );
    expect(geminiCall).toBeDefined();
    expect(geminiCall!.url).not.toContain(geminiKey);
    expect(geminiCall!.url).not.toContain('?key=');
    expect(geminiCall!.init?.headers).toEqual({
      'Content-Type': 'application/json',
      'x-goog-api-key': geminiKey,
    });
  });
});

function createMockAudioContext(samples: Float32Array, sampleRate = 16000) {
  const close = vi.fn().mockResolvedValue(undefined);
  const decodeAudioData = vi.fn().mockResolvedValue({
    sampleRate,
    getChannelData: vi.fn().mockReturnValue(samples),
  });

  const MockAudioContext = vi.fn().mockImplementation(() => ({
    decodeAudioData,
    close,
  }));

  return { MockAudioContext, decodeAudioData, close };
}

function readBlobAsBytes(blob: Blob): Promise<Uint8Array> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(new Uint8Array(reader.result as ArrayBuffer));
    reader.onerror = () => reject(reader.error || new Error('Failed to read Blob'));
    reader.readAsArrayBuffer(blob);
  });
}

function buildExpectedWav(samples: Float32Array, sampleRate: number): Uint8Array {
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
  return new Uint8Array(buffer);
}

describe('arrayBufferToBase64', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('produces exact base64 parity against Node Buffer reference encoding', async () => {
    const testCases = [
      new Uint8Array([]),
      new Uint8Array([0]),
      new Uint8Array([0, 255]),
      new Uint8Array([0, 1, 2, 127, 128, 254, 255]),
      buildExpectedWav(new Float32Array([-1, -0.5, 0, 0.25, 0.5, 1]), 16000),
    ];

    for (const bytes of testCases) {
      const expected = Buffer.from(bytes).toString('base64');
      const actual = await arrayBufferToBase64(bytes.buffer.slice(0) as ArrayBuffer);
      expect(actual).toBe(expected);
    }
  });

  it('rejects immediately if abortSignal is already aborted', async () => {
    const controller = new AbortController();
    controller.abort();

    const readSpy = vi.spyOn(FileReader.prototype, 'readAsDataURL');

    await expect(
      arrayBufferToBase64(new Uint8Array([1, 2, 3]).buffer, controller.signal),
    ).rejects.toThrow('Transcription cancelled');
    expect(readSpy).not.toHaveBeenCalled();
  });

  it('aborts FileReader, removes listener, and rejects when abortSignal fires during encoding', async () => {
    const controller = new AbortController();
    const removeListenerSpy = vi.spyOn(controller.signal, 'removeEventListener');
    const abortFn = vi.fn();

    const OriginalFileReader = globalThis.FileReader;
    class ControlledFileReader {
      onload: (() => void) | null = null;
      onerror: (() => void) | null = null;
      onabort: (() => void) | null = null;
      result: string | ArrayBuffer | null = null;
      error: DOMException | null = null;

      readAsDataURL() {
        // Stay pending until aborted
      }

      abort() {
        abortFn();
        this.onabort?.();
      }
    }

    vi.stubGlobal('FileReader', ControlledFileReader);
    try {
      const promise = arrayBufferToBase64(new Uint8Array([1, 2, 3]).buffer, controller.signal);
      controller.abort();

      await expect(promise).rejects.toThrow('Transcription cancelled');
      expect(abortFn).toHaveBeenCalledTimes(1);
      expect(removeListenerSpy).toHaveBeenCalledWith('abort', expect.any(Function));
    } finally {
      vi.stubGlobal('FileReader', OriginalFileReader);
    }
  });

  it('rejects with a clear error when FileReader.result is not a string', async () => {
    const OriginalFileReader = globalThis.FileReader;
    class NonStringFileReader {
      onload: (() => void) | null = null;
      onerror: (() => void) | null = null;
      onabort: (() => void) | null = null;
      result: string | ArrayBuffer | null = new ArrayBuffer(4);
      error: DOMException | null = null;

      readAsDataURL() {
        queueMicrotask(() => this.onload?.());
      }
      abort() {}
    }

    vi.stubGlobal('FileReader', NonStringFileReader);
    try {
      await expect(arrayBufferToBase64(new Uint8Array([1, 2]).buffer)).rejects.toThrow(
        'unexpected FileReader result',
      );
    } finally {
      vi.stubGlobal('FileReader', OriginalFileReader);
    }
  });

  it('rejects with a clear error when FileReader.result lacks a comma separator', async () => {
    const OriginalFileReader = globalThis.FileReader;
    class MalformedDataUrlReader {
      onload: (() => void) | null = null;
      onerror: (() => void) | null = null;
      onabort: (() => void) | null = null;
      result: string | ArrayBuffer | null = 'data:audio/wav;base64-no-comma';
      error: DOMException | null = null;

      readAsDataURL() {
        queueMicrotask(() => this.onload?.());
      }
      abort() {}
    }

    vi.stubGlobal('FileReader', MalformedDataUrlReader);
    try {
      await expect(arrayBufferToBase64(new Uint8Array([1, 2]).buffer)).rejects.toThrow(
        'invalid data URL format',
      );
    } finally {
      vi.stubGlobal('FileReader', OriginalFileReader);
    }
  });

  it('rejects when FileReader triggers onerror', async () => {
    const OriginalFileReader = globalThis.FileReader;
    class ErrorFileReader {
      onload: (() => void) | null = null;
      onerror: (() => void) | null = null;
      onabort: (() => void) | null = null;
      result: string | ArrayBuffer | null = null;
      error: Error | null = new Error('Disk read failed');

      readAsDataURL() {
        queueMicrotask(() => this.onerror?.());
      }
      abort() {}
    }

    vi.stubGlobal('FileReader', ErrorFileReader);
    try {
      await expect(arrayBufferToBase64(new Uint8Array([1, 2]).buffer)).rejects.toThrow(
        'Disk read failed',
      );
    } finally {
      vi.stubGlobal('FileReader', OriginalFileReader);
    }
  });
});

describe('transcribeMedia', () => {
  const samplePcm = new Float32Array([-0.75, -0.25, 0, 0.25, 0.75]);
  const expectedWavBytes = buildExpectedWav(samplePcm, 16000);
  const expectedBase64 = Buffer.from(expectedWavBytes).toString('base64');

  beforeEach(() => {
    useAiStore.setState({
      keys: { openai: '', gemini: '', anthropic: '', openrouter: '', custom: '' },
      transcriptionConsent: { openai: true, gemini: true, anthropic: false, openrouter: false, custom: false },
      selectedModel: 'gpt-4o',
    });
  });

  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  it('uploads raw WAV Blob to OpenAI with zero base64 encoding/decoding', async () => {
    useAiStore.setState({
      keys: { openai: 'sk-test-openai', gemini: '', anthropic: '', openrouter: '', custom: '' },
      selectedModel: 'gpt-4o',
    });

    const { MockAudioContext } = createMockAudioContext(samplePcm, 16000);
    vi.stubGlobal('AudioContext', MockAudioContext);

    const btoaSpy = vi.spyOn(globalThis, 'btoa');
    const atobSpy = vi.spyOn(globalThis, 'atob');
    const fileReaderSpy = vi.spyOn(FileReader.prototype, 'readAsDataURL');

    let capturedFormData: FormData | null = null;

    const fetchMock = vi.fn().mockImplementation(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      if (url === 'blob:test-media') {
        return {
          ok: true,
          arrayBuffer: async () => new Uint8Array([10, 20, 30]).buffer,
        };
      }
      if (url === 'https://api.openai.com/v1/audio/transcriptions') {
        capturedFormData = init?.body as FormData;
        return {
          ok: true,
          json: async () => ({
            words: [
              { word: 'hello', start: 0.0, end: 0.4 },
              { word: 'world', start: 0.5, end: 0.9 },
            ],
          }),
        };
      }
      throw new Error(`Unexpected fetch URL: ${url}`);
    });
    vi.stubGlobal('fetch', fetchMock);

    const segments = await transcribeMedia('blob:test-media', 'clip.mp4');

    expect(segments).toHaveLength(1);
    expect(segments[0].words.map((w) => w.text)).toEqual(['hello', 'world']);
    expect(btoaSpy).not.toHaveBeenCalled();
    expect(atobSpy).not.toHaveBeenCalled();
    expect(fileReaderSpy).not.toHaveBeenCalled();

    expect(capturedFormData).toBeInstanceOf(FormData);
    const uploadedFile = capturedFormData!.get('file') as Blob;
    expect(uploadedFile).toBeInstanceOf(Blob);
    expect(uploadedFile.type).toBe('audio/wav');
    expect(uploadedFile.size).toBe(expectedWavBytes.byteLength);

    const uploadedBytes = await readBlobAsBytes(uploadedFile);
    expect(uploadedBytes).toEqual(expectedWavBytes);
  });

  it('encodes WAV bytes asynchronously to exact base64 for Gemini', async () => {
    useAiStore.setState({
      keys: { openai: '', gemini: 'gem-test-key', anthropic: '', openrouter: '', custom: '' },
      selectedModel: 'gemini-2.5-flash',
    });

    const { MockAudioContext } = createMockAudioContext(samplePcm, 16000);
    vi.stubGlobal('AudioContext', MockAudioContext);

    const btoaSpy = vi.spyOn(globalThis, 'btoa');
    const fileReaderSpy = vi.spyOn(FileReader.prototype, 'readAsDataURL');

    type GeminiRequestBody = { contents: Array<{ parts: Array<{ inlineData?: { mimeType: string; data: string } }> }> };
    let capturedBody = null as GeminiRequestBody | null;

    const fetchMock = vi.fn().mockImplementation(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      if (url === 'blob:test-media') {
        return {
          ok: true,
          arrayBuffer: async () => new Uint8Array([10, 20, 30]).buffer,
        };
      }
      if (url.includes('generativelanguage.googleapis.com')) {
        capturedBody = JSON.parse(String(init?.body));
        return {
          ok: true,
          json: async () => ({
            candidates: [{
              content: {
                parts: [{
                  text: JSON.stringify({
                    segments: [{
                      speaker: 'Speaker 1',
                      words: [{ text: 'hi', start: 0.0, end: 0.3, confidence: 0.99 }],
                    }],
                  }),
                }],
              },
            }],
          }),
        };
      }
      throw new Error(`Unexpected fetch URL: ${url}`);
    });
    vi.stubGlobal('fetch', fetchMock);

    const segments = await transcribeMedia('blob:test-media', 'clip.mp4');

    expect(segments).toHaveLength(1);
    expect(segments[0].words.map((w) => w.text)).toEqual(['hi']);
    expect(btoaSpy).not.toHaveBeenCalled();
    expect(fileReaderSpy).toHaveBeenCalledTimes(1);
    expect(capturedBody?.contents[0].parts[0].inlineData).toEqual({
      mimeType: 'audio/wav',
      data: expectedBase64,
    });
  });

  it('fails over from OpenAI to Gemini on transient 503 error and encodes base64 lazily', async () => {
    useAiStore.setState({
      keys: { openai: 'sk-test-openai', gemini: 'gem-test-key', anthropic: '', openrouter: '', custom: '' },
      selectedModel: 'gpt-4o',
    });

    const { MockAudioContext } = createMockAudioContext(samplePcm, 16000);
    vi.stubGlobal('AudioContext', MockAudioContext);
    vi.spyOn(console, 'warn').mockImplementation(() => {});

    const fileReaderSpy = vi.spyOn(FileReader.prototype, 'readAsDataURL');
    const callOrder: string[] = [];

    const fetchMock = vi.fn().mockImplementation(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      if (url === 'blob:test-media') {
        return {
          ok: true,
          arrayBuffer: async () => new Uint8Array([1, 2, 3]).buffer,
        };
      }
      if (url === 'https://api.openai.com/v1/audio/transcriptions') {
        callOrder.push('openai');
        // Base64 encoding should not have happened before OpenAI was attempted
        expect(fileReaderSpy).not.toHaveBeenCalled();
        return {
          ok: false,
          status: 503,
          text: async () => 'Service unavailable',
        };
      }
      if (url.includes('generativelanguage.googleapis.com')) {
        callOrder.push('gemini');
        const body = JSON.parse(String(init?.body));
        expect(body.contents[0].parts[0].inlineData.data).toBe(expectedBase64);
        return {
          ok: true,
          json: async () => ({
            candidates: [{
              content: {
                parts: [{
                  text: JSON.stringify({
                    segments: [{
                      speaker: 'Speaker 1',
                      words: [{ text: 'fallback', start: 0.1, end: 0.5, confidence: 0.95 }],
                    }],
                  }),
                }],
              },
            }],
          }),
        };
      }
      throw new Error(`Unexpected fetch URL: ${url}`);
    });
    vi.stubGlobal('fetch', fetchMock);

    const segments = await transcribeMedia('blob:test-media', 'clip.mp4');

    expect(callOrder).toEqual(['openai', 'gemini']);
    expect(fileReaderSpy).toHaveBeenCalledTimes(1);
    expect(segments[0].words[0].text).toBe('fallback');
  });

  it('fails over from Gemini to OpenAI on transient 429 error using raw WAV Blob', async () => {
    useAiStore.setState({
      keys: { openai: 'sk-test-openai', gemini: 'gem-test-key', anthropic: '', openrouter: '', custom: '' },
      selectedModel: 'gemini-2.5-flash',
    });

    const { MockAudioContext } = createMockAudioContext(samplePcm, 16000);
    vi.stubGlobal('AudioContext', MockAudioContext);
    vi.spyOn(console, 'warn').mockImplementation(() => {});

    const atobSpy = vi.spyOn(globalThis, 'atob');
    const callOrder: string[] = [];

    const fetchMock = vi.fn().mockImplementation(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      if (url === 'blob:test-media') {
        return {
          ok: true,
          arrayBuffer: async () => new Uint8Array([1, 2, 3]).buffer,
        };
      }
      if (url.includes('generativelanguage.googleapis.com')) {
        callOrder.push('gemini');
        return {
          ok: false,
          status: 429,
          text: async () => 'Rate limited',
        };
      }
      if (url === 'https://api.openai.com/v1/audio/transcriptions') {
        callOrder.push('openai');
        const formData = init?.body as FormData;
        const file = formData.get('file') as Blob;
        const bytes = await readBlobAsBytes(file);
        expect(bytes).toEqual(expectedWavBytes);
        return {
          ok: true,
          json: async () => ({
            words: [{ word: 'recovered', start: 0.0, end: 0.5 }],
          }),
        };
      }
      throw new Error(`Unexpected fetch URL: ${url}`);
    });
    vi.stubGlobal('fetch', fetchMock);

    const segments = await transcribeMedia('blob:test-media', 'clip.mp4');

    expect(callOrder).toEqual(['gemini', 'openai']);
    expect(atobSpy).not.toHaveBeenCalled();
    expect(segments[0].words[0].text).toBe('recovered');
  });

  it('throws "Could not extract audio from media file" when extraction fails', async () => {
    useAiStore.setState({
      keys: { openai: 'sk-test-openai', gemini: '', anthropic: '', openrouter: '', custom: '' },
      selectedModel: 'gpt-4o',
    });
    vi.spyOn(console, 'error').mockImplementation(() => {});

    const fetchMock = vi.fn().mockRejectedValue(new Error('network error'));
    vi.stubGlobal('fetch', fetchMock);

    await expect(transcribeMedia('blob:broken', 'broken.mp4')).rejects.toThrow(
      'Could not extract audio from media file',
    );
  });

  it('throws "Transcription cancelled" when abortSignal is already aborted', async () => {
    useAiStore.setState({
      keys: { openai: 'sk-test-openai', gemini: 'gem-test-key', anthropic: '', openrouter: '', custom: '' },
      selectedModel: 'gemini-2.5-flash',
    });

    const controller = new AbortController();
    controller.abort();

    const fetchMock = vi.fn();
    vi.stubGlobal('fetch', fetchMock);

    await expect(
      transcribeMedia('blob:test-media', 'clip.mp4', controller.signal),
    ).rejects.toThrow('Transcription cancelled');
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('throws "Transcription cancelled" without failing over when aborted during Gemini base64 encoding', async () => {
    useAiStore.setState({
      keys: { openai: 'sk-test-openai', gemini: 'gem-test-key', anthropic: '', openrouter: '', custom: '' },
      selectedModel: 'gemini-2.5-flash',
    });

    const { MockAudioContext } = createMockAudioContext(samplePcm, 16000);
    vi.stubGlobal('AudioContext', MockAudioContext);

    const controller = new AbortController();
    const OriginalFileReader = globalThis.FileReader;

    class AbortingFileReader {
      onload: (() => void) | null = null;
      onerror: (() => void) | null = null;
      onabort: (() => void) | null = null;
      result: string | ArrayBuffer | null = null;
      error: DOMException | null = null;

      readAsDataURL() {
        queueMicrotask(() => controller.abort());
      }

      abort() {
        this.onabort?.();
      }
    }

    vi.stubGlobal('FileReader', AbortingFileReader);

    const fetchMock = vi.fn().mockImplementation(async (input: RequestInfo | URL) => {
      if (String(input) === 'blob:test-media') {
        return {
          ok: true,
          arrayBuffer: async () => new Uint8Array([1, 2, 3]).buffer,
        };
      }
      throw new Error(`Should not call API fetch after cancel: ${String(input)}`);
    });
    vi.stubGlobal('fetch', fetchMock);

    try {
      await expect(
        transcribeMedia('blob:test-media', 'clip.mp4', controller.signal),
      ).rejects.toThrow('Transcription cancelled');
      expect(fetchMock).toHaveBeenCalledTimes(1);
    } finally {
      vi.stubGlobal('FileReader', OriginalFileReader);
    }
  });
});
