import { useState, useRef, useEffect, useCallback, useMemo, useId } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { useTheme } from 'next-themes';
import {
  Youtube,
  Link2,
  Cpu,
  Radio,
  FileText,
  Upload,
  Download,
  Scissors,
  Sparkles,
  ShieldCheck,
  Play,
  Square,
  Loader2,
  AlertCircle,
  CheckCircle2,
  Copy,
  ArrowLeft,
  Film,
  Sun,
  Moon,
  Globe,
  Mic,
  BookOpen,
  Quote,
  Send,
  HardDrive,
  RefreshCw,
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import { ToolPageShell } from '@/components/tools/ToolPageShell';
import { Input } from '@/components/ui/input';
import { Badge } from '@/components/ui/badge';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { Progress } from '@/components/ui/progress';
import { Switch } from '@/components/ui/switch';
import { Label } from '@/components/ui/label';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { toast } from 'sonner';
import { InteractiveTranscriptViewer } from '@/components/videoLink/InteractiveTranscriptViewer';
import {
  parseMediaLink,
  buildYouTubeEmbedUrl,
  type ParsedMediaLink,
  type SanitizedOEmbed,
} from '@/lib/videoLink/urlParser';
import {
  parseTranscriptAuto,
  serializeSRT,
  serializeVTT,
  serializeTXT,
  serializeJSON,
  serializeMarkdown,
  generateLocalChapters,
  extractLocalQuoteClips,
  formatDisplayTime,
  type TranscriptSegment,
} from '@/lib/videoLink/transcriptParser';
import {
  DEFAULT_BYO_PRESETS,
  fetchYouTubeOEmbed,
  fetchFromByoInstance,
  fetchAndParseCaptionTrack,
  isPrivateByoInstanceUrl,
  type ByoProviderType,
  type ProviderFetchResult,
  type CaptionTrackOption,
  type PlayableStreamOption,
} from '@/lib/videoLink/youtubeProviders';
import {
  WHISPER_MODELS,
  LocalWhisperClient,
  decodeAudioTo16kMono,
  detectPreferredDevice,
  type WhisperProgressEvent,
} from '@/lib/videoLink/localWhisper';
import {
  isTabCaptureSupported,
  isWebSpeechSupported,
  startTabAudioCapture,
  type TabCaptureSession,
} from '@/lib/videoLink/tabCapture';
import {
  fetchDirectMediaFile,
  trimMediaSegmentInBrowser,
  sendMediaAndTranscriptToEditor,
  generateByokAiInsights,
  resolveByokInsightsTarget,
  type ByokInsightsProvider,
} from '@/lib/videoLink/mediaProcessor';
import { transcribeMedia } from '@/lib/transcribe';
import { formatBytes } from '@/lib/formatBytes';
import { useAiStore, AI_PROVIDER_META } from '@/stores/aiStore';

const WHISPER_LANGUAGE_OPTIONS = [
  { value: 'auto', label: 'Auto-detect language' },
  { value: 'en', label: 'English' },
  { value: 'es', label: 'Spanish' },
  { value: 'fr', label: 'French' },
  { value: 'de', label: 'German' },
  { value: 'it', label: 'Italian' },
  { value: 'pt', label: 'Portuguese' },
  { value: 'ja', label: 'Japanese' },
  { value: 'ko', label: 'Korean' },
  { value: 'zh', label: 'Chinese' },
  { value: 'hi', label: 'Hindi' },
  { value: 'ar', label: 'Arabic' },
  { value: 'ru', label: 'Russian' },
] as const;

function downloadTextFile(content: string, filename: string, mimeType: string) {
  const blob = new Blob([content], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 10000);
}

export default function VideoLinkTranscriptPage() {
  const baseId = useId();
  const urlErrorId = `${baseId}-url-error`;
  const byoErrorId = `${baseId}-byo-error`;
  const { theme, setTheme } = useTheme();
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const aiKeys = useAiStore((s) => s.keys);
  const setChatConsent = useAiStore((s) => s.setChatConsent);
  const hasAnyByokKey = Boolean(aiKeys.openai || aiKeys.gemini || aiKeys.anthropic);
  const hasCloudTranscribeKey = Boolean(aiKeys.openai || aiKeys.gemini);

  // URL & Source state
  const [urlInput, setUrlInput] = useState(() => searchParams.get('url') || '');
  const [parsedLink, setParsedLink] = useState<ParsedMediaLink | null>(null);
  const [oembed, setOembed] = useState<SanitizedOEmbed | null>(null);
  const [oembedLoading, setOembedLoading] = useState(false);

  // Active Strategy tab
  const [activeStrategy, setActiveStrategy] = useState<'whisper' | 'byo' | 'capture' | 'paste'>(() =>
    searchParams.get('strategy') === 'capture' ? 'capture' : 'whisper',
  );

  // Local / fetched / captured media file
  const [mediaFile, setMediaFile] = useState<File | null>(null);
  const [mediaObjectUrl, setMediaObjectUrl] = useState<string | null>(null);
  const [mediaKind, setMediaKind] = useState<'video' | 'audio'>('video');
  const [fetchingDirect, setFetchingDirect] = useState(false);
  const [directProgress, setDirectProgress] = useState(0);
  const [directError, setDirectError] = useState<string | null>(null);

  // Player sync state
  const videoRef = useRef<HTMLVideoElement>(null);
  const audioRef = useRef<HTMLAudioElement>(null);
  const ytIframeRef = useRef<HTMLIFrameElement>(null);
  const [currentTime, setCurrentTime] = useState(0);

  // Strategy A: Local Whisper AI state
  const whisperClientRef = useRef<LocalWhisperClient | null>(null);
  const whisperAbortRef = useRef<AbortController | null>(null);
  const [selectedModel, setSelectedModel] = useState(WHISPER_MODELS[0].id);
  const [whisperLanguage, setWhisperLanguage] = useState<string>('auto');
  const [preferredDevice, setPreferredDevice] = useState<'webgpu' | 'wasm'>('wasm');
  const [whisperBusy, setWhisperBusy] = useState(false);
  const [whisperProgress, setWhisperProgress] = useState<WhisperProgressEvent | null>(null);
  const [whisperError, setWhisperError] = useState<string | null>(null);
  const [useByokCloud, setUseByokCloud] = useState(false);
  const selectedModelMeta = useMemo(
    () => WHISPER_MODELS.find((m) => m.id === selectedModel) ?? WHISPER_MODELS[0],
    [selectedModel],
  );

  // Strategy B: BYO Open-Source Instance state
  const [selectedPresetId, setSelectedPresetId] = useState(DEFAULT_BYO_PRESETS[0].id);
  const [byoProvider, setByoProvider] = useState<ByoProviderType>('piped');
  const [byoInstanceUrl, setByoInstanceUrl] = useState(DEFAULT_BYO_PRESETS[0].baseUrl);
  const [byoLoading, setByoLoading] = useState(false);
  const [byoResult, setByoResult] = useState<ProviderFetchResult | null>(null);
  const [byoError, setByoError] = useState<string | null>(null);
  const [loadingCaptionId, setLoadingCaptionId] = useState<string | null>(null);

  // Strategy C: Tab Audio Capture state
  const captureSessionRef = useRef<TabCaptureSession | null>(null);
  const [isCapturing, setIsCapturing] = useState(false);
  const [captureElapsed, setCaptureElapsed] = useState(0);
  const [captureLevel, setCaptureLevel] = useState(0);
  const [captureAudioOnly, setCaptureAudioOnly] = useState(true);
  const [captureLiveSpeech, setCaptureLiveSpeech] = useState(false);
  const [captureError, setCaptureError] = useState<string | null>(null);
  const [captureSpeechNotice, setCaptureSpeechNotice] = useState<string | null>(null);
  const [captureFinalizedFile, setCaptureFinalizedFile] = useState<File | null>(null);

  // Strategy D: Paste / Import state
  const [pasteInput, setPasteInput] = useState('');
  const subtitleFileInputRef = useRef<HTMLInputElement>(null);
  const localMediaInputRef = useRef<HTMLInputElement>(null);

  // Transcript & Downstream state
  const [segments, setSegments] = useState<TranscriptSegment[]>([]);
  const [strategyLabel, setStrategyLabel] = useState<string>('Browser-Side');
  const [clipRange, setClipRange] = useState<{ start: number; end: number } | null>(null);
  const trimAbortRef = useRef<AbortController | null>(null);
  const [trimmingClip, setTrimmingClip] = useState(false);
  const [trimProgress, setTrimProgress] = useState(0);
  const [trimmedOutput, setTrimmedOutput] = useState<{ url: string; name: string; size: number } | null>(null);
  const [sendingToEditor, setSendingToEditor] = useState(false);

  // Downstream AI Summary / Hooks
  const [aiInsights, setAiInsights] = useState<string>('');
  const [aiInsightsLoading, setAiInsightsLoading] = useState(false);
  const [aiInsightsError, setAiInsightsError] = useState<string | null>(null);
  const [pendingAiConsentProvider, setPendingAiConsentProvider] = useState<ByokInsightsProvider | null>(null);

  // Detect WebGPU availability on mount
  useEffect(() => {
    detectPreferredDevice().then(setPreferredDevice);
    return () => {
      whisperClientRef.current?.terminate();
      captureSessionRef.current?.cancel();
      trimAbortRef.current?.abort();
    };
  }, []);

  // Revoke object URL on change/unmount
  useEffect(() => {
    return () => {
      if (mediaObjectUrl) URL.revokeObjectURL(mediaObjectUrl);
    };
  }, [mediaObjectUrl]);

  // Revoke trimmed output blob URL on change/unmount
  useEffect(() => {
    return () => {
      if (trimmedOutput?.url) URL.revokeObjectURL(trimmedOutput.url);
    };
  }, [trimmedOutput]);

  const setLoadedLocalMedia = useCallback((file: File) => {
    setMediaFile(file);
    const url = URL.createObjectURL(file);
    setMediaObjectUrl((prev) => {
      if (prev) URL.revokeObjectURL(prev);
      return url;
    });
    const isAudio = file.type.startsWith('audio/') || /\.(mp3|wav|m4a|ogg|aac|flac|opus)$/i.test(file.name);
    setMediaKind(isAudio ? 'audio' : 'video');
    setTrimmedOutput((prev) => {
      if (prev?.url) URL.revokeObjectURL(prev.url);
      return null;
    });
  }, []);

  // Load & inspect URL
  const handleAnalyzeUrl = useCallback(
    async (overrideUrl?: string) => {
      const target = (overrideUrl ?? urlInput).trim();
      setDirectError(null);
      setByoError(null);
      setByoResult(null);

      if (!target) {
        setParsedLink(null);
        setOembed(null);
        return;
      }

      const parsed = parseMediaLink(target);
      setParsedLink(parsed);

      if (parsed.error) {
        setOembed(null);
        toast.error(parsed.error);
        return;
      }

      if (parsed.kind === 'youtube' && parsed.youtubeId) {
        setActiveStrategy('byo');
        setOembedLoading(true);
        try {
          const meta = await fetchYouTubeOEmbed(parsed.youtubeId);
          setOembed(meta);
        } catch {
          setOembed({
            title: `YouTube Video (${parsed.youtubeId})`,
            authorName: 'YouTube',
            thumbnailUrl: `https://i.ytimg.com/vi/${parsed.youtubeId}/hqdefault.jpg`,
            providerName: 'YouTube',
          });
        } finally {
          setOembedLoading(false);
        }
      } else {
        setOembed(null);
        setActiveStrategy('whisper');
        // Fetch CORS-enabled direct media automatically
        setFetchingDirect(true);
        setDirectProgress(10);
        try {
          const file = await fetchDirectMediaFile(
            parsed.normalizedUrl,
            parsed.fileName || 'remote-media.mp4',
            (pct) => setDirectProgress(pct),
          );
          setLoadedLocalMedia(file);
          toast.success(`Loaded "${file.name}" (${formatBytes(file.size)}) in browser`);
        } catch (err) {
          const msg = err instanceof Error ? err.message : 'Failed to fetch direct media URL';
          setDirectError(msg);
          toast.error('Direct fetch blocked or failed — see fallback options');
        } finally {
          setFetchingDirect(false);
        }
      }
    },
    [urlInput, setLoadedLocalMedia],
  );

  // Note: ?url=... only pre-fills urlInput; explicit user action (Load Link) is required before fetching.

  // Seek player (supports both YouTube iframe postMessage & native video/audio)
  const handleSeek = useCallback((seconds: number) => {
    const safeSec = Math.max(0, seconds);
    setCurrentTime(safeSec);

    if (videoRef.current) {
      videoRef.current.currentTime = safeSec;
      videoRef.current.play().catch(() => { /* autoplay policy */ });
    } else if (audioRef.current) {
      audioRef.current.currentTime = safeSec;
      audioRef.current.play().catch(() => { /* autoplay policy */ });
    } else if (ytIframeRef.current?.contentWindow) {
      ytIframeRef.current.contentWindow.postMessage(
        JSON.stringify({ event: 'command', func: 'seekTo', args: [safeSec, true] }),
        'https://www.youtube-nocookie.com',
      );
      ytIframeRef.current.contentWindow.postMessage(
        JSON.stringify({ event: 'command', func: 'playVideo', args: [] }),
        'https://www.youtube-nocookie.com',
      );
    }
  }, []);

  // Strategy A: Run Local Whisper OR BYOK Cloud Transcription
  const handleRunWhisperTranscription = useCallback(
    async (fileOverride?: File) => {
      const targetFile = fileOverride || mediaFile;
      if (!targetFile) {
        toast.error('Load a direct media URL, local file, or tab capture first.');
        return;
      }

      setWhisperError(null);
      setWhisperBusy(true);
      const abortController = new AbortController();
      whisperAbortRef.current = abortController;

      try {
        if (useByokCloud) {
          setWhisperProgress({ status: 'Transcribing with BYOK Cloud AI...', progress: 40 });
          const tempUrl = URL.createObjectURL(targetFile);
          try {
            const captionSegs = await transcribeMedia(tempUrl, targetFile.name, abortController.signal);
            const mapped: TranscriptSegment[] = captionSegs.map((cs, idx) => ({
              id: `cloud-${idx}-${Math.random().toString(36).slice(2, 6)}`,
              start: cs.start,
              end: cs.end,
              speaker: cs.speaker,
              text: cs.words
                .filter((w) => !w.deleted && w.type !== 'silence')
                .map((w) => w.text)
                .join(' '),
            }));
            setSegments(mapped);
            setStrategyLabel('BYOK Cloud AI');
            toast.success(`Transcribed ${mapped.length} segments via BYOK Cloud`);
          } finally {
            URL.revokeObjectURL(tempUrl);
          }
          return;
        }

        const { samples, duration } = await decodeAudioTo16kMono(
          targetFile,
          (status) => {
            setWhisperProgress({ phase: 'loading', status, progress: 12, device: preferredDevice });
          },
          abortController.signal,
        );

        if (!whisperClientRef.current) {
          whisperClientRef.current = new LocalWhisperClient();
        }

        const result = await whisperClientRef.current.transcribeAudio({
          audio: samples,
          duration,
          modelId: selectedModel,
          device: preferredDevice,
          language: selectedModelMeta.multilingual ? whisperLanguage : undefined,
          onProgress: (ev) => setWhisperProgress(ev),
          signal: abortController.signal,
        });

        if (result.segments.length === 0) {
          setWhisperError('No speech detected in this media.');
        } else {
          setSegments(result.segments);
          setStrategyLabel(`Local Whisper (${result.device.toUpperCase()})`);
          toast.success(`Transcribed ${result.segments.length} segments 100% locally (${result.device.toUpperCase()})`);
        }
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'Transcription failed';
        setWhisperError(msg);
        toast.error(msg);
      } finally {
        setWhisperBusy(false);
        whisperAbortRef.current = null;
      }
    },
    [mediaFile, useByokCloud, preferredDevice, selectedModel, selectedModelMeta.multilingual, whisperLanguage],
  );

  // Strategy B: Fetch from BYO Piped / Invidious / Cobalt instance
  const handleFetchByoInstance = useCallback(async () => {
    if (!parsedLink?.youtubeId) {
      toast.error('Paste a YouTube URL above first.');
      return;
    }
    if (!byoInstanceUrl.trim()) {
      setByoError('Please enter an open-source instance URL (Piped, Invidious, or Cobalt).');
      return;
    }

    setByoError(null);
    setByoLoading(true);
    try {
      const result = await fetchFromByoInstance(byoProvider, byoInstanceUrl, parsedLink.youtubeId);
      setByoResult(result);
      if (result.captions.length === 0 && result.streams.length === 0) {
        setByoError(
          'This instance returned no captions or playable streams for this video. Try another instance or use Strategy C (Tab Audio Capture).',
        );
      } else {
        toast.success(
          `Found ${result.captions.length} caption track(s) and ${result.streams.length} stream(s)`,
        );
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Instance request failed';
      setByoError(msg);
      toast.error('Instance unavailable — try another instance or Strategy C');
    } finally {
      setByoLoading(false);
    }
  }, [parsedLink, byoProvider, byoInstanceUrl]);

  const handleLoadCaptionTrack = useCallback(async (track: CaptionTrackOption) => {
    setLoadingCaptionId(track.id);
    setByoError(null);
    try {
      const allowPrivateHosts = byoResult ? isPrivateByoInstanceUrl(byoResult.instanceUrl) : false;
      const parsed = await fetchAndParseCaptionTrack(track.url, fetch, { allowPrivateHosts });
      setSegments(parsed);
      setStrategyLabel(`BYO Instance (${track.label})`);
      toast.success(`Loaded ${parsed.length} caption cues (${track.label})`);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Failed to load caption track';
      setByoError(msg);
      toast.error(msg);
    } finally {
      setLoadingCaptionId(null);
    }
  }, [byoResult]);

  const handleLoadStreamToWhisper = useCallback(
    async (stream: PlayableStreamOption) => {
      setActiveStrategy('whisper');
      setFetchingDirect(true);
      setDirectError(null);
      setDirectProgress(10);
      try {
        const ext = stream.kind === 'audio' ? 'm4a' : 'mp4';
        const allowPrivateHosts = byoResult ? isPrivateByoInstanceUrl(byoResult.instanceUrl) : false;
        const file = await fetchDirectMediaFile(
          stream.url,
          `${oembed?.title?.replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 40) || 'youtube_stream'}.${ext}`,
          (pct) => setDirectProgress(pct),
          undefined,
          { allowPrivateHosts },
        );
        setLoadedLocalMedia(file);
        toast.success(`Stream loaded (${formatBytes(file.size)}) — ready for Local Whisper!`);
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'Could not fetch stream directly (CORS)';
        setDirectError(msg);
        toast.error('Stream blocked by CORS — use Strategy C (Tab Audio Capture)');
      } finally {
        setFetchingDirect(false);
      }
    },
    [byoResult, oembed, setLoadedLocalMedia],
  );

  // Strategy C: Start / Stop Tab Audio Capture
  const handleStartTabCapture = useCallback(async () => {
    setCaptureError(null);
    setCaptureSpeechNotice(null);
    setCaptureFinalizedFile(null);
    try {
      const session = await startTabAudioCapture(
        {
          audioOnly: captureAudioOnly,
          enableLiveSpeechPreview: captureLiveSpeech,
        },
        {
          onElapsed: setCaptureElapsed,
          onLevel: setCaptureLevel,
          onLiveSegment: (seg) => {
            setSegments((prev) => [...prev, seg]);
            setStrategyLabel('Live Tab Capture (Web Speech)');
          },
          onSpeechNotice: (notice) => {
            setCaptureSpeechNotice(notice);
          },
          onEnded: () => {
            setIsCapturing(false);
            setCaptureLevel(0);
          },
          onFinalized: (capturedFile) => {
            captureSessionRef.current = null;
            setIsCapturing(false);
            setCaptureLevel(0);
            setLoadedLocalMedia(capturedFile);
            setCaptureFinalizedFile(capturedFile);
            toast.success(
              `Tab sharing ended — saved ${formatBytes(capturedFile.size)} locally. Ready to transcribe!`,
            );
          },
          onFinalizeError: (err) => {
            captureSessionRef.current = null;
            setIsCapturing(false);
            setCaptureLevel(0);
            setCaptureError(err.message);
          },
        },
      );
      captureSessionRef.current = session;
      setIsCapturing(true);
      setCaptureElapsed(0);
      toast.success('Capturing tab audio 100% locally. Play the video and click Stop when done.');
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Tab capture failed or cancelled';
      setCaptureError(msg);
    }
  }, [captureAudioOnly, captureLiveSpeech, setLoadedLocalMedia]);

  const handleStopTabCapture = useCallback(
    async (autoTranscribe = false) => {
      const session = captureSessionRef.current;
      if (!session) return;
      captureSessionRef.current = null;
      setIsCapturing(false);
      setCaptureLevel(0);
      try {
        const capturedFile = await session.stop();
        setLoadedLocalMedia(capturedFile);
        setCaptureFinalizedFile(capturedFile);
        toast.success(`Captured ${formatBytes(capturedFile.size)} locally in browser`);
        if (autoTranscribe) {
          setActiveStrategy('whisper');
          await handleRunWhisperTranscription(capturedFile);
        }
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'Failed to finalize capture';
        setCaptureError(msg);
        toast.error(msg);
      }
    },
    [setLoadedLocalMedia, handleRunWhisperTranscription],
  );

  // Strategy D: Parse pasted text or uploaded SRT/VTT file
  const handleParsePastedTranscript = useCallback(() => {
    const parsed = parseTranscriptAuto(pasteInput);
    if (parsed.length === 0) {
      toast.error('Could not parse any transcript cues. Paste SRT, VTT, or timestamped/plain text.');
      return;
    }
    setSegments(parsed);
    setStrategyLabel('Pasted / Imported Transcript');
    toast.success(`Parsed ${parsed.length} transcript segments`);
  }, [pasteInput]);

  const handleUploadSubtitleFile = useCallback(async (file: File | undefined) => {
    if (!file) return;
    const text = await file.text();
    setPasteInput(text);
    const parsed = parseTranscriptAuto(text);
    if (parsed.length === 0) {
      toast.error('No transcript cues found in this file.');
      return;
    }
    setSegments(parsed);
    setStrategyLabel(`Imported (${file.name})`);
    toast.success(`Imported ${parsed.length} segments from ${file.name}`);
  }, []);

  // Transcript editing & clip range
  const handleUpdateSegment = useCallback(
    (id: string, updates: Partial<Pick<TranscriptSegment, 'text' | 'speaker'>>) => {
      setSegments((prev) => prev.map((s) => (s.id === id ? { ...s, ...updates } : s)));
    },
    [],
  );

  const handleDeleteSegment = useCallback((id: string) => {
    setSegments((prev) => prev.filter((s) => s.id !== id));
  }, []);

  const handleSetClipStart = useCallback((start: number) => {
    setClipRange((prev) => ({
      start,
      end: prev && prev.end > start ? prev.end : start + 15,
    }));
    toast.info(`Clip start set to ${formatDisplayTime(start)}`);
  }, []);

  const handleSetClipEnd = useCallback((end: number) => {
    setClipRange((prev) => ({
      start: prev && prev.start < end ? prev.start : Math.max(0, end - 15),
      end,
    }));
    toast.info(`Clip end set to ${formatDisplayTime(end)}`);
  }, []);

  // FFmpeg.wasm One-Click Clip & Download Segment
  const handleClipAndDownload = useCallback(async () => {
    if (!mediaFile || !clipRange) {
      toast.error('Load a direct/captured media file and mark In/Out points on the transcript first.');
      return;
    }
    if (!Number.isFinite(clipRange.start) || !Number.isFinite(clipRange.end) || clipRange.end <= clipRange.start) {
      toast.error('Clip end time must be greater than start time.');
      return;
    }
    const controller = new AbortController();
    trimAbortRef.current = controller;
    setTrimmingClip(true);
    setTrimProgress(5);
    try {
      const res = await trimMediaSegmentInBrowser(
        mediaFile,
        clipRange.start,
        clipRange.end,
        (pct) => setTrimProgress(pct),
        controller.signal,
      );
      setTrimmedOutput((prev) => {
        if (prev?.url) URL.revokeObjectURL(prev.url);
        return { url: res.url, name: res.file.name, size: res.size };
      });
      const a = document.createElement('a');
      a.href = res.url;
      a.download = res.file.name;
      a.click();
      toast.success(`Trimmed clip "${res.file.name}" (${formatBytes(res.size)}) in browser!`);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'FFmpeg clip trimming failed');
    } finally {
      trimAbortRef.current = null;
      setTrimmingClip(false);
    }
  }, [mediaFile, clipRange]);

  // Send to ClipSafe Editor
  const handleSendToEditor = useCallback(async () => {
    if (!mediaFile && segments.length === 0) {
      toast.error('Load media or a transcript first before sending to the Editor.');
      return;
    }
    setSendingToEditor(true);
    try {
      const title = oembed?.title || mediaFile?.name.replace(/\.[^.]+$/, '') || 'Video Link Project';
      const { importedMedia, importedCaptions } = await sendMediaAndTranscriptToEditor(
        mediaFile,
        segments,
        title,
      );
      const parts: string[] = [];
      if (importedMedia) parts.push('media clip');
      if (importedCaptions) parts.push(`${segments.length} timed captions`);
      toast.success(`Sent ${parts.join(' + ')} to ClipSafe Editor!`);
      navigate('/editor');
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Failed to send to Editor');
    } finally {
      setSendingToEditor(false);
    }
  }, [mediaFile, segments, oembed, navigate]);

  // Local Chapters & Quote Clips
  const localChapters = useMemo(() => generateLocalChapters(segments, 5), [segments]);
  const localQuotes = useMemo(() => extractLocalQuoteClips(segments, 5), [segments]);

  const runByokAiInsights = useCallback(async () => {
    if (segments.length === 0) return;
    setAiInsightsError(null);
    setAiInsightsLoading(true);
    try {
      const md = await generateByokAiInsights(segments, oembed?.title || mediaFile?.name);
      setAiInsights(md);
      toast.success('Generated AI summary & hooks via your BYOK key');
    } catch (err) {
      setAiInsightsError(err instanceof Error ? err.message : 'AI generation failed');
    } finally {
      setAiInsightsLoading(false);
    }
  }, [segments, oembed, mediaFile]);

  const handleGenerateAiInsights = useCallback(async () => {
    if (segments.length === 0) return;
    setAiInsightsError(null);
    const target = resolveByokInsightsTarget();
    if (!target || !target.apiKey) {
      setAiInsightsError(
        'No BYOK AI API key configured. Configure an OpenAI, Gemini, or Anthropic key in ClipSafe AI settings to generate AI summaries & hooks.',
      );
      return;
    }
    if (!useAiStore.getState().chatConsent[target.provider]) {
      setPendingAiConsentProvider(target.provider);
      return;
    }
    setPendingAiConsentProvider(null);
    await runByokAiInsights();
  }, [segments, runByokAiInsights]);

  const handleApproveAiConsent = useCallback(async () => {
    if (!pendingAiConsentProvider) return;
    setChatConsent(pendingAiConsentProvider, true);
    setPendingAiConsentProvider(null);
    await runByokAiInsights();
  }, [pendingAiConsentProvider, setChatConsent, runByokAiInsights]);

  const metadata = useMemo(
    () => ({
      title: oembed?.title || mediaFile?.name || 'Video Transcript',
      author: oembed?.authorName,
      sourceUrl: parsedLink?.normalizedUrl,
      strategy: strategyLabel,
    }),
    [oembed, mediaFile, parsedLink, strategyLabel],
  );

  const exportBaseName = useMemo(() => {
    const raw = oembed?.title || mediaFile?.name?.replace(/\.[^.]+$/, '') || 'transcript';
    return raw.replace(/[^a-zA-Z0-9_-]+/g, '_').slice(0, 50) || 'transcript';
  }, [oembed, mediaFile]);

  const ytEmbedUrl = useMemo(
    () =>
      parsedLink?.kind === 'youtube' && parsedLink.youtubeId
        ? buildYouTubeEmbedUrl(parsedLink.youtubeId, parsedLink.startSeconds)
        : null,
    [parsedLink],
  );

  return (
    <div className="min-h-screen bg-background text-foreground flex flex-col">
      {/* Studio Top Bar */}
      <header className="border-b border-border bg-card/85 backdrop-blur-md sticky top-0 z-30">
        <div className="max-w-7xl mx-auto px-4 md:px-6 min-h-14 py-2 flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2.5 min-w-0">
            <Link to="/" className="flex items-center gap-1.5 flex-shrink-0">
              <img src="/logo.png" className="w-8 h-8 object-contain dark:hidden" alt="ClipSafe Logo" />
              <img src="/logo-white.png" className="w-8 h-8 object-contain hidden dark:block" alt="ClipSafe Logo" />
              <span className="font-bold text-sm sm:text-base">ClipSafe</span>
            </Link>
            <span className="text-muted-foreground/40 hidden sm:inline">/</span>
            <span className="text-xs sm:text-sm font-semibold truncate hidden sm:block">
              Video Link &amp; Transcript Studio
            </span>
            <Badge
              variant="secondary"
              className="hidden md:inline-flex items-center gap-1 text-3xs font-medium bg-emerald-500/10 text-emerald-500 border border-emerald-500/20"
            >
              <ShieldCheck className="w-3 h-3" aria-hidden="true" />
              100% Browser-Side • Zero Server
            </Badge>
          </div>

          <div className="flex items-center gap-1.5 flex-wrap">
            <Button asChild variant="ghost" size="sm" className="h-8 text-xs gap-1">
              <Link to="/tools">
                <ArrowLeft className="w-3.5 h-3.5" aria-hidden="true" /> Tools
              </Link>
            </Button>
            <Button asChild variant="outline" size="sm" className="h-8 text-xs gap-1.5">
              <Link to="/editor">
                <Film className="w-3.5 h-3.5" aria-hidden="true" /> Editor
              </Link>
            </Button>
            <Button
              variant="ghost"
              size="icon"
              className="h-8 w-8"
              aria-label="Toggle theme"
              onClick={() => setTheme(theme === 'dark' ? 'light' : 'dark')}
            >
              <Sun className="h-4 w-4 rotate-0 scale-100 transition-all dark:-rotate-90 dark:scale-0" aria-hidden="true" />
              <Moon className="absolute h-4 w-4 rotate-90 scale-0 transition-all dark:rotate-0 dark:scale-100" aria-hidden="true" />
            </Button>
          </div>
        </div>
      </header>

      <main className="flex-1 w-full px-4 md:px-6 py-5 min-w-0">
        <ToolPageShell
          title="YouTube & Video Link Transcript Studio"
          description="Transcribe, search, edit, clip, and export any YouTube link, direct media URL, or local file — completely on your device."
          badge="100% Browser-Side"
          maxWidth="7xl"
          dropZone="none"
          showProcessingOverlay={false}
          showDownloadOutput={false}
          headerAction={
            <div className="flex items-center gap-2 flex-shrink-0">
              <Button
                type="button"
                variant="outline"
                size="sm"
                className="h-8 text-xs gap-1.5"
                onClick={() => localMediaInputRef.current?.click()}
              >
                <Upload className="w-3.5 h-3.5" aria-hidden="true" /> Local Video/Audio
              </Button>
              <input
                ref={localMediaInputRef}
                type="file"
                accept="video/*,audio/*"
                className="hidden"
                onChange={(e) => {
                  const file = e.target.files?.[0];
                  if (file) {
                    setLoadedLocalMedia(file);
                    setActiveStrategy('whisper');
                    toast.success(`Loaded local file "${file.name}"`);
                  }
                  e.currentTarget.value = '';
                }}
              />
            </div>
          }
        >
        {/* Hero + URL / File Input Bar */}
        <section className="rounded-2xl border border-border bg-card p-4 sm:p-5 space-y-4">
          <div className="flex items-center gap-2 text-xs font-medium text-muted-foreground">
            <Youtube className="w-4 h-4 text-primary shrink-0" aria-hidden="true" />
            <span>Paste a video link or load a local media file to start</span>
          </div>

          <div className="flex flex-col sm:flex-row gap-2">
            <div className="relative flex-1">
              <Link2 className="w-4 h-4 text-muted-foreground absolute left-3 top-1/2 -translate-y-1/2" aria-hidden="true" />
              <Input
                value={urlInput}
                onChange={(e) => {
                  setUrlInput(e.target.value);
                  if (parsedLink?.error) setParsedLink(null);
                  if (directError) setDirectError(null);
                }}
                onKeyDown={(e) => e.key === 'Enter' && handleAnalyzeUrl()}
                placeholder="Paste YouTube URL (watch, youtu.be, shorts, live) or direct .mp4/.webm/.mp3/.wav link..."
                aria-label="YouTube or direct video URL"
                aria-invalid={parsedLink?.error || directError ? 'true' : undefined}
                aria-describedby={parsedLink?.error || directError ? urlErrorId : undefined}
                className="pl-9 h-10 text-sm bg-background"
              />
            </div>
            <Button
              type="button"
              className="h-10 px-5 gap-1.5"
              onClick={() => handleAnalyzeUrl()}
              disabled={oembedLoading || fetchingDirect}
            >
              {oembedLoading || fetchingDirect ? (
                <Loader2 className="w-4 h-4 animate-spin" />
              ) : (
                <Sparkles className="w-4 h-4" />
              )}
              Load Link
            </Button>
          </div>

          {fetchingDirect && (
            <div className="space-y-1">
              <Progress value={directProgress} className="h-1.5" />
              <p className="text-2xs text-muted-foreground">
                Streaming media directly into browser memory ({directProgress}%)...
              </p>
            </div>
          )}

          {parsedLink?.error && !directError && (
            <div
              id={urlErrorId}
              role="alert"
              className="rounded-lg border border-destructive/30 bg-destructive/10 px-3 py-2 text-xs text-destructive flex items-start gap-2"
            >
              <AlertCircle className="w-4 h-4 flex-shrink-0 mt-0.5" aria-hidden="true" />
              <span>{parsedLink.error}</span>
            </div>
          )}

          {directError && (
            <div
              id={urlErrorId}
              role="alert"
              data-testid="direct-fetch-recovery-banner"
              className="rounded-lg border border-destructive/30 bg-destructive/10 px-3 py-2.5 text-xs text-destructive space-y-2"
            >
              <div className="flex items-start gap-2">
                <AlertCircle className="w-4 h-4 flex-shrink-0 mt-0.5" />
                <span>{directError}</span>
              </div>
              <div className="flex flex-wrap gap-2">
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  className="h-7 text-2xs text-foreground"
                  onClick={() => setActiveStrategy('capture')}
                >
                  <Radio className="w-3 h-3 mr-1" />
                  Switch to Tab Audio Capture
                </Button>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  className="h-7 text-2xs text-foreground"
                  onClick={() => localMediaInputRef.current?.click()}
                >
                  <Upload className="w-3 h-3 mr-1" />
                  Pick a Local File
                </Button>
              </div>
            </div>
          )}

          {/* Sanitized oEmbed metadata banner */}
          {oembed && (
            <div className="flex items-center gap-3 rounded-xl border border-border bg-surface/60 p-2.5">
              {oembed.thumbnailUrl && (
                <img
                  src={oembed.thumbnailUrl}
                  alt={oembed.title}
                  className="w-24 h-14 rounded-lg object-cover flex-shrink-0 bg-muted"
                />
              )}
              <div className="min-w-0 flex-1">
                <p className="text-sm font-semibold truncate">{oembed.title}</p>
                <p className="text-xs text-muted-foreground truncate">
                  {oembed.authorName} • YouTube ID: <code className="font-mono">{parsedLink?.youtubeId}</code>
                </p>
              </div>
              <Badge variant="outline" className="text-3xs hidden sm:inline-flex">
                oEmbed Verified
              </Badge>
            </div>
          )}
        </section>

        {/* Main 2-Column Studio Workspace */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
          {/* Left Column: Preview + 4-Strategy Pipeline */}
          <div className="lg:col-span-5 space-y-5">
            {/* Synced Media Preview */}
            <div className="rounded-xl border border-border bg-card overflow-hidden">
              <div className="px-3.5 py-2 border-b border-border bg-surface/60 flex items-center justify-between">
                <span className="text-xs font-semibold flex items-center gap-1.5">
                  <Play className="w-3.5 h-3.5 text-primary" />
                  Synced Preview
                </span>
                <span className="text-2xs font-mono text-muted-foreground">
                  {formatDisplayTime(currentTime)}
                </span>
              </div>

              {mediaObjectUrl ? (
                mediaKind === 'audio' ? (
                  <div className="p-6 flex flex-col items-center gap-3 bg-surface/30">
                    <Mic className="w-10 h-10 text-primary/70" />
                    <p className="text-xs font-medium truncate max-w-full">{mediaFile?.name}</p>
                    <audio
                      ref={audioRef}
                      src={mediaObjectUrl}
                      controls
                      onTimeUpdate={(e) => setCurrentTime(e.currentTarget.currentTime)}
                      className="w-full"
                    />
                  </div>
                ) : (
                  <div className="aspect-video bg-black">
                    <video
                      ref={videoRef}
                      src={mediaObjectUrl}
                      controls
                      onTimeUpdate={(e) => setCurrentTime(e.currentTarget.currentTime)}
                      className="w-full h-full"
                    />
                  </div>
                )
              ) : ytEmbedUrl ? (
                <div className="aspect-video bg-black">
                  <iframe
                    ref={ytIframeRef}
                    src={ytEmbedUrl}
                    title={oembed?.title || 'YouTube Preview'}
                    allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
                    allowFullScreen
                    className="w-full h-full border-0"
                  />
                </div>
              ) : (
                <div className="aspect-video bg-surface/40 flex flex-col items-center justify-center p-6 text-center text-muted-foreground gap-2">
                  <Film className="w-8 h-8 opacity-30" />
                  <p className="text-xs">
                    Paste a YouTube link, direct video/audio URL, or load a local file to preview &amp; sync timestamps.
                  </p>
                </div>
              )}
            </div>

            {/* 4-Strategy Client-Side Pipeline */}
            <div className="rounded-xl border border-border bg-card p-4 space-y-3">
              <div className="flex items-center justify-between">
                <h3 className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                  100% Browser-Side Pipelines
                </h3>
                <Badge variant="outline" className="text-3xs">
                  4 Strategies
                </Badge>
              </div>

              <Tabs
                value={activeStrategy}
                onValueChange={(v) => setActiveStrategy(v as typeof activeStrategy)}
              >
                <TabsList className="grid grid-cols-4 w-full h-auto p-1">
                  <TabsTrigger value="whisper" className="text-2xs py-1.5 flex flex-col gap-0.5">
                    <Cpu className="w-3.5 h-3.5" />
                    <span>Whisper AI</span>
                  </TabsTrigger>
                  <TabsTrigger value="byo" className="text-2xs py-1.5 flex flex-col gap-0.5">
                    <Globe className="w-3.5 h-3.5" />
                    <span>YouTube BYO</span>
                  </TabsTrigger>
                  <TabsTrigger value="capture" className="text-2xs py-1.5 flex flex-col gap-0.5">
                    <Radio className="w-3.5 h-3.5" />
                    <span>Tab Capture</span>
                  </TabsTrigger>
                  <TabsTrigger value="paste" className="text-2xs py-1.5 flex flex-col gap-0.5">
                    <FileText className="w-3.5 h-3.5" />
                    <span>Paste / SRT</span>
                  </TabsTrigger>
                </TabsList>

                {/* STRATEGY A: Direct Media + Local Whisper AI */}
                <TabsContent value="whisper" className="pt-3 space-y-3">
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-medium">Strategy A: Local Browser Whisper</span>
                    <Badge variant="secondary" className="text-3xs font-mono">
                      {preferredDevice === 'webgpu' ? 'WebGPU Ready' : 'WASM Mode'}
                    </Badge>
                  </div>

                  <p className="text-2xs text-muted-foreground leading-relaxed">
                    Runs ONNX Whisper directly inside a browser Web Worker via <code className="font-mono">@huggingface/transformers</code>. Cached in your browser for offline reuse after first download.
                  </p>

                  <div className="space-y-1.5">
                    <Label htmlFor={`${baseId}-whisper-model`} className="text-xs">Whisper Model</Label>
                    <Select value={selectedModel} onValueChange={setSelectedModel} disabled={whisperBusy || useByokCloud}>
                      <SelectTrigger id={`${baseId}-whisper-model`} className="h-9 text-xs">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        {WHISPER_MODELS.map((m) => (
                          <SelectItem key={m.id} value={m.id} className="text-xs">
                            {m.label} ({m.sizeLabel})
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>

                  {selectedModelMeta.multilingual && !useByokCloud && (
                    <div className="space-y-1.5">
                      <Label htmlFor={`${baseId}-whisper-language`} className="text-xs">
                        Language
                      </Label>
                      <Select
                        value={whisperLanguage}
                        onValueChange={setWhisperLanguage}
                        disabled={whisperBusy}
                      >
                        <SelectTrigger id={`${baseId}-whisper-language`} className="h-9 text-xs">
                          <SelectValue />
                        </SelectTrigger>
                        <SelectContent>
                          {WHISPER_LANGUAGE_OPTIONS.map((lang) => (
                            <SelectItem key={lang.value} value={lang.value} className="text-xs">
                              {lang.label}
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                    </div>
                  )}

                  {/* Optional BYOK Cloud Toggle */}
                  <div className="flex items-center justify-between rounded-lg border border-border bg-surface/50 px-3 py-2">
                    <div className="space-y-0.5">
                      <Label htmlFor="byok-cloud-toggle" className="text-xs font-medium cursor-pointer">
                        Use BYOK Cloud (Gemini / OpenAI)
                      </Label>
                      <p className="text-3xs text-muted-foreground">
                        {hasCloudTranscribeKey
                          ? 'API key detected in ClipSafe AI settings'
                          : 'Optional — configure key in Editor AI panel'}
                      </p>
                    </div>
                    <Switch
                      id="byok-cloud-toggle"
                      checked={useByokCloud}
                      onCheckedChange={setUseByokCloud}
                      disabled={!hasCloudTranscribeKey || whisperBusy}
                    />
                  </div>

                  {mediaFile ? (
                    <div className="flex items-center gap-2 rounded-lg border border-emerald-500/30 bg-emerald-500/5 px-3 py-2 text-xs">
                      <CheckCircle2 className="w-4 h-4 text-emerald-500 flex-shrink-0" />
                      <span className="truncate flex-1">
                        Ready: <strong>{mediaFile.name}</strong> ({formatBytes(mediaFile.size)})
                      </span>
                    </div>
                  ) : (
                    <div className="rounded-lg border border-dashed border-border p-3 text-center text-2xs text-muted-foreground">
                      Load a CORS-enabled direct media URL above, choose a local file, or record via Tab Capture.
                    </div>
                  )}

                  {whisperBusy && whisperProgress && (
                    <div className="space-y-1.5 rounded-lg border border-primary/30 bg-primary/5 p-3">
                      <div className="flex items-center justify-between text-2xs">
                        <span className="font-medium truncate">{whisperProgress.status}</span>
                        <span className="font-mono">{whisperProgress.progress}%</span>
                      </div>
                      <Progress value={whisperProgress.progress} className="h-1.5" />
                      {whisperProgress.file && (
                        <p className="text-3xs text-muted-foreground truncate">
                          <HardDrive className="w-3 h-3 inline mr-1" />
                          Caching: {whisperProgress.file}
                        </p>
                      )}
                    </div>
                  )}

                  {whisperError && (
                    <div role="alert" className="rounded-lg border border-destructive/30 bg-destructive/10 p-2.5 text-xs text-destructive flex items-start gap-2">
                      <AlertCircle className="w-4 h-4 flex-shrink-0 mt-0.5" aria-hidden="true" />
                      <span>{whisperError}</span>
                    </div>
                  )}

                  <div className="flex gap-2">
                    <Button
                      type="button"
                      className="flex-1 gap-1.5 text-xs"
                      disabled={!mediaFile || whisperBusy}
                      onClick={() => handleRunWhisperTranscription()}
                    >
                      {whisperBusy ? (
                        <>
                          <Loader2 className="w-3.5 h-3.5 animate-spin" /> Transcribing...
                        </>
                      ) : (
                        <>
                          <Cpu className="w-3.5 h-3.5" />
                          {useByokCloud ? 'Transcribe with BYOK Cloud' : 'Transcribe Locally (Whisper)'}
                        </>
                      )}
                    </Button>
                    {whisperBusy && (
                      <Button
                        type="button"
                        variant="destructive"
                        size="sm"
                        onClick={() => whisperAbortRef.current?.abort()}
                      >
                        Cancel
                      </Button>
                    )}
                  </div>
                </TabsContent>

                {/* STRATEGY B: YouTube BYO Open-Source Instance */}
                <TabsContent value="byo" className="pt-3 space-y-3">
                  <div className="space-y-1">
                    <span className="text-xs font-medium">
                      Strategy B: BYO Open-Source Endpoint (Piped / Invidious / Cobalt)
                    </span>
                    <p className="text-2xs text-muted-foreground leading-relaxed">
                      Called directly from your browser to a public or self-hosted open-source instance you choose. Zero ClipSafe proxy.
                    </p>
                  </div>

                  <div className="space-y-2">
                    <Label htmlFor={`${baseId}-byo-preset`} className="text-xs">Instance Preset</Label>
                    <Select
                      value={selectedPresetId}
                      onValueChange={(id) => {
                        setSelectedPresetId(id);
                        const preset = DEFAULT_BYO_PRESETS.find((p) => p.id === id);
                        if (preset) {
                          setByoProvider(preset.provider);
                          setByoInstanceUrl(preset.baseUrl);
                        }
                      }}
                    >
                      <SelectTrigger id={`${baseId}-byo-preset`} className="h-9 text-xs">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        {DEFAULT_BYO_PRESETS.map((p) => (
                          <SelectItem key={p.id} value={p.id} className="text-xs">
                            {p.label}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>

                    <div className="grid grid-cols-3 gap-2">
                      <Select
                        value={byoProvider}
                        onValueChange={(v) => setByoProvider(v as ByoProviderType)}
                      >
                        <SelectTrigger aria-label="BYO API provider" className="h-9 text-xs">
                          <SelectValue />
                        </SelectTrigger>
                        <SelectContent>
                          <SelectItem value="piped" className="text-xs">Piped API</SelectItem>
                          <SelectItem value="invidious" className="text-xs">Invidious API</SelectItem>
                          <SelectItem value="cobalt" className="text-xs">Cobalt API</SelectItem>
                        </SelectContent>
                      </Select>
                      <Input
                        value={byoInstanceUrl}
                        onChange={(e) => {
                          setByoInstanceUrl(e.target.value);
                          if (byoError) setByoError(null);
                        }}
                        placeholder="https://pipedapi.kavin.rocks"
                        aria-label="Custom BYO instance URL"
                        aria-invalid={byoError ? 'true' : undefined}
                        aria-describedby={byoError ? byoErrorId : undefined}
                        className="col-span-2 h-9 text-xs font-mono"
                      />
                    </div>
                  </div>

                  <Button
                    type="button"
                    className="w-full gap-1.5 text-xs"
                    disabled={!parsedLink?.youtubeId || byoLoading}
                    onClick={handleFetchByoInstance}
                  >
                    {byoLoading ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    ) : (
                      <RefreshCw className="w-3.5 h-3.5" />
                    )}
                    Fetch Captions &amp; Streams
                  </Button>

                  {byoError && (
                    <div
                      id={byoErrorId}
                      role="alert"
                      data-testid="byo-fetch-recovery-banner"
                      className="rounded-lg border border-destructive/30 bg-destructive/10 p-2.5 text-xs text-destructive space-y-2"
                    >
                      <div className="flex items-start gap-2">
                        <AlertCircle className="w-4 h-4 flex-shrink-0 mt-0.5" />
                        <span>{byoError}</span>
                      </div>
                      <div className="flex flex-wrap gap-1.5">
                        <Button
                          type="button"
                          variant="outline"
                          size="sm"
                          className="h-7 text-2xs text-foreground"
                          onClick={() => setActiveStrategy('capture')}
                        >
                          Switch to Tab Audio Capture
                        </Button>
                        <Button
                          type="button"
                          variant="outline"
                          size="sm"
                          className="h-7 text-2xs text-foreground"
                          onClick={() => localMediaInputRef.current?.click()}
                        >
                          Pick a Local File
                        </Button>
                      </div>
                    </div>
                  )}

                  {byoResult && (
                    <div className="space-y-3 pt-1">
                      {byoResult.captions.length > 0 && (
                        <div className="space-y-1.5">
                          <p className="text-2xs font-semibold text-muted-foreground uppercase">
                            Available Caption Tracks ({byoResult.captions.length})
                          </p>
                          <div className="flex flex-wrap gap-1.5 max-h-32 overflow-y-auto">
                            {byoResult.captions.map((track) => (
                              <Button
                                key={track.id}
                                type="button"
                                variant="outline"
                                size="sm"
                                className="h-7 text-2xs gap-1"
                                disabled={loadingCaptionId === track.id}
                                onClick={() => handleLoadCaptionTrack(track)}
                              >
                                {loadingCaptionId === track.id && (
                                  <Loader2 className="w-3 h-3 animate-spin" />
                                )}
                                {track.label}
                                {track.autoGenerated && (
                                  <span className="text-3xs opacity-60">(auto)</span>
                                )}
                              </Button>
                            ))}
                          </div>
                        </div>
                      )}

                      {byoResult.streams.length > 0 && (
                        <div className="space-y-1.5">
                          <p className="text-2xs font-semibold text-muted-foreground uppercase">
                            Playable Streams ({byoResult.streams.length})
                          </p>
                          <div className="flex flex-wrap gap-1.5 max-h-28 overflow-y-auto">
                            {byoResult.streams.slice(0, 6).map((st) => (
                              <Button
                                key={st.id}
                                type="button"
                                variant="secondary"
                                size="sm"
                                className="h-7 text-2xs"
                                onClick={() => handleLoadStreamToWhisper(st)}
                              >
                                Load {st.label}
                              </Button>
                            ))}
                          </div>
                        </div>
                      )}
                    </div>
                  )}
                </TabsContent>

                {/* STRATEGY C: 1-Click Browser Tab Audio Capture */}
                <TabsContent value="capture" className="pt-3 space-y-3">
                  <div className="space-y-1">
                    <span className="text-xs font-medium">
                      Strategy C: 1-Click Tab Audio Capture + Local Whisper
                    </span>
                    <p className="text-2xs text-muted-foreground leading-relaxed">
                      Works on <strong>any</strong> YouTube or web video even when CORS or public instances fail. Play the video in the embed above or another tab, select the tab with <em>Share tab audio</em>, and transcribe locally.
                    </p>
                  </div>

                  <div className="space-y-2 rounded-lg border border-border bg-surface/50 p-3">
                    <div className="flex items-center justify-between">
                      <Label htmlFor="capture-audio-only" className="text-xs cursor-pointer">
                        Audio-only recording (smaller &amp; faster)
                      </Label>
                      <Switch
                        id="capture-audio-only"
                        checked={captureAudioOnly}
                        onCheckedChange={setCaptureAudioOnly}
                        disabled={isCapturing}
                      />
                    </div>
                    {isWebSpeechSupported() && (
                      <div className="flex items-center justify-between">
                        <Label htmlFor="capture-live-speech" className="text-xs cursor-pointer">
                          Live Web Speech API preview
                        </Label>
                        <Switch
                          id="capture-live-speech"
                          checked={captureLiveSpeech}
                          onCheckedChange={setCaptureLiveSpeech}
                          disabled={isCapturing}
                        />
                      </div>
                    )}
                  </div>

                  {isCapturing && (
                    <div className="rounded-lg border border-primary/40 bg-primary/5 p-3 space-y-2">
                      <div className="flex items-center justify-between text-xs">
                        <span className="flex items-center gap-1.5 font-semibold text-primary">
                          <span className="w-2 h-2 rounded-full bg-primary animate-pulse" />
                          Recording Tab Audio...
                        </span>
                        <span className="font-mono">{formatDisplayTime(captureElapsed)}</span>
                      </div>
                      <div className="h-2 rounded-full bg-muted overflow-hidden">
                        <div
                          className="h-full bg-primary transition-all duration-75"
                          style={{ width: `${Math.max(4, Math.round(captureLevel * 100))}%` }}
                        />
                      </div>
                    </div>
                  )}

                  {captureSpeechNotice && (
                    <div
                      role="status"
                      data-testid="capture-speech-notice"
                      className="rounded-lg border border-amber-500/30 bg-amber-500/10 p-2.5 text-xs text-amber-700 dark:text-amber-300 flex items-start gap-2"
                    >
                      <AlertCircle className="w-4 h-4 flex-shrink-0 mt-0.5" />
                      <span>{captureSpeechNotice}</span>
                    </div>
                  )}

                  {captureFinalizedFile && !isCapturing && (
                    <div
                      role="status"
                      data-testid="capture-finalized-notice"
                      className="rounded-lg border border-emerald-500/30 bg-emerald-500/10 p-2.5 text-xs space-y-2"
                    >
                      <div className="flex items-center gap-2 text-emerald-700 dark:text-emerald-300">
                        <CheckCircle2 className="w-4 h-4 flex-shrink-0" />
                        <span className="truncate">
                          Saved recording: <strong>{captureFinalizedFile.name}</strong> ({formatBytes(captureFinalizedFile.size)})
                        </span>
                      </div>
                      <Button
                        type="button"
                        size="sm"
                        className="h-7 text-2xs gap-1.5"
                        disabled={whisperBusy}
                        onClick={() => {
                          setActiveStrategy('whisper');
                          void handleRunWhisperTranscription(captureFinalizedFile);
                        }}
                      >
                        <Cpu className="w-3 h-3" />
                        Transcribe with Whisper
                      </Button>
                    </div>
                  )}

                  {captureError && (
                    <div role="alert" className="rounded-lg border border-destructive/30 bg-destructive/10 p-2.5 text-xs text-destructive flex items-start gap-2">
                      <AlertCircle className="w-4 h-4 flex-shrink-0 mt-0.5" aria-hidden="true" />
                      <span>{captureError}</span>
                    </div>
                  )}

                  {!isCapturing ? (
                    <Button
                      type="button"
                      className="w-full gap-1.5 text-xs"
                      disabled={!isTabCaptureSupported()}
                      onClick={handleStartTabCapture}
                    >
                      <Radio className="w-3.5 h-3.5" />
                      Start 1-Click Tab Audio Capture
                    </Button>
                  ) : (
                    <div className="grid grid-cols-2 gap-2">
                      <Button
                        type="button"
                        variant="outline"
                        className="text-xs gap-1.5"
                        onClick={() => handleStopTabCapture(false)}
                      >
                        <Square className="w-3 h-3 fill-current" /> Stop &amp; Save
                      </Button>
                      <Button
                        type="button"
                        className="text-xs gap-1.5"
                        onClick={() => handleStopTabCapture(true)}
                      >
                        <Cpu className="w-3.5 h-3.5" /> Stop &amp; Whisper
                      </Button>
                    </div>
                  )}
                </TabsContent>

                {/* STRATEGY D: Paste / Import SRT, VTT, Raw Transcript */}
                <TabsContent value="paste" className="pt-3 space-y-3">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-medium">Strategy D: Paste or Import Transcript</span>
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      className="h-7 text-2xs gap-1"
                      onClick={() => subtitleFileInputRef.current?.click()}
                    >
                      <Upload className="w-3 h-3" /> Import .SRT / .VTT
                    </Button>
                    <input
                      ref={subtitleFileInputRef}
                      type="file"
                      accept=".srt,.vtt,.txt"
                      className="hidden"
                      onChange={(e) => {
                        handleUploadSubtitleFile(e.target.files?.[0]);
                        e.currentTarget.value = '';
                      }}
                    />
                  </div>

                  <textarea
                    value={pasteInput}
                    onChange={(e) => setPasteInput(e.target.value)}
                    rows={6}
                    placeholder={'Paste YouTube transcript (e.g. "0:00\nWelcome back..."), SRT, WebVTT, or plain text...'}
                    aria-label="Paste transcript, SRT, or VTT"
                    className="w-full rounded-lg border border-input bg-background p-2.5 text-xs font-mono focus:outline-none focus:ring-1 focus:ring-primary"
                  />

                  <Button
                    type="button"
                    className="w-full text-xs gap-1.5"
                    disabled={!pasteInput.trim()}
                    onClick={handleParsePastedTranscript}
                  >
                    <FileText className="w-3.5 h-3.5" /> Parse into Interactive Transcript
                  </Button>
                </TabsContent>
              </Tabs>
            </div>

            {/* Privacy & Architecture Clarity Card */}
            <div className="rounded-xl border border-emerald-500/25 bg-emerald-500/5 p-3.5 space-y-1.5">
              <div className="flex items-center gap-2 text-xs font-semibold text-emerald-600 dark:text-emerald-400">
                <ShieldCheck className="w-4 h-4" />
                Zero-Server Privacy Guarantee (&ldquo;Nothing On Our Head&rdquo;)
              </div>
              <p className="text-2xs text-muted-foreground leading-relaxed">
                All media fetching, tab audio capture, FFmpeg.wasm trimming, and Whisper ONNX AI transcription run 100% inside your browser. ClipSafe operates zero backend downloaders or proxies. BYO endpoints (Piped, Invidious, Cobalt) and optional BYOK AI keys are configured and called directly from your device.
              </p>
            </div>
          </div>

          {/* Right Column: Interactive Transcript + Export & Downstream Processing */}
          <div className="lg:col-span-7 space-y-4">
            {/* Action Bar: Clip & Download + Send to Editor */}
            <div className="rounded-xl border border-border bg-card p-3.5 flex flex-wrap items-center justify-between gap-3">
              <div className="flex flex-wrap items-center gap-2">
                {clipRange ? (
                  <div className="flex items-center gap-1.5">
                    <Badge variant="secondary" className="font-mono text-2xs gap-1">
                      <Scissors className="w-3 h-3" />
                      Clip: {formatDisplayTime(clipRange.start)} → {formatDisplayTime(clipRange.end)}
                    </Badge>
                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      className="h-6 px-2 text-2xs text-muted-foreground"
                      onClick={() => setClipRange(null)}
                    >
                      Clear
                    </Button>
                  </div>
                ) : (
                  <span className="text-xs text-muted-foreground">
                    Click <strong>In / Out</strong> on any transcript line to select a clip range
                  </span>
                )}
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  className="h-8 text-xs gap-1.5"
                  disabled={!mediaFile || !clipRange || trimmingClip}
                  onClick={handleClipAndDownload}
                >
                  {trimmingClip ? (
                    <>
                      <Loader2 className="w-3.5 h-3.5 animate-spin" /> Trimming ({trimProgress}%)
                    </>
                  ) : (
                    <>
                      <Scissors className="w-3.5 h-3.5" /> Clip &amp; Download Segment
                    </>
                  )}
                </Button>

                {trimmingClip && (
                  <Button
                    type="button"
                    variant="destructive"
                    size="sm"
                    className="h-8 text-xs"
                    onClick={() => trimAbortRef.current?.abort()}
                  >
                    Cancel
                  </Button>
                )}

                <Button
                  type="button"
                  size="sm"
                  className="h-8 text-xs gap-1.5"
                  disabled={(!mediaFile && segments.length === 0) || sendingToEditor}
                  onClick={handleSendToEditor}
                >
                  {sendingToEditor ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  ) : (
                    <Send className="w-3.5 h-3.5" />
                  )}
                  Send to ClipSafe Editor
                </Button>
              </div>
            </div>

            {trimmedOutput && (
              <div className="rounded-lg border border-emerald-500/30 bg-emerald-500/10 px-3.5 py-2 text-xs flex items-center justify-between gap-2">
                <span className="truncate">
                  Trimmed clip ready: <strong>{trimmedOutput.name}</strong> ({formatBytes(trimmedOutput.size)})
                </span>
                <a
                  href={trimmedOutput.url}
                  download={trimmedOutput.name}
                  className="text-primary font-medium hover:underline flex-shrink-0"
                >
                  Download again
                </a>
              </div>
            )}

            {/* Interactive Synced Transcript Viewer */}
            <InteractiveTranscriptViewer
              segments={segments}
              currentTime={currentTime}
              clipRange={clipRange}
              onSeek={handleSeek}
              onUpdateSegment={handleUpdateSegment}
              onDeleteSegment={handleDeleteSegment}
              onSetClipStart={handleSetClipStart}
              onSetClipEnd={handleSetClipEnd}
            />

            {/* Export & Downstream Processing Panel */}
            <div className="rounded-xl border border-border bg-card p-4 space-y-4">
              <Tabs defaultValue="export">
                <TabsList className="grid grid-cols-3 w-full">
                  <TabsTrigger value="export" className="text-xs gap-1.5">
                    <Download className="w-3.5 h-3.5" /> Export Formats
                  </TabsTrigger>
                  <TabsTrigger value="chapters" className="text-xs gap-1.5">
                    <BookOpen className="w-3.5 h-3.5" /> Chapters &amp; Quotes
                  </TabsTrigger>
                  <TabsTrigger value="ai" className="text-xs gap-1.5">
                    <Sparkles className="w-3.5 h-3.5" /> AI Summary &amp; Hooks
                  </TabsTrigger>
                </TabsList>

                {/* Export Tab */}
                <TabsContent value="export" className="pt-3 space-y-3">
                  <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      className="text-xs gap-1.5 justify-start"
                      disabled={segments.length === 0}
                      onClick={() => {
                        downloadTextFile(serializeSRT(segments), `${exportBaseName}.srt`, 'text/srt');
                        toast.success('Exported .SRT');
                      }}
                    >
                      <Download className="w-3.5 h-3.5 text-primary" /> Export .SRT
                    </Button>
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      className="text-xs gap-1.5 justify-start"
                      disabled={segments.length === 0}
                      onClick={() => {
                        downloadTextFile(serializeVTT(segments), `${exportBaseName}.vtt`, 'text/vtt');
                        toast.success('Exported .VTT');
                      }}
                    >
                      <Download className="w-3.5 h-3.5 text-primary" /> Export .VTT
                    </Button>
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      className="text-xs gap-1.5 justify-start"
                      disabled={segments.length === 0}
                      onClick={() => {
                        downloadTextFile(
                          serializeTXT(segments, { includeTimestamps: true }),
                          `${exportBaseName}_timed.txt`,
                          'text/plain',
                        );
                        toast.success('Exported timed .TXT');
                      }}
                    >
                      <Download className="w-3.5 h-3.5 text-primary" /> .TXT (Timed)
                    </Button>
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      className="text-xs gap-1.5 justify-start"
                      disabled={segments.length === 0}
                      onClick={() => {
                        downloadTextFile(
                          serializeTXT(segments, { includeTimestamps: false }),
                          `${exportBaseName}_plain.txt`,
                          'text/plain',
                        );
                        toast.success('Exported plain .TXT');
                      }}
                    >
                      <Download className="w-3.5 h-3.5 text-primary" /> .TXT (Plain)
                    </Button>
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      className="text-xs gap-1.5 justify-start"
                      disabled={segments.length === 0}
                      onClick={() => {
                        downloadTextFile(
                          serializeJSON(segments, metadata),
                          `${exportBaseName}.json`,
                          'application/json',
                        );
                        toast.success('Exported .JSON');
                      }}
                    >
                      <Download className="w-3.5 h-3.5 text-primary" /> Export .JSON
                    </Button>
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      className="text-xs gap-1.5 justify-start"
                      disabled={segments.length === 0}
                      onClick={() => {
                        downloadTextFile(
                          serializeMarkdown(segments, metadata, localChapters, aiInsights),
                          `${exportBaseName}.md`,
                          'text/markdown',
                        );
                        toast.success('Exported Markdown summary');
                      }}
                    >
                      <Download className="w-3.5 h-3.5 text-primary" /> Markdown (.MD)
                    </Button>
                  </div>

                  <div className="flex justify-end">
                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      className="h-7 text-xs gap-1.5"
                      disabled={segments.length === 0}
                      onClick={async () => {
                        try {
                          await navigator.clipboard.writeText(
                            serializeTXT(segments, { includeTimestamps: true }),
                          );
                          toast.success('Transcript copied to clipboard');
                        } catch {
                          toast.error('Could not copy to clipboard — check browser permissions');
                        }
                      }}
                    >
                      <Copy className="w-3.5 h-3.5" /> Copy Timed Transcript
                    </Button>
                  </div>
                </TabsContent>

                {/* Chapters & Quote Clips Tab (100% Local Offline) */}
                <TabsContent value="chapters" className="pt-3 space-y-4">
                  {segments.length === 0 ? (
                    <p className="text-xs text-muted-foreground text-center py-6">
                      Load a transcript to automatically generate chapter markers and quotable clip suggestions locally.
                    </p>
                  ) : (
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                      <div className="space-y-2">
                        <h4 className="text-xs font-semibold flex items-center gap-1.5">
                          <BookOpen className="w-3.5 h-3.5 text-primary" />
                          Auto Chapters ({localChapters.length})
                        </h4>
                        <div className="space-y-1.5">
                          {localChapters.map((ch, idx) => (
                            <button
                              key={idx}
                              type="button"
                              onClick={() => handleSeek(ch.start)}
                              className="w-full text-left rounded-lg border border-border bg-surface/50 hover:border-primary/40 p-2 transition-colors"
                            >
                              <div className="flex items-center gap-2">
                                <span className="font-mono text-3xs text-primary">
                                  {formatDisplayTime(ch.start)}
                                </span>
                                <span className="text-xs font-medium truncate">{ch.title}</span>
                              </div>
                            </button>
                          ))}
                        </div>
                      </div>

                      <div className="space-y-2">
                        <h4 className="text-xs font-semibold flex items-center gap-1.5">
                          <Quote className="w-3.5 h-3.5 text-secondary" />
                          Suggested Quote Clips ({localQuotes.length})
                        </h4>
                        {localQuotes.length === 0 ? (
                          <p className="text-xs text-muted-foreground">
                            No standout quote hooks detected yet.
                          </p>
                        ) : (
                          <div className="space-y-1.5">
                            {localQuotes.map((q, idx) => (
                              <div
                                key={idx}
                                className="rounded-lg border border-border bg-surface/50 p-2 space-y-1"
                              >
                                <div className="flex items-center justify-between gap-2">
                                  <Badge variant="outline" className="text-3xs">
                                    {q.reason}
                                  </Badge>
                                  <button
                                    type="button"
                                    className="text-3xs text-primary hover:underline font-mono"
                                    onClick={() => {
                                      setClipRange({ start: q.start, end: q.end });
                                      handleSeek(q.start);
                                    }}
                                  >
                                    Select {formatDisplayTime(q.start)}–{formatDisplayTime(q.end)}
                                  </button>
                                </div>
                                <p className="text-2xs text-foreground/90 line-clamp-2">
                                  &ldquo;{q.text}&rdquo;
                                </p>
                              </div>
                            ))}
                          </div>
                        )}
                      </div>
                    </div>
                  )}
                </TabsContent>

                {/* BYOK AI Summary & Hooks Tab */}
                <TabsContent value="ai" className="pt-3 space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <p className="text-xs text-muted-foreground">
                      {hasAnyByokKey
                        ? 'Uses your configured ClipSafe BYOK AI key directly from the browser.'
                        : 'Configure an OpenAI, Gemini, or Anthropic key in the Editor AI Assistant panel to unlock AI summaries & viral hooks.'}
                    </p>
                    <Button
                      type="button"
                      size="sm"
                      className="h-8 text-xs gap-1.5"
                      disabled={segments.length === 0 || !hasAnyByokKey || aiInsightsLoading}
                      onClick={handleGenerateAiInsights}
                    >
                      {aiInsightsLoading ? (
                        <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      ) : (
                        <Sparkles className="w-3.5 h-3.5" />
                      )}
                      Generate Summary &amp; Hooks
                    </Button>
                  </div>

                  {pendingAiConsentProvider && (
                    <div
                      data-testid="video-link-ai-consent-card"
                      className="rounded-lg border border-amber-500/40 bg-amber-500/5 p-3 space-y-2.5 text-xs"
                    >
                      <div className="flex items-center gap-1.5 font-semibold text-amber-500">
                        <AlertCircle className="w-3.5 h-3.5 flex-shrink-0" aria-hidden="true" />
                        Cloud AI Consent Required
                      </div>
                      <p className="text-muted-foreground leading-relaxed">
                        Sending up to <strong>18,000 characters</strong> of your transcript text and video title directly from your browser to{' '}
                        <strong>{AI_PROVIDER_META[pendingAiConsentProvider].apiName}</strong>. No ClipSafe server is involved.
                      </p>
                      <div className="flex items-center justify-end gap-2">
                        <Button
                          type="button"
                          variant="ghost"
                          size="sm"
                          className="h-7 px-2.5 text-xs"
                          onClick={() => setPendingAiConsentProvider(null)}
                        >
                          Cancel
                        </Button>
                        <Button
                          type="button"
                          size="sm"
                          className="h-7 px-3 text-xs"
                          onClick={() => { void handleApproveAiConsent(); }}
                        >
                          Approve &amp; Send to {AI_PROVIDER_META[pendingAiConsentProvider].shortName}
                        </Button>
                      </div>
                    </div>
                  )}

                  {aiInsightsError && (
                    <div role="alert" className="rounded-lg border border-destructive/30 bg-destructive/10 p-2.5 text-xs text-destructive">
                      {aiInsightsError}
                    </div>
                  )}

                  {aiInsights && (
                    <div className="rounded-lg border border-border bg-surface/50 p-3 text-xs whitespace-pre-wrap leading-relaxed max-h-64 overflow-y-auto">
                      {aiInsights}
                    </div>
                  )}
                </TabsContent>
              </Tabs>
            </div>
          </div>
        </div>
        </ToolPageShell>
      </main>
    </div>
  );
}
