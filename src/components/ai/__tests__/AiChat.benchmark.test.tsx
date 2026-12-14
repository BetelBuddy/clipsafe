import { Profiler } from 'react';
import { act, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import ReactMarkdown from 'react-markdown';
import { useAiStore, type AiMessage } from '@/stores/aiStore';
import type { StreamCallbacks } from '@/lib/ai';

const streamAiChatMock = vi.fn<
  (
    messages: { role: string; content: string }[],
    modelId: string,
    apiKey: string,
    callbacks: StreamCallbacks,
    abortSignal?: AbortSignal,
  ) => Promise<void>
>();

vi.mock('@/lib/ai', () => ({
  streamAiChat: (...args: Parameters<typeof streamAiChatMock>) => streamAiChatMock(...args),
}));

import { AiChat } from '@/components/ai/AiChat';

const PRIOR_ASSISTANT_COUNT = 20;
const STREAMED_TOKEN_COUNT = 200;
const TOKENS_PER_FRAME = 10;

function buildPriorMarkdownMessages(count: number): AiMessage[] {
  const messages: AiMessage[] = [];
  for (let i = 1; i <= count; i += 1) {
    messages.push({
      id: `user-${i}`,
      role: 'user',
      content: `Edit step ${i}: trim and color grade clip ${i}`,
      timestamp: i * 2 - 1,
    });
    messages.push({
      id: `assistant-${i}`,
      role: 'assistant',
      content: [
        `### Step ${i} Summary`,
        '',
        `- Trimmed **clip-${i}.mp4** from \`00:0${i % 9}\` to \`00:1${i % 9}\``,
        `- Applied _cinematic_ LUT and normalized audio to \`-14 LUFS\``,
        '',
        '```json',
        `{ "clip": ${i}, "action": "trim", "status": "done" }`,
        '```',
      ].join('\n'),
      timestamp: i * 2,
    });
  }
  return messages;
}

/**
 * Mirrors the pre-optimization baseline behavior:
 * - Unselected useAiStore() subscription
 * - Unmemoized MessageBubble rendering ReactMarkdown on every commit
 * - Unbatched per-token updateLastAssistant calls (1 store commit per token)
 */
function BaselineAiChat({ onPriorBubbleRender }: { onPriorBubbleRender: () => void }) {
  const { messages } = useAiStore();
  return (
    <div>
      {messages.map((msg, idx) => {
        const isPriorAssistant = msg.role === 'assistant' && idx < PRIOR_ASSISTANT_COUNT * 2;
        if (isPriorAssistant) onPriorBubbleRender();
        return (
          <div key={msg.id}>
            {msg.role === 'user' ? <p>{msg.content}</p> : <ReactMarkdown>{msg.content}</ReactMarkdown>}
          </div>
        );
      })}
    </div>
  );
}

describe('AiChat streaming benchmark (20 prior markdown messages, 200 streamed tokens)', () => {
  let rafQueue: Map<number, FrameRequestCallback>;
  let nextRafId: number;

  const flushNextAnimationFrame = () => {
    const entries = Array.from(rafQueue.entries());
    rafQueue.clear();
    for (const [, cb] of entries) {
      cb(performance.now());
    }
  };

  beforeEach(() => {
    streamAiChatMock.mockReset();
    rafQueue = new Map();
    nextRafId = 1;

    vi.stubGlobal(
      'requestAnimationFrame',
      vi.fn((cb: FrameRequestCallback) => {
        const id = nextRafId++;
        rafQueue.set(id, cb);
        return id;
      }),
    );
    vi.stubGlobal(
      'cancelAnimationFrame',
      vi.fn((id: number) => {
        rafQueue.delete(id);
      }),
    );

    Element.prototype.scrollTo = vi.fn();
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('reduces commit count and total render time compared to the unoptimized baseline', () => {
    const priorMessages = buildPriorMarkdownMessages(PRIOR_ASSISTANT_COUNT);
    const tokens = Array.from({ length: STREAMED_TOKEN_COUNT }, (_, i) => `token${i + 1} `);

    // 1. Measure Baseline (unmemoized bubbles + unbatched per-token store commits)
    useAiStore.setState({
      keys: { openai: 'test-key', gemini: '', anthropic: '', openrouter: '', custom: '' },
      selectedModel: 'gpt-4o',
      messages: priorMessages,
      isStreaming: false,
      activeToolCalls: [],
      isPanelOpen: true,
    });

    let baselineCommits = 0;
    let baselineRenderMs = 0;
    let baselinePriorBubbleRenders = 0;

    const baselineView = render(
      <Profiler
        id="BaselineAiChat"
        onRender={(_id, phase, actualDuration) => {
          if (phase === 'update') {
            baselineCommits += 1;
            baselineRenderMs += actualDuration;
          }
        }}
      >
        <BaselineAiChat
          onPriorBubbleRender={() => {
            baselinePriorBubbleRenders += 1;
          }}
        />
      </Profiler>,
    );

    const baselineInitialPriorRenders = baselinePriorBubbleRenders;
    const baselineStart = performance.now();
    let baselineContent = '';
    act(() => {
      useAiStore.getState().addMessage({
        id: 'baseline-user',
        role: 'user',
        content: 'Summarize all edits',
        timestamp: Date.now(),
      });
    });
    for (const token of tokens) {
      baselineContent += token;
      act(() => {
        useAiStore.getState().updateLastAssistant(baselineContent);
      });
    }
    const baselineWallMs = performance.now() - baselineStart;
    const baselineStreamingPriorRenders = baselinePriorBubbleRenders - baselineInitialPriorRenders;
    baselineView.unmount();

    // 2. Measure Optimized AiChat (memoized MessageBubble + rAF delta batching)
    useAiStore.setState({
      keys: { openai: 'test-key', gemini: '', anthropic: '', openrouter: '', custom: '' },
      selectedModel: 'gpt-4o',
      messages: priorMessages,
      isStreaming: false,
      activeToolCalls: [],
      isPanelOpen: true,
    });

    let capturedCallbacks: StreamCallbacks | null = null;
    let resolveStream!: () => void;
    streamAiChatMock.mockImplementation((_msgs, _model, _key, callbacks) => {
      capturedCallbacks = callbacks;
      return new Promise<void>((resolve) => {
        resolveStream = resolve;
      });
    });

    let optimizedCommits = 0;
    let optimizedRenderMs = 0;

    const optimizedView = render(
      <Profiler
        id="OptimizedAiChat"
        onRender={(_id, phase, actualDuration) => {
          if (phase === 'update') {
            optimizedCommits += 1;
            optimizedRenderMs += actualDuration;
          }
        }}
      >
        <AiChat />
      </Profiler>,
    );

    const input = screen.getByPlaceholderText(/Ask AI to edit/i);
    fireEvent.change(input, { target: { value: 'Summarize all edits' } });
    fireEvent.keyDown(input, { key: 'Enter' });

    // Reset counters after initial send so we measure the 200-token stream phase directly
    optimizedCommits = 0;
    optimizedRenderMs = 0;

    const optimizedStart = performance.now();
    for (let i = 0; i < tokens.length; i += TOKENS_PER_FRAME) {
      const batch = tokens.slice(i, i + TOKENS_PER_FRAME);
      act(() => {
        for (const token of batch) {
          capturedCallbacks!.onDelta(token);
        }
        flushNextAnimationFrame();
      });
    }
    act(() => {
      capturedCallbacks!.onDone();
      resolveStream();
    });
    const optimizedWallMs = performance.now() - optimizedStart;
    optimizedView.unmount();

    console.info(
      [
        '[AiChat Streaming Benchmark]',
        `Baseline:  commits=${baselineCommits}, priorBubbleRenders=${baselineStreamingPriorRenders}, renderMs=${baselineRenderMs.toFixed(2)}ms, wallMs=${baselineWallMs.toFixed(2)}ms`,
        `Optimized: commits=${optimizedCommits}, renderMs=${optimizedRenderMs.toFixed(2)}ms, wallMs=${optimizedWallMs.toFixed(2)}ms`,
      ].join('\n'),
    );

    expect(baselineCommits).toBeGreaterThanOrEqual(STREAMED_TOKEN_COUNT);
    expect(baselineStreamingPriorRenders).toBeGreaterThanOrEqual(
      PRIOR_ASSISTANT_COUNT * STREAMED_TOKEN_COUNT,
    );
    expect(optimizedCommits).toBeLessThanOrEqual(STREAMED_TOKEN_COUNT / TOKENS_PER_FRAME + 2);
    expect(optimizedRenderMs).toBeLessThan(baselineRenderMs);
  }, 30_000);
});
