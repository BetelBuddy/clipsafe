import { create } from 'zustand';

export type AiProvider = 'gemini' | 'openai' | 'anthropic' | 'openrouter' | 'custom';
export type CredentialStorageMode = 'local' | 'session';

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

  setKey: (provider: AiProvider, key: string) => void;
  getKey: (provider: AiProvider) => string;
  setStorageMode: (mode: CredentialStorageMode) => void;
  setCustomEndpoint: (cfg: Partial<CustomEndpointConfig>) => void;
  clearAllCredentials: () => void;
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

const KEYS_STORAGE_KEY = 'clipsafe_ai_keys_v2';
const CUSTOM_STORAGE_KEY = 'clipsafe_ai_custom_endpoint';
const MODE_STORAGE_KEY = 'clipsafe_ai_storage_mode';

const EMPTY_KEYS: Record<AiProvider, string> = {
  gemini: '',
  openai: '',
  anthropic: '',
  openrouter: '',
  custom: '',
};

const DEFAULT_CUSTOM_ENDPOINT: CustomEndpointConfig = {
  baseUrl: 'http://localhost:11434/v1/chat/completions',
  modelName: 'llama3.2',
};

function getStorage(mode: CredentialStorageMode): Storage | null {
  try {
    return mode === 'session' ? window.sessionStorage : window.localStorage;
  } catch {
    return null;
  }
}

function loadStorageMode(): CredentialStorageMode {
  try {
    const m = localStorage.getItem(MODE_STORAGE_KEY);
    return m === 'session' ? 'session' : 'local';
  } catch {
    return 'local';
  }
}

function loadKeys(): Record<AiProvider, string> {
  const mode = loadStorageMode();
  try {
    const raw = getStorage(mode)?.getItem(KEYS_STORAGE_KEY)
      || localStorage.getItem('clipsafe_ai_keys');
    if (raw) {
      return { ...EMPTY_KEYS, ...JSON.parse(raw) };
    }
  } catch {
    // storage blocked
  }
  return { ...EMPTY_KEYS };
}

function saveKeys(keys: Record<AiProvider, string>, mode: CredentialStorageMode) {
  try {
    const primary = getStorage(mode);
    const other = getStorage(mode === 'local' ? 'session' : 'local');
    primary?.setItem(KEYS_STORAGE_KEY, JSON.stringify(keys));
    other?.removeItem(KEYS_STORAGE_KEY);
    localStorage.removeItem('clipsafe_ai_keys');
  } catch {
    // ignore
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

export const useAiStore = create<AiState>((set, get) => ({
  keys: loadKeys(),
  storageMode: loadStorageMode(),
  customEndpoint: loadCustomEndpoint(),
  selectedProvider: 'openrouter',
  selectedModel: 'anthropic/claude-sonnet-4',
  autoApplyTools: false,
  messages: [],
  isStreaming: false,
  streamingContent: '',
  activeToolCalls: [],
  isPanelOpen: false,

  setKey: (provider, key) => {
    const trimmed = key.trim();
    const keys = { ...get().keys, [provider]: trimmed };
    saveKeys(keys, get().storageMode);
    set({ keys });
  },

  getKey: (provider) => get().keys[provider] || '',

  setStorageMode: (mode) => {
    try {
      localStorage.setItem(MODE_STORAGE_KEY, mode);
    } catch {
      // ignore
    }
    saveKeys(get().keys, mode);
    set({ storageMode: mode });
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

  clearAllCredentials: () => {
    try {
      localStorage.removeItem(KEYS_STORAGE_KEY);
      localStorage.removeItem('clipsafe_ai_keys');
      sessionStorage.removeItem(KEYS_STORAGE_KEY);
    } catch {
      // ignore
    }
    set({ keys: { ...EMPTY_KEYS } });
  },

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
  loadKeysFromStorage: () => set({ keys: loadKeys(), customEndpoint: loadCustomEndpoint() }),
}));
