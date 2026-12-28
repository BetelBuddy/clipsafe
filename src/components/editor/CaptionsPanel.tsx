import { useState, useRef, useCallback, useMemo, useEffect, memo, useId } from 'react';
import { useShallow } from 'zustand/react/shallow';
import { useCaptionsStore, generateSRT, CaptionWord } from '@/stores/captionsStore';
import { useEditorStore } from '@/stores/editorStore';
import { useAiStore } from '@/stores/aiStore';
import { transcribeMedia, resolveTranscriptionProvider } from '@/lib/transcribe';
import { parseSubtitleText, generateVTT } from '@/lib/mediaImport';
import {
  WHISPER_MODELS,
  LocalWhisperClient,
  decodeAudioTo16kMono,
} from '@/lib/videoLink/localWhisper';
import {
  mapWhisperSegmentsToCaptions,
  applyCaptionCutsToTimeline,
} from '@/lib/localCaptions';
import { Button } from '@/components/ui/button';
import { ScrollArea } from '@/components/ui/scroll-area';
import { Badge } from '@/components/ui/badge';
import { Progress } from '@/components/ui/progress';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { ToggleGroup, ToggleGroupItem } from '@/components/ui/toggle-group';
import {
  Mic, Trash2, RotateCcw, Sparkles, Download, Scissors,
  AlertCircle, Loader2, Wand2, Volume2, VolumeX, Upload, ShieldAlert, Cpu, Cloud, X,
} from 'lucide-react';
import { toast } from 'sonner';
import { cn } from '@/lib/utils';

type CaptionEngine = 'local' | 'cloud';

const CaptionWordButton = memo(function CaptionWordButton({
  word,
  isSelected,
  onWordClick,
}: {
  word: CaptionWord;
  isSelected: boolean;
  onWordClick: (word: CaptionWord, e: React.MouseEvent) => void;
}) {
  const isActive = useEditorStore((s) => s.playhead >= word.start && s.playhead < word.end);

  return (
    <button
      type="button"
      aria-pressed={isSelected}
      onClick={(e) => onWordClick(word, e)}
      className={cn(
        'px-1 py-0.5 rounded text-xs transition-all cursor-pointer hover:ring-1 hover:ring-primary/30',
        word.type === 'filler' && !word.deleted && 'bg-orange-500/20 text-orange-300',
        word.type === 'silence' && !word.deleted && 'bg-muted/50 text-muted-foreground italic text-3xs',
        word.type === 'punctuation' && 'text-muted-foreground',
        word.deleted && 'line-through opacity-40 bg-destructive/10 text-destructive',
        isActive && !word.deleted && 'bg-primary/30 text-primary-foreground ring-1 ring-primary',
        isSelected && 'ring-2 ring-accent-foreground bg-accent/50',
        !word.deleted && word.type === 'word' && !isActive && !isSelected && 'text-foreground',
      )}
      title={`${word.start.toFixed(2)}s – ${word.end.toFixed(2)}s | ${word.type} | conf: ${(word.confidence * 100).toFixed(0)}%\nShift+click to multi-select`}
    >
      {word.text}
    </button>
  );
});

export function CaptionsPanel() {
  const baseId = useId();
  const {
    segments, loading, error, sourceClipId,
    setSegments, setLoading, setError, deleteWords, restoreWords,
    removeAllFillers, removeAllSilences, restoreAll, autoClean, clear,
  } = useCaptionsStore();
  const { clips, mediaFiles, setPlayhead, selection } = useEditorStore(
    useShallow((s) => ({
      clips: s.clips,
      mediaFiles: s.mediaFiles,
      setPlayhead: s.setPlayhead,
      selection: s.selection,
    }))
  );
  const [selectedWords, setSelectedWords] = useState<Set<string>>(new Set());
  const [engine, setEngine] = useState<CaptionEngine>('local');
  const [whisperModelId, setWhisperModelId] = useState<string>(WHISPER_MODELS[0].id);
  const [progressPct, setProgressPct] = useState<number>(0);
  const [progressStatus, setProgressStatus] = useState<string>('');
  const [showConsentCard, setShowConsentCard] = useState(false);
  const wordsRef = useRef<HTMLDivElement>(null);
  const abortControllerRef = useRef<AbortController | null>(null);
  const whisperClientRef = useRef<LocalWhisperClient | null>(null);

  const persistKeys = useAiStore((s) => s.persistKeys);
  const setTranscriptionConsent = useAiStore((s) => s.setTranscriptionConsent);
  const transcriptionConsent = useAiStore((s) => s.transcriptionConsent);
  const resolvedProvider = resolveTranscriptionProvider();

  useEffect(() => {
    return () => {
      abortControllerRef.current?.abort();
      whisperClientRef.current?.terminate();
      whisperClientRef.current = null;
    };
  }, []);

  const selectedClip = selection.length === 1 ? clips[selection[0]] : null;
  const hasSegments = segments.length > 0;
  const { totalWords, deletedWords, fillerCount, silenceCount } = useMemo(() => {
    let total = 0;
    let deleted = 0;
    let fillers = 0;
    let silences = 0;
    for (const s of segments) {
      total += s.words.length;
      for (const w of s.words) {
        if (w.deleted) deleted++;
        if (w.type === 'filler') fillers++;
        if (w.type === 'silence') silences++;
      }
    }
    return { totalWords: total, deletedWords: deleted, fillerCount: fillers, silenceCount: silences };
  }, [segments]);

  const handleCancelTranscription = useCallback(() => {
    abortControllerRef.current?.abort();
    abortControllerRef.current = null;
    whisperClientRef.current?.terminate();
    whisperClientRef.current = null;
    setLoading(false);
    setProgressPct(0);
    setProgressStatus('');
    toast.info('Transcription cancelled');
  }, [setLoading]);

  const runLocalWhisperTranscribe = useCallback(async () => {
    const clip = selectedClip || (Object.values(clips).length > 0 ? Object.values(clips)[0] : null);
    if (!clip) {
      toast.error('No clip to transcribe. Import a video first.');
      return;
    }

    const media = mediaFiles.find((m) => m.id === clip.sourceFileId);
    if (!media) {
      toast.error('Media file not found.');
      return;
    }

    const controller = new AbortController();
    abortControllerRef.current = controller;
    setLoading(true);
    setError(null);
    setProgressPct(5);
    setProgressStatus('Preparing local audio...');

    try {
      const mediaBlob: Blob =
        media.file instanceof Blob && media.file.size > 0
          ? media.file
          : await (await fetch(media.url, { signal: controller.signal })).blob();

      if (controller.signal.aborted) return;

      const { samples, duration } = await decodeAudioTo16kMono(
        mediaBlob,
        (status) => setProgressStatus(status),
        controller.signal,
      );

      if (controller.signal.aborted) return;

      setProgressPct(15);
      setProgressStatus('Loading on-device Whisper model...');

      if (!whisperClientRef.current) {
        whisperClientRef.current = new LocalWhisperClient();
      }

      const { segments: rawSegments } = await whisperClientRef.current.transcribeAudio({
        audio: samples,
        duration: duration || media.duration,
        modelId: whisperModelId,
        signal: controller.signal,
        onProgress: (ev) => {
          setProgressStatus(ev.status);
          if (ev.phase === 'downloading') {
            setProgressPct(Math.max(15, Math.min(70, Math.round(15 + ev.progress * 0.55))));
          } else if (ev.phase === 'ready') {
            setProgressPct(72);
          } else if (ev.phase === 'transcribing') {
            setProgressPct(Math.max(72, Math.min(99, Math.round(72 + ev.progress * 0.27))));
          } else if (typeof ev.progress === 'number' && ev.progress > 0) {
            setProgressPct(Math.min(99, ev.progress));
          }
        },
      });

      if (controller.signal.aborted) return;

      const mapped = mapWhisperSegmentsToCaptions(rawSegments);
      if (mapped.length === 0 || mapped.every((s) => s.words.length === 0)) {
        setError('No speech detected in this media. The file may not contain any spoken audio.');
        setLoading(false);
        return;
      }

      setProgressPct(100);
      setSegments(mapped, clip.id);
      setLoading(false);
      setProgressStatus('');
      toast.success(`Transcribed ${mapped.reduce((s, seg) => s + seg.words.length, 0)} words locally`);
    } catch (err) {
      if (controller.signal.aborted || (err instanceof Error && /cancelled/i.test(err.message))) {
        setLoading(false);
        setProgressPct(0);
        setProgressStatus('');
        return;
      }
      const msg = err instanceof Error ? err.message : 'Local Whisper transcription failed';
      setError(msg);
      setLoading(false);
      setProgressPct(0);
      setProgressStatus('');
      toast.error(msg);
    } finally {
      if (abortControllerRef.current === controller) {
        abortControllerRef.current = null;
      }
    }
  }, [selectedClip, clips, mediaFiles, whisperModelId, setSegments, setLoading, setError]);

  const runCloudTranscribe = useCallback(async () => {
    const clip = selectedClip || (Object.values(clips).length > 0 ? Object.values(clips)[0] : null);
    if (!clip) {
      toast.error('No clip to transcribe. Import a video first.');
      return;
    }

    const media = mediaFiles.find((m) => m.id === clip.sourceFileId);
    if (!media) {
      toast.error('Media file not found.');
      return;
    }

    setLoading(true);
    setError(null);
    setProgressPct(25);
    setProgressStatus('Uploading 16 kHz mono WAV to cloud API...');
    try {
      const result = await transcribeMedia(media.url, media.name);
      if (result.length === 0 || result.every((s) => s.words.length === 0)) {
        setError('No speech detected in this media. The file may not contain any spoken audio.');
        setLoading(false);
        return;
      }
      setSegments(result, clip.id);
      setLoading(false);
      setProgressPct(100);
      setProgressStatus('');
      toast.success(`Transcribed ${result.reduce((s, seg) => s + seg.words.length, 0)} words`);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Transcription failed';
      setError(msg);
      setLoading(false);
      setProgressPct(0);
      setProgressStatus('');
      toast.error(msg);
    }
  }, [selectedClip, clips, mediaFiles, setSegments, setLoading, setError]);

  const handleTranscribe = useCallback(() => {
    if (engine === 'local') {
      setShowConsentCard(false);
      void runLocalWhisperTranscribe();
      return;
    }
    const plan = resolveTranscriptionProvider();
    if (!plan.consented) {
      setShowConsentCard(true);
      return;
    }
    void runCloudTranscribe();
  }, [engine, runLocalWhisperTranscribe, runCloudTranscribe]);

  const handleApproveAndTranscribe = useCallback(() => {
    const plan = resolveTranscriptionProvider();
    setTranscriptionConsent(plan.provider, true);
    setShowConsentCard(false);
    void runCloudTranscribe();
  }, [setTranscriptionConsent, runCloudTranscribe]);

  const handleWordClick = useCallback((word: CaptionWord, e: React.MouseEvent) => {
    if (e.shiftKey) {
      setSelectedWords((prev) => {
        const next = new Set(prev);
        if (next.has(word.id)) next.delete(word.id);
        else next.add(word.id);
        return next;
      });
    } else {
      setPlayhead(word.start);
      setSelectedWords(new Set());
    }
  }, [setPlayhead]);

  const handleDeleteSelected = useCallback(() => {
    if (selectedWords.size > 0) {
      deleteWords(Array.from(selectedWords));
      setSelectedWords(new Set());
      toast.success(`Deleted ${selectedWords.size} words`);
    }
  }, [selectedWords, deleteWords]);

  const handleRestoreSelected = useCallback(() => {
    if (selectedWords.size > 0) {
      restoreWords(Array.from(selectedWords));
      setSelectedWords(new Set());
    }
  }, [selectedWords, restoreWords]);

  const handleExportSRT = useCallback(() => {
    const srt = generateSRT(segments);
    if (!srt) {
      toast.error('No active words to export');
      return;
    }
    const blob = new Blob([srt], { type: 'text/srt' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'captions.srt';
    a.click();
    URL.revokeObjectURL(url);
    toast.success('SRT exported');
  }, [segments]);

  const handleExportVTT = useCallback(() => {
    const vtt = generateVTT(segments);
    if (!vtt) {
      toast.error('No active words to export');
      return;
    }
    const blob = new Blob([vtt], { type: 'text/vtt' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'captions.vtt';
    a.click();
    URL.revokeObjectURL(url);
    toast.success('VTT exported');
  }, [segments]);

  const handleImportSubtitles = useCallback(async (file?: File) => {
    if (!file) return;
    const text = await file.text();
    const parsed = parseSubtitleText(text);
    if (parsed.length === 0) {
      toast.error('No valid subtitle cues found in file');
      return;
    }
    setSegments(parsed, selectedClip?.id || 'imported-subtitles');
    toast.success(`Imported captions from ${file.name}`);
  }, [selectedClip, setSegments]);

  const handleApplyToTimeline = useCallback(() => {
    if (!sourceClipId) return;
    const result = applyCaptionCutsToTimeline(sourceClipId, segments);
    if (result.error) {
      toast.error(result.error);
      return;
    }
    if (result.cutsApplied === 0) {
      toast.info('No deleted words to cut');
      return;
    }
    toast.success(`Applied ${result.cutsApplied} cut${result.cutsApplied === 1 ? '' : 's'} to timeline`);
  }, [sourceClipId, segments]);

  // Empty state
  if (!hasSegments && !loading && !error) {
    return (
      <div className="h-full flex flex-col bg-card">
        <div className="h-8 border-b border-border flex items-center px-3 gap-2 flex-shrink-0">
          <Mic className="w-3.5 h-3.5 text-primary" />
          <span className="text-xs font-medium">Captions</span>
        </div>
        <div className="flex-1 flex flex-col items-center justify-center p-5 text-center gap-3.5 overflow-y-auto">
          <div className="w-12 h-12 rounded-2xl bg-primary/10 flex items-center justify-center">
            <Mic className="w-6 h-6 text-primary" />
          </div>
          <div>
            <h3 className="text-sm font-semibold text-foreground mb-1">Auto-Captions &amp; Text Editing</h3>
            <p className="text-xs text-muted-foreground max-w-[260px]">
              Generate captions 100% on-device with Whisper (no API key required) or use your own Cloud BYOK key.
            </p>
          </div>

          {/* Engine Selector */}
          <div className="w-full max-w-[290px] space-y-2 text-left">
            <ToggleGroup
              type="single"
              variant="unstyled"
              size="none"
              value={engine}
              onValueChange={(val) => {
                if (val === 'local' || val === 'cloud') {
                  setEngine(val);
                  if (val === 'local') setShowConsentCard(false);
                }
              }}
              aria-label="Caption engine"
              className="grid grid-cols-2 gap-1.5"
            >
              <ToggleGroupItem
                value="local"
                className={cn(
                  'flex items-center justify-center gap-1.5 px-2 py-1.5 rounded-md border text-3xs font-medium transition-colors',
                  engine === 'local'
                    ? 'border-primary bg-primary/15 text-foreground'
                    : 'border-border bg-muted/20 text-muted-foreground hover:text-foreground',
                )}
              >
                <Cpu className="w-3 h-3 shrink-0" aria-hidden="true" />
                On-Device Whisper (Free &amp; Private)
              </ToggleGroupItem>
              <ToggleGroupItem
                value="cloud"
                className={cn(
                  'flex items-center justify-center gap-1.5 px-2 py-1.5 rounded-md border text-3xs font-medium transition-colors',
                  engine === 'cloud'
                    ? 'border-primary bg-primary/15 text-foreground'
                    : 'border-border bg-muted/20 text-muted-foreground hover:text-foreground',
                )}
              >
                <Cloud className="w-3 h-3 shrink-0" aria-hidden="true" />
                Cloud API (BYOK)
              </ToggleGroupItem>
            </ToggleGroup>

            {engine === 'local' && (
              <div>
                <label htmlFor={`${baseId}-whisper-model`} className="text-3xs text-muted-foreground block mb-1">
                  Whisper Model
                </label>
                <Select value={whisperModelId} onValueChange={setWhisperModelId}>
                  <SelectTrigger id={`${baseId}-whisper-model`} className="h-7 text-xs">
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
            )}
          </div>

          {engine === 'cloud' && showConsentCard && (
            <div
              data-testid="cloud-transcription-consent-card"
              className="w-full max-w-[290px] rounded-lg border border-amber-500/40 bg-amber-500/5 p-3 text-left space-y-2.5"
            >
              <div className="flex items-center gap-1.5 text-xs font-semibold text-amber-500">
                <ShieldAlert className="w-3.5 h-3.5 flex-shrink-0" aria-hidden="true" />
                Cloud Transcription Consent
              </div>
              <dl className="space-y-1 text-2xs text-muted-foreground">
                <div className="flex justify-between gap-2">
                  <dt className="font-medium text-foreground/80">Destination:</dt>
                  <dd className="text-right">{resolvedProvider.providerApiName}</dd>
                </div>
                <div className="flex justify-between gap-2">
                  <dt className="font-medium text-foreground/80">Payload:</dt>
                  <dd className="text-right">16 kHz mono WAV audio</dd>
                </div>
                <div className="flex justify-between gap-2">
                  <dt className="font-medium text-foreground/80">Key storage:</dt>
                  <dd className="text-right">
                    {persistKeys ? 'Persistent (localStorage)' : 'Session only (clears on close)'}
                  </dd>
                </div>
                <div className="flex justify-between gap-2">
                  <dt className="font-medium text-foreground/80">Cross-provider failover:</dt>
                  <dd className="text-right">
                    {transcriptionConsent.gemini && transcriptionConsent.openai
                      ? 'Enabled (both providers consented)'
                      : 'Disabled (single provider only)'}
                  </dd>
                </div>
              </dl>
              <div className="flex gap-1.5 pt-1">
                <Button
                  type="button"
                  size="sm"
                  className="flex-1 h-7 text-2xs"
                  onClick={handleApproveAndTranscribe}
                >
                  Approve &amp; Transcribe
                </Button>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  className="h-7 text-2xs"
                  onClick={() => setShowConsentCard(false)}
                >
                  Cancel
                </Button>
              </div>
            </div>
          )}
          <div className="flex flex-col gap-2 items-center">
            <Button
              onClick={handleTranscribe}
              disabled={Object.keys(clips).length === 0}
              className="gap-2"
              size="sm"
            >
              <Sparkles className="w-4 h-4" />
              Transcribe Video
            </Button>
            <label className="cursor-pointer">
              <Button variant="outline" size="sm" className="gap-1.5 pointer-events-none text-xs">
                <Upload className="w-3.5 h-3.5" /> Import SRT / VTT
              </Button>
              <input
                type="file"
                accept=".srt,.vtt"
                className="hidden"
                onChange={(e) => { handleImportSubtitles(e.target.files?.[0]); e.currentTarget.value = ''; }}
              />
            </label>
          </div>
          {Object.keys(clips).length === 0 && (
            <p className="text-xs text-muted-foreground">Import a video first</p>
          )}
        </div>
      </div>
    );
  }

  return (
    <div className="h-full flex flex-col bg-card">
      {/* Header */}
      <div className="h-8 border-b border-border flex items-center px-3 gap-2 flex-shrink-0">
        <Mic className="w-3.5 h-3.5 text-primary" />
        <span className="text-xs font-medium">Captions</span>
        <div className="flex-1" />
        {hasSegments && (
          <span className="text-3xs text-muted-foreground">
            {totalWords - deletedWords}/{totalWords} words
          </span>
        )}
      </div>

      {/* Loading state with live progress bar + Cancel */}
      {loading && (
        <div className="flex-1 flex flex-col items-center justify-center gap-3 p-6">
          <Loader2 className="w-8 h-8 text-primary animate-spin" />
          <div className="text-center w-full max-w-[260px] space-y-2">
            <p className="text-sm font-medium">
              {engine === 'local' ? 'Transcribing On-Device...' : 'Transcribing via Cloud API...'}
            </p>
            <Progress value={progressPct} className="h-2" />
            <p className="text-xs text-muted-foreground">
              {progressStatus || 'Extracting audio and processing...'} ({progressPct}%)
            </p>
          </div>
          {engine === 'local' && (
            <Button
              type="button"
              variant="outline"
              size="sm"
              className="gap-1.5 text-xs"
              onClick={handleCancelTranscription}
            >
              <X className="w-3.5 h-3.5" aria-hidden="true" />
              Cancel
            </Button>
          )}
        </div>
      )}

      {/* Error state */}
      {error && !loading && (
        <div className="flex-1 flex flex-col items-center justify-center gap-3 p-6">
          <AlertCircle className="w-8 h-8 text-destructive" />
          <p className="text-xs text-center text-muted-foreground max-w-[240px]">{error}</p>
          <Button variant="outline" size="sm" onClick={handleTranscribe} className="gap-1">
            <RotateCcw className="w-3.5 h-3.5" /> Retry
          </Button>
        </div>
      )}

      {/* Transcript */}
      {hasSegments && !loading && (
        <>
          {/* Action bar */}
          <div className="border-b border-border px-2 py-1.5 flex flex-wrap gap-1">
            <Button variant="outline" size="sm" className="h-6 text-3xs gap-1" onClick={removeAllFillers} title={`Remove ${fillerCount} fillers`}>
              <VolumeX className="w-3 h-3" /> Fillers ({fillerCount})
            </Button>
            <Button variant="outline" size="sm" className="h-6 text-3xs gap-1" onClick={removeAllSilences} title={`Remove ${silenceCount} silences`}>
              <Volume2 className="w-3 h-3" /> Silences ({silenceCount})
            </Button>
            <Button variant="outline" size="sm" className="h-6 text-3xs gap-1" onClick={autoClean}>
              <Wand2 className="w-3 h-3" /> Auto-Clean
            </Button>
            <Button variant="outline" size="sm" className="h-6 text-3xs gap-1" onClick={restoreAll}>
              <RotateCcw className="w-3 h-3" /> Restore
            </Button>
            <div className="flex-1" />
            <Button variant="outline" size="sm" className="h-6 text-3xs gap-1" onClick={handleExportSRT}>
              <Download className="w-3 h-3" /> SRT
            </Button>
            <Button variant="outline" size="sm" className="h-6 text-3xs gap-1" onClick={handleExportVTT}>
              <Download className="w-3 h-3" /> VTT
            </Button>
            <Button variant="default" size="sm" className="h-6 text-3xs gap-1" onClick={handleApplyToTimeline} disabled={deletedWords === 0}>
              <Scissors className="w-3 h-3" /> Apply Cuts ({deletedWords})
            </Button>
          </div>

          {/* Selected words actions */}
          {selectedWords.size > 0 && (
            <div className="border-b border-border px-2 py-1 flex items-center gap-1 bg-accent/30">
              <span className="text-3xs text-muted-foreground">{selectedWords.size} selected</span>
              <Button variant="ghost" size="sm" className="h-5 text-3xs gap-1" onClick={handleDeleteSelected}>
                <Trash2 className="w-3 h-3" /> Delete
              </Button>
              <Button variant="ghost" size="sm" className="h-5 text-3xs gap-1" onClick={handleRestoreSelected}>
                <RotateCcw className="w-3 h-3" /> Restore
              </Button>
              <Button variant="ghost" size="sm" className="h-5 text-3xs" onClick={() => setSelectedWords(new Set())}>
                Clear
              </Button>
            </div>
          )}

          {/* Words */}
          <ScrollArea className="flex-1" ref={wordsRef}>
            <div className="p-3 space-y-3">
              {segments.map((segment) => (
                <div key={segment.id}>
                  <div className="flex items-center gap-2 mb-1.5">
                    <Badge variant="secondary" className="text-3xs h-4 px-1.5">
                      {segment.speaker}
                    </Badge>
                    <span className="text-3xs text-muted-foreground">
                      {segment.start.toFixed(1)}s – {segment.end.toFixed(1)}s
                    </span>
                  </div>
                  <div className="flex flex-wrap gap-0.5">
                    {segment.words.map((word) => (
                      <CaptionWordButton
                        key={word.id}
                        word={word}
                        isSelected={selectedWords.has(word.id)}
                        onWordClick={handleWordClick}
                      />
                    ))}
                  </div>
                </div>
              ))}
            </div>
          </ScrollArea>

          {/* Footer */}
          <div className="border-t border-border px-3 py-1.5 flex items-center gap-2">
            <Button variant="ghost" size="sm" className="h-6 text-3xs gap-1" onClick={handleTranscribe}>
              <RotateCcw className="w-3 h-3" /> Re-transcribe
            </Button>
            <div className="flex-1" />
            <Button variant="ghost" size="sm" className="h-6 text-3xs text-destructive gap-1" onClick={clear}>
              <Trash2 className="w-3 h-3" /> Clear
            </Button>
          </div>
        </>
      )}
    </div>
  );
}
