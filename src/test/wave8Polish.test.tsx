import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import { render, screen, fireEvent, act } from '@testing-library/react';
import programmaticIndex from '@/lib/seo/data/programmaticIndex.json';
import {
  buildGraphJsonLd,
  getProgrammaticPageSEO,
  loadProgrammaticPage,
} from '@/lib/seo/seoUtils';
import {
  AI_REQUEST_TIMEOUT_MS,
  AI_TIMEOUT_ERROR_MESSAGE,
  AI_TIMEOUT_REASON,
  isAiTimeoutError,
  streamAiChat,
} from '@/lib/ai';
import { AiChat } from '@/components/ai/AiChat';
import { useAiStore } from '@/stores/aiStore';
import { LocalWhisperClient, type WorkerLike } from '@/lib/videoLink/localWhisper';
import { QUALITY_CRF_PARAM } from '@/lib/toolConfigs/shared';
import { AUDIO_CONFIGS } from '@/lib/toolConfigs/audio';
import { FORMAT_SOCIAL_CONFIGS } from '@/lib/toolConfigs/formatSocial';
import { formatBytes, formatTime, formatTimecode } from '@/lib/formatBytes';

const REPO_ROOT = path.resolve(__dirname, '../..');

const WAVE8_GUIDE_SLUGS = [
  'ai-auto-captions-without-api-key',
  'auto-reframe-video-for-tiktok-reels-shorts',
  'private-video-editor-vs-capcut-clipchamp',
  'youtube-transcript-and-clip-extractor',
] as const;

describe('Wave 8: Programmatic SEO/AEO/GEO Guides & llms.txt Freshness', () => {
  it('loads all 4 new programmatic guide pages with valid schema and rich JSON-LD', async () => {
    for (const slug of WAVE8_GUIDE_SLUGS) {
      const indexEntry = programmaticIndex.find((entry) => entry.slug === slug);
      expect(indexEntry, `Missing programmaticIndex entry for ${slug}`).toBeDefined();
      expect(indexEntry?.routeType).toBe('guides');
      expect(indexEntry?.path).toBe(`/guides/${slug}`);

      const page = await loadProgrammaticPage('guides', slug);
      expect(page, `Failed to load programmatic page ${slug}`).toBeDefined();
      expect(page?.path).toBe(`/guides/${slug}`);
      expect(page?.routeType).toBe('guides');
      expect(page?.directAnswer.length).toBeGreaterThan(80);
      expect(page?.howTo.length).toBeGreaterThanOrEqual(3);
      expect(page?.faqs.length).toBeGreaterThanOrEqual(3);
      expect(page?.comparison.length).toBeGreaterThanOrEqual(3);
      expect(page?.pitfalls.length).toBeGreaterThanOrEqual(2);
      expect(page?.relatedPaths.length).toBeGreaterThanOrEqual(3);

      const seo = getProgrammaticPageSEO(page!);
      const graph = buildGraphJsonLd(seo) as { '@graph': Array<Record<string, unknown>> };
      const types = graph['@graph'].map((node) => node['@type']);
      expect(types).toContain('WebApplication');
      expect(types).toContain('HowTo');
      expect(types).toContain('FAQPage');
      expect(types).toContain('BreadcrumbList');
    }
  });

  it('includes all 4 new guide URLs and newly shipped capabilities in public/llms.txt and public/llms-full.txt', () => {
    const llmsTxt = fs.readFileSync(path.join(REPO_ROOT, 'public', 'llms.txt'), 'utf8');
    const llmsFullTxt = fs.readFileSync(path.join(REPO_ROOT, 'public', 'llms-full.txt'), 'utf8');

    for (const slug of WAVE8_GUIDE_SLUGS) {
      expect(llmsTxt).toContain(`/guides/${slug}`);
      expect(llmsFullTxt).toContain(`/guides/${slug}`);
    }

    expect(llmsTxt).toContain('On-Device Whisper');
    expect(llmsTxt).toContain('SmartCrop Auto-Reframe');
    expect(llmsTxt).toContain('xfade');
    expect(llmsTxt).toContain('WCAG 2.2 AA');
    expect(llmsFullTxt).toContain('Core Capabilities');
  });
});

describe('Wave 8: AI Assistant 60-Second Timeout Error UX', () => {
  beforeEach(() => {
    useAiStore.setState({
      messages: [],
      isStreaming: false,
      activeToolCalls: [],
      selectedProvider: 'openai',
      selectedModel: 'gpt-4o-mini',
      keys: { openrouter: '', gemini: '', openai: 'sk-test-key', anthropic: '', custom: '' },
      chatConsent: { openrouter: false, gemini: false, openai: true, anthropic: false, custom: true },
    });
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  it('distinguishes 60-second timeout abort from user-initiated abort in streamAiChat', async () => {
    // 1. Timeout abort -> calls onError with actionable timeout message
    const timeoutController = new AbortController();
    const onTimeoutError = vi.fn();
    const timeoutFetch = vi.fn((_input: RequestInfo | URL, init?: RequestInit) => {
      return new Promise<Response>((_resolve, reject) => {
        init?.signal?.addEventListener('abort', () => {
          const err = new Error('The operation was aborted.');
          err.name = 'AbortError';
          reject(err);
        });
      });
    }) as unknown as typeof fetch;

    const timeoutPromise = streamAiChat(
      [{ role: 'user', content: 'Summarize my video' }],
      'gpt-4o-mini',
      'sk-test-key',
      {
        onDelta: vi.fn(),
        onToolCall: vi.fn(),
        onToolCallUpdate: vi.fn(),
        onDone: vi.fn(),
        onError: onTimeoutError,
      },
      timeoutController.signal,
      'openai',
      timeoutFetch,
    );

    timeoutController.abort(AI_TIMEOUT_REASON);
    await timeoutPromise;

    expect(isAiTimeoutError(new Error('abort'), timeoutController.signal)).toBe(true);
    expect(onTimeoutError).toHaveBeenCalledTimes(1);
    expect(onTimeoutError).toHaveBeenCalledWith(AI_TIMEOUT_ERROR_MESSAGE);

    // 2. User-initiated abort -> silent (does NOT call onError)
    const userController = new AbortController();
    const onUserAbortError = vi.fn();
    const userAbortPromise = streamAiChat(
      [{ role: 'user', content: 'Cancel me' }],
      'gpt-4o-mini',
      'sk-test-key',
      {
        onDelta: vi.fn(),
        onToolCall: vi.fn(),
        onToolCallUpdate: vi.fn(),
        onDone: vi.fn(),
        onError: onUserAbortError,
      },
      userController.signal,
      'openai',
      timeoutFetch,
    );

    userController.abort();
    await userAbortPromise;

    expect(isAiTimeoutError(new Error('abort'), userController.signal)).toBe(false);
    expect(onUserAbortError).not.toHaveBeenCalled();
  });

  it('surfaces inline timeout alert in AiChat after 60 seconds', async () => {
    vi.useFakeTimers();

    const hangingFetch = vi.fn((_input: RequestInfo | URL, init?: RequestInit) => {
      return new Promise<Response>((_resolve, reject) => {
        init?.signal?.addEventListener('abort', () => {
          const err = new Error('The operation was aborted.');
          err.name = 'AbortError';
          reject(err);
        });
      });
    });
    vi.stubGlobal('fetch', hangingFetch);

    render(<AiChat />);

    const input = screen.getByLabelText('Ask AI to edit your video');
    fireEvent.change(input, { target: { value: 'Make a cinematic cut' } });
    fireEvent.click(screen.getByLabelText('Send message'));

    await act(async () => {
      await vi.advanceTimersByTimeAsync(AI_REQUEST_TIMEOUT_MS + 10);
    });

    const alert = screen.getByRole('alert');
    expect(alert.textContent).toContain(AI_TIMEOUT_ERROR_MESSAGE);
    expect(useAiStore.getState().isStreaming).toBe(false);
  });
});

describe('Wave 8: Zero-Copy Audio Buffer Transfer in LocalWhisperClient', () => {
  it('transfers [audio.buffer] with zero copy for full-buffer Float32Array and slices safely for subarray views', async () => {
    const postMessageSpy = vi.fn();
    const listeners = new Map<string, Set<EventListener>>();

    const mockWorker: WorkerLike = {
      postMessage: (msg, transfer) => {
        postMessageSpy(msg, transfer);
        const req = msg as { requestId: string };
        queueMicrotask(() => {
          const messageListeners = listeners.get('message');
          messageListeners?.forEach((fn) =>
            fn({
              data: {
                type: 'result',
                requestId: req.requestId,
                text: 'hello world',
                chunks: [{ text: 'hello world', timestamp: [0, 1.5] }],
              },
            } as MessageEvent),
          );
        });
      },
      terminate: vi.fn(),
      addEventListener: (type, listener) => {
        if (!listeners.has(type)) listeners.set(type, new Set());
        listeners.get(type)!.add(listener as EventListener);
      },
      removeEventListener: (type, listener) => {
        listeners.get(type)?.delete(listener as EventListener);
      },
    };

    const client = new LocalWhisperClient(() => mockWorker);

    // Case 1: Full-buffer Float32Array -> zero-copy transfer of exact underlying buffer
    const fullAudio = new Float32Array([0.1, -0.2, 0.3, -0.4]);
    const originalBuffer = fullAudio.buffer;
    const res1 = await client.transcribeAudio({
      audio: fullAudio,
      modelId: 'onnx-community/whisper-tiny.en',
      device: 'wasm',
    });
    expect(res1.segments).toHaveLength(1);
    expect(postMessageSpy).toHaveBeenCalledTimes(1);
    expect(postMessageSpy.mock.calls[0][0].audio).toBe(fullAudio);
    expect(postMessageSpy.mock.calls[0][1]).toEqual([originalBuffer]);

    // Case 2: Subarray view -> sliced tightly so parent buffer is never detached
    const parentBuffer = new ArrayBuffer(32);
    const subView = new Float32Array(parentBuffer, 8, 4);
    subView.set([0.5, 0.25, -0.25, -0.5]);
    await client.transcribeAudio({
      audio: subView,
      modelId: 'onnx-community/whisper-tiny.en',
      device: 'wasm',
    });
    expect(postMessageSpy).toHaveBeenCalledTimes(2);
    const transferred2 = postMessageSpy.mock.calls[1][1] as ArrayBuffer[];
    expect(transferred2).toHaveLength(1);
    expect(transferred2[0]).not.toBe(parentBuffer);
    expect(transferred2[0].byteLength).toBe(16);
  });
});

describe('Wave 8: Plain-English FFmpeg Parameter Labels & Formatting Leaf', () => {
  it('provides plain-English labels for CRF, LUFS, Bitrate, and Preset without altering parameter ids', () => {
    expect(QUALITY_CRF_PARAM.id).toBe('crf');
    expect(QUALITY_CRF_PARAM.label).toContain('18–28 recommended');

    const normTarget = AUDIO_CONFIGS.VolumeNormalizeTool.params.find((p) => p.id === 'target');
    expect(normTarget?.label).toContain('LUFS');
    expect(normTarget?.label).toContain('YouTube/TikTok');

    const normBitrate = AUDIO_CONFIGS.VolumeNormalizeTool.params.find((p) => p.id === 'bitrate');
    expect(normBitrate?.label).toContain('192 kbps recommended');

    const av1Preset = FORMAT_SOCIAL_CONFIGS.Av1EncodeTool.params.find((p) => p.id === 'speed');
    expect(av1Preset?.label).toContain('Preset');
    expect(av1Preset?.label).toContain('smaller file');
  });

  it('formats bytes, times, and timecodes cleanly from zero-dependency formatBytes leaf', () => {
    expect(formatBytes(0)).toBe('0 B');
    expect(formatBytes(1536)).toBe('1.5 KB');
    expect(formatTime(75)).toBe('1:15');
    expect(formatTimecode(3661.25)).toBe('01:01:01.250');
  });
});
