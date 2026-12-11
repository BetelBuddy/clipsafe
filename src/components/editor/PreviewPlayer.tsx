import { useRef, useEffect, useState, useCallback, memo } from 'react';
import { useShallow } from 'zustand/react/shallow';
import { useEditorStore } from '@/stores/editorStore';
import { useCaptionsStore } from '@/stores/captionsStore';
import { useKeyframeStore } from '@/stores/keyframeStore';
import { Play, Pause, SkipBack, SkipForward, Volume2, VolumeX, Maximize, Minimize, Upload, Film } from 'lucide-react';
import { Button, IconButton } from '@/components/ui/button';
import { Slider } from '@/components/ui/slider';
import { formatTimecode } from '@/lib/ffmpeg';
import { buildMediaFiles } from '@/lib/mediaImport';
import { CaptionOverlay } from './CaptionOverlay';
import { DEFAULT_CAPTION_STYLE, type CaptionStyle } from '@/lib/captionStyles';
import { CaptionPropertiesPanel } from './CaptionPropertiesPanel';

const PLAYBACK_RATES = [0.25, 0.5, 0.75, 1, 1.25, 1.5, 2];

/** Renders live text overlays from clip filters on top of the video */
function TextOverlays({ clipId }: { clipId: string }) {
  const clip = useEditorStore((s) => s.clips[clipId]);
  if (!clip) return null;

  const textFilters = clip.filters.filter((f) => f.type === 'text-overlay');
  if (textFilters.length === 0) return null;

  return (
    <>
      {textFilters.map((f) => {
        const text = (f.params.text as string) || '';
        const x = (f.params.x as number) ?? 50;
        const y = (f.params.y as number) ?? 400;
        const fontSize = (f.params.fontSize as number) ?? 24;
        const color = (f.params.color as string) || 'white';

        return (
          <div
            key={f.id}
            className="absolute pointer-events-none select-none"
            style={{
              left: `${Math.min(Math.max(x, 0), 100)}%`,
              top: `${Math.min(Math.max(y, 0), 100)}%`,
              transform: 'translate(-50%, -50%)',
              fontSize: `${Math.min(Math.max(fontSize, 8), 120)}px`,
              color,
              textShadow: '0 2px 8px rgba(0,0,0,0.8), 0 0 2px rgba(0,0,0,0.6)',
              fontWeight: 700,
              whiteSpace: 'nowrap',
              zIndex: 20,
            }}
          >
            {text}
          </div>
        );
      })}
    </>
  );
}

/** Leaf component for info bar timecode & frame display */
const PreviewInfoTimecode = memo(function PreviewInfoTimecode({ hasVideoMeta }: { hasVideoMeta: boolean }) {
  const playhead = useEditorStore((s) => s.playhead);
  return (
    <span className="text-[10px] font-mono text-muted-foreground">
      {formatTimecode(playhead)} {hasVideoMeta ? `· F${Math.floor(playhead * 30)}` : ''}
    </span>
  );
});

/** Leaf component for video scrubber slider */
const PreviewScrubber = memo(function PreviewScrubber({
  totalDuration,
  onScrub,
  onScrubEnd,
}: {
  totalDuration: number;
  onScrub: (values: number[]) => void;
  onScrubEnd: () => void;
}) {
  const playhead = useEditorStore((s) => s.playhead);
  return (
    <div className="px-3 pb-1">
      <Slider value={[playhead]} onValueChange={onScrub} onValueCommit={onScrubEnd} max={totalDuration} step={0.01} aria-label="Playback position" className="h-2" />
    </div>
  );
});

/** Leaf component for transport bar timecode */
const PreviewTransportTimecode = memo(function PreviewTransportTimecode({ totalDuration }: { totalDuration: number }) {
  const playhead = useEditorStore((s) => s.playhead);
  return (
    <span className="font-mono text-[10px] text-muted-foreground min-w-[80px]">
      {formatTimecode(playhead)} <span className="opacity-50">/ {formatTimecode(totalDuration)}</span>
    </span>
  );
});

/** Applies interpolated keyframe styles directly to the video element */
function applyKeyframeStyles(videoEl: HTMLVideoElement | null, clipId: string | null, playhead: number) {
  if (!videoEl) return;
  if (!clipId) {
    videoEl.style.transform = '';
    videoEl.style.opacity = '';
    videoEl.style.filter = '';
    return;
  }

  const { getClipProperties, getInterpolatedValue } = useKeyframeStore.getState();
  const properties = getClipProperties(clipId);
  if (properties.length === 0) {
    videoEl.style.transform = '';
    videoEl.style.opacity = '';
    videoEl.style.filter = '';
    return;
  }

  const props: Record<string, number> = {};
  for (const prop of properties) {
    props[prop] = getInterpolatedValue(clipId, prop, playhead);
  }

  const transforms: string[] = [];
  if (props.positionX !== undefined || props.positionY !== undefined) {
    transforms.push(`translate(${props.positionX ?? 0}px, ${props.positionY ?? 0}px)`);
  }
  if (props.scale !== undefined) transforms.push(`scale(${props.scale})`);
  if (props.rotation !== undefined) transforms.push(`rotate(${props.rotation}deg)`);

  videoEl.style.transform = transforms.length > 0 ? transforms.join(' ') : '';
  videoEl.style.opacity = props.opacity !== undefined ? String(props.opacity) : '';
  videoEl.style.filter = props.blur !== undefined ? `blur(${props.blur}px)` : '';
}

export function PreviewPlayer() {
  const videoRef = useRef<HTMLVideoElement>(null);
  const containerRef = useRef<HTMLDivElement>(null);
  const videoAreaRef = useRef<HTMLDivElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const scrubbingRef = useRef(false);
  const { setPlayhead, isPlaying, setPlaying, mediaFiles, playbackRate, setPlaybackRate, importMediaBatchToTimeline, selection, clips } = useEditorStore(
    useShallow((s) => ({
      setPlayhead: s.setPlayhead,
      isPlaying: s.isPlaying,
      setPlaying: s.setPlaying,
      mediaFiles: s.mediaFiles,
      playbackRate: s.playbackRate,
      setPlaybackRate: s.setPlaybackRate,
      importMediaBatchToTimeline: s.importMediaBatchToTimeline,
      selection: s.selection,
      clips: s.clips,
    }))
  );
  const hasCaptions = useCaptionsStore((s) => s.segments.length > 0);
  const keyframes = useKeyframeStore((s) => s.keyframes);
  const [volume, setVolume] = useState(1);
  const [muted, setMuted] = useState(false);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [videoMeta, setVideoMeta] = useState<{ w: number; h: number; dur: number } | null>(null);
  const [dragOver, setDragOver] = useState(false);
  const [captionStyle, setCaptionStyle] = useState<CaptionStyle>(DEFAULT_CAPTION_STYLE);
  const [showCaptionProps, setShowCaptionProps] = useState(false);

  const firstVideo = mediaFiles.find((f) => f.type === 'video');
  const src = firstVideo?.url;

  const selectedClipId = selection.length === 1 ? selection[0] : null;
  const hasTextOverlays = selectedClipId && clips[selectedClipId]?.filters.some(f => f.type === 'text-overlay');

  useEffect(() => {
    const v = videoRef.current;
    if (!v) return;
    if (isPlaying) v.play().catch(() => { });
    else v.pause();
  }, [isPlaying]);

  useEffect(() => {
    const v = videoRef.current;
    if (!v) return;
    v.playbackRate = playbackRate;
  }, [playbackRate]);

  // Sync external playhead seeks to videoRef without subscribing PreviewPlayer to playhead
  useEffect(() => {
    const syncVideoTime = (playhead: number, playing: boolean) => {
      const v = videoRef.current;
      if (!v || playing || scrubbingRef.current) return;
      if (Math.abs(v.currentTime - playhead) > 0.05) {
        v.currentTime = playhead;
      }
    };

    const initial = useEditorStore.getState();
    syncVideoTime(initial.playhead, initial.isPlaying);

    return useEditorStore.subscribe((state, prevState) => {
      if (state.playhead !== prevState.playhead || state.isPlaying !== prevState.isPlaying) {
        syncVideoTime(state.playhead, state.isPlaying);
      }
    });
  }, [src]);

  // Sync keyframe interpolation imperatively on playhead updates
  useEffect(() => {
    applyKeyframeStyles(videoRef.current, selectedClipId, useEditorStore.getState().playhead);

    return useEditorStore.subscribe((state, prevState) => {
      if (state.playhead !== prevState.playhead) {
        applyKeyframeStyles(videoRef.current, selectedClipId, state.playhead);
      }
    });
  }, [selectedClipId, keyframes, src]);

  useEffect(() => {
    const v = videoRef.current;
    if (v) { v.volume = muted ? 0 : volume; }
  }, [volume, muted]);

  useEffect(() => {
    const handler = () => setIsFullscreen(!!document.fullscreenElement);
    document.addEventListener('fullscreenchange', handler);
    return () => document.removeEventListener('fullscreenchange', handler);
  }, []);

  const handleTimeUpdate = () => {
    const v = videoRef.current;
    if (v && isPlaying && !scrubbingRef.current) setPlayhead(v.currentTime);
  };

  const handleLoadedMetadata = () => {
    const v = videoRef.current;
    if (v) setVideoMeta({ w: v.videoWidth, h: v.videoHeight, dur: v.duration });
  };

  const handleScrub = useCallback((values: number[]) => {
    const time = values[0];
    scrubbingRef.current = true;
    setPlayhead(time);
    const v = videoRef.current;
    if (v) v.currentTime = time;
  }, [setPlayhead]);

  const handleScrubEnd = useCallback(() => { scrubbingRef.current = false; }, []);

  const toggleFullscreen = useCallback(() => {
    if (document.fullscreenElement) {
      document.exitFullscreen().catch(() => { });
      return;
    }

    // Target the video element directly for native fullscreen — zero black bars
    const target = videoRef.current || videoAreaRef.current;
    if (!target) return;

    target.requestFullscreen({ navigationUI: 'hide' }).catch(() => {
      // Fallback to container if video element fullscreen fails
      videoAreaRef.current?.requestFullscreen().catch(() => { });
    });
  }, []);

  const handleImportFiles = useCallback(async (files: FileList | null) => {
    if (!files || files.length === 0) return;
    const mediaList = await buildMediaFiles(files);
    importMediaBatchToTimeline(mediaList);
  }, [importMediaBatchToTimeline]);

  const handleDrop = useCallback((e: React.DragEvent) => {
    e.preventDefault(); setDragOver(false);
    if (e.dataTransfer.files.length > 0) handleImportFiles(e.dataTransfer.files);
  }, [handleImportFiles]);

  const gcd = (a: number, b: number): number => b === 0 ? a : gcd(b, a % b);
  const aspectRatio = videoMeta ? `${Math.round(videoMeta.w / gcd(videoMeta.w, videoMeta.h))}:${Math.round(videoMeta.h / gcd(videoMeta.w, videoMeta.h))}` : '';
  const totalDuration = videoMeta?.dur || 0;

  return (
    <div ref={containerRef} className="h-full flex bg-background">
      {/* Main preview area */}
      <div className="flex-1 flex flex-col min-w-0">
        {/* Pure video area — NOTHING but the video, overlays, and captions */}
        <div
          ref={videoAreaRef}
          className="flex-1 flex items-center justify-center bg-muted/30 dark:bg-black relative overflow-hidden"
          onDrop={handleDrop}
          onDragOver={(e) => { e.preventDefault(); setDragOver(true); }}
          onDragLeave={() => setDragOver(false)}
        >
          {src ? (
            <>
              <video
                ref={videoRef}
                src={src}
                className="max-w-full max-h-full object-contain"
                onTimeUpdate={handleTimeUpdate}
                onEnded={() => setPlaying(false)}
                onLoadedMetadata={handleLoadedMetadata}
                onClick={() => setPlaying(!isPlaying)}
                muted={muted}
              />
              {/* Live text overlays from filters */}
              {selectedClipId && hasTextOverlays && (
                <TextOverlays clipId={selectedClipId} />
              )}
              {/* Caption overlay on video */}
              {hasCaptions && (
                <CaptionOverlay
                  captionStyle={captionStyle}
                  onStyleChange={setCaptionStyle}
                  onCaptionClick={() => setShowCaptionProps(true)}
                  containerRef={videoAreaRef}
                />
              )}
            </>
          ) : (
            <div
              className={`flex flex-col items-center justify-center gap-4 cursor-pointer w-full h-full transition-colors rounded-lg border-2 border-dashed ${dragOver ? 'border-primary bg-primary/5' : 'border-border hover:border-muted-foreground/40'
                }`}
              onClick={() => fileInputRef.current?.click()}
            >
              <div className="w-20 h-20 rounded-2xl bg-muted/50 flex items-center justify-center">
                <Upload className="w-10 h-10 text-muted-foreground" aria-hidden="true" />
              </div>
              <div className="text-center">
                <p className="text-sm font-medium text-foreground">Drop video here or click to import</p>
                <p className="text-xs text-muted-foreground mt-1">MP4, WebM, MOV, AVI, MKV, MP3, WAV</p>
              </div>
              <Button
                type="button"
                variant="outline"
                size="sm"
                className="gap-2"
                onClick={(e) => {
                  e.stopPropagation();
                  fileInputRef.current?.click();
                }}
              >
                <Film className="w-4 h-4" aria-hidden="true" /> Choose File
              </Button>
              <input
                ref={fileInputRef}
                type="file"
                multiple
                accept="video/*,audio/*,image/*"
                tabIndex={-1}
                aria-hidden="true"
                className="hidden"
                onClick={(e) => e.stopPropagation()}
                onChange={(e) => { handleImportFiles(e.target.files); e.currentTarget.value = ''; }}
              />
            </div>
          )}

          {dragOver && src && (
            <div className="absolute inset-0 bg-primary/10 border-2 border-dashed border-primary rounded-lg flex items-center justify-center z-30">
              <p className="text-sm font-medium text-primary">Drop to import</p>
            </div>
          )}
        </div>

        {/* Everything below is OUTSIDE the video area */}
        {src && (
          <div className="bg-card border-t border-border flex-shrink-0">
            {/* Info bar: timecode left, resolution right */}
            <div className="flex items-center justify-between px-3 py-1">
              <PreviewInfoTimecode hasVideoMeta={!!videoMeta} />
              {videoMeta && (
                <span className="text-[10px] font-mono text-muted-foreground">
                  {aspectRatio} · {videoMeta.h}p
                </span>
              )}
            </div>

            {/* Scrubber bar */}
            {totalDuration > 0 && (
              <PreviewScrubber
                totalDuration={totalDuration}
                onScrub={handleScrub}
                onScrubEnd={handleScrubEnd}
              />
            )}

            {/* Transport controls */}
            <div className="px-3 py-1.5 flex items-center gap-1">
              <IconButton variant="ghost" className="h-7 w-7" aria-label="Jump to start" onClick={() => { setPlayhead(0); if (videoRef.current) videoRef.current.currentTime = 0; }}>
                <SkipBack className="w-3.5 h-3.5" aria-hidden="true" />
              </IconButton>
              <IconButton variant="ghost" className="h-8 w-8" aria-label={isPlaying ? 'Pause' : 'Play'} onClick={() => setPlaying(!isPlaying)}>
                {isPlaying ? <Pause className="w-4 h-4" aria-hidden="true" /> : <Play className="w-4 h-4" aria-hidden="true" />}
              </IconButton>
              <IconButton variant="ghost" className="h-7 w-7" aria-label="Jump to end" onClick={() => { const v = videoRef.current; if (v) { v.currentTime = v.duration; setPlayhead(v.duration); } }}>
                <SkipForward className="w-3.5 h-3.5" aria-hidden="true" />
              </IconButton>

              <PreviewTransportTimecode totalDuration={totalDuration} />

              <select
                value={playbackRate}
                onChange={(e) => setPlaybackRate(parseFloat(e.target.value))}
                aria-label="Playback speed"
                className="h-6 text-[10px] bg-transparent border border-border rounded px-1 text-muted-foreground cursor-pointer"
              >
                {PLAYBACK_RATES.map((r) => (
                  <option key={r} value={r}>{r}×</option>
                ))}
              </select>

              <div className="flex-1" />

              <IconButton variant="ghost" className="h-7 w-7" aria-label={muted ? 'Unmute' : 'Mute'} aria-pressed={muted} onClick={() => setMuted(!muted)}>
                {muted ? <VolumeX className="w-3.5 h-3.5" aria-hidden="true" /> : <Volume2 className="w-3.5 h-3.5" aria-hidden="true" />}
              </IconButton>
              <div className="w-16">
                <Slider value={[muted ? 0 : volume * 100]} onValueChange={([v]) => { setVolume(v / 100); setMuted(false); }} max={100} step={1} aria-label="Volume" aria-valuetext={`${Math.round(muted ? 0 : volume * 100)}%`} />
              </div>

              <IconButton variant="ghost" className="h-7 w-7" aria-label={isFullscreen ? 'Exit fullscreen' : 'Enter fullscreen'} onClick={toggleFullscreen}>
                {isFullscreen ? <Minimize className="w-3.5 h-3.5" aria-hidden="true" /> : <Maximize className="w-3.5 h-3.5" aria-hidden="true" />}
              </IconButton>
            </div>
          </div>
        )}
      </div>

      {/* Caption properties panel */}
      {showCaptionProps && hasCaptions && (
        <div className="w-[260px] border-l border-border flex-shrink-0 overflow-hidden">
          <CaptionPropertiesPanel
            style={captionStyle}
            onChange={setCaptionStyle}
            onClose={() => setShowCaptionProps(false)}
          />
        </div>
      )}
    </div>
  );
}
