import { describe, it, expect, beforeEach, vi } from 'vitest';
import { render, screen, fireEvent, waitFor, act } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { TooltipProvider } from '@/components/ui/tooltip';
import { useAiStore } from '@/stores/aiStore';
import { useEditorStore } from '@/stores/editorStore';
import { useCaptionsStore } from '@/stores/captionsStore';
import { streamAiChat, buildAiSystemPrompt } from '@/lib/ai';
import { transcribeMedia } from '@/lib/transcribe';
import { generateByokAiInsights } from '@/lib/videoLink/mediaProcessor';
import { CaptionsPanel } from '@/components/editor/CaptionsPanel';
import { AiChat } from '@/components/ai/AiChat';
import { ToolBar } from '@/components/editor/ToolBar';
import PrivacyPage from '@/pages/PrivacyPage';
import LandingPage from '@/pages/LandingPage';
import VideoLinkTranscriptPage from '@/pages/VideoLinkTranscriptPage';

function resetStores() {
  localStorage.clear();
  sessionStorage.clear();
  useAiStore.getState().clearAllKeys();
  useAiStore.setState({
    selectedModel: 'gemini-3-flash-preview',
    messages: [],
    isStreaming: false,
    streamingContent: '',
    activeToolCalls: [],
    isPanelOpen: false,
    shareTimelineContext: true,
    shareCaptionsContext: false,
  });
  useCaptionsStore.getState().clear();
  useEditorStore.setState({
    clips: {},
    mediaFiles: [],
    selection: [],
    tracks: [],
    playhead: 0,
  });
}

describe('API key persistence & session-only default', () => {
  beforeEach(() => {
    resetStores();
  });

  it('stores API keys in sessionStorage only by default and does not write to localStorage', () => {
    useAiStore.getState().setKey('gemini', 'test-gemini-key');

    expect(useAiStore.getState().persistKeys).toBe(false);
    expect(useAiStore.getState().getKey('gemini')).toBe('test-gemini-key');
    expect(sessionStorage.getItem('clipsafe_ai_keys_session')).toContain('test-gemini-key');
    expect(localStorage.getItem('clipsafe_ai_keys')).toBeNull();
    expect(localStorage.getItem('clipsafe_ai_persist_keys')).toBeNull();

    // Simulating tab close (clearing sessionStorage) clears the key on reload
    sessionStorage.clear();
    useAiStore.getState().loadKeysFromStorage();
    expect(useAiStore.getState().getKey('gemini')).toBe('');
  });

  it('persists keys to localStorage only when setPersistKeys(true) is opted in, and clears all with clearAllKeys', () => {
    useAiStore.getState().setKey('openai', 'sk-test-123');
    useAiStore.getState().setPersistKeys(true);

    expect(localStorage.getItem('clipsafe_ai_persist_keys')).toBe('true');
    expect(localStorage.getItem('clipsafe_ai_keys')).toContain('sk-test-123');

    // Disabling persistence removes localStorage entry while keeping session key
    useAiStore.getState().setPersistKeys(false);
    expect(localStorage.getItem('clipsafe_ai_keys')).toBeNull();
    expect(sessionStorage.getItem('clipsafe_ai_keys_session')).toContain('sk-test-123');

    // clearAllKeys wipes everything and revokes consents
    useAiStore.getState().setChatConsent('openai', true);
    useAiStore.getState().clearAllKeys();
    expect(useAiStore.getState().getKey('openai')).toBe('');
    expect(sessionStorage.getItem('clipsafe_ai_keys_session')).toBeNull();
    expect(localStorage.getItem('clipsafe_ai_keys')).toBeNull();
    expect(useAiStore.getState().chatConsent.openai).toBe(false);
  });
});

describe('Cloud transcription consent gate & failover blocking', () => {
  beforeEach(() => {
    resetStores();
    vi.restoreAllMocks();
  });

  it('blocks transcribeMedia before any fetch when consent is not granted', async () => {
    const fetchSpy = vi.spyOn(globalThis, 'fetch');
    useAiStore.getState().setKey('gemini', 'test-gemini-key');

    await expect(transcribeMedia('blob:test', 'clip.mp4')).rejects.toThrow(/consent/i);
    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it('shows inline Cloud Transcription Consent card on click and sends zero network requests on Cancel', async () => {
    const fetchSpy = vi.spyOn(globalThis, 'fetch');
    useAiStore.getState().setKey('gemini', 'test-gemini-key');
    useEditorStore.setState({
      mediaFiles: [
        {
          id: 'media-1',
          name: 'interview.mp4',
          type: 'video',
          url: 'blob:interview',
          duration: 10,
          width: 1920,
          height: 1080,
          size: 1024,
          addedAt: 0,
          file: new File([''], 'interview.mp4', { type: 'video/mp4' }),
        },
      ],
      clips: {
        'clip-1': {
          id: 'clip-1',
          trackId: 'track-1',
          sourceFileId: 'media-1',
          sourceFileName: 'interview.mp4',
          label: 'interview.mp4',
          startOnTimeline: 0,
          duration: 10,
          trimStart: 0,
          trimEnd: 10,
          speed: 1,
          volume: 1,
          opacity: 1,
          filters: [],
          color: '#ff4757',
          type: 'video',
        },
      },
      selection: ['clip-1'],
    });

    render(<CaptionsPanel />);

    // CaptionsPanel defaults to on-device Whisper; switch to Cloud API (BYOK) to test cloud consent
    fireEvent.click(screen.getByRole('radio', { name: /cloud api \(byok\)/i }));

    const transcribeBtn = screen.getByRole('button', { name: /transcribe video/i });
    fireEvent.click(transcribeBtn);

    expect(screen.getByTestId('cloud-transcription-consent-card')).toBeInTheDocument();
    expect(screen.getByText(/Google Gemini API/i)).toBeInTheDocument();
    expect(screen.getByText(/16 kHz mono WAV audio/i)).toBeInTheDocument();
    expect(screen.getByText(/Session only \(clears on close\)/i)).toBeInTheDocument();
    expect(screen.getByText(/Disabled \(single provider only\)/i)).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: /cancel/i }));
    expect(screen.queryByTestId('cloud-transcription-consent-card')).not.toBeInTheDocument();
    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it('blocks silent cross-provider failover from Gemini to OpenAI unless OpenAI is also consented', async () => {
    useAiStore.getState().setKey('gemini', 'gem-key');
    useAiStore.getState().setKey('openai', 'openai-key');
    useAiStore.getState().setSelectedModel('gemini-3-flash-preview');
    useAiStore.getState().setTranscriptionConsent('gemini', true);
    // OpenAI is NOT consented

    // Mock AudioContext for extractAudioBase64
    class MockAudioContext {
      async decodeAudioData() {
        return {
          sampleRate: 16000,
          getChannelData: () => new Float32Array([0, 0.1, -0.1, 0]),
        };
      }
      async close() {}
    }
    vi.stubGlobal('AudioContext', MockAudioContext);

    const calledUrls: string[] = [];
    vi.spyOn(globalThis, 'fetch').mockImplementation(async (input) => {
      const url = typeof input === 'string' ? input : input.toString();
      calledUrls.push(url);
      if (url === 'blob:test') {
        return new Response(new ArrayBuffer(16), { status: 200 });
      }
      // Return transient 503 from Gemini
      return new Response('Service Unavailable', { status: 503 });
    });

    await expect(transcribeMedia('blob:test', 'clip.mp4')).rejects.toThrow(/503/);
    const calledHosts = calledUrls.map((u) => new URL(u).hostname);
    expect(calledHosts).toContain('generativelanguage.googleapis.com');
    expect(calledHosts).not.toContain('api.openai.com');
  });
});

describe('AI chat opt-in disclosure & context sharing toggles', () => {
  beforeEach(() => {
    resetStores();
    vi.restoreAllMocks();
  });

  it('omits buildCaptionsContext when transcript sharing is disabled', () => {
    useCaptionsStore.setState({
      sourceClipId: 'clip-1',
      segments: [
        {
          id: 'seg-1',
          speaker: 'Speaker 1',
          start: 0,
          end: 2,
          words: [
            {
              id: 'w-1',
              text: 'confidential-transcript-secret',
              start: 0,
              end: 1,
              confidence: 0.99,
              type: 'word',
              deleted: false,
            },
          ],
        },
      ],
    });

    const promptWithoutCaptions = buildAiSystemPrompt({
      includeTimelineContext: true,
      includeCaptionsContext: false,
    });
    expect(promptWithoutCaptions).not.toContain('confidential-transcript-secret');
    expect(promptWithoutCaptions).not.toContain('Captions/Transcript State');

    const promptWithCaptions = buildAiSystemPrompt({
      includeTimelineContext: false,
      includeCaptionsContext: true,
    });
    expect(promptWithCaptions).toContain('confidential-transcript-secret');
    expect(promptWithCaptions).not.toContain('Current Timeline State');
  });

  it('blocks streamAiChat before fetch if provider is not consented and sends no captions context when disabled', async () => {
    const fetchSpy = vi.spyOn(globalThis, 'fetch');
    const onError = vi.fn();

    await streamAiChat(
      [{ role: 'user', content: 'Hello' }],
      'gpt-4o',
      'sk-test',
      {
        onDelta: vi.fn(),
        onToolCall: vi.fn(),
        onToolCallUpdate: vi.fn(),
        onDone: vi.fn(),
        onError,
      },
    );

    expect(onError).toHaveBeenCalledWith(expect.stringMatching(/consent/i));
    expect(fetchSpy).not.toHaveBeenCalled();

    // Now consent to OpenAI, keep transcript sharing disabled, and verify outbound payload
    useAiStore.getState().setChatConsent('openai', true);
    useCaptionsStore.setState({
      sourceClipId: 'clip-1',
      segments: [
        {
          id: 'seg-1',
          speaker: 'Speaker 1',
          start: 0,
          end: 1,
          words: [
            { id: 'w-1', text: 'private-spoken-phrase', start: 0, end: 1, confidence: 1, type: 'word', deleted: false },
          ],
        },
      ],
    });

    let capturedBody = '';
    fetchSpy.mockImplementationOnce(async (_url, init) => {
      capturedBody = String(init?.body || '');
      return new Response('data: [DONE]\n\n', { status: 200 });
    });

    await streamAiChat(
      [{ role: 'user', content: 'Trim clip' }],
      'gpt-4o',
      'sk-test',
      {
        onDelta: vi.fn(),
        onToolCall: vi.fn(),
        onToolCallUpdate: vi.fn(),
        onDone: vi.fn(),
        onError: vi.fn(),
      },
      undefined,
      { includeTimelineContext: true, includeCaptionsContext: false },
    );

    expect(capturedBody).not.toContain('private-spoken-phrase');
  });

  it('renders Cloud AI Disclosure in AiChat before approval and supports Clear All Keys in settings', async () => {
    useAiStore.getState().setKey('gemini', 'gem-session-key');

    render(<AiChat />);

    expect(screen.getByTestId('cloud-ai-chat-disclosure')).toBeInTheDocument();
    expect(screen.getAllByText(/Google Gemini API/i).length).toBeGreaterThan(0);

    // Approve Cloud AI
    fireEvent.click(screen.getByRole('button', { name: /approve cloud ai \(gemini\)/i }));
    expect(screen.queryByTestId('cloud-ai-chat-disclosure')).not.toBeInTheDocument();
    expect(useAiStore.getState().chatConsent.gemini).toBe(true);

    // Open settings and click Clear All Keys
    fireEvent.click(screen.getByTitle('AI Settings'));
    fireEvent.click(screen.getByRole('button', { name: /clear all keys/i }));

    await waitFor(() => {
      expect(useAiStore.getState().getKey('gemini')).toBe('');
      expect(useAiStore.getState().chatConsent.gemini).toBe(false);
    });
  });
});

describe('ToolBar privacy mode indicator & Privacy/Landing pages', () => {
  beforeEach(() => {
    resetStores();
  });

  it('displays Local Only by default and switches to Cloud AI Active when consent is active', () => {
    render(
      <MemoryRouter>
        <TooltipProvider>
          <ToolBar />
        </TooltipProvider>
      </MemoryRouter>,
    );

    expect(screen.getByTestId('privacy-mode-indicator')).toHaveTextContent('Local Only');

    act(() => {
      useAiStore.getState().setChatConsent('gemini', true);
    });
    expect(screen.getByTestId('privacy-mode-indicator')).toHaveTextContent('Cloud AI Active');

    act(() => {
      useAiStore.getState().revokeAllConsents();
    });
    expect(screen.getByTestId('privacy-mode-indicator')).toHaveTextContent('Local Only');
  });

  it('renders two-path architecture diagram on PrivacyPage and honest copy on LandingPage', () => {
    const { unmount } = render(
      <MemoryRouter>
        <PrivacyPage />
      </MemoryRouter>,
    );

    expect(screen.getByTestId('architecture-path-local')).toBeInTheDocument();
    expect(screen.getByTestId('architecture-path-cloud-ai')).toBeInTheDocument();
    expect(screen.getByText(/Path 1: Local Processing/i)).toBeInTheDocument();
    expect(screen.getByText(/Path 2: Optional Cloud AI/i)).toBeInTheDocument();
    unmount();

    render(
      <MemoryRouter>
        <LandingPage />
      </MemoryRouter>,
    );
    expect(screen.getByText(/Local-first editing\. Optional cloud AI\./i)).toBeInTheDocument();
  });
});

describe('Video Link BYOK AI summary consent & zero-click fetch guard', () => {
  const sampleSegments = [
    { id: 's1', start: 0, end: 5, text: 'Welcome to ClipSafe local-first video editing.' },
  ];

  beforeEach(() => {
    resetStores();
    vi.restoreAllMocks();
  });

  it('blocks generateByokAiInsights with zero fetch calls when chatConsent is false or after revokeAllConsents', async () => {
    const fetchSpy = vi.spyOn(globalThis, 'fetch');
    useAiStore.getState().setSelectedModel('gemini-3-flash-preview');
    useAiStore.getState().setKey('gemini', 'test-gemini-key');

    await expect(generateByokAiInsights(sampleSegments, 'Demo Video')).rejects.toThrow(
      /Google Gemini API/i,
    );
    expect(fetchSpy).not.toHaveBeenCalled();

    // Grant then revoke all consents
    useAiStore.getState().setChatConsent('gemini', true);
    useAiStore.getState().revokeAllConsents();

    await expect(generateByokAiInsights(sampleSegments, 'Demo Video')).rejects.toThrow(
      /Google Gemini API/i,
    );
    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it('does not silently fail over to another consented provider when the selected provider lacks consent', async () => {
    const fetchSpy = vi.spyOn(globalThis, 'fetch');
    useAiStore.getState().setSelectedModel('gemini-3-flash-preview');
    useAiStore.getState().setKey('gemini', 'gem-key');
    useAiStore.getState().setKey('openai', 'openai-key');
    // Only OpenAI is consented; selected provider (Gemini) is NOT consented
    useAiStore.getState().setChatConsent('openai', true);

    await expect(generateByokAiInsights(sampleSegments, 'Demo Video')).rejects.toThrow(
      /Google Gemini API/i,
    );
    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it('pre-fills ?url= without zero-click auto-fetching on mount and gates BYOK summary behind inline consent disclosure', async () => {
    const fetchSpy = vi.spyOn(globalThis, 'fetch').mockResolvedValue(
      new Response(
        JSON.stringify({ choices: [{ message: { content: '## Summary\n- Bullet 1' } }] }),
        { status: 200, headers: { 'Content-Type': 'application/json' } },
      ),
    );
    useAiStore.getState().setSelectedModel('gpt-4o');
    useAiStore.getState().setKey('openai', 'sk-test-key');

    render(
      <MemoryRouter initialEntries={['/tools/video-link-transcript?url=https%3A%2F%2Fcdn.example.com%2Fclip.mp4']}>
        <VideoLinkTranscriptPage />
      </MemoryRouter>,
    );

    // ?url= only pre-fills input and performs zero automatic network fetches on mount
    const urlInput = screen.getByLabelText(/YouTube or direct video URL/i) as HTMLInputElement;
    expect(urlInput.value).toBe('https://cdn.example.com/clip.mp4');
    expect(fetchSpy).not.toHaveBeenCalled();

    // Paste a transcript so the Generate Summary & Hooks button is enabled
    fireEvent.mouseDown(screen.getByRole('tab', { name: /Paste \/ SRT/i }));
    fireEvent.click(screen.getByRole('tab', { name: /Paste \/ SRT/i }));
    const textarea = await screen.findByLabelText(/Paste transcript, SRT, or VTT/i);
    fireEvent.change(textarea, { target: { value: '00:00 Hello world from ClipSafe' } });
    fireEvent.click(screen.getByRole('button', { name: /Parse into Interactive Transcript/i }));

    // Open AI Summary & Hooks tab and click Generate
    fireEvent.mouseDown(screen.getByRole('tab', { name: /AI Summary & Hooks/i }));
    fireEvent.click(screen.getByRole('tab', { name: /AI Summary & Hooks/i }));
    fireEvent.click(await screen.findByRole('button', { name: /Generate Summary & Hooks/i }));

    // Inline consent disclosure card must appear with zero fetch calls
    const card = await screen.findByTestId('video-link-ai-consent-card');
    expect(card).toHaveTextContent(/OpenAI API/i);
    expect(card).toHaveTextContent(/18,000 characters/i);
    expect(fetchSpy).not.toHaveBeenCalled();

    // Cancelling keeps consent false and sends zero fetches
    fireEvent.click(screen.getByRole('button', { name: /^Cancel$/i }));
    expect(screen.queryByTestId('video-link-ai-consent-card')).not.toBeInTheDocument();
    expect(useAiStore.getState().chatConsent.openai).toBe(false);
    expect(fetchSpy).not.toHaveBeenCalled();

    // Re-open and explicitly approve
    fireEvent.click(screen.getByRole('button', { name: /Generate Summary & Hooks/i }));
    fireEvent.click(await screen.findByRole('button', { name: /Approve & Send to OpenAI/i }));

    await waitFor(() => {
      expect(useAiStore.getState().chatConsent.openai).toBe(true);
      expect(fetchSpy).toHaveBeenCalledTimes(1);
    });
  }, 15_000);
});
