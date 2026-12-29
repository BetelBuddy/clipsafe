import { useState, useRef, useCallback, useId } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  Upload,
  Link2,
  Youtube,
  FileText,
  ArrowRight,
  Loader2,
  ShieldCheck,
  AlertCircle,
} from 'lucide-react';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Badge } from '@/components/ui/badge';
import { Progress } from '@/components/ui/progress';
import { toast } from 'sonner';
import { useEditorStore } from '@/stores/editorStore';
import { useCaptionsStore } from '@/stores/captionsStore';
import { useLayoutStore } from '@/stores/layoutStore';
import { buildMediaFile } from '@/lib/mediaImport';
import { evaluateFileSizeGuard, evaluateFormatDecodeGuidance } from '@/lib/mediaGuards';
import { MediaGuardBanner } from '@/components/MediaGuardBanner';
import { parseMediaLink } from '@/lib/videoLink/urlParser';
import { fetchDirectMediaFile } from '@/lib/videoLink/mediaProcessor';
import { parseTranscriptAuto, toEditorCaptionSegments } from '@/lib/videoLink/transcriptParser';

interface MediaImportModalProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}

export function MediaImportModal({ open, onOpenChange }: MediaImportModalProps) {
  const baseId = useId();
  const urlInputId = `${baseId}-media-url`;
  const urlErrorId = `${baseId}-media-url-error`;
  const subtitleErrorId = `${baseId}-subtitle-error`;
  const navigate = useNavigate();
  const importAndAddToTimeline = useEditorStore((s) => s.importAndAddToTimeline);
  const setSegments = useCaptionsStore((s) => s.setSegments);
  const showCaptions = useLayoutStore((s) => s.showCaptions);
  const toggleShowCaptions = useLayoutStore((s) => s.toggleShowCaptions);

  const fileInputRef = useRef<HTMLInputElement>(null);
  const subtitleInputRef = useRef<HTMLInputElement>(null);

  const [mediaUrl, setMediaUrl] = useState('');
  const [fetching, setFetching] = useState(false);
  const [fetchProgress, setFetchProgress] = useState(0);
  const [urlError, setUrlError] = useState<string | null>(null);
  const [subtitleError, setSubtitleError] = useState<string | null>(null);
  const [guardFile, setGuardFile] = useState<{ file: File; decodeFailed: boolean } | null>(null);

  const handleLocalFiles = useCallback(
    async (files: FileList | null) => {
      if (!files || files.length === 0) return;
      let latestGuard: { file: File; decodeFailed: boolean } | null = null;
      for (const file of Array.from(files)) {
        const media = await buildMediaFile(file);
        importAndAddToTimeline(media);
        const sizeWarn = evaluateFileSizeGuard(file);
        const decodeFailed = media.type === 'video' && media.duration === 0 && media.width === 0;
        const fmtGuide = evaluateFormatDecodeGuidance(file, { decodeFailed });
        if (sizeWarn) toast.warning(sizeWarn.title, { description: sizeWarn.message });
        if (fmtGuide) toast.warning(fmtGuide.title, { description: fmtGuide.message });
        if (sizeWarn || fmtGuide) {
          latestGuard = { file, decodeFailed };
        }
      }
      setGuardFile(latestGuard);
      toast.success(`Imported ${files.length} file${files.length > 1 ? 's' : ''} to timeline`);
      onOpenChange(false);
    },
    [importAndAddToTimeline, onOpenChange],
  );

  const handleDirectUrlImport = useCallback(async () => {
    setUrlError(null);
    const parsed = parseMediaLink(mediaUrl);
    if (parsed.error) {
      setUrlError(parsed.error);
      return;
    }

    if (parsed.kind === 'youtube') {
      // Redirect to the full 100% browser-side YouTube & Video Link Transcript Studio
      onOpenChange(false);
      navigate(`/tools/video-link-transcript?url=${encodeURIComponent(parsed.normalizedUrl)}`);
      return;
    }

    setFetching(true);
    setFetchProgress(10);
    try {
      const file = await fetchDirectMediaFile(
        parsed.normalizedUrl,
        parsed.fileName || 'remote-media.mp4',
        (pct) => setFetchProgress(pct),
      );
      const media = await buildMediaFile(file);
      importAndAddToTimeline(media);
      toast.success(`Imported "${file.name}" directly in browser`);
      setMediaUrl('');
      onOpenChange(false);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Failed to fetch media URL';
      setUrlError(msg);
    } finally {
      setFetching(false);
      setFetchProgress(0);
    }
  }, [mediaUrl, importAndAddToTimeline, navigate, onOpenChange]);

  const handleSubtitleImport = useCallback(
    async (file: File | undefined) => {
      if (!file) return;
      setSubtitleError(null);
      const text = await file.text();
      const parsed = parseTranscriptAuto(text);
      if (parsed.length === 0) {
        const msg = 'Could not parse any transcript cues from this file. Check that it is valid .SRT, .VTT, or timestamped text.';
        setSubtitleError(msg);
        toast.error(msg);
        return;
      }
      const captionSegments = toEditorCaptionSegments(parsed);
      setSegments(captionSegments, 'subtitle-import');
      if (!showCaptions) toggleShowCaptions();
      toast.success(`Imported ${parsed.length} caption segments`);
      onOpenChange(false);
    },
    [setSegments, showCaptions, toggleShowCaptions, onOpenChange],
  );

  const openStudio = (strategy?: 'capture') => {
    const params = new URLSearchParams();
    if (mediaUrl.trim()) params.set('url', mediaUrl.trim());
    if (strategy) params.set('strategy', strategy);
    const qs = params.toString();
    onOpenChange(false);
    navigate(`/tools/video-link-transcript${qs ? `?${qs}` : ''}`);
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-[540px]">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            Import Media & Transcripts
            <Badge variant="secondary" className="text-3xs font-normal gap-1">
              <ShieldCheck className="w-3 h-3 text-emerald-500" />
              100% Browser-Side
            </Badge>
          </DialogTitle>
          <DialogDescription>
            Add local videos/audio, import CORS-enabled direct links, or launch the YouTube & Video Link Transcript Studio.
          </DialogDescription>
        </DialogHeader>

        <input
          ref={fileInputRef}
          type="file"
          multiple
          accept="video/*,audio/*,image/*"
          className="hidden"
          onChange={(e) => {
            handleLocalFiles(e.target.files);
            e.currentTarget.value = '';
          }}
        />

        <Tabs defaultValue="local" className="mt-2">
          <TabsList className="grid grid-cols-3 w-full">
            <TabsTrigger value="local" className="text-xs gap-1.5">
              <Upload className="w-3.5 h-3.5" /> Local Files
            </TabsTrigger>
            <TabsTrigger value="link" className="text-xs gap-1.5">
              <Link2 className="w-3.5 h-3.5" /> Video / YouTube Link
            </TabsTrigger>
            <TabsTrigger value="captions" className="text-xs gap-1.5">
              <FileText className="w-3.5 h-3.5" /> SRT / VTT
            </TabsTrigger>
          </TabsList>

          <TabsContent value="local" className="pt-4 space-y-3">
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              className="w-full rounded-xl border-2 border-dashed border-border hover:border-primary/60 hover:bg-surface-elevated/40 transition-colors p-8 flex flex-col items-center gap-2 text-center cursor-pointer"
            >
              <div className="w-12 h-12 rounded-xl bg-primary/10 text-primary flex items-center justify-center">
                <Upload className="w-6 h-6" />
              </div>
              <p className="text-sm font-medium">Choose video, audio, or image files</p>
              <p className="text-xs text-muted-foreground">
                MP4, WebM, MOV, MP3, WAV, M4A, PNG, JPG — processed locally with zero uploads
              </p>
            </button>
            {guardFile && (
              <MediaGuardBanner file={guardFile.file} decodeFailed={guardFile.decodeFailed} />
            )}
          </TabsContent>

          <TabsContent value="link" className="pt-4 space-y-4">
            <div className="space-y-2">
              <label htmlFor={urlInputId} className="text-xs font-medium text-muted-foreground">
                YouTube URL or Direct Video/Audio URL (.mp4, .webm, .mp3, .wav)
              </label>
              <div className="flex gap-2">
                <Input
                  id={urlInputId}
                  value={mediaUrl}
                  onChange={(e) => {
                    setMediaUrl(e.target.value);
                    setUrlError(null);
                  }}
                  aria-invalid={urlError ? 'true' : undefined}
                  aria-describedby={urlError ? urlErrorId : undefined}
                  placeholder="https://youtube.com/watch?v=... or https://example.com/clip.mp4"
                  className="text-xs"
                  onKeyDown={(e) => e.key === 'Enter' && handleDirectUrlImport()}
                />
                <Button size="sm" onClick={handleDirectUrlImport} disabled={fetching || !mediaUrl.trim()}>
                  {fetching ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : 'Import'}
                </Button>
              </div>
              {fetching && (
                <div className="space-y-1">
                  <Progress value={fetchProgress} className="h-1.5" />
                  <p className="text-2xs text-muted-foreground">Fetching media directly in browser ({fetchProgress}%)...</p>
                </div>
              )}
              {urlError && (
                <div
                  id={urlErrorId}
                  role="alert"
                  data-testid="media-import-recovery-banner"
                  className="rounded-lg bg-destructive/10 border border-destructive/30 p-2.5 text-xs text-destructive space-y-2"
                >
                  <div className="flex items-start gap-2">
                    <AlertCircle className="w-4 h-4 flex-shrink-0 mt-0.5" />
                    <span>{urlError}</span>
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      className="h-7 text-2xs text-foreground"
                      onClick={() => openStudio('capture')}
                    >
                      Use Tab Audio Capture
                    </Button>
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      className="h-7 text-2xs text-foreground"
                      onClick={() => fileInputRef.current?.click()}
                    >
                      Pick Local File
                    </Button>
                  </div>
                </div>
              )}
            </div>

            <div className="rounded-xl border border-primary/25 bg-primary/5 p-3.5 space-y-2.5">
              <div className="flex items-center gap-2">
                <Youtube className="w-4 h-4 text-primary" />
                <span className="text-xs font-semibold">YouTube & Video Link Transcript Studio</span>
              </div>
              <p className="text-2xs text-muted-foreground leading-relaxed">
                Transcribe YouTube links or direct URLs 100% locally using in-browser Whisper AI (WebGPU/WASM), BYO Piped/Invidious/Cobalt instances, or 1-click Tab Audio Capture — then send media + timed captions straight back here.
              </p>
              <Button size="sm" variant="default" className="w-full gap-1.5 text-xs" onClick={() => openStudio()}>
                Open Video Link & Transcript Studio <ArrowRight className="w-3.5 h-3.5" />
              </Button>
            </div>
          </TabsContent>

          <TabsContent value="captions" className="pt-4 space-y-3">
            <button
              type="button"
              onClick={() => subtitleInputRef.current?.click()}
              aria-invalid={subtitleError ? 'true' : undefined}
              aria-describedby={subtitleError ? subtitleErrorId : undefined}
              className="w-full rounded-xl border-2 border-dashed border-border hover:border-primary/60 hover:bg-surface-elevated/40 transition-colors p-8 flex flex-col items-center gap-2 text-center cursor-pointer"
            >
              <FileText className="w-7 h-7 text-primary" />
              <p className="text-sm font-medium">Import .SRT, .VTT, or Transcript .TXT</p>
              <p className="text-xs text-muted-foreground">
                Loads timed captions directly into the Editor&apos;s Captions Panel
              </p>
            </button>
            {subtitleError && (
              <div
                id={subtitleErrorId}
                role="alert"
                className="rounded-lg bg-destructive/10 border border-destructive/30 p-2.5 text-xs text-destructive flex items-start gap-2"
              >
                <AlertCircle className="w-4 h-4 flex-shrink-0 mt-0.5" aria-hidden="true" />
                <span>{subtitleError}</span>
              </div>
            )}
            <input
              ref={subtitleInputRef}
              type="file"
              accept=".srt,.vtt,.txt"
              className="hidden"
              onChange={(e) => {
                handleSubtitleImport(e.target.files?.[0]);
                e.currentTarget.value = '';
              }}
            />
          </TabsContent>
        </Tabs>
      </DialogContent>
    </Dialog>
  );
}
