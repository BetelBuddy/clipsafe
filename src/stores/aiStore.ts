import { create } from 'zustand';

export type AiProvider = 'openai' | 'gemini' | 'anthropic';

export interface AiProviderMeta {
  id: AiProvider;
  shortName: string;
  apiName: string;
  transcriptionApiName?: string;
  supportsTranscription: boolean;
}

export const AI_PROVIDER_META: Record<AiProvider, AiProviderMeta> = {
  openai: {
    id: 'openai',
    shortName: 'OpenAI',
    apiName: 'OpenAI API',
    transcriptionApiName: 'OpenAI Whisper API',
    supportsTranscription: true,
  },
  gemini: {
    id: 'gemini',
    shortName: 'Gemini',
    apiName: 'Google Gemini API',
    transcriptionApiName: 'Google Gemini API',
    supportsTranscription: true,
  },
  anthropic: {
    id: 'anthropic',
    shortName: 'Anthropic',
    apiName: 'Anthropic API',
    supportsTranscription: false,
  },
};

export interface AiModel {
  id: string;
  name: string;
  provider: AiProvider;
  contextWindow: number;
}

export const AI_MODELS: AiModel[] = [
  { id: 'gpt-4o', name: 'GPT-4o', provider: 'openai', contextWindow: 128000 },
  { id: 'gpt-4o-mini', name: 'GPT-4o Mini', provider: 'openai', contextWindow: 128000 },
  { id: 'o3-mini', name: 'o3-mini', provider: 'openai', contextWindow: 128000 },
  { id: 'gemini-3-flash-preview', name: 'Gemini 3 Flash', provider: 'gemini', contextWindow: 1048576 },
  { id: 'gemini-2.5-flash', name: 'Gemini 2.5 Flash', provider: 'gemini', contextWindow: 1048576 },
  { id: 'gemini-2.5-pro', name: 'Gemini 2.5 Pro', provider: 'gemini', contextWindow: 1048576 },
  { id: 'gemini-2.0-flash', name: 'Gemini 2.0 Flash', provider: 'gemini', contextWindow: 1048576 },
  { id: 'claude-sonnet-4-20250514', name: 'Claude Sonnet 4', provider: 'anthropic', contextWindow: 200000 },
  { id: 'claude-opus-4-20250514', name: 'Claude Opus 4', provider: 'anthropic', contextWindow: 200000 },
];

export interface AiToolCallInfo {
  id: string;
  name: string;
  args: Record<string, unknown>;
  status: 'calling' | 'done' | 'error';
  result?: string;
  durationMs?: number;
}

export interface AiMessage {
  id: string;
  role: 'user' | 'assistant' | 'system';
  content: string;
  toolCalls?: AiToolCallInfo[];
  timestamp: number;
}

interface AiState {
  keys: Record<AiProvider, string>;
  persistKeys: boolean;
  selectedModel: string;
  messages: AiMessage[];
  isStreaming: boolean;
  streamingContent: string;
  activeToolCalls: AiToolCallInfo[];
  isPanelOpen: boolean;
  chatConsent: Record<AiProvider, boolean>;
  transcriptionConsent: Record<AiProvider, boolean>;
  shareTimelineContext: boolean;
  shareCaptionsContext: boolean;

  setKey: (provider: AiProvider, key: string) => void;
  getKey: (provider: AiProvider) => string;
  setPersistKeys: (persist: boolean) => void;
  clearAllKeys: () => void;
  setChatConsent: (provider: AiProvider, consented: boolean) => void;
  setTranscriptionConsent: (provider: AiProvider, consented: boolean) => void;
  revokeAllConsents: () => void;
  setShareTimelineContext: (v: boolean) => void;
  setShareCaptionsContext: (v: boolean) => void;
  setSelectedModel: (id: string) => void;
  addMessage: (msg: AiMessage) => void;
  updateLastAssistant: (content: string) => void;
  setStreaming: (v: boolean) => void;
  setStreamingContent: (c: string) => void;
  addToolCall: (tc: AiToolCallInfo) => void;
  updateToolCall: (id: string, updates: Partial<AiToolCallInfo>) => void;
  clearActiveToolCalls: () => void;
  clearMessages: () => void;
  togglePanel: () => void;
  setPanelOpen: (v: boolean) => void;
  loadKeysFromStorage: () => void;
}

const LOCAL_STORAGE_KEY = 'clipsafe_ai_keys';
const PERSIST_FLAG_KEY = 'clipsafe_ai_persist_keys';
const SESSION_STORAGE_KEY = 'clipsafe_ai_keys_session';

const EMPTY_KEYS: Record<AiProvider, string> = { openai: '', gemini: '', anthropic: '' };
const EMPTY_CONSENT: Record<AiProvider, boolean> = { openai: false, gemini: false, anthropic: false };

function loadPersistFlag(): boolean {
  try {
    return localStorage.getItem(PERSIST_FLAG_KEY) === 'true';
  } catch {
    return false;
  }
}

function loadKeys(persist: boolean): Record<AiProvider, string> {
  try {
    const raw = persist
      ? localStorage.getItem(LOCAL_STORAGE_KEY)
      : sessionStorage.getItem(SESSION_STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as Partial<Record<AiProvider, string>>;
      return {
        openai: parsed.openai || '',
        gemini: parsed.gemini || '',
        anthropic: parsed.anthropic || '',
      };
    }
  } catch {
    /* Storage might be blocked or unavailable */
  }
  return { ...EMPTY_KEYS };
}

function saveKeys(keys: Record<AiProvider, string>, persist: boolean) {
  try {
    sessionStorage.setItem(SESSION_STORAGE_KEY, JSON.stringify(keys));
  } catch {
    /* sessionStorage might be blocked */
  }

  try {
    if (persist) {
      localStorage.setItem(PERSIST_FLAG_KEY, 'true');
      localStorage.setItem(LOCAL_STORAGE_KEY, JSON.stringify(keys));
    } else {
      localStorage.removeItem(PERSIST_FLAG_KEY);
      localStorage.removeItem(LOCAL_STORAGE_KEY);
    }
  } catch {
    /* localStorage might be blocked */
  }
}

export function getActiveCloudProviders(
  chatConsent: Record<AiProvider, boolean>,
  transcriptionConsent: Record<AiProvider, boolean>,
): AiProvider[] {
  return (['openai', 'gemini', 'anthropic'] as AiProvider[]).filter(
    (p) => chatConsent[p] || transcriptionConsent[p],
  );
}

const initialPersistKeys = loadPersistFlag();

export const useAiStore = create<AiState>((set, get) => ({
  keys: loadKeys(initialPersistKeys),
  persistKeys: initialPersistKeys,
  selectedModel: 'gemini-3-flash-preview',
  messages: [],
  isStreaming: false,
  streamingContent: '',
  activeToolCalls: [],
  isPanelOpen: false,
  chatConsent: { ...EMPTY_CONSENT },
  transcriptionConsent: { ...EMPTY_CONSENT },
  shareTimelineContext: true,
  shareCaptionsContext: false,

  setKey: (provider, key) => {
    const keys = { ...get().keys, [provider]: key };
    saveKeys(keys, get().persistKeys);
    set({ keys });
  },
  getKey: (provider) => get().keys[provider],
  setPersistKeys: (persist) => {
    saveKeys(get().keys, persist);
    set({ persistKeys: persist });
  },
  clearAllKeys: () => {
    try {
      sessionStorage.removeItem(SESSION_STORAGE_KEY);
    } catch {
      /* ignore */
    }
    try {
      localStorage.removeItem(LOCAL_STORAGE_KEY);
      localStorage.removeItem(PERSIST_FLAG_KEY);
    } catch {
      /* ignore */
    }
    set({
      keys: { ...EMPTY_KEYS },
      persistKeys: false,
      chatConsent: { ...EMPTY_CONSENT },
      transcriptionConsent: { ...EMPTY_CONSENT },
    });
  },
  setChatConsent: (provider, consented) =>
    set((s) => ({ chatConsent: { ...s.chatConsent, [provider]: consented } })),
  setTranscriptionConsent: (provider, consented) =>
    set((s) => ({ transcriptionConsent: { ...s.transcriptionConsent, [provider]: consented } })),
  revokeAllConsents: () =>
    set({
      chatConsent: { ...EMPTY_CONSENT },
      transcriptionConsent: { ...EMPTY_CONSENT },
    }),
  setShareTimelineContext: (v) => set({ shareTimelineContext: v }),
  setShareCaptionsContext: (v) => set({ shareCaptionsContext: v }),
  setSelectedModel: (id) => set({ selectedModel: id }),
  addMessage: (msg) => set((s) => ({ messages: [...s.messages, msg] })),
  updateLastAssistant: (content) => set((s) => {
    const msgs = [...s.messages];
    const lastIdx = msgs.length - 1;
    if (lastIdx >= 0 && msgs[lastIdx].role === 'assistant') {
      msgs[lastIdx] = { ...msgs[lastIdx], content };
    } else {
      msgs.push({ id: crypto.randomUUID(), role: 'assistant', content, timestamp: Date.now() });
    }
    return { messages: msgs };
  }),
  setStreaming: (v) => set({ isStreaming: v }),
  setStreamingContent: (c) => set({ streamingContent: c }),
  addToolCall: (tc) => set((s) => ({ activeToolCalls: [...s.activeToolCalls, tc] })),
  updateToolCall: (id, updates) => set((s) => ({
    activeToolCalls: s.activeToolCalls.map((tc) => (tc.id === id ? { ...tc, ...updates } : tc)),
  })),
  clearActiveToolCalls: () => set({ activeToolCalls: [] }),
  clearMessages: () => set({ messages: [], activeToolCalls: [] }),
  togglePanel: () => set((s) => ({ isPanelOpen: !s.isPanelOpen })),
  setPanelOpen: (v) => set({ isPanelOpen: v }),
  loadKeysFromStorage: () => {
    const persist = loadPersistFlag();
    set({ persistKeys: persist, keys: loadKeys(persist) });
  },
}));
