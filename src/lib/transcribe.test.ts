import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { transcribeMedia } from '@/lib/transcribe';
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
      keys: { openai: '', gemini: '', anthropic: '' },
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
