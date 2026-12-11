import { useRef, useEffect, useState, useCallback, useMemo, memo } from 'react';
import { useShallow } from 'zustand/react/shallow';
import {
  useEditorStore,
  ASPECT_RATIO_DIMENSIONS,
  DEFAULT_CLIP_TRANSFORM,
  type AspectRatio,
  type Clip,
  type FilterConfig,
} from '@/stores/editorStore';
import { useCaptionsStore } from '@/stores/captionsStore';
import { useKeyframeStore } from '@/stores/keyframeStore';
import {
  Play, Pause, SkipBack, SkipForward, ChevronLeft, ChevronRight,
  Volume2, VolumeX, Maximize, Minimize, Upload, Film, RotateCcw, Move,
} from 'lucide-react';
import { Button, IconButton } from '@/components/ui/button';
import { Slider } from '@/components/ui/slider';
import { formatTimecode } from '@/lib/ffmpeg';
import { buildMediaFiles, isSubtitleFile, parseSubtitleText } from '@/lib/mediaImport';
import { CaptionOverlay } from './CaptionOverlay';
import { DEFAULT_CAPTION_STYLE, type CaptionStyle } from '@/lib/captionStyles';
import { CaptionPropertiesPanel } from './CaptionPropertiesPanel';
import { cn } from '@/lib/utils';
import { toast } from 'sonner';

const PLAYBACK_RATES = [0.25, 0.5, 0.75, 1, 1.25, 1.5, 2];
const ASPECT_RATIOS: AspectRatio[] = ['16:9', '9:16', '1:1', '4:5'];

/** Convert clip FilterConfig array into live CSS filter string + vignette intensity */
export function buildCssFilterString(filters: FilterConfig[], extraBlur = 0): { cssFilter: string; vignette: number } {
  const parts: string[] = [];
  let vignette = 0;

  for (const f of filters) {
    const p = f.params;
    switch (f.type) {
      case 'blur':
        parts.push(`blur(${Number(p.intensity ?? p.radius ?? 5)}px)`);
        break;
      case 'brightness':
        parts.push(`brightness(${1 + Number(p.value ?? 0)})`);
        break;
      case 'contrast':
        parts.push(`contrast(${Number(p.value ?? 1)})`);
        break;
      case 'saturation':
        parts.push(`saturate(${Number(p.value ?? 1)})`);
        break;
      case 'color-adjust': {
        const b = 1 + Number(p.brightness ?? 0);
        const c = Number(p.contrast ?? 1);
        const s = Number(p.saturation ?? 1);
        parts.push(`brightness(${b}) contrast(${c}) saturate(${s})`);
        break;
      }
      case 'hue-shift':
        parts.push(`hue-rotate(${Number(p.value ?? 0)}deg)`);
        break;
      case 'sepia':
        parts.push('sepia(1)');
        break;
      case 'vintage':
        parts.push('sepia(0.35) contrast(1.15) saturate(0.8) brightness(0.95)');
        break;
      case 'grayscale':
      case 'black-white':
        parts.push('grayscale(1)');
        break;
      case 'invert':
      case 'negate':
        parts.push('invert(1)');
        break;
      case 'sharpen':
        parts.push('contrast(1.12)');
        break;
      case 'vignette':
        vignette = Math.max(vignette, Number(p.intensity ?? p.angle ?? 0.5));
        break;
      default:
        break;
    }
  }

  if (extraBlur > 0) parts.push(`blur(${extraBlur}px)`);
  return { cssFilter: parts.join(' '), vignette };
}

function useKeyframeInterpolation(clipId: string | null, playhead: number) {
  const getInterpolatedValue = useKeyframeStore((s) => s.getInterpolatedValue);
  const getClipProperties = useKeyframeStore((s) => s.getClipProperties);
  useKeyframeStore((s) => s.keyframes);
  if (!clipId) return {};
  const properties = getClipProperties(clipId);
  if (properties.length === 0) return {};

  const props: Record<string, number> = {};
  for (const prop of properties) {
    props[prop] = getInterpolatedValue(clipId, prop, playhead);
  }
  return props;
}

const PreviewScrubSlider = memo(function PreviewScrubSlider({
  effectiveDuration,
  setPlayhead,
}: {
  effectiveDuration: number;
  setPlayhead: (t: number) => void;
}) {
  const playhead = useEditorStore((s) => s.playhead);
  return (
    <Slider
      value={[Math.min(playhead, effectiveDuration)]}
      onValueChange={([v]) => setPlayhead(v)}
      max={effectiveDuration}
      step={0.01}
      aria-label="Playback position"
      className="h-2"
    />
  );
});

const PreviewTimecode = memo(function PreviewTimecode({
  effectiveDuration,
  fps,
}: {
  effectiveDuration: number;
  fps: number;
}) {
  const playhead = useEditorStore((s) => s.playhead);
  return (
    <>
      <span id="timecode-display" className="font-mono text-[10px] text-muted-foreground ml-1">
        {formatTimecode(playhead)} <span className="opacity-50">/ {formatTimecode(effectiveDuration)}</span>
      </span>
      <span id="timecode-frame" className="font-mono text-[10px] text-muted-foreground/70 hidden sm:inline">
        · F{Math.floor(playhead * fps)}
      </span>
    </>
  );
});

export function PreviewPlayer() {
  const videoRef = useRef<HTMLVideoElement>(null);
  const stageRef = useRef<HTMLDivElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const {
    setPlayhead, stepFrame, isPlaying, setPlaying, mediaFiles,
    playbackRate, setPlaybackRate, importMediaBatchToTimeline, selection, clips,
    tracks, aspectRatio, setAspectRatio, fps, updateClipTransform,
  } = useEditorStore(
    useShallow((s) => ({
      setPlayhead: s.setPlayhead,
      stepFrame: s.stepFrame,
      isPlaying: s.isPlaying,
      setPlaying: s.setPlaying,
      mediaFiles: s.mediaFiles,
      playbackRate: s.playbackRate,
      setPlaybackRate: s.setPlaybackRate,
      importMediaBatchToTimeline: s.importMediaBatchToTimeline,
      selection: s.selection,
      clips: s.clips,
      tracks: s.tracks,
      aspectRatio: s.aspectRatio,
      setAspectRatio: s.setAspectRatio,
      fps: s.fps,
      updateClipTransform: s.updateClipTransform,
    })),
  );
  // Subscribe only to the active clip IDs at playhead so PreviewPlayer doesn't re-render on every tick
  const activeClipSignature = useEditorStore((s) => {
    const t = s.playhead;
    return Object.values(s.clips)
      .filter((c) => t >= c.startOnTimeline && t <= c.startOnTimeline + c.duration)
      .map((c) => c.id)
      .sort()
      .join(',');
  });
  const playheadAtChange = useEditorStore.getState().playhead;
  const hasCaptions = useCaptionsStore((s) => s.segments.length > 0);
  const [volume, setVolume] = useState(1);
  const [muted, setMuted] = useState(false);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [dragOver, setDragOver] = useState(false);
  const [captionStyle, setCaptionStyle] = useState<CaptionStyle>(DEFAULT_CAPTION_STYLE);
  const [showCaptionProps, setShowCaptionProps] = useState(false);
  const [transformMode, setTransformMode] = useState(true);

  const hasSoloTrack = useMemo(() => tracks.some((t) => t.solo), [tracks]);
  const isTrackActive = useCallback(
    (trackId: string) => {
      const t = tracks.find((tr) => tr.id === trackId);
      if (!t || t.visible === false) return false;
      if (hasSoloTrack) return Boolean(t.solo);
      return !t.muted;
    },
    [tracks, hasSoloTrack],
  );

  // Active clips at playhead
  const activeClips = useMemo(() => {
    const t = useEditorStore.getState().playhead;
    return Object.values(clips).filter((c) => {
      if (!isTrackActive(c.trackId)) return false;
      return t >= c.startOnTimeline && t <= c.startOnTimeline + c.duration;
    });
  }, [clips, activeClipSignature, isTrackActive]);

  const activeVisualClip: Clip | null = useMemo(() => {
    const visual = activeClips.find((c) => c.type !== 'audio' && c.type !== 'text');
    if (visual) return visual;
    // Fallback to selected or first visual clip so user sees something when paused at 0
    if (selection.length === 1 && clips[selection[0]]?.type !== 'audio' && clips[selection[0]]?.type !== 'text') {
      return clips[selection[0]];
    }
    return Object.values(clips).find((c) => c.type !== 'audio' && c.type !== 'text') || null;
  }, [activeClips, selection, clips]);

  const activeTextClips = useMemo(
    () => activeClips.filter((c) => c.type === 'text' && c.textContent),
    [activeClips],
  );

  const activeMedia = useMemo(() => {
    if (!activeVisualClip) return mediaFiles.find((m) => m.type === 'video' || m.type === 'image') || null;
    return mediaFiles.find((m) => m.id === activeVisualClip.sourceFileId) || null;
  }, [activeVisualClip, mediaFiles]);

  const kfProps = useKeyframeInterpolation(activeVisualClip?.id ?? null, playheadAtChange);

  const effectiveDuration = useMemo(() => {
    const maxEnd = Object.values(clips).reduce((m, c) => Math.max(m, c.startOnTimeline + c.duration), 0);
    return Math.max(maxEnd, activeMedia?.duration || 0, 1);
  }, [clips, activeMedia]);

  // Playback timer loop (drives playhead smoothly across multi-clip timelines)
  useEffect(() => {
    if (!isPlaying) return;
    let rafId = 0;
    let last = performance.now();
    const tick = (now: number) => {
      const dt = (now - last) / 1000;
      last = now;
      const state = useEditorStore.getState();
      const nextTime = state.playhead + dt * state.playbackRate;
      if (nextTime >= effectiveDuration || nextTime < 0) {
        state.setPlayhead(Math.max(0, Math.min(effectiveDuration, nextTime)));
        state.setPlaying(false);
        return;
      }
      state.setPlayhead(nextTime);
      rafId = requestAnimationFrame(tick);
    };
    rafId = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(rafId);
  }, [isPlaying, effectiveDuration]);

  // Sync underlying HTML5 video element to active clip & playhead via subscribe (0 re-renders on playhead ticks)
  useEffect(() => {
    const syncVideo = (currentPlayhead: number) => {
      const v = videoRef.current;
      if (!v || activeMedia?.type !== 'video') return;
      const targetTime = activeVisualClip
        ? Math.max(0, (currentPlayhead - activeVisualClip.startOnTimeline) * (activeVisualClip.speed || 1) + activeVisualClip.trimStart)
        : Math.max(0, currentPlayhead);
      if (Math.abs(v.currentTime - targetTime) > 0.15) {
        try {
          v.currentTime = targetTime;
        } catch {
          // Ignore seek errors before metadata loads
        }
      }
      const speed = activeVisualClip ? activeVisualClip.speed || 1 : 1;
      v.playbackRate = Math.max(0.25, Math.min(4, Math.abs(playbackRate * speed)));
      const clipVol = kfProps.volume ?? activeVisualClip?.volume ?? 1;
      v.volume = muted ? 0 : Math.max(0, Math.min(1, volume * clipVol));
      if (isPlaying && v.paused) {
        v.play().catch(() => {});
      } else if (!isPlaying && !v.paused) {
        v.pause();
      }
    };

    syncVideo(useEditorStore.getState().playhead);
    const unsub = useEditorStore.subscribe((state, prev) => {
      if (state.playhead !== prev.playhead) {
        syncVideo(state.playhead);
      }
    });
    return unsub;
  }, [isPlaying, playbackRate, volume, muted, activeVisualClip, activeMedia, kfProps.volume]);

  useEffect(() => {
    const handler = () => setIsFullscreen(!!document.fullscreenElement);
    document.addEventListener('fullscreenchange', handler);
    return () => document.removeEventListener('fullscreenchange', handler);
  }, []);

  const handleImportFiles = useCallback(
    async (files: FileList | null) => {
      if (!files || files.length === 0) return;
      const mediaInputs: File[] = [];
      for (const file of Array.from(files)) {
        if (isSubtitleFile(file)) {
          const text = await file.text();
          const segs = parseSubtitleText(text);
          if (segs.length > 0) {
            useCaptionsStore.getState().setSegments(segs, 'imported-subtitle');
            toast.success(`Imported captions from ${file.name}`);
          } else {
            toast.error(`Could not parse subtitles in ${file.name}`);
          }
        } else {
          mediaInputs.push(file);
        }
      }
      if (mediaInputs.length > 0) {
        const mediaList = await buildMediaFiles(mediaInputs);
        importMediaBatchToTimeline(mediaList);
      }
    },
    [importMediaBatchToTimeline],
  );

  const handleDrop = useCallback(
    (e: React.DragEvent) => {
      e.preventDefault();
      setDragOver(false);
      if (e.dataTransfer.files.length > 0) handleImportFiles(e.dataTransfer.files);
    },
    [handleImportFiles],
  );

  // Interactive on-canvas drag to reposition selected clip
  const handleStageDrag = (e: React.MouseEvent) => {
    if (!transformMode || !activeVisualClip || !stageRef.current) return;
    if (e.button !== 0) return;
    e.preventDefault();
    const rect = stageRef.current.getBoundingClientRect();
    const startX = e.clientX;
    const startY = e.clientY;
    const init = activeVisualClip.transform || DEFAULT_CLIP_TRANSFORM;

    const onMove = (me: MouseEvent) => {
      const dxPct = ((me.clientX - startX) / rect.width) * 100;
      const dyPct = ((me.clientY - startY) / rect.height) * 100;
      updateClipTransform(activeVisualClip.id, {
        x: Math.round((init.x + dxPct) * 10) / 10,
        y: Math.round((init.y + dyPct) * 10) / 10,
      });
    };
    const onUp = () => {
      window.removeEventListener('mousemove', onMove);
      window.removeEventListener('mouseup', onUp);
    };
    window.addEventListener('mousemove', onMove);
    window.addEventListener('mouseup', onUp);
  };

  // Interactive corner drag to scale selected clip
  const handleScaleDrag = (e: React.MouseEvent) => {
    if (!activeVisualClip) return;
    e.stopPropagation();
    e.preventDefault();
    const startX = e.clientX;
    const initScale = activeVisualClip.transform?.scale ?? 1;
    const onMove = (me: MouseEvent) => {
      const delta = (me.clientX - startX) / 150;
      const nextScale = Math.max(0.15, Math.min(4, Number((initScale + delta).toFixed(2))));
      updateClipTransform(activeVisualClip.id, { scale: nextScale });
    };
    const onUp = () => {
      window.removeEventListener('mousemove', onMove);
      window.removeEventListener('mouseup', onUp);
    };
    window.addEventListener('mousemove', onMove);
    window.addEventListener('mouseup', onUp);
  };

  const toggleFullscreen = useCallback(() => {
    if (document.fullscreenElement) {
      document.exitFullscreen().catch(() => {});
      return;
    }
    stageRef.current?.requestFullscreen().catch(() => {});
  }, []);

  // Compose live CSS transform & filters
  const transform = activeVisualClip?.transform || DEFAULT_CLIP_TRANSFORM;
  const tx = (transform.x || 0) + (kfProps.positionX ? kfProps.positionX / 10 : 0);
  const ty = (transform.y || 0) + (kfProps.positionY ? kfProps.positionY / 10 : 0);
  const scale = (transform.scale ?? 1) * (kfProps.scale ?? 1);
  const rotation = (transform.rotation ?? 0) + (kfProps.rotation ?? 0);
  const scaleX = transform.flipH ? -scale : scale;
  const scaleY = transform.flipV ? -scale : scale;
  const opacity = (kfProps.opacity ?? activeVisualClip?.opacity ?? 1);

  const { cssFilter, vignette } = useMemo(
    () => buildCssFilterString(activeVisualClip?.filters || [], kfProps.blur ?? 0),
    [activeVisualClip?.filters, kfProps.blur],
  );

  const dims = ASPECT_RATIO_DIMENSIONS[aspectRatio];

  return (
    <div className="h-full flex bg-background">
      <div className="flex-1 flex flex-col min-w-0">
        {/* Preview Top Bar: Aspect Ratio & Transform Toggle */}
        <div className="h-8 px-3 border-b border-border bg-card/80 flex items-center justify-between gap-2 flex-shrink-0">
          <div className="flex items-center gap-1">
            {ASPECT_RATIOS.map((ratio) => (
              <button
                key={ratio}
                type="button"
                onClick={() => setAspectRatio(ratio)}
                className={cn(
                  'px-1.5 py-0.5 rounded text-[10px] font-mono transition-colors',
                  aspectRatio === ratio
                    ? 'bg-primary text-primary-foreground font-semibold'
                    : 'text-muted-foreground hover:text-foreground hover:bg-muted',
                )}
              >
                {ratio}
              </button>
            ))}
          </div>

          <div className="flex items-center gap-1.5 text-[10px] font-mono text-muted-foreground">
            <span>{dims.width}×{dims.height} · {fps}fps</span>
            {activeVisualClip && (
              <>
                <Button
                  variant={transformMode ? 'secondary' : 'ghost'}
                  size="sm"
                  className="h-5 px-1.5 text-[10px] gap-1"
                  onClick={() => setTransformMode((v) => !v)}
                  title="Toggle interactive on-canvas transform"
                >
                  <Move className="w-2.5 h-2.5" /> Transform
                </Button>
                <Button
                  variant="ghost"
                  size="icon"
                  className="h-5 w-5"
                  onClick={() => updateClipTransform(activeVisualClip.id, { ...DEFAULT_CLIP_TRANSFORM })}
                  title="Reset transform"
                >
                  <RotateCcw className="w-2.5 h-2.5" />
                </Button>
              </>
            )}
          </div>
        </div>

        {/* Canvas Viewport */}
        <div
          className="flex-1 flex items-center justify-center bg-muted/20 dark:bg-zinc-950 relative overflow-hidden p-3"
          onDrop={handleDrop}
          onDragOver={(e) => { e.preventDefault(); setDragOver(true); }}
          onDragLeave={() => setDragOver(false)}
        >
          {activeMedia || activeTextClips.length > 0 ? (
            <div
              ref={stageRef}
              className="relative bg-black shadow-2xl overflow-hidden flex items-center justify-center border border-border/40"
              style={{
                aspectRatio: `${dims.width} / ${dims.height}`,
                maxWidth: '100%',
                maxHeight: '100%',
                width: dims.width >= dims.height ? '100%' : 'auto',
                height: dims.height > dims.width ? '100%' : 'auto',
              }}
            >
              {activeMedia && (
                <div
                  className={cn(
                    'relative w-full h-full flex items-center justify-center',
                    transformMode && activeVisualClip && 'cursor-move',
                  )}
                  onMouseDown={handleStageDrag}
                  style={{
                    transform: `translate(${tx}%, ${ty}%) scale(${scaleX}, ${scaleY}) rotate(${rotation}deg)`,
                    opacity,
                    filter: cssFilter || undefined,
                  }}
                >
                  {activeMedia.type === 'image' ? (
                    <img
                      src={activeMedia.url}
                      alt={activeMedia.name}
                      className="w-full h-full object-contain pointer-events-none select-none"
                    />
                  ) : (
                    <video
                      ref={videoRef}
                      src={activeMedia.url}
                      className="w-full h-full object-contain pointer-events-none select-none"
                      muted={muted}
                      playsInline
                    />
                  )}

                  {/* Interactive Transform Selection Box */}
                  {transformMode && activeVisualClip && selection.includes(activeVisualClip.id) && (
                    <div className="absolute inset-0 border border-primary/80 pointer-events-none">
                      <div
                        className="absolute -bottom-1.5 -right-1.5 w-3.5 h-3.5 rounded-full bg-primary border-2 border-background cursor-nwse-resize pointer-events-auto"
                        onMouseDown={handleScaleDrag}
                        title="Drag to scale"
                      />
                    </div>
                  )}
                </div>
              )}

              {/* Live Vignette overlay */}
              {vignette > 0 && (
                <div
                  className="absolute inset-0 pointer-events-none"
                  style={{
                    background: `radial-gradient(circle, transparent 45%, rgba(0,0,0,${Math.min(0.85, vignette)}) 100%)`,
                  }}
                />
              )}

              {/* Active Text Track Clips */}
              {activeTextClips.map((tc) => {
                const cfg = tc.textContent!;
                const t = tc.transform || DEFAULT_CLIP_TRANSFORM;
                return (
                  <div
                    key={tc.id}
                    className="absolute pointer-events-none select-none px-3 py-1 rounded max-w-[90%]"
                    style={{
                      left: `${50 + t.x}%`,
                      top: `${50 + t.y}%`,
                      transform: `translate(-50%, -50%) scale(${t.scale}) rotate(${t.rotation}deg)`,
                      fontSize: `${Math.max(12, cfg.fontSize * 0.6)}px`,
                      fontFamily: cfg.fontFamily,
                      color: cfg.color,
                      backgroundColor: cfg.backgroundColor,
                      fontWeight: cfg.bold ? 700 : 400,
                      textAlign: cfg.align,
                      opacity: tc.opacity,
                    }}
                  >
                    {cfg.text}
                  </div>
                );
              })}

              {/* Caption Overlay */}
              {hasCaptions && (
                <CaptionOverlay
                  captionStyle={captionStyle}
                  onStyleChange={setCaptionStyle}
                  onCaptionClick={() => setShowCaptionProps(true)}
                  containerRef={stageRef}
                />
              )}
            </div>
          ) : (
            <div
              className={cn(
                'flex flex-col items-center justify-center gap-3 cursor-pointer w-full h-full max-w-lg max-h-72 transition-colors rounded-xl border-2 border-dashed p-6',
                dragOver ? 'border-primary bg-primary/5' : 'border-border hover:border-muted-foreground/50',
              )}
              onClick={() => fileInputRef.current?.click()}
            >
              <div className="w-14 h-14 rounded-2xl bg-primary/10 flex items-center justify-center">
                <Upload className="w-7 h-7 text-primary" aria-hidden="true" />
              </div>
              <div className="text-center">
                <p className="text-sm font-medium text-foreground">Drop video, audio, image, or SRT/VTT captions</p>
                <p className="text-xs text-muted-foreground mt-1">100% browser-local · Zero uploads · Auto-saved to IndexedDB</p>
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
                <Film className="w-4 h-4" aria-hidden="true" /> Import Media
              </Button>
              <input
                ref={fileInputRef}
                type="file"
                multiple
                accept="video/*,audio/*,image/*,.srt,.vtt"
                tabIndex={-1}
                aria-hidden="true"
                className="hidden"
                onClick={(e) => e.stopPropagation()}
                onChange={(e) => { handleImportFiles(e.target.files); e.currentTarget.value = ''; }}
              />
            </div>
          )}

          {dragOver && (activeMedia || activeTextClips.length > 0) && (
            <div className="absolute inset-0 bg-primary/10 border-2 border-dashed border-primary flex items-center justify-center z-30">
              <p className="text-sm font-semibold text-primary">Drop files to import</p>
            </div>
          )}
        </div>

        {/* Transport Controls */}
        <div className="bg-card border-t border-border flex-shrink-0">
          <div className="px-3 pt-1.5">
            <PreviewScrubSlider effectiveDuration={effectiveDuration} setPlayhead={setPlayhead} />
          </div>

          <div className="px-3 py-1.5 flex items-center gap-1">
            <IconButton variant="ghost" className="h-7 w-7" title="Jump to start (Home)" aria-label="Jump to start" onClick={() => setPlayhead(0)}>
              <SkipBack className="w-3.5 h-3.5" aria-hidden="true" />
            </IconButton>
            <IconButton variant="ghost" className="h-7 w-7" title="Previous frame (Shift+Left)" aria-label="Previous frame" onClick={() => stepFrame(-1)}>
              <ChevronLeft className="w-3.5 h-3.5" aria-hidden="true" />
            </IconButton>
            <IconButton
              variant="secondary"
              className="h-7 w-7"
              title="Play / Pause (Space)"
              aria-label={isPlaying ? 'Pause' : 'Play'}
              onClick={() => setPlaying(!isPlaying)}
            >
              {isPlaying ? <Pause className="w-3.5 h-3.5" aria-hidden="true" /> : <Play className="w-3.5 h-3.5" aria-hidden="true" />}
            </IconButton>
            <IconButton variant="ghost" className="h-7 w-7" title="Next frame (Shift+Right)" aria-label="Next frame" onClick={() => stepFrame(1)}>
              <ChevronRight className="w-3.5 h-3.5" aria-hidden="true" />
            </IconButton>
            <IconButton variant="ghost" className="h-7 w-7" title="Jump to end (End)" aria-label="Jump to end" onClick={() => setPlayhead(effectiveDuration)}>
              <SkipForward className="w-3.5 h-3.5" aria-hidden="true" />
            </IconButton>

            <PreviewTimecode effectiveDuration={effectiveDuration} fps={fps} />

            <div className="flex-1" />

            <select
              value={Math.abs(playbackRate)}
              onChange={(e) => setPlaybackRate(parseFloat(e.target.value))}
              className="h-6 text-[10px] bg-transparent border border-border rounded px-1 text-muted-foreground cursor-pointer"
              aria-label="Playback speed"
            >
              {PLAYBACK_RATES.map((r) => (
                <option key={r} value={r}>{r}×</option>
              ))}
            </select>

            <IconButton variant="ghost" className="h-7 w-7" aria-label={muted ? 'Unmute' : 'Mute'} aria-pressed={muted} onClick={() => setMuted(!muted)}>
              {muted ? <VolumeX className="w-3.5 h-3.5" aria-hidden="true" /> : <Volume2 className="w-3.5 h-3.5" aria-hidden="true" />}
            </IconButton>
            <div className="w-14 hidden sm:block">
              <Slider
                value={[muted ? 0 : volume * 100]}
                onValueChange={([v]) => { setVolume(v / 100); setMuted(false); }}
                max={100}
                step={1}
                aria-label="Volume"
                aria-valuetext={`${Math.round(muted ? 0 : volume * 100)}%`}
              />
            </div>

            <IconButton variant="ghost" className="h-7 w-7" aria-label={isFullscreen ? 'Exit fullscreen' : 'Enter fullscreen'} onClick={toggleFullscreen}>
              {isFullscreen ? <Minimize className="w-3.5 h-3.5" aria-hidden="true" /> : <Maximize className="w-3.5 h-3.5" aria-hidden="true" />}
            </IconButton>
          </div>
        </div>
      </div>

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
