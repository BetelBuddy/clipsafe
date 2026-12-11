import { create } from 'zustand';

export type AiProvider = 'gemini' | 'openai' | 'anthropic' | 'openrouter' | 'custom';
export type CredentialStorageMode = 'local' | 'session';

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
  openrouter: {
    id: 'openrouter',
    shortName: 'OpenRouter',
    apiName: 'OpenRouter API',
    supportsTranscription: false,
  },
  custom: {
    id: 'custom',
    shortName: 'Local / Custom',
    apiName: 'Local / Custom Endpoint',
    supportsTranscription: false,
  },
};

export interface AiModel {
  id: string;
  name: string;
  provider: AiProvider;
  contextWindow: number;
  badge?: string;
}

export interface CustomEndpointConfig {
  baseUrl: string;
  modelName: string;
}

export const AI_MODELS: AiModel[] = [
  // Google Gemini
  { id: 'gemini-3-flash-preview', name: 'Gemini 3 Flash', provider: 'gemini', contextWindow: 1048576, badge: 'Fast' },
  { id: 'gemini-2.5-flash', name: 'Gemini 2.5 Flash', provider: 'gemini', contextWindow: 1048576, badge: 'Fast' },
  { id: 'gemini-2.5-pro', name: 'Gemini 2.5 Pro', provider: 'gemini', contextWindow: 1048576, badge: 'Pro' },
  { id: 'gemini-2.0-flash', name: 'Gemini 2.0 Flash', provider: 'gemini', contextWindow: 1048576 },
  // OpenAI / Codex
  { id: 'gpt-4.1', name: 'GPT-4.1', provider: 'openai', contextWindow: 1047576, badge: 'Latest' },
  { id: 'gpt-4o', name: 'GPT-4o', provider: 'openai', contextWindow: 128000 },
  { id: 'gpt-4o-mini', name: 'GPT-4o Mini', provider: 'openai', contextWindow: 128000 },
  { id: 'o3-mini', name: 'o3-mini', provider: 'openai', contextWindow: 200000, badge: 'Reasoning' },
  { id: 'codex-mini-latest', name: 'Codex Mini', provider: 'openai', contextWindow: 200000, badge: 'Codex' },
  // Anthropic Claude
  { id: 'claude-sonnet-4-20250514', name: 'Claude Sonnet 4', provider: 'anthropic', contextWindow: 200000, badge: 'Recommended' },
  { id: 'claude-3-5-haiku-20241022', name: 'Claude 3.5 Haiku', provider: 'anthropic', contextWindow: 200000, badge: 'Fast' },
  { id: 'claude-opus-4-20250514', name: 'Claude Opus 4', provider: 'anthropic', contextWindow: 200000, badge: 'Pro' },
  // OpenRouter (1-Click PKCE)
  { id: 'anthropic/claude-sonnet-4', name: 'Claude Sonnet 4 (OR)', provider: 'openrouter', contextWindow: 200000 },
  { id: 'openai/gpt-4.1', name: 'GPT-4.1 (OR)', provider: 'openrouter', contextWindow: 1047576 },
  { id: 'google/gemini-2.5-flash', name: 'Gemini 2.5 Flash (OR)', provider: 'openrouter', contextWindow: 1048576 },
  { id: 'google/gemini-2.5-pro', name: 'Gemini 2.5 Pro (OR)', provider: 'openrouter', contextWindow: 1048576 },
  { id: 'meta-llama/llama-3.3-70b-instruct', name: 'Llama 3.3 70B (OR)', provider: 'openrouter', contextWindow: 131072 },
  // Local / Custom OpenAI-compatible
  { id: 'custom-local', name: 'Local / Custom Model', provider: 'custom', contextWindow: 128000, badge: 'Offline' },
];

export const PROVIDER_META: Record<AiProvider, { label: string; description: string; keyPlaceholder: string }> = {
  openrouter: {
    label: 'OpenRouter',
    description: '1-Click Safe OAuth PKCE — access Claude, GPT, Gemini & Llama without hunting for keys',
    keyPlaceholder: 'sk-or-v1-... (or Sign in with OpenRouter)',
  },
  gemini: {
    label: 'Google Gemini',
    description: 'BYOK via x-goog-api-key header (never sent in URL)',
    keyPlaceholder: 'AIza...',
  },
  openai: {
    label: 'OpenAI / Codex',
    description: 'GPT-4.1, GPT-4o, o3-mini, Codex via Authorization: Bearer',
    keyPlaceholder: 'sk-...',
  },
  anthropic: {
    label: 'Anthropic Claude',
    description: 'Claude Sonnet/Haiku/Opus via official browser-access header',
    keyPlaceholder: 'sk-ant-...',
  },
  custom: {
    label: 'Local / Custom',
    description: 'Ollama, LM Studio, or any OpenAI-compatible localhost endpoint (100% offline)',
    keyPlaceholder: 'Optional API key (leave blank for Ollama)',
  },
};

export interface AiToolCallInfo {
  id: string;
  name: string;
  args: Record<string, unknown>;
  status: 'suggested' | 'calling' | 'done' | 'error';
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
  storageMode: CredentialStorageMode;
  customEndpoint: CustomEndpointConfig;
  selectedProvider: AiProvider;
  selectedModel: string;
  autoApplyTools: boolean;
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
  setStorageMode: (mode: CredentialStorageMode) => void;
  setCustomEndpoint: (cfg: Partial<CustomEndpointConfig>) => void;
  clearAllKeys: () => void;
  clearAllCredentials: () => void;
  setChatConsent: (provider: AiProvider, consented: boolean) => void;
  setTranscriptionConsent: (provider: AiProvider, consented: boolean) => void;
  revokeAllConsents: () => void;
  setShareTimelineContext: (v: boolean) => void;
  setShareCaptionsContext: (v: boolean) => void;
  setSelectedProvider: (provider: AiProvider) => void;
  setSelectedModel: (id: string) => void;
  setAutoApplyTools: (v: boolean) => void;
  addMessage: (msg: AiMessage) => void;
  updateLastAssistant: (content: string) => void;
  updateMessageToolCall: (msgId: string, toolCallId: string, updates: Partial<AiToolCallInfo>) => void;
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
const KEYS_STORAGE_KEY_V2 = 'clipsafe_ai_keys_v2';
const PERSIST_FLAG_KEY = 'clipsafe_ai_persist_keys';
const SESSION_STORAGE_KEY = 'clipsafe_ai_keys_session';
const CUSTOM_STORAGE_KEY = 'clipsafe_ai_custom_endpoint';
const MODE_STORAGE_KEY = 'clipsafe_ai_storage_mode';

const EMPTY_KEYS: Record<AiProvider, string> = {
  gemini: '',
  openai: '',
  anthropic: '',
  openrouter: '',
  custom: '',
};

const EMPTY_CONSENT: Record<AiProvider, boolean> = {
  gemini: false,
  openai: false,
  anthropic: false,
  openrouter: false,
  custom: false,
};

const DEFAULT_CUSTOM_ENDPOINT: CustomEndpointConfig = {
  baseUrl: 'http://localhost:11434/v1/chat/completions',
  modelName: 'llama3.2',
};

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
      ? localStorage.getItem(LOCAL_STORAGE_KEY) || localStorage.getItem(KEYS_STORAGE_KEY_V2)
      : sessionStorage.getItem(SESSION_STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as Partial<Record<AiProvider, string>>;
      return {
        gemini: parsed.gemini || '',
        openai: parsed.openai || '',
        anthropic: parsed.anthropic || '',
        openrouter: parsed.openrouter || '',
        custom: parsed.custom || '',
      };
    }
  } catch {
    // storage blocked
  }
  return { ...EMPTY_KEYS };
}

function saveKeys(keys: Record<AiProvider, string>, persist: boolean) {
  try {
    sessionStorage.setItem(SESSION_STORAGE_KEY, JSON.stringify(keys));
  } catch {
    // sessionStorage might be blocked
  }

  try {
    if (persist) {
      localStorage.setItem(PERSIST_FLAG_KEY, 'true');
      localStorage.setItem(LOCAL_STORAGE_KEY, JSON.stringify(keys));
      localStorage.setItem(MODE_STORAGE_KEY, 'local');
    } else {
      localStorage.removeItem(PERSIST_FLAG_KEY);
      localStorage.removeItem(LOCAL_STORAGE_KEY);
      localStorage.removeItem(KEYS_STORAGE_KEY_V2);
      localStorage.removeItem(MODE_STORAGE_KEY);
    }
  } catch {
    // localStorage might be blocked
  }
}

function loadCustomEndpoint(): CustomEndpointConfig {
  try {
    const raw = localStorage.getItem(CUSTOM_STORAGE_KEY);
    if (raw) return { ...DEFAULT_CUSTOM_ENDPOINT, ...JSON.parse(raw) };
  } catch {
    // ignore
  }
  return { ...DEFAULT_CUSTOM_ENDPOINT };
}

export function getActiveCloudProviders(
  chatConsent: Record<AiProvider, boolean>,
  transcriptionConsent: Record<AiProvider, boolean>,
): AiProvider[] {
  return (['openai', 'gemini', 'anthropic', 'openrouter'] as AiProvider[]).filter(
    (p) => chatConsent[p] || transcriptionConsent[p],
  );
}

const initialPersistKeys = loadPersistFlag();

export const useAiStore = create<AiState>((set, get) => ({
  keys: loadKeys(initialPersistKeys),
  persistKeys: initialPersistKeys,
  storageMode: initialPersistKeys ? 'local' : 'session',
  customEndpoint: loadCustomEndpoint(),
  selectedProvider: 'openrouter',
  selectedModel: 'anthropic/claude-sonnet-4',
  autoApplyTools: false,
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
    const trimmed = key.trim();
    const keys = { ...get().keys, [provider]: trimmed };
    saveKeys(keys, get().persistKeys);
    set({ keys });
  },

  getKey: (provider) => get().keys[provider] || '',

  setPersistKeys: (persist) => {
    saveKeys(get().keys, persist);
    set({ persistKeys: persist, storageMode: persist ? 'local' : 'session' });
  },

  setStorageMode: (mode) => {
    const persist = mode === 'local';
    saveKeys(get().keys, persist);
    set({ persistKeys: persist, storageMode: mode });
  },

  setCustomEndpoint: (cfg) => {
    const next = { ...get().customEndpoint, ...cfg };
    try {
      localStorage.setItem(CUSTOM_STORAGE_KEY, JSON.stringify(next));
    } catch {
      // ignore
    }
    set({ customEndpoint: next });
  },

  clearAllKeys: () => {
    try {
      sessionStorage.removeItem(SESSION_STORAGE_KEY);
      sessionStorage.removeItem(KEYS_STORAGE_KEY_V2);
    } catch {
      // ignore
    }
    try {
      localStorage.removeItem(LOCAL_STORAGE_KEY);
      localStorage.removeItem(KEYS_STORAGE_KEY_V2);
      localStorage.removeItem(PERSIST_FLAG_KEY);
      localStorage.removeItem(MODE_STORAGE_KEY);
    } catch {
      // ignore
    }
    set({
      keys: { ...EMPTY_KEYS },
      persistKeys: false,
      storageMode: 'session',
      chatConsent: { ...EMPTY_CONSENT },
      transcriptionConsent: { ...EMPTY_CONSENT },
    });
  },

  clearAllCredentials: () => {
    get().clearAllKeys();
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

  setSelectedProvider: (provider) => {
    const firstModel = AI_MODELS.find((m) => m.provider === provider);
    set({
      selectedProvider: provider,
      selectedModel: firstModel ? firstModel.id : get().selectedModel,
    });
  },

  setSelectedModel: (id) => {
    const found = AI_MODELS.find((m) => m.id === id);
    set({
      selectedModel: id,
      ...(found ? { selectedProvider: found.provider } : {}),
    });
  },

  setAutoApplyTools: (v) => set({ autoApplyTools: v }),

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

  updateMessageToolCall: (msgId, toolCallId, updates) => set((s) => ({
    messages: s.messages.map((m) => {
      if (m.id !== msgId || !m.toolCalls) return m;
      return {
        ...m,
        toolCalls: m.toolCalls.map((tc) => (tc.id === toolCallId ? { ...tc, ...updates } : tc)),
      };
    }),
  })),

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
    set({
      persistKeys: persist,
      storageMode: persist ? 'local' : 'session',
      keys: loadKeys(persist),
      customEndpoint: loadCustomEndpoint(),
    });
  },
}));
