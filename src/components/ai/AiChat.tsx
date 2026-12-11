import { useState, useRef, useEffect, useCallback } from 'react';
import {
  useAiStore,
  AI_MODELS,
  AI_PROVIDER_META,
  type AiProvider,
  type AiMessage as AiMessageType,
  type AiToolCallInfo,
} from '@/stores/aiStore';
import { streamAiChat } from '@/lib/ai';
import {
  Send, Settings, X, Loader2, Trash2, Wrench, Check, AlertCircle,
  Bot, User, ChevronDown, ChevronRight, Shield, Cloud
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Switch } from '@/components/ui/switch';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { cn } from '@/lib/utils';
import { toast } from 'sonner';
import ReactMarkdown from 'react-markdown';

function AiToolCallBadge({ tc, expandable }: { tc: AiToolCallInfo; expandable?: boolean }) {
  const [expanded, setExpanded] = useState(false);

  return (
    <div className="w-full">
      <button
        onClick={() => expandable && setExpanded(!expanded)}
        className={cn(
          'inline-flex items-center gap-1.5 text-[10px] font-mono px-2 py-0.5 rounded-full border w-full text-left',
          tc.status === 'calling' && 'border-secondary/50 text-secondary bg-secondary/10',
          tc.status === 'done' && 'border-green-500/50 text-green-400 bg-green-500/10',
          tc.status === 'error' && 'border-destructive/50 text-destructive bg-destructive/10',
          expandable && 'cursor-pointer hover:opacity-80',
        )}
      >
        {tc.status === 'calling' && <Loader2 className="w-2.5 h-2.5 animate-spin flex-shrink-0" />}
        {tc.status === 'done' && <Check className="w-2.5 h-2.5 flex-shrink-0" />}
        {tc.status === 'error' && <AlertCircle className="w-2.5 h-2.5 flex-shrink-0" />}
        <Wrench className="w-2.5 h-2.5 flex-shrink-0" />
        <span className="truncate flex-1">{tc.name}</span>
        {tc.durationMs !== undefined && tc.status === 'done' && (
          <span className="opacity-60 flex-shrink-0">({(tc.durationMs / 1000).toFixed(1)}s)</span>
        )}
        {expandable && (
          expanded ? <ChevronDown className="w-2.5 h-2.5 flex-shrink-0" /> : <ChevronRight className="w-2.5 h-2.5 flex-shrink-0" />
        )}
      </button>
      {expanded && (
        <div className="mt-1 ml-2 p-2 rounded bg-background/50 border border-border text-[10px] font-mono space-y-1.5 max-h-40 overflow-auto">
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
        </div>
      )}
    </div>
  );
}

function MessageBubble({ msg }: { msg: AiMessageType }) {
  const isUser = msg.role === 'user';
  return (
    <div className={cn('flex gap-2 px-3', isUser ? 'flex-row-reverse' : 'flex-row')}>
      <div className={cn(
        'w-6 h-6 rounded-full flex items-center justify-center flex-shrink-0 mt-0.5',
        isUser ? 'bg-primary/20' : 'bg-surface-elevated',
      )}>
        {isUser ? <User className="w-3 h-3 text-primary" /> : <Bot className="w-3 h-3 text-muted-foreground" />}
      </div>
      <div className={cn(
        'max-w-[85%] rounded-lg px-3 py-2 text-sm',
        isUser ? 'bg-primary text-primary-foreground' : 'bg-surface-elevated text-foreground',
      )}>
        {isUser ? (
          <p>{msg.content}</p>
        ) : (
          <div className="prose prose-invert prose-sm max-w-none [&>*:first-child]:mt-0 [&>*:last-child]:mb-0">
            <ReactMarkdown>{msg.content}</ReactMarkdown>
          </div>
        )}
        {msg.toolCalls && msg.toolCalls.length > 0 && (
          <div className="flex flex-col gap-1 mt-2">
            {msg.toolCalls.map((tc) => <AiToolCallBadge key={tc.id} tc={tc} expandable />)}
          </div>
        )}
      </div>
    </div>
  );
}

export function AiChat() {
  const {
    messages, keys, persistKeys, selectedModel, setSelectedModel, setKey,
    setPersistKeys, clearAllKeys,
    chatConsent, setChatConsent,
    shareTimelineContext, setShareTimelineContext,
    shareCaptionsContext, setShareCaptionsContext,
    addMessage, updateLastAssistant, isStreaming, setStreaming,
    addToolCall, updateToolCall, clearMessages, clearActiveToolCalls,
    activeToolCalls,
  } = useAiStore();

  const [input, setInput] = useState('');
  const [showSettings, setShowSettings] = useState(false);
  const scrollRef = useRef<HTMLDivElement>(null);
  const abortRef = useRef<AbortController | null>(null);

  const currentModel = AI_MODELS.find((m) => m.id === selectedModel);
  const currentProvider = currentModel?.provider || 'openai';
  const currentProviderMeta = AI_PROVIDER_META[currentProvider];
  const hasKey = !!keys[currentProvider];
  const hasAnyKey = Boolean(keys.openai || keys.gemini || keys.anthropic);
  const isProviderConsented = Boolean(chatConsent[currentProvider]);

  useEffect(() => {
    scrollRef.current?.scrollTo({ top: scrollRef.current.scrollHeight, behavior: 'smooth' });
  }, [messages, activeToolCalls]);

  const handleClearAllKeys = useCallback(() => {
    clearAllKeys();
    toast.success('All API keys cleared and cloud AI consent revoked');
  }, [clearAllKeys]);

  const handleSend = useCallback(async () => {
    if (!input.trim() || isStreaming || !hasKey || !isProviderConsented) return;
    const text = input.trim();
    setInput('');

    clearActiveToolCalls();

    const userMsg: AiMessageType = { id: crypto.randomUUID(), role: 'user', content: text, timestamp: Date.now() };
    addMessage(userMsg);
    setStreaming(true);

    const chatMessages = [...messages, userMsg].map((m) => ({ role: m.role, content: m.content }));
    abortRef.current = new AbortController();

    const timeoutId = setTimeout(() => {
      abortRef.current?.abort();
    }, 60000);

    let assistantContent = '';

    try {
      await streamAiChat(
        chatMessages,
        selectedModel,
        keys[currentProvider],
        {
          onDelta: (delta) => {
            assistantContent += delta;
            updateLastAssistant(assistantContent);
          },
          onToolCall: (tc) => addToolCall(tc),
          onToolCallUpdate: (id, updates) => updateToolCall(id, updates),
          onDone: () => {
            clearTimeout(timeoutId);
            setStreaming(false);
            // Attach tool calls to last assistant message
            const aiState = useAiStore.getState();
            const msgs = [...aiState.messages];
            const lastIdx = msgs.length - 1;
            if (lastIdx >= 0 && msgs[lastIdx].role === 'assistant' && aiState.activeToolCalls.length > 0) {
              msgs[lastIdx] = { ...msgs[lastIdx], toolCalls: [...aiState.activeToolCalls] };
              // Manually update messages
              useAiStore.setState({ messages: msgs });
            }
            const stale = aiState.activeToolCalls.filter(tc => tc.status === 'calling');
            stale.forEach(tc => updateToolCall(tc.id, { status: 'error', result: 'Stream ended unexpectedly' }));
          },
          onError: (err) => {
            clearTimeout(timeoutId);
            updateLastAssistant(assistantContent + `\n\n⚠️ Error: ${err}`);
            setStreaming(false);
            const stale = useAiStore.getState().activeToolCalls.filter(tc => tc.status === 'calling');
            stale.forEach(tc => updateToolCall(tc.id, { status: 'error', result: err }));
          },
        },
        abortRef.current.signal,
        {
          includeTimelineContext: shareTimelineContext,
          includeCaptionsContext: shareCaptionsContext,
        },
      );
    } catch {
      clearTimeout(timeoutId);
      setStreaming(false);
    }
  }, [
    input, isStreaming, hasKey, isProviderConsented, messages, selectedModel, keys,
    currentProvider, shareTimelineContext, shareCaptionsContext,
    addMessage, setStreaming, updateLastAssistant, addToolCall, updateToolCall, clearActiveToolCalls,
  ]);

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); handleSend(); }
  };

  return (
    <div className="h-full flex flex-col bg-card">
      {/* Header */}
      <div className="flex items-center justify-between px-3 py-2 border-b border-border">
        <div className="flex items-center gap-2">
          <img src="/logo.png" className="w-10 h-10 object-contain dark:hidden" alt="ClipSafe AI" />
          <img src="/logo-white.png" className="w-10 h-10 object-contain hidden dark:block" alt="ClipSafe AI" />
          <span className="text-xs font-semibold">AI Assistant</span>
        </div>
        <div className="flex items-center gap-1">
          <Button variant="ghost" size="icon" className="h-6 w-6" onClick={() => clearMessages()} title="Clear conversation">
            <Trash2 className="w-3 h-3" />
          </Button>
          <Button variant="ghost" size="icon" className="h-6 w-6" onClick={() => setShowSettings(!showSettings)} title="AI Settings">
            <Settings className="w-3 h-3" />
          </Button>
        </div>
      </div>

      {/* Settings panel */}
      {showSettings && (
        <div className="border-b border-border p-3 space-y-3 bg-surface">
          <div>
            <label className="text-[10px] text-muted-foreground uppercase mb-1 block">Model</label>
            <Select value={selectedModel} onValueChange={setSelectedModel}>
              <SelectTrigger className="h-7 text-xs"><SelectValue /></SelectTrigger>
              <SelectContent>
                {AI_MODELS.map((m) => (
                  <SelectItem key={m.id} value={m.id} className="text-xs">{m.name} ({m.provider})</SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          {(['openai', 'gemini', 'anthropic'] as AiProvider[]).map((p) => (
            <div key={p}>
              <label className="text-[10px] text-muted-foreground uppercase mb-1 block">{p} API Key</label>
              <Input
                type="password"
                value={keys[p]}
                onChange={(e) => setKey(p, e.target.value)}
                placeholder={`Enter ${p} key...`}
                className="h-7 text-xs"
              />
            </div>
          ))}

          {/* Session-only vs persistent API key toggle */}
          <div className="rounded-lg border border-border bg-background/60 p-2.5 space-y-2">
            <div className="flex items-center justify-between gap-2">
              <div>
                <div className="text-xs font-medium text-foreground">Remember keys</div>
                <div className="text-[10px] text-muted-foreground">
                  {persistKeys
                    ? 'Saved in browser localStorage across sessions'
                    : 'Session only — clears when this tab closes'}
                </div>
              </div>
              <Switch
                checked={persistKeys}
                onCheckedChange={setPersistKeys}
                aria-label="Remember API keys across sessions"
              />
            </div>
          </div>

          <div className="flex items-center gap-2">
            <Button
              type="button"
              variant="outline"
              size="sm"
              className="flex-1 text-xs h-7 text-destructive border-destructive/30 hover:bg-destructive/10"
              onClick={handleClearAllKeys}
              disabled={!hasAnyKey && !persistKeys}
            >
              <Trash2 className="w-3 h-3 mr-1" /> Clear All Keys
            </Button>
            <Button variant="outline" size="sm" className="text-xs h-7" onClick={() => setShowSettings(false)}>
              <X className="w-3 h-3 mr-1" /> Close
            </Button>
          </div>
        </div>
      )}

      {/* Messages */}
      <div className="flex-1 overflow-y-auto py-3 space-y-3" ref={scrollRef}>
        {/* Inline Cloud AI opt-in disclosure when provider is not yet consented */}
        {!isProviderConsented && (
          <div className="px-3">
            <div
              data-testid="cloud-ai-chat-disclosure"
              className="rounded-xl border border-border bg-surface p-3.5 space-y-3"
            >
              <div className="flex items-center gap-2">
                <Cloud className="w-4 h-4 text-amber-400 flex-shrink-0" />
                <h3 className="text-xs font-semibold text-foreground">Cloud AI Disclosure</h3>
              </div>
              <p className="text-[11px] leading-relaxed text-muted-foreground">
                Chat messages are sent directly from your browser to{' '}
                <span className="text-foreground font-medium">{currentProviderMeta.apiName}</span>{' '}
                using your API key. Video files and frames stay local on your device.
              </p>

              <div className="bg-background/60 border border-border rounded-lg p-2 space-y-1.5 text-[11px]">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-muted-foreground">Destination:</span>
                  <span className="text-foreground font-medium">{currentProviderMeta.apiName}</span>
                </div>
                <div className="flex items-center justify-between gap-2">
                  <span className="text-muted-foreground">Key Storage:</span>
                  <span className="text-foreground font-medium">
                    {persistKeys ? 'Persistent (localStorage)' : 'Session only'}
                  </span>
                </div>
              </div>

              {/* Context sharing toggles */}
              <div className="space-y-2 pt-0.5">
                <div className="flex items-center justify-between gap-2 text-[11px]">
                  <span className="text-foreground/90">Attach timeline metadata</span>
                  <Switch
                    checked={shareTimelineContext}
                    onCheckedChange={setShareTimelineContext}
                    aria-label="Attach timeline metadata"
                  />
                </div>
                <div className="flex items-center justify-between gap-2 text-[11px]">
                  <span className="text-foreground/90">Attach transcript preview</span>
                  <Switch
                    checked={shareCaptionsContext}
                    onCheckedChange={setShareCaptionsContext}
                    aria-label="Attach transcript preview"
                  />
                </div>
              </div>

              <div className="flex items-center gap-2 pt-1">
                {!hasKey && (
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    className="text-xs h-7"
                    onClick={() => setShowSettings(true)}
                  >
                    <Settings className="w-3 h-3 mr-1" /> API Key
                  </Button>
                )}
                <Button
                  type="button"
                  size="sm"
                  className="flex-1 text-xs h-7 font-semibold"
                  onClick={() => setChatConsent(currentProvider, true)}
                >
                  Approve Cloud AI ({currentProviderMeta.shortName})
                </Button>
              </div>
            </div>
          </div>
        )}

        {messages.length === 0 && isProviderConsented && (
          <div className="flex flex-col items-center justify-center h-full text-muted-foreground text-xs gap-2 px-4 text-center">
            <img src="/logo.png" className="w-32 h-32 opacity-40 object-contain mb-4 dark:hidden" alt="ClipSafe Logo" />
            <img src="/logo-white.png" className="w-32 h-32 opacity-40 object-contain mb-4 hidden dark:block" alt="ClipSafe Logo" />
            <span className="font-medium">ClipSafe AI</span>
            <span>Ask me to edit your video. I can trim, compress, add effects, style captions, and more.</span>
            {!hasKey && (
              <Button variant="outline" size="sm" className="text-xs mt-2" onClick={() => setShowSettings(true)}>
                <Settings className="w-3 h-3 mr-1" /> Add API Key to start
              </Button>
            )}
          </div>
        )}
        {messages.map((msg) => <MessageBubble key={msg.id} msg={msg} />)}

        {/* Live tool calls (in progress) */}
        {activeToolCalls.length > 0 && (
          <div className="px-3 space-y-1">
            <div className="text-[10px] text-muted-foreground font-medium flex items-center gap-1 mb-1">
              <Loader2 className="w-3 h-3 animate-spin" /> Tools running...
            </div>
            {activeToolCalls.map((tc) => (
              <AiToolCallBadge key={tc.id} tc={tc} expandable />
            ))}
          </div>
        )}
        {isStreaming && messages[messages.length - 1]?.role !== 'assistant' && activeToolCalls.length === 0 && (
          <div className="px-3 flex items-center gap-2 text-xs text-muted-foreground">
            <Loader2 className="w-3 h-3 animate-spin" /> Thinking...
          </div>
        )}
      </div>

      {/* Compact context sharing & consent status bar */}
      {isProviderConsented && (
        <div className="border-t border-border px-2.5 py-1.5 bg-surface/60 flex items-center justify-between gap-2 text-[10px] text-muted-foreground">
          <div className="flex items-center gap-2.5">
            <label className="inline-flex items-center gap-1 cursor-pointer select-none">
              <input
                type="checkbox"
                checked={shareTimelineContext}
                onChange={(e) => setShareTimelineContext(e.target.checked)}
                className="rounded border-border h-3 w-3 accent-primary"
              />
              <span>Timeline</span>
            </label>
            <label className="inline-flex items-center gap-1 cursor-pointer select-none">
              <input
                type="checkbox"
                checked={shareCaptionsContext}
                onChange={(e) => setShareCaptionsContext(e.target.checked)}
                className="rounded border-border h-3 w-3 accent-primary"
              />
              <span>Transcript</span>
            </label>
          </div>
          <button
            type="button"
            onClick={() => setChatConsent(currentProvider, false)}
            className="inline-flex items-center gap-1 text-[10px] text-muted-foreground hover:text-foreground transition-colors"
            title={`Revoke ${currentProviderMeta.shortName} consent`}
          >
            <Shield className="w-2.5 h-2.5" />
            Revoke
          </button>
        </div>
      )}

      {/* Input */}
      <div className="border-t border-border p-2">
        <div className="flex gap-2">
          <Input
            value={input}
            onChange={(e) => setInput(e.target.value)}
            onKeyDown={handleKeyDown}
            placeholder={
              !isProviderConsented
                ? `Approve ${currentProviderMeta.shortName} disclosure above...`
                : hasKey
                  ? 'Ask AI to edit your video...'
                  : 'Add an API key first...'
            }
            disabled={!hasKey || !isProviderConsented || isStreaming}
            className="h-8 text-xs"
          />
          <Button
            size="icon"
            className="h-8 w-8"
            onClick={handleSend}
            disabled={!input.trim() || isStreaming || !hasKey || !isProviderConsented}
          >
            {isStreaming ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Send className="w-3.5 h-3.5" />}
          </Button>
        </div>
      </div>
    </div>
  );
}
