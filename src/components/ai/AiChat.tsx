import { useState, useRef, useEffect, useCallback, memo, useId, type ReactNode } from 'react';
import {
  useAiStore,
  AI_MODELS,
  AI_PROVIDER_META,
  PROVIDER_META,
  type AiProvider,
  type AiMessage as AiMessageType,
  type AiToolCallInfo,
} from '@/stores/aiStore';
import { streamAiChat, executeToolCall } from '@/lib/ai';

const AI_REQUEST_TIMEOUT_MS = 60_000;
const AI_TIMEOUT_REASON = 'AI_REQUEST_TIMEOUT';
import {
  startOpenRouterOAuth,
  exchangeOpenRouterCode,
  loadPkceVerifier,
  clearPkceVerifier,
} from '@/lib/openRouterAuth';
import {
  Send, Settings, X, Loader2, Trash2, Wrench, Check, AlertCircle, Bot, User,
  ChevronDown, ChevronRight, ShieldCheck, KeyRound, Play, Sparkles, LogIn, Server, RotateCcw,
} from 'lucide-react';
import { Button, IconButton } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Badge } from '@/components/ui/badge';
import { Switch } from '@/components/ui/switch';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from '@/components/ui/collapsible';
import { cn } from '@/lib/utils';
import ReactMarkdown from 'react-markdown';
import { toast } from 'sonner';

const PROVIDERS: AiProvider[] = ['openrouter', 'gemini', 'openai', 'anthropic', 'custom'];

const QUICK_PROMPTS = [
  { label: '9:16 TikTok', prompt: 'Convert my project canvas to 9:16 vertical for TikTok/Reels.' },
  { label: 'Cinematic Grade', prompt: 'Apply a cinematic color grade to the selected clip and explain why it works.' },
  { label: 'Titles & Chapters', prompt: 'Generate video title ideas and timestamped chapters from my transcript.' },
  { label: 'Analyze Pacing', prompt: 'Analyze the pacing of my timeline clips and suggest improvements.' },
];

/** Validate URL scheme to prevent javascript:/data:/vbscript: XSS in markdown links */
// eslint-disable-next-line react-refresh/only-export-components
export function isSafeHref(href?: string): boolean {
  if (!href) return false;
  try {
    const parsed = new URL(href, 'https://clipsafe.invalid');
    return parsed.protocol === 'https:' || parsed.protocol === 'http:';
  } catch {
    return false;
  }
}

const SAFE_MARKDOWN_COMPONENTS = {
  // Block all markdown images to prevent tracking pixels / data exfiltration
  img: () => null,
  a: ({ href, children }: { href?: string; children?: ReactNode }) => {
    if (!isSafeHref(href)) {
      return <span className="underline decoration-dotted text-muted-foreground">{children}</span>;
    }
    return (
      <a href={href} target="_blank" rel="noopener noreferrer" className="text-primary underline hover:opacity-80">
        {children}
      </a>
    );
  },
};

function AiToolCallCard({
  tc,
  onApply,
}: {
  tc: AiToolCallInfo;
  onApply?: (tc: AiToolCallInfo) => void;
}) {
  const [expanded, setExpanded] = useState(false);

  return (
    <Collapsible
      open={expanded}
      onOpenChange={setExpanded}
      className="w-full rounded-md border border-border bg-background/60 overflow-hidden"
    >
      <div className="flex items-center gap-1.5 px-2 py-1.5 text-3xs font-mono">
        <CollapsibleTrigger asChild>
          <button
            type="button"
            className="flex items-center gap-1.5 flex-1 text-left min-w-0"
          >
            {tc.status === 'calling' && <Loader2 className="w-3 h-3 animate-spin text-primary flex-shrink-0" />}
            {tc.status === 'done' && <Check className="w-3 h-3 text-emerald-400 flex-shrink-0" />}
            {tc.status === 'error' && <AlertCircle className="w-3 h-3 text-destructive flex-shrink-0" />}
            {tc.status === 'suggested' && <Sparkles className="w-3 h-3 text-amber-400 flex-shrink-0" />}
            <Wrench className="w-2.5 h-2.5 text-muted-foreground flex-shrink-0" />
            <span className="truncate font-semibold">{tc.name}</span>
            {expanded ? <ChevronDown className="w-3 h-3 ml-auto" /> : <ChevronRight className="w-3 h-3 ml-auto" />}
          </button>
        </CollapsibleTrigger>

        {onApply && tc.status === 'suggested' && (
          <Button
            type="button"
            size="sm"
            variant="default"
            className="h-5 px-2 text-3xs gap-1 flex-shrink-0"
            onClick={() => onApply(tc)}
          >
            <Play className="w-2.5 h-2.5" /> Apply to Timeline
          </Button>
        )}
        {tc.status === 'error' && (
          <div className="flex items-center gap-1 flex-shrink-0">
            <Badge variant="outline" className="text-3xs h-4 px-1.5 border-destructive/50 text-destructive">
              Failed
            </Badge>
            {onApply && (
              <Button
                type="button"
                size="sm"
                variant="outline"
                className="h-5 px-2 text-3xs gap-1 border-destructive/40 text-destructive hover:bg-destructive/10"
                onClick={() => onApply(tc)}
              >
                <RotateCcw className="w-2.5 h-2.5" /> Retry
              </Button>
            )}
          </div>
        )}
        {tc.status === 'done' && (
          <Badge variant="outline" className="text-3xs h-4 px-1.5 border-emerald-500/40 text-emerald-400">
            Applied
          </Badge>
        )}
      </div>

      {tc.status === 'error' && tc.result && (
        <div
          role="alert"
          className="px-2 py-1 border-t border-destructive/20 bg-destructive/10 text-3xs text-destructive break-words"
        >
          {tc.result}
        </div>
      )}

      <CollapsibleContent className="px-2 pb-2 pt-1 border-t border-border/60 text-3xs font-mono space-y-1 max-h-36 overflow-auto">
        <div>
          <span className="text-muted-foreground">Args: </span>
          <pre className="whitespace-pre-wrap break-all text-foreground/80">
            {JSON.stringify(tc.args, null, 2)}
          </pre>
        </div>
        {tc.result && (
          <div>
            <span className="text-muted-foreground">Result: </span>
            <pre className="whitespace-pre-wrap break-all text-foreground/80">{tc.result}</pre>
          </div>
        )}
      </CollapsibleContent>
    </Collapsible>
  );
}

function safeMarkdownUrlTransform(url: string): string {
  const trimmed = url.trim();
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol === 'https:' || parsed.protocol === 'http:') {
      return trimmed;
    }
  } catch {
    // Reject invalid or non-absolute URLs (e.g. javascript:, data:)
  }
  return '';
}

export const MessageBubble = memo(function MessageBubble({
  msg,
  onApplyTool,
}: {
  msg: AiMessageType;
  onApplyTool?: (msgId: string, tc: AiToolCallInfo) => void;
}) {
  const isUser = msg.role === 'user';
  return (
    <div className={cn('flex gap-2 px-3', isUser ? 'flex-row-reverse' : 'flex-row')}>
      <div
        className={cn(
          'w-6 h-6 rounded-full flex items-center justify-center flex-shrink-0 mt-0.5',
          isUser ? 'bg-primary/20' : 'bg-muted',
        )}
      >
        {isUser ? <User className="w-3 h-3 text-primary" /> : <Bot className="w-3 h-3 text-muted-foreground" />}
      </div>
      <div
        className={cn(
          'max-w-[88%] rounded-lg px-3 py-2 text-xs',
          isUser ? 'bg-primary text-primary-foreground' : 'bg-muted/60 text-foreground border border-border/60',
        )}
      >
        {isUser ? (
          <p className="whitespace-pre-wrap">{msg.content}</p>
        ) : (
          <div className="prose prose-invert prose-xs max-w-none [&>*:first-child]:mt-0 [&>*:last-child]:mb-0">
            <ReactMarkdown
              disallowedElements={['img']}
              unwrapDisallowed
              urlTransform={safeMarkdownUrlTransform}
              components={SAFE_MARKDOWN_COMPONENTS}
            >
              {msg.content}
            </ReactMarkdown>
          </div>
        )}
        {msg.toolCalls && msg.toolCalls.length > 0 && (
          <div className="flex flex-col gap-1.5 mt-2">
            {msg.toolCalls.map((tc) => (
              <AiToolCallCard key={tc.id} tc={tc} onApply={onApplyTool ? (t) => onApplyTool(msg.id, t) : undefined} />
            ))}
          </div>
        )}
      </div>
    </div>
  );
});

export function AiChat() {
  const baseId = useId();
  const messages = useAiStore((s) => s.messages);
  const keys = useAiStore((s) => s.keys);
  const storageMode = useAiStore((s) => s.storageMode);
  const customEndpoint = useAiStore((s) => s.customEndpoint);
  const selectedProvider = useAiStore((s) => s.selectedProvider);
  const selectedModel = useAiStore((s) => s.selectedModel);
  const autoApplyTools = useAiStore((s) => s.autoApplyTools);
  const setSelectedProvider = useAiStore((s) => s.setSelectedProvider);
  const setSelectedModel = useAiStore((s) => s.setSelectedModel);
  const setKey = useAiStore((s) => s.setKey);
  const setStorageMode = useAiStore((s) => s.setStorageMode);
  const setCustomEndpoint = useAiStore((s) => s.setCustomEndpoint);
  const setAutoApplyTools = useAiStore((s) => s.setAutoApplyTools);
  const clearAllCredentials = useAiStore((s) => s.clearAllCredentials);
  const clearAllKeys = useAiStore((s) => s.clearAllKeys);
  const persistKeys = useAiStore((s) => s.persistKeys);
  const setPersistKeys = useAiStore((s) => s.setPersistKeys);
  const chatConsent = useAiStore((s) => s.chatConsent);
  const setChatConsent = useAiStore((s) => s.setChatConsent);
  const shareTimelineContext = useAiStore((s) => s.shareTimelineContext);
  const setShareTimelineContext = useAiStore((s) => s.setShareTimelineContext);
  const shareCaptionsContext = useAiStore((s) => s.shareCaptionsContext);
  const setShareCaptionsContext = useAiStore((s) => s.setShareCaptionsContext);
  const updateMessageToolCall = useAiStore((s) => s.updateMessageToolCall);
  const isStreaming = useAiStore((s) => s.isStreaming);
  const activeToolCalls = useAiStore((s) => s.activeToolCalls);

  const [input, setInput] = useState('');
  const [chatError, setChatError] = useState<string | null>(null);
  const [showSettings, setShowSettings] = useState(false);
  const [oauthLoading, setOauthLoading] = useState(false);
  const scrollRef = useRef<HTMLDivElement>(null);
  const abortRef = useRef<AbortController | null>(null);
  const rafIdRef = useRef<number | null>(null);
  const pendingContentRef = useRef<string | null>(null);
  const timeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const streamIdRef = useRef(0);

  const providerModels = AI_MODELS.filter((m) => m.provider === selectedProvider);
  const modelProvider = AI_MODELS.find((m) => m.id === selectedModel)?.provider;
  const activeProvider =
    selectedProvider === 'custom'
      ? 'custom'
      : keys[selectedProvider]
        ? selectedProvider
        : modelProvider && keys[modelProvider]
          ? modelProvider
          : selectedProvider;
  const isCustomLocal = activeProvider === 'custom';
  const hasCredentials = isCustomLocal ? Boolean(customEndpoint.baseUrl.trim()) : Boolean(keys[activeProvider]);
  const activeProviderMeta = AI_PROVIDER_META[activeProvider];
  const needsChatConsent = !isCustomLocal && hasCredentials && !chatConsent[activeProvider];

  // Handle OpenRouter OAuth PKCE redirect callback (?code=...)
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const code = params.get('code');
    if (!code) return;

    const verifier = loadPkceVerifier();
    if (!verifier) return;

    let cancelled = false;
    setOauthLoading(true);
    exchangeOpenRouterCode(code, verifier)
      .then((apiKey) => {
        if (cancelled) return;
        clearPkceVerifier();
        setKey('openrouter', apiKey);
        setSelectedProvider('openrouter');
        toast.success('Signed in with OpenRouter via OAuth PKCE!');
        // Strip ?code= from URL
        params.delete('code');
        const nextUrl = `${window.location.pathname}${params.toString() ? `?${params.toString()}` : ''}${window.location.hash}`;
        window.history.replaceState({}, document.title, nextUrl);
      })
      .catch((err) => {
        if (cancelled) return;
        toast.error(err instanceof Error ? err.message : 'OpenRouter sign-in failed');
      })
      .finally(() => {
        if (!cancelled) setOauthLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [setKey, setSelectedProvider]);

  const cancelScheduledFlush = useCallback(() => {
    if (rafIdRef.current !== null) {
      cancelAnimationFrame(rafIdRef.current);
      rafIdRef.current = null;
    }
  }, []);

  const flushBufferedContent = useCallback(() => {
    cancelScheduledFlush();
    if (pendingContentRef.current !== null) {
      const contentToFlush = pendingContentRef.current;
      pendingContentRef.current = null;
      const aiState = useAiStore.getState();
      if (aiState.messages.length > 0) {
        aiState.updateLastAssistant(contentToFlush);
      }
    }
  }, [cancelScheduledFlush]);

  useEffect(() => {
    return () => {
      if (timeoutRef.current !== null) {
        clearTimeout(timeoutRef.current);
        timeoutRef.current = null;
      }
      flushBufferedContent();
      streamIdRef.current += 1;
      if (abortRef.current) {
        abortRef.current.abort();
        abortRef.current = null;
      }
      if (useAiStore.getState().isStreaming) {
        useAiStore.getState().setStreaming(false);
      }
    };
  }, [flushBufferedContent]);

  useEffect(() => {
    if (typeof scrollRef.current?.scrollTo === 'function') {
      scrollRef.current.scrollTo({
        top: scrollRef.current.scrollHeight,
        behavior: isStreaming ? 'instant' : 'smooth',
      });
    }
  }, [messages, activeToolCalls, isStreaming]);

  const handleOpenRouterSignIn = async () => {
    try {
      setOauthLoading(true);
      const authUrl = await startOpenRouterOAuth();
      window.location.assign(authUrl);
    } catch (err) {
      setOauthLoading(false);
      toast.error(err instanceof Error ? err.message : 'Could not start OpenRouter OAuth');
    }
  };

  const handleApplyToolCall = useCallback(
    (msgId: string, tc: AiToolCallInfo) => {
      const startTime = Date.now();
      try {
        const result = executeToolCall(tc.name, tc.args);
        updateMessageToolCall(msgId, tc.id, {
          status: result.ok ? 'done' : 'error',
          result: result.message,
          durationMs: Date.now() - startTime,
        });
        if (result.ok) {
          toast.success(result.message);
        } else {
          toast.error(result.message);
        }
      } catch (err) {
        const errMsg = err instanceof Error ? err.message : String(err);
        updateMessageToolCall(msgId, tc.id, { status: 'error', result: errMsg });
        toast.error(errMsg);
      }
    },
    [updateMessageToolCall],
  );

  const handleClearMessages = useCallback(() => {
    streamIdRef.current += 1;
    cancelScheduledFlush();
    pendingContentRef.current = null;
    if (timeoutRef.current !== null) {
      clearTimeout(timeoutRef.current);
      timeoutRef.current = null;
    }
    if (abortRef.current) {
      abortRef.current.abort();
      abortRef.current = null;
    }
    const aiState = useAiStore.getState();
    if (aiState.isStreaming) {
      aiState.setStreaming(false);
    }
    setChatError(null);
    aiState.clearMessages();
  }, [cancelScheduledFlush]);

  const handleSend = useCallback(
    async (promptOverride?: string) => {
      const text = (promptOverride ?? input).trim();
      const initialState = useAiStore.getState();
      const modelProv = AI_MODELS.find((m) => m.id === initialState.selectedModel)?.provider;
      const provider =
        initialState.selectedProvider === 'custom'
          ? 'custom'
          : initialState.keys[initialState.selectedProvider]
            ? initialState.selectedProvider
            : modelProv && initialState.keys[modelProv]
              ? modelProv
              : initialState.selectedProvider;
      const isLocal = provider === 'custom';
      const apiKey = initialState.keys[provider] || '';
      const credsOk = isLocal ? Boolean(initialState.customEndpoint.baseUrl.trim()) : Boolean(apiKey);

      if (!text || initialState.isStreaming || !credsOk) return;
      if (!promptOverride) setInput('');
      setChatError(null);

      cancelScheduledFlush();
      pendingContentRef.current = null;
      const streamId = ++streamIdRef.current;

      initialState.clearActiveToolCalls();

      const userMsg: AiMessageType = { id: crypto.randomUUID(), role: 'user', content: text, timestamp: Date.now() };
      initialState.addMessage(userMsg);
      initialState.setStreaming(true);

      const chatMessages = [...initialState.messages, userMsg].map((m) => ({ role: m.role, content: m.content }));
      const controller = new AbortController();
      abortRef.current = controller;

      const handleAbort = () => {
        if (streamId !== streamIdRef.current) return;
        flushBufferedContent();
        const aiState = useAiStore.getState();
        if (aiState.isStreaming) {
          aiState.setStreaming(false);
        }
      };
      controller.signal.addEventListener('abort', handleAbort, { once: true });

      const timeoutId = setTimeout(() => {
        controller.abort(AI_TIMEOUT_REASON);
      }, AI_REQUEST_TIMEOUT_MS);
      timeoutRef.current = timeoutId;

      let assistantContent = '';

      try {
        await streamAiChat(
          chatMessages,
          initialState.selectedModel,
          apiKey,
          {
            onDelta: (delta) => {
              if (streamId !== streamIdRef.current || controller.signal.aborted) return;
              assistantContent += delta;
              pendingContentRef.current = assistantContent;
              if (rafIdRef.current === null) {
                rafIdRef.current = requestAnimationFrame(() => {
                  rafIdRef.current = null;
                  if (streamId !== streamIdRef.current) {
                    pendingContentRef.current = null;
                    return;
                  }
                  if (pendingContentRef.current !== null) {
                    const contentToFlush = pendingContentRef.current;
                    pendingContentRef.current = null;
                    const aiState = useAiStore.getState();
                    if (aiState.messages.length > 0) {
                      aiState.updateLastAssistant(contentToFlush);
                    }
                  }
                });
              }
            },
            onToolCall: (tc) => {
              if (streamId !== streamIdRef.current) return;
              useAiStore.getState().addToolCall(tc);
            },
            onToolCallUpdate: (id, updates) => {
              if (streamId !== streamIdRef.current) return;
              useAiStore.getState().updateToolCall(id, updates);
            },
            onDone: () => {
              if (streamId !== streamIdRef.current) return;
              clearTimeout(timeoutId);
              if (timeoutRef.current === timeoutId) timeoutRef.current = null;
              flushBufferedContent();
              const aiState = useAiStore.getState();
              aiState.setStreaming(false);
              const msgs = [...aiState.messages];
              const lastIdx = msgs.length - 1;
              if (aiState.activeToolCalls.length > 0) {
                if (lastIdx >= 0 && msgs[lastIdx].role === 'assistant') {
                  msgs[lastIdx] = { ...msgs[lastIdx], toolCalls: [...aiState.activeToolCalls] };
                } else {
                  msgs.push({
                    id: crypto.randomUUID(),
                    role: 'assistant',
                    content: 'Here are the suggested timeline edits:',
                    toolCalls: [...aiState.activeToolCalls],
                    timestamp: Date.now(),
                  });
                }
                useAiStore.setState({ messages: msgs });
              }
              const stale = aiState.activeToolCalls.filter((tc) => tc.status === 'calling');
              stale.forEach((tc) => aiState.updateToolCall(tc.id, { status: 'error', result: 'Stream ended unexpectedly' }));
              aiState.clearActiveToolCalls();
            },
            onError: (err) => {
              if (streamId !== streamIdRef.current) return;
              clearTimeout(timeoutId);
              if (timeoutRef.current === timeoutId) timeoutRef.current = null;
              cancelScheduledFlush();
              pendingContentRef.current = null;
              setChatError(err);
              const aiState = useAiStore.getState();
              if (aiState.messages.length > 0) {
                const prefix = assistantContent ? `${assistantContent}\n\n` : '';
                aiState.updateLastAssistant(`${prefix}⚠️ Error: ${err}`);
              }
              aiState.setStreaming(false);
              const stale = aiState.activeToolCalls.filter((tc) => tc.status === 'calling');
              stale.forEach((tc) => aiState.updateToolCall(tc.id, { status: 'error', result: err }));
              aiState.clearActiveToolCalls();
            },
          },
          controller.signal,
          provider,
        );
      } catch {
        if (streamId === streamIdRef.current) {
          flushBufferedContent();
          useAiStore.getState().setStreaming(false);
        }
      } finally {
        clearTimeout(timeoutId);
        if (timeoutRef.current === timeoutId) timeoutRef.current = null;
        controller.signal.removeEventListener('abort', handleAbort);
        if (abortRef.current === controller) {
          abortRef.current = null;
        }
        if (streamId === streamIdRef.current) {
          flushBufferedContent();
          if (useAiStore.getState().isStreaming) {
            useAiStore.getState().setStreaming(false);
          }
        }
      }
    },
    [input, cancelScheduledFlush, flushBufferedContent],
  );

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      handleSend();
    }
  };

  return (
    <Collapsible open={showSettings} onOpenChange={setShowSettings} asChild>
      <div className="h-full flex flex-col bg-card">
        {/* Header */}
        <div className="flex items-center justify-between px-3 py-2 border-b border-border gap-2">
          <div className="flex items-center gap-1.5 min-w-0">
            <Sparkles className="w-3.5 h-3.5 text-primary flex-shrink-0" aria-hidden="true" />
            <span className="text-xs font-semibold truncate">AI Copilot</span>
            <Badge variant="secondary" className="text-3xs px-1.5 py-0 h-4">
              {PROVIDER_META[selectedProvider].label}
            </Badge>
          </div>
          <div className="flex items-center gap-1 flex-shrink-0">
            <IconButton variant="ghost" className="h-6 w-6" title="Clear chat" onClick={handleClearMessages} aria-label="Clear chat messages">
              <Trash2 className="w-3 h-3" aria-hidden="true" />
            </IconButton>
            <CollapsibleTrigger asChild>
              <IconButton
                variant={showSettings ? 'secondary' : 'ghost'}
                className="h-6 w-6"
                title="AI Settings"
                aria-label="AI Provider Settings"
              >
                <Settings className="w-3 h-3" aria-hidden="true" />
              </IconButton>
            </CollapsibleTrigger>
          </div>
        </div>

        {/* Multi-AI Provider Settings Drawer */}
        <CollapsibleContent className="border-b border-border p-3 space-y-3 bg-muted/20 max-h-[65%] overflow-y-auto text-xs">
          {/* Provider selector pills */}
          <div>
            <Label className="text-3xs text-muted-foreground uppercase font-semibold mb-1.5 block">
              AI Provider
            </Label>
            <div className="grid grid-cols-2 gap-1">
              {PROVIDERS.map((p) => (
                <button
                  key={p}
                  type="button"
                  onClick={() => setSelectedProvider(p)}
                  className={cn(
                    'px-2 py-1.5 rounded text-3xs font-medium border text-left transition-colors flex items-center justify-between',
                    selectedProvider === p
                      ? 'border-primary bg-primary/15 text-foreground'
                      : 'border-border bg-background/50 text-muted-foreground hover:text-foreground',
                  )}
                >
                  <span className="truncate">{PROVIDER_META[p].label}</span>
                  {(p === 'custom' ? Boolean(customEndpoint.baseUrl) : Boolean(keys[p])) && (
                    <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 flex-shrink-0" />
                  )}
                </button>
              ))}
            </div>
            <p className="text-3xs text-muted-foreground mt-1.5">
              {PROVIDER_META[selectedProvider].description}
            </p>
          </div>

          {/* Model picker (for non-custom providers) */}
          {!isCustomLocal && (
            <div>
              <Label htmlFor={`${baseId}-model`} className="text-3xs text-muted-foreground uppercase font-semibold mb-1 block">
                Model
              </Label>
              <Select value={selectedModel} onValueChange={setSelectedModel}>
                <SelectTrigger id={`${baseId}-model`} className="h-7 text-xs">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {providerModels.map((m) => (
                    <SelectItem key={m.id} value={m.id} className="text-xs">
                      {m.name} {m.badge ? `· ${m.badge}` : ''}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          )}

          {/* OpenRouter 1-Click Safe OAuth PKCE */}
          {selectedProvider === 'openrouter' && (
            <div className="space-y-2 p-2 rounded-md border border-primary/30 bg-primary/5">
              <div className="flex items-center justify-between gap-2">
                <span className="text-2xs font-medium flex items-center gap-1">
                  <LogIn className="w-3.5 h-3.5 text-primary" /> 1-Click Safe OAuth PKCE
                </span>
                {keys.openrouter && (
                  <Badge variant="outline" className="text-3xs text-emerald-400 border-emerald-500/40">
                    Connected
                  </Badge>
                )}
              </div>
              <Button
                type="button"
                size="sm"
                className="w-full h-7 text-xs gap-1.5"
                onClick={handleOpenRouterSignIn}
                disabled={oauthLoading}
              >
                {oauthLoading ? <Loader2 className="w-3 h-3 animate-spin" /> : <KeyRound className="w-3 h-3" />}
                {keys.openrouter ? 'Reconnect OpenRouter' : 'Sign in with OpenRouter'}
              </Button>
              <Input
                id={`${baseId}-key-openrouter`}
                type="password"
                value={keys.openrouter}
                onChange={(e) => setKey('openrouter', e.target.value)}
                placeholder={PROVIDER_META.openrouter.keyPlaceholder}
                aria-label="OpenRouter API Key"
                className="h-7 text-xs"
              />
            </div>
          )}

          {/* BYOK input for Gemini / OpenAI / Anthropic */}
          {(selectedProvider === 'gemini' || selectedProvider === 'openai' || selectedProvider === 'anthropic') && (
            <div>
              <Label htmlFor={`${baseId}-key-${selectedProvider}`} className="text-3xs text-muted-foreground uppercase font-semibold mb-1 block">
                {PROVIDER_META[selectedProvider].label} API Key
              </Label>
              <Input
                id={`${baseId}-key-${selectedProvider}`}
                type="password"
                value={keys[selectedProvider]}
                onChange={(e) => setKey(selectedProvider, e.target.value)}
                placeholder={PROVIDER_META[selectedProvider].keyPlaceholder}
                className="h-7 text-xs"
              />
            </div>
          )}

          {/* Custom / Local OpenAI-Compatible Endpoint (Ollama / LM Studio) */}
          {isCustomLocal && (
            <div className="space-y-2">
              <div className="flex gap-1">
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  className="h-6 text-3xs flex-1 gap-1"
                  onClick={() =>
                    setCustomEndpoint({
                      baseUrl: 'http://localhost:11434/v1/chat/completions',
                      modelName: 'llama3.2',
                    })
                  }
                >
                  <Server className="w-2.5 h-2.5" /> Ollama
                </Button>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  className="h-6 text-3xs flex-1 gap-1"
                  onClick={() =>
                    setCustomEndpoint({
                      baseUrl: 'http://localhost:1234/v1/chat/completions',
                      modelName: 'local-model',
                    })
                  }
                >
                  <Server className="w-2.5 h-2.5" /> LM Studio
                </Button>
              </div>
              <div>
                <label htmlFor={`${baseId}-custom-endpoint-url`} className="text-3xs text-muted-foreground block mb-1">Endpoint URL</label>
                {(() => {
                  const trimmedUrl = customEndpoint.baseUrl.trim();
                  const endpointInvalid =
                    trimmedUrl.length > 0 && !isSafeHref(trimmedUrl);
                  const endpointErrorId = `${baseId}-custom-endpoint-error`;
                  return (
                    <>
                      <Input
                        id={`${baseId}-custom-endpoint-url`}
                        value={customEndpoint.baseUrl}
                        onChange={(e) => setCustomEndpoint({ baseUrl: e.target.value })}
                        placeholder="http://localhost:11434/v1/chat/completions"
                        aria-invalid={endpointInvalid ? 'true' : undefined}
                        aria-describedby={endpointInvalid ? endpointErrorId : undefined}
                        className="h-7 text-xs font-mono"
                      />
                      {endpointInvalid && (
                        <p id={endpointErrorId} role="alert" className="text-3xs text-destructive mt-1">
                          Enter a valid http:// or https:// endpoint URL.
                        </p>
                      )}
                    </>
                  );
                })()}
              </div>
              <div>
                <label htmlFor={`${baseId}-custom-model-name`} className="text-3xs text-muted-foreground block mb-1">Model Name</label>
                <Input
                  id={`${baseId}-custom-model-name`}
                  value={customEndpoint.modelName}
                  onChange={(e) => setCustomEndpoint({ modelName: e.target.value })}
                  placeholder="llama3.2"
                  className="h-7 text-xs font-mono"
                />
              </div>
              <div>
                <label htmlFor={`${baseId}-custom-api-key`} className="text-3xs text-muted-foreground block mb-1">API Key (Optional)</label>
                <Input
                  id={`${baseId}-custom-api-key`}
                  type="password"
                  value={keys.custom}
                  onChange={(e) => setKey('custom', e.target.value)}
                  placeholder="Leave blank for local Ollama"
                  className="h-7 text-xs"
                />
              </div>
            </div>
          )}

          {/* Auto-apply toggle, Context sharing & Storage preference */}
          <div className="space-y-2 pt-1 border-t border-border/60">
            <div className="flex items-center justify-between">
              <span className="text-2xs text-muted-foreground">Auto-apply timeline actions</span>
              <Switch checked={autoApplyTools} onCheckedChange={setAutoApplyTools} />
            </div>
            <div className="flex items-center justify-between">
              <span className="text-2xs text-muted-foreground">Share timeline metadata</span>
              <Switch checked={shareTimelineContext} onCheckedChange={setShareTimelineContext} />
            </div>
            <div className="flex items-center justify-between">
              <span className="text-2xs text-muted-foreground">Share transcript preview</span>
              <Switch checked={shareCaptionsContext} onCheckedChange={setShareCaptionsContext} />
            </div>
            <div className="flex items-center justify-between">
              <span className="text-2xs text-muted-foreground">Remember keys across sessions</span>
              <Switch
                checked={persistKeys}
                onCheckedChange={(checked) => setPersistKeys(checked)}
              />
            </div>
            <div className="flex items-center justify-between">
              <span className="text-2xs text-muted-foreground">Session-only key storage</span>
              <Switch
                checked={storageMode === 'session'}
                onCheckedChange={(checked) => setStorageMode(checked ? 'session' : 'local')}
              />
            </div>
          </div>

          {/* Transparent privacy & safety notice */}
          <div className="p-2 rounded bg-background/60 border border-border/60 text-3xs text-muted-foreground space-y-1">
            <div className="flex items-center gap-1 font-medium text-foreground">
              <ShieldCheck className="w-3.5 h-3.5 text-emerald-400 flex-shrink-0" />
              100% Browser-Direct & Account-Safe
            </div>
            <p className="leading-relaxed">
              Your API keys & OAuth tokens stay strictly in your browser ({storageMode === 'session' ? 'sessionStorage' : 'localStorage'}).
              ClipSafe never proxies or sees your keys and never uses unsafe consumer-session scraping that risks account bans.
            </p>
          </div>

          <div className="flex gap-1.5 flex-wrap">
            <Button
              type="button"
              variant="destructive"
              size="sm"
              className="flex-1 text-3xs h-7"
              onClick={() => {
                clearAllKeys();
                toast.success('All AI keys cleared and cloud consent revoked');
              }}
            >
              Clear All Keys
            </Button>
            <Button
              type="button"
              variant="outline"
              size="sm"
              className="text-3xs h-7"
              onClick={() => {
                clearAllCredentials();
                toast.success('All AI credentials cleared from browser storage');
              }}
            >
              Clear credentials
            </Button>
            <Button
              type="button"
              variant="outline"
              size="sm"
              className="text-3xs h-7"
              onClick={() => setShowSettings(false)}
            >
              <X className="w-3 h-3 mr-1" aria-hidden="true" /> Done
            </Button>
          </div>
        </CollapsibleContent>

      {/* Inline Cloud AI Disclosure before first chat message to a cloud provider */}
      {needsChatConsent && (
        <div
          data-testid="cloud-ai-chat-disclosure"
          className="mx-3 mt-2 p-2.5 rounded-lg border border-amber-500/40 bg-amber-500/5 text-xs space-y-2"
        >
          <div className="font-semibold text-amber-500 flex items-center gap-1.5">
            <ShieldCheck className="w-3.5 h-3.5 flex-shrink-0" aria-hidden="true" />
            Cloud AI Disclosure
          </div>
          <p className="text-2xs text-muted-foreground leading-relaxed">
            Sending a message connects directly from your browser to{' '}
            <strong className="text-foreground">{activeProviderMeta.apiName}</strong> using your own API key.
            Video frames never leave your device.
          </p>
          <Button
            type="button"
            size="sm"
            className="w-full h-7 text-2xs"
            onClick={() => setChatConsent(activeProvider, true)}
          >
            Approve Cloud AI ({activeProviderMeta.shortName})
          </Button>
        </div>
      )}

      {/* Messages */}
      <div className="flex-1 overflow-y-auto py-3 space-y-3" ref={scrollRef}>
        {messages.length === 0 && (
          <div className="flex flex-col items-center justify-center h-full text-muted-foreground text-xs gap-2.5 px-4 text-center">
            <div className="w-11 h-11 rounded-2xl bg-primary/10 flex items-center justify-center">
              <Sparkles className="w-5 h-5 text-primary" aria-hidden="true" />
            </div>
            <span className="font-semibold text-foreground">ClipSafe Multi-AI Copilot</span>
            <p className="text-2xs leading-relaxed max-w-[230px]">
              Connect OpenRouter (1-click PKCE), Gemini, OpenAI/Codex, Claude, or local Ollama to suggest & apply timeline edits.
            </p>
            {!hasCredentials ? (
              <div className="flex flex-col gap-1.5 w-full max-w-[210px] mt-1">
                <Button size="sm" className="text-xs h-7 gap-1.5" onClick={handleOpenRouterSignIn} disabled={oauthLoading}>
                  <LogIn className="w-3.5 h-3.5" aria-hidden="true" /> Sign in with OpenRouter
                </Button>
                <Button variant="outline" size="sm" className="text-xs h-7 gap-1.5" onClick={() => setShowSettings(true)}>
                  <Settings className="w-3.5 h-3.5" aria-hidden="true" /> Configure BYOK / Local AI
                </Button>
              </div>
            ) : (
              <div className="flex flex-wrap justify-center gap-1.5 mt-1">
                {QUICK_PROMPTS.map((qp) => (
                  <button
                    key={qp.label}
                    type="button"
                    onClick={() => handleSend(qp.prompt)}
                    className="px-2 py-1 rounded-full border border-border bg-muted/40 hover:bg-accent text-3xs text-foreground transition-colors"
                  >
                    {qp.label}
                  </button>
                ))}
              </div>
            )}
          </div>
        )}

        {messages.map((msg) => (
          <MessageBubble key={msg.id} msg={msg} onApplyTool={handleApplyToolCall} />
        ))}

        {activeToolCalls.length > 0 && (
          <div className="px-3 space-y-1.5">
            {activeToolCalls.map((tc) => (
              <AiToolCallCard key={tc.id} tc={tc} />
            ))}
          </div>
        )}

        {isStreaming && messages[messages.length - 1]?.role !== 'assistant' && activeToolCalls.length === 0 && (
          <div className="px-3 flex items-center gap-2 text-xs text-muted-foreground">
            <Loader2 className="w-3 h-3 animate-spin" /> Thinking...
          </div>
        )}
      </div>

      {/* Input */}
      <div className="border-t border-border p-2 space-y-1.5">
        {chatError && (
          <div
            role="alert"
            className="flex items-start justify-between gap-2 rounded-md border border-destructive/40 bg-destructive/10 px-2.5 py-1.5 text-2xs text-destructive"
          >
            <div className="flex items-start gap-1.5 min-w-0">
              <AlertCircle className="w-3.5 h-3.5 flex-shrink-0 mt-0.5" aria-hidden="true" />
              <span className="break-words">{chatError}</span>
            </div>
            <button
              type="button"
              onClick={() => setChatError(null)}
              aria-label="Dismiss AI error"
              className="text-destructive/80 hover:text-destructive flex-shrink-0"
            >
              <X className="w-3 h-3" aria-hidden="true" />
            </button>
          </div>
        )}
        <div className="flex gap-1.5">
          <Input
            value={input}
            onChange={(e) => setInput(e.target.value)}
            onKeyDown={handleKeyDown}
            placeholder={hasCredentials ? 'Ask AI to edit, grade, split, or write chapters...' : 'Connect an AI provider first...'}
            aria-label="Ask AI to edit your video"
            disabled={!hasCredentials || isStreaming}
            className="h-8 text-xs"
          />
          <IconButton
            className="h-8 w-8 flex-shrink-0"
            onClick={() => handleSend()}
            disabled={!input.trim() || isStreaming || !hasCredentials}
            aria-label="Send message"
          >
            {isStreaming ? <Loader2 className="w-3.5 h-3.5 animate-spin" aria-hidden="true" /> : <Send className="w-3.5 h-3.5" aria-hidden="true" />}
          </IconButton>
        </div>
      </div>
    </div>
    </Collapsible>
  );
}
