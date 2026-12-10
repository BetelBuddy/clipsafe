import { act, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { useAiStore, type AiMessage } from '@/stores/aiStore';
import type { StreamCallbacks } from '@/lib/ai';

const markdownRenderCounts = new Map<string, number>();

vi.mock('react-markdown', () => ({
  default: ({ children }: { children: string }) => {
    markdownRenderCounts.set(children, (markdownRenderCounts.get(children) ?? 0) + 1);
    return <div data-testid="markdown-content">{children}</div>;
  },
}));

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

import { AiChat, MessageBubble } from '@/components/ai/AiChat';

describe('AiChat streaming performance and lifecycle', () => {
  let rafQueue: Map<number, FrameRequestCallback>;
  let nextRafId: number;
  let cancelRafSpy: ReturnType<typeof vi.fn>;
  let scrollToSpy: ReturnType<typeof vi.fn>;

  const flushNextAnimationFrame = () => {
    const entries = Array.from(rafQueue.entries());
    rafQueue.clear();
    for (const [, cb] of entries) {
      cb(performance.now());
    }
  };

  beforeEach(() => {
    markdownRenderCounts.clear();
    streamAiChatMock.mockReset();

    rafQueue = new Map();
    nextRafId = 1;
    cancelRafSpy = vi.fn((id: number) => {
      rafQueue.delete(id);
    });

    vi.stubGlobal(
      'requestAnimationFrame',
      vi.fn((cb: FrameRequestCallback) => {
        const id = nextRafId++;
        rafQueue.set(id, cb);
        return id;
      }),
    );
    vi.stubGlobal('cancelAnimationFrame', cancelRafSpy);

    scrollToSpy = vi.fn();
    Element.prototype.scrollTo = scrollToSpy;

    useAiStore.setState({
      keys: { openai: 'test-openai-key', gemini: 'test-gemini-key', anthropic: '' },
      selectedModel: 'gpt-4o',
      messages: [],
      isStreaming: false,
      streamingContent: '',
      activeToolCalls: [],
      isPanelOpen: true,
    });
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    vi.useRealTimers();
  });

  it('regression: MessageBubble is wrapped in React.memo', () => {
    const memoSymbol = Symbol.for('react.memo');
    expect((MessageBubble as unknown as { $$typeof?: symbol }).$$typeof).toBe(memoSymbol);
  });

  it('prior assistant MessageBubble instances record 0 additional renders and 0 ReactMarkdown parses while streaming', () => {
    const priorMessages: AiMessage[] = [
      { id: 'u1', role: 'user', content: 'First question', timestamp: 1 },
      { id: 'a1', role: 'assistant', content: 'Prior assistant reply #1', timestamp: 2 },
      { id: 'u2', role: 'user', content: 'Second question', timestamp: 3 },
      { id: 'a2', role: 'assistant', content: 'Prior assistant reply #2', timestamp: 4 },
      { id: 'u3', role: 'user', content: 'Third question', timestamp: 5 },
      { id: 'a3', role: 'assistant', content: 'Prior assistant reply #3', timestamp: 6 },
    ];

    useAiStore.setState({ messages: priorMessages });
    render(<AiChat />);

    expect(markdownRenderCounts.get('Prior assistant reply #1')).toBe(1);
    expect(markdownRenderCounts.get('Prior assistant reply #2')).toBe(1);
    expect(markdownRenderCounts.get('Prior assistant reply #3')).toBe(1);

    act(() => {
      useAiStore.getState().addMessage({
        id: 'u4',
        role: 'user',
        content: 'Fourth question',
        timestamp: 7,
      });
      useAiStore.getState().setStreaming(true);
      for (let i = 1; i <= 50; i += 1) {
        useAiStore.getState().updateLastAssistant(`Streaming token ${i}`);
      }
      useAiStore.getState().setStreaming(false);
    });

    expect(markdownRenderCounts.get('Prior assistant reply #1')).toBe(1);
    expect(markdownRenderCounts.get('Prior assistant reply #2')).toBe(1);
    expect(markdownRenderCounts.get('Prior assistant reply #3')).toBe(1);
    expect(screen.getByText('Streaming token 50')).toBeInTheDocument();
  });

  it('coalesces multiple synchronous onDelta calls within a single animation frame into 1 updateLastAssistant call', async () => {
    let capturedCallbacks: StreamCallbacks | null = null;
    let resolveStream!: () => void;

    streamAiChatMock.mockImplementation((_msgs, _model, _key, callbacks) => {
      capturedCallbacks = callbacks;
      return new Promise<void>((resolve) => {
        resolveStream = resolve;
      });
    });

    const originalUpdate = useAiStore.getState().updateLastAssistant;
    const updateSpy = vi.fn((content: string) => originalUpdate(content));
    useAiStore.setState({ updateLastAssistant: updateSpy });

    render(<AiChat />);

    const input = screen.getByPlaceholderText('Ask AI to edit your video...');
    fireEvent.change(input, { target: { value: 'Trim clip' } });
    fireEvent.keyDown(input, { key: 'Enter' });

    expect(streamAiChatMock).toHaveBeenCalledTimes(1);
    expect(capturedCallbacks).not.toBeNull();

    // Emit 5 synchronous deltas in one frame
    act(() => {
      capturedCallbacks!.onDelta('Hello');
      capturedCallbacks!.onDelta(' ');
      capturedCallbacks!.onDelta('Clip');
      capturedCallbacks!.onDelta('Safe');
      capturedCallbacks!.onDelta('!');
    });

    // Not flushed before rAF fires
    expect(updateSpy).toHaveBeenCalledTimes(0);

    // Flush the single animation frame
    act(() => {
      flushNextAnimationFrame();
    });

    expect(updateSpy).toHaveBeenCalledTimes(1);
    expect(updateSpy).toHaveBeenCalledWith('Hello ClipSafe!');

    // Emit another batch in a second frame
    act(() => {
      capturedCallbacks!.onDelta(' Next');
      capturedCallbacks!.onDelta(' frame.');
      flushNextAnimationFrame();
    });

    expect(updateSpy).toHaveBeenCalledTimes(2);
    expect(updateSpy).toHaveBeenLastCalledWith('Hello ClipSafe! Next frame.');

    act(() => {
      capturedCallbacks!.onDone();
      resolveStream();
    });

    // Restore original store action
    useAiStore.setState({ updateLastAssistant: originalUpdate });
  });

  it('flushes remaining buffered text on onDone, cancels pending rAF, and attaches tool calls', async () => {
    let capturedCallbacks: StreamCallbacks | null = null;
    let resolveStream!: () => void;

    streamAiChatMock.mockImplementation((_msgs, _model, _key, callbacks) => {
      capturedCallbacks = callbacks;
      return new Promise<void>((resolve) => {
        resolveStream = resolve;
      });
    });

    render(<AiChat />);

    const input = screen.getByPlaceholderText('Ask AI to edit your video...');
    fireEvent.change(input, { target: { value: 'Apply effect' } });
    fireEvent.keyDown(input, { key: 'Enter' });

    act(() => {
      capturedCallbacks!.onToolCall({
        id: 'tc-1',
        name: 'apply_filter',
        args: { name: 'cinematic' },
        status: 'calling',
      });
      capturedCallbacks!.onToolCallUpdate('tc-1', { status: 'done', result: 'ok', durationMs: 120 });
      capturedCallbacks!.onDelta('Done ');
      capturedCallbacks!.onDelta('applying ');
      capturedCallbacks!.onDelta('filter.');
      // Do NOT fire rAF before onDone
      capturedCallbacks!.onDone();
      resolveStream();
    });

    expect(cancelRafSpy).toHaveBeenCalled();
    const msgs = useAiStore.getState().messages;
    const last = msgs[msgs.length - 1];
    expect(last.role).toBe('assistant');
    expect(last.content).toBe('Done applying filter.');
    expect(last.toolCalls).toHaveLength(1);
    expect(last.toolCalls?.[0].name).toBe('apply_filter');
    expect(useAiStore.getState().isStreaming).toBe(false);
  });

  it('flushes remaining buffered text and error message on onError with no missing characters', async () => {
    let capturedCallbacks: StreamCallbacks | null = null;
    let resolveStream!: () => void;

    streamAiChatMock.mockImplementation((_msgs, _model, _key, callbacks) => {
      capturedCallbacks = callbacks;
      return new Promise<void>((resolve) => {
        resolveStream = resolve;
      });
    });

    render(<AiChat />);

    const input = screen.getByPlaceholderText('Ask AI to edit your video...');
    fireEvent.change(input, { target: { value: 'Trigger error' } });
    fireEvent.keyDown(input, { key: 'Enter' });

    act(() => {
      capturedCallbacks!.onDelta('Partial ');
      capturedCallbacks!.onDelta('output');
      // Pending rAF has not fired yet
      capturedCallbacks!.onError('Network reset');
      resolveStream();
    });

    expect(cancelRafSpy).toHaveBeenCalled();
    const msgs = useAiStore.getState().messages;
    const last = msgs[msgs.length - 1];
    expect(last.content).toBe('Partial output\n\n⚠️ Error: Network reset');
    expect(useAiStore.getState().isStreaming).toBe(false);
  });

  it('flushes buffered text and cancels pending rAF on 60s timeout abort', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });

    let capturedCallbacks: StreamCallbacks | null = null;
    let capturedSignal: AbortSignal | undefined;
    let resolveStream!: () => void;

    streamAiChatMock.mockImplementation((_msgs, _model, _key, callbacks, signal) => {
      capturedCallbacks = callbacks;
      capturedSignal = signal;
      return new Promise<void>((resolve) => {
        resolveStream = resolve;
      });
    });

    render(<AiChat />);

    const input = screen.getByPlaceholderText('Ask AI to edit your video...');
    fireEvent.change(input, { target: { value: 'Slow request' } });
    fireEvent.keyDown(input, { key: 'Enter' });

    act(() => {
      capturedCallbacks!.onDelta('Buffered before timeout');
    });

    // Advance 60s to trigger timeout abort
    act(() => {
      vi.advanceTimersByTime(60000);
    });

    expect(capturedSignal?.aborted).toBe(true);
    expect(cancelRafSpy).toHaveBeenCalled();
    const msgs = useAiStore.getState().messages;
    expect(msgs[msgs.length - 1].content).toBe('Buffered before timeout');
    expect(useAiStore.getState().isStreaming).toBe(false);

    act(() => {
      resolveStream();
    });
  });

  it('flushes buffered text and cancels pending rAF on component unmount', async () => {
    let capturedCallbacks: StreamCallbacks | null = null;
    let capturedSignal: AbortSignal | undefined;

    streamAiChatMock.mockImplementation((_msgs, _model, _key, callbacks, signal) => {
      capturedCallbacks = callbacks;
      capturedSignal = signal;
      return new Promise<void>(() => {});
    });

    const { unmount } = render(<AiChat />);

    const input = screen.getByPlaceholderText('Ask AI to edit your video...');
    fireEvent.change(input, { target: { value: 'Unmount mid-stream' } });
    fireEvent.keyDown(input, { key: 'Enter' });

    act(() => {
      capturedCallbacks!.onDelta('Buffered before unmount');
    });

    unmount();

    expect(cancelRafSpy).toHaveBeenCalled();
    expect(capturedSignal?.aborted).toBe(true);
    const msgs = useAiStore.getState().messages;
    expect(msgs[msgs.length - 1].content).toBe('Buffered before unmount');
    expect(useAiStore.getState().isStreaming).toBe(false);
  });

  it('prevents buffered deltas from leaking after clearMessages() or across consecutive messages', async () => {
    const callbacksList: StreamCallbacks[] = [];
    const resolvers: Array<() => void> = [];

    streamAiChatMock.mockImplementation((_msgs, _model, _key, callbacks) => {
      callbacksList.push(callbacks);
      return new Promise<void>((resolve) => {
        resolvers.push(resolve);
      });
    });

    render(<AiChat />);

    const input = screen.getByPlaceholderText('Ask AI to edit your video...');
    fireEvent.change(input, { target: { value: 'First message' } });
    fireEvent.keyDown(input, { key: 'Enter' });

    act(() => {
      callbacksList[0].onDelta('Stale chunk from first stream');
    });

    // Click clear messages button (first header icon button)
    const buttons = screen.getAllByRole('button');
    const clearButton = buttons[0];
    fireEvent.click(clearButton);

    expect(useAiStore.getState().messages).toHaveLength(0);
    expect(useAiStore.getState().isStreaming).toBe(false);

    // Late delta from the cleared first stream must be ignored
    act(() => {
      callbacksList[0].onDelta(' even later stale chunk');
      flushNextAnimationFrame();
    });
    expect(useAiStore.getState().messages).toHaveLength(0);

    // Send a second message and verify no stale buffer leaks into it
    fireEvent.change(input, { target: { value: 'Second message' } });
    fireEvent.keyDown(input, { key: 'Enter' });

    act(() => {
      callbacksList[1].onDelta('Fresh reply');
      callbacksList[1].onDone();
      resolvers.forEach((r) => r());
    });

    const msgs = useAiStore.getState().messages;
    expect(msgs).toHaveLength(2);
    expect(msgs[0].content).toBe('Second message');
    expect(msgs[1].content).toBe('Fresh reply');
  });

  it('uses instant scrolling while isStreaming is true and smooth scrolling otherwise', () => {
    render(<AiChat />);

    scrollToSpy.mockClear();

    // Non-streaming update -> smooth
    act(() => {
      useAiStore.getState().addMessage({
        id: 'm1',
        role: 'user',
        content: 'Hello',
        timestamp: 1,
      });
    });
    expect(scrollToSpy).toHaveBeenLastCalledWith(
      expect.objectContaining({ behavior: 'smooth' }),
    );

    scrollToSpy.mockClear();

    // Streaming update -> instant
    act(() => {
      useAiStore.getState().setStreaming(true);
      useAiStore.getState().updateLastAssistant('Streaming...');
    });
    expect(scrollToSpy).toHaveBeenLastCalledWith(
      expect.objectContaining({ behavior: 'instant' }),
    );
  });
});
