import { useRef, useEffect, useState, useCallback, useMemo, memo, lazy, Suspense } from 'react';
import { useShallow } from 'zustand/react/shallow';
import {
  useEditorStore,
  isMediaFileOffline,
  ASPECT_RATIO_DIMENSIONS,
  DEFAULT_CLIP_TRANSFORM,
  type AspectRatio,
  type Clip,
} from '@/stores/editorStore';
import { useCaptionsStore } from '@/stores/captionsStore';
import { useKeyframeStore } from '@/stores/keyframeStore';
import {
  Play, Pause, SkipBack, SkipForward, ChevronLeft, ChevronRight, Repeat, Grid3x3,
  Volume2, VolumeX, Maximize, Minimize, Upload, Film, RotateCcw, Move, Sparkles, Loader2, Camera, Snowflake,
} from 'lucide-react';
import { Button, IconButton } from '@/components/ui/button';
import { Slider } from '@/components/ui/slider';
import { formatTimecode } from '@/lib/ffmpeg';
import { resolveMediaPlaybackUrl } from '@/lib/proxyMediaEngine';
import {
  buildChromaKeyPreviewSummary,
  buildShapeMaskPreviewStyle,
} from '@/lib/previewCompositing';
import { toSafeBlobUrl } from '@/lib/videoStoreLoader';
import {
  buildClipVisualEffects,
  clampMediaPlaybackRate,
  clampMediaVolume,
  computeClipAudioFadeMultiplier,
  computeTextOverlayArrowNudge,
  computeTextOverlayDragPosition,
  computeTextOverlayScale,
  createTimelinePlaybackIndex,
  evaluateTimelineFromIndex,
  extractActiveTextOverlays,
  formatShuttleIndicator,
  getActiveClipWindow,
  getTimelineDuration,
  type ActiveClipWindow,
  type NormalizedTextOverlay,
} from '@/lib/previewEngine';
const LazyCaptionOverlay = lazy(() =>
  import('./CaptionOverlay').then((m) => ({ default: m.CaptionOverlay })),
);
import {
  LazyCaptionPropertiesPanel,
  LazyPreviewGuideOverlay,
  prefetchPreviewGuideOverlay,
} from './lazyPanels';
import type { PreviewGuideMode } from './PreviewGuideOverlay';
import { LazyPanelBoundary } from './LazyPanelBoundary';
import { cn } from '@/lib/utils';
import { toast } from 'sonner';

const PLAYBACK_RATES = [0.25, 0.5, 0.75, 1, 1.25, 1.5, 2, 4, 8];
const ASPECT_RATIOS: AspectRatio[] = ['16:9', '9:16', '1:1', '4:5'];
const REVERSE_SEEK_THROTTLE_MS = 66;
const PREVIEW_GUIDE_STORAGE_KEY = 'clipsafe-preview-guide';
const PREVIEW_GUIDE_ORDER: readonly PreviewGuideMode[] = ['off', 'thirds', 'safe-zones'];

function readInitialPreviewGuideMode(): PreviewGuideMode {
  try {
    const saved = window.localStorage.getItem(PREVIEW_GUIDE_STORAGE_KEY);
    if (saved === 'off' || saved === 'thirds' || saved === 'safe-zones') {
      return saved;
    }
  } catch {
    // Ignore storage access errors (private browsing / restricted iframes)
  }
  return 'off';
}

function getPreviewGuideLabel(mode: PreviewGuideMode): string {
  if (mode === 'thirds') return 'Rule of Thirds';
  if (mode === 'safe-zones') return 'Safe Zones';
  return 'Guides Off';
}

function getClipKeyframeProps(clipId: string, playhead: number): Record<string, number> {
  const kfStore = useKeyframeStore.getState();
  const properties = kfStore.getClipProperties(clipId);
  if (properties.length === 0) return {};

  const props: Record<string, number> = {};
  for (const prop of properties) {
    props[prop] = kfStore.getInterpolatedValue(clipId, prop, playhead);
  }
  return props;
}

function computeClipCombinedTransform(clip: Clip, effectTransform: string | undefined): string {
  const t = clip.transform || DEFAULT_CLIP_TRANSFORM;
  const hasCustomTransform =
    t.x !== 0 || t.y !== 0 || t.scale !== 1 || t.rotation !== 0 || t.flipH || t.flipV;
  const customTransform = hasCustomTransform
    ? `translate(${t.x}%, ${t.y}%) scale(${t.flipH ? -t.scale : t.scale}, ${t.flipV ? -t.scale : t.scale}) rotate(${t.rotation}deg)`
    : '';
  return [customTransform, effectTransform].filter(Boolean).join(' ');
}

function computeVignetteBackground(vignetteIntensity: number): string {
  if (vignetteIntensity <= 0) return 'none';
  return `radial-gradient(circle, transparent 45%, rgba(0,0,0,${Math.min(0.85, vignetteIntensity)}) 100%)`;
}

/** Renders normalized live text overlays from clip text-overlay filters */
function TextOverlays({ overlays }: { overlays: NormalizedTextOverlay[] }) {
  if (overlays.length === 0) return null;

  return (
    <>
      {overlays.map((o) => {
        const textShadow = o.shadow
          ? `${o.shadowX}px ${o.shadowY}px 8px rgba(0,0,0,0.85), 0 0 2px rgba(0,0,0,0.65)`
          : undefined;

        return (
          <div
            key={`${o.clipId}-${o.id}`}
            data-testid="preview-text-overlay"
            className="absolute pointer-events-none select-none text-center"
            style={{
              left: `${o.xPercent}%`,
              top: `${o.yPercent}%`,
              transform: 'translate(-50%, -50%)',
              fontSize: `${o.fontSize}px`,
              color: o.color,
              textShadow,
              WebkitTextStroke: o.outline > 0 ? `${o.outline}px ${o.outlineColor}` : undefined,
              backgroundColor: o.bg ? o.bgColor : undefined,
              padding: o.bg ? '4px 10px' : undefined,
              borderRadius: o.bg ? '4px' : undefined,
              fontWeight: 700,
              whiteSpace: 'nowrap',
              zIndex: 20,
            }}
          >
            {o.text}
          </div>
        );
      })}
    </>
  );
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
  setPlayhead,
}: {
  effectiveDuration: number;
  fps: number;
  setPlayhead: (t: number) => void;
}) {
  const playhead = useEditorStore((s) => s.playhead);
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState('');

  const openEditor = () => {
    setDraft(formatTimecode(playhead));
    setEditing(true);
  };

  const commitTimecode = async () => {
    const raw = draft;
    setEditing(false);
    try {
      const { parseTimecodeInput } = await import('@/lib/frameSnapshot');
      const parsed = parseTimecodeInput(raw, fps, effectiveDuration);
      if (parsed !== null) {
        setPlayhead(parsed);
      }
    } catch {
      // Ignore lazy-load failure
    }
  };

  return (
    <>
      {editing ? (
        <input
          type="text"
          data-testid="timecode-jump-input"
          aria-label="Jump to timecode"
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          onBlur={() => setEditing(false)}
          onKeyDown={(e) => {
            e.stopPropagation();
            if (e.key === 'Enter') {
              e.preventDefault();
              void commitTimecode();
            } else if (e.key === 'Escape') {
              e.preventDefault();
              setEditing(false);
            }
          }}
          autoFocus
          className="h-6 min-h-[24px] w-28 ml-1 px-1.5 rounded border border-primary bg-background font-mono text-3xs text-foreground focus:outline-none focus:ring-1 focus:ring-ring"
        />
      ) : (
        <button
          type="button"
          id="timecode-display"
          data-testid="preview-timecode"
          aria-label="Jump to timecode"
          title="Click to jump to timecode (SS, MM:SS, HH:MM:SS, or HH:MM:SS:FF)"
          onClick={openEditor}
          className="min-h-[24px] min-w-[24px] px-1 ml-1 rounded font-mono text-3xs text-muted-foreground hover:text-foreground hover:bg-muted/60 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        >
          {formatTimecode(playhead)} <span className="opacity-50">/ {formatTimecode(effectiveDuration)}</span>
        </button>
      )}
      <span id="timecode-frame" className="font-mono text-3xs text-muted-foreground/70 hidden sm:inline">
        · F{Math.floor(playhead * fps)}
      </span>
    </>
  );
});

export function PreviewPlayer() {
  const fallbackVideoRef = useRef<HTMLVideoElement>(null);
  const videoElsRef = useRef<Map<string, HTMLVideoElement>>(new Map());
  const imageElsRef = useRef<Map<string, HTMLImageElement>>(new Map());
  const vignetteElsRef = useRef<Map<string, HTMLDivElement>>(new Map());
  const audioElsRef = useRef<Map<string, HTMLAudioElement>>(new Map());
  const lastReverseSeekRef = useRef<number>(-Infinity);
  const stageRef = useRef<HTMLDivElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const {
    setPlayhead, stepFrame, isPlaying, setPlaying, mediaFiles, proxyMode,
    playbackRate, setPlaybackRate, loopPlayback, toggleLoopPlayback, importMediaBatchToTimeline, selection, clips,
    tracks, aspectRatio, setAspectRatio, fps, updateClipTransform, updateClip, selectClip,
  } = useEditorStore(
    useShallow((s) => ({
      setPlayhead: s.setPlayhead,
      stepFrame: s.stepFrame,
      isPlaying: s.isPlaying,
      setPlaying: s.setPlaying,
      mediaFiles: s.mediaFiles,
      proxyMode: s.proxyMode,
      playbackRate: s.playbackRate,
      setPlaybackRate: s.setPlaybackRate,
      loopPlayback: s.loopPlayback,
      toggleLoopPlayback: s.toggleLoopPlayback,
      importMediaBatchToTimeline: s.importMediaBatchToTimeline,
      selection: s.selection,
      clips: s.clips,
      tracks: s.tracks,
      aspectRatio: s.aspectRatio,
      setAspectRatio: s.setAspectRatio,
      fps: s.fps,
      updateClipTransform: s.updateClipTransform,
      updateClip: s.updateClip,
      selectClip: s.selectClip,
    })),
  );

  // Pre-index tracks, clips, and media once per structural edit for O(log N + K) per-frame playback
  const playbackIndex = useMemo(
    () => createTimelinePlaybackIndex(tracks, clips, mediaFiles),
    [tracks, clips, mediaFiles],
  );
  const playbackIndexRef = useRef(playbackIndex);
  playbackIndexRef.current = playbackIndex;

  const activeWindowRef = useRef<ActiveClipWindow | null>(null);
  const [activeClipSignature, setActiveClipSignature] = useState<string>(() => {
    const win = getActiveClipWindow(playbackIndex, useEditorStore.getState().playhead);
    activeWindowRef.current = win;
    return win.signature;
  });

  useEffect(() => {
    const updateWindow = (t: number, force = false) => {
      const cur = activeWindowRef.current;
      if (!force && cur && t >= cur.windowStart && t < cur.windowEnd) return;
      const next = getActiveClipWindow(playbackIndexRef.current, t);
      activeWindowRef.current = next;
      setActiveClipSignature((prev) => (prev === next.signature ? prev : next.signature));
    };
    updateWindow(useEditorStore.getState().playhead, true);

    return useEditorStore.subscribe((state, prev) => {
      if (state.playhead !== prev.playhead) updateWindow(state.playhead);
    });
  }, [playbackIndex]);

  const playheadAtChange = useEditorStore.getState().playhead;
  const hasCaptions = useCaptionsStore((s) => s.segments.length > 0);
  const captionStyle = useCaptionsStore((s) => s.captionStyle);
  const setCaptionStyle = useCaptionsStore((s) => s.setCaptionStyle);

  const [volume, setVolume] = useState(1);
  const [muted, setMuted] = useState(false);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [dragOver, setDragOver] = useState(false);
  const [showCaptionProps, setShowCaptionProps] = useState(false);
  const [transformMode, setTransformMode] = useState(true);
  const [editingTextClipId, setEditingTextClipId] = useState<string | null>(null);
  const [editingTextDraft, setEditingTextDraft] = useState('');
  const [loadingSample, setLoadingSample] = useState(false);
  const [capturingSnapshot, setCapturingSnapshot] = useState(false);
  const [insertingFreezeFrame, setInsertingFreezeFrame] = useState(false);
  const [snapshotStatus, setSnapshotStatus] = useState('');
  const [guideMode, setGuideMode] = useState<PreviewGuideMode>(readInitialPreviewGuideMode);

  const handleCycleGuideMode = useCallback(() => {
    setGuideMode((prev) => {
      const idx = PREVIEW_GUIDE_ORDER.indexOf(prev);
      const next = PREVIEW_GUIDE_ORDER[(idx + 1) % PREVIEW_GUIDE_ORDER.length];
      try {
        window.localStorage.setItem(PREVIEW_GUIDE_STORAGE_KEY, next);
      } catch {
        // Ignore storage write errors
      }
      setSnapshotStatus(`Preview guide: ${getPreviewGuideLabel(next)}`);
      return next;
    });
  }, []);

  const handleTrySampleVideo = useCallback(async () => {
    if (loadingSample) return;
    setLoadingSample(true);
    try {
      const { generateSampleVideoFile } = await import('@/lib/sampleMedia');
      const { buildMediaFiles } = await import('@/lib/mediaImport');
      const sampleFile = await generateSampleVideoFile();
      const mediaList = await buildMediaFiles([sampleFile]);
      importMediaBatchToTimeline(mediaList);
      toast.success('Loaded offline sample video');
    } catch {
      toast.error('Could not create sample video in this browser');
    } finally {
      setLoadingSample(false);
    }
  }, [loadingSample, importMediaBatchToTimeline]);

  const volumeRef = useRef(volume);
  const mutedRef = useRef(muted);
  volumeRef.current = volume;
  mutedRef.current = muted;

  const hasClips = Object.keys(clips).length > 0;
  const hasContent = mediaFiles.length > 0 || hasClips;

  const isTrackVisible = useCallback(
    (trackId: string) => playbackIndexRef.current.trackMap.get(trackId)?.visible ?? false,
    [],
  );
  const isTrackAudioMuted = useCallback(
    (trackId: string) => playbackIndexRef.current.trackMap.get(trackId)?.audioMuted ?? true,
    [],
  );

  // Evaluate timeline clips at playhead using pre-indexed playbackIndex
  const evaluation = useMemo(
    () => evaluateTimelineFromIndex(playbackIndex, playheadAtChange),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [playbackIndex, activeClipSignature],
  );

  const visibleVisualClips = useMemo(
    () => evaluation.visualClips.filter((ac) => isTrackVisible(ac.track.id)),
    [evaluation.visualClips, isTrackVisible],
  );

  const activeTextClips = useMemo(
    () =>
      evaluation.allActiveClips
        .filter((ac) => ac.clip.type === 'text' && ac.clip.textContent && isTrackVisible(ac.track.id))
        .map((ac) => ac.clip),
    [evaluation.allActiveClips, isTrackVisible],
  );

  const fallbackMedia = useMemo(() => {
    if (hasClips) return null;
    return mediaFiles.find((m) => !isMediaFileOffline(m) && (m.type === 'video' || m.type === 'image')) || null;
  }, [hasClips, mediaFiles]);

  const primaryVisualClip: Clip | null = useMemo(() => {
    if (visibleVisualClips.length > 0) {
      return visibleVisualClips[visibleVisualClips.length - 1].clip;
    }
    return null;
  }, [visibleVisualClips]);

  const dims = ASPECT_RATIO_DIMENSIONS[aspectRatio];

  const activeTextOverlays = useMemo(
    () => extractActiveTextOverlays(evaluation.allActiveClips, dims.width, dims.height),
    [evaluation.allActiveClips, dims.width, dims.height],
  );

  const exportOnlyFilters = evaluation.exportOnlyFilters;
  const shuttleIndicator = formatShuttleIndicator(isPlaying, playbackRate);
  const selectRate = playbackRate > 0 && PLAYBACK_RATES.includes(playbackRate) ? playbackRate : 1;

  const effectiveDuration = useMemo(() => {
    const timelineDur = getTimelineDuration(clips, fallbackMedia?.duration || 0);
    return Math.max(timelineDur, 1);
  }, [clips, fallbackMedia]);

  const syncElement = useCallback(
    (
      el: HTMLMediaElement,
      sourceTime: number,
      clipSpeed: number,
      clipVolume: number,
      trackMuted: boolean,
      currentRate: number,
      playing: boolean,
      timestamp: number,
      forceSeek: boolean,
    ) => {
      const isReverse = currentRate < 0;
      const effectiveMuted = mutedRef.current || trackMuted || isReverse;
      const effectiveVolume = clampMediaVolume(clipVolume, volumeRef.current, effectiveMuted);

      if (el.muted !== effectiveMuted) {
        el.muted = effectiveMuted;
      }
      if (Math.abs(el.volume - effectiveVolume) > 0.001) {
        try {
          el.volume = effectiveVolume;
        } catch {
          // Ignore volume errors
        }
      }

      const trySeek = (threshold: number) => {
        if (forceSeek || Math.abs(el.currentTime - sourceTime) > threshold) {
          try {
            el.currentTime = sourceTime;
          } catch {
            // Ignore seek errors before metadata loads
          }
        }
      };

      if (isReverse) {
        // Never assign a negative playbackRate (throws NotSupportedError in Chromium/Firefox).
        el.pause();
        if (forceSeek || timestamp - lastReverseSeekRef.current >= REVERSE_SEEK_THROTTLE_MS) {
          if (sourceTime === 0) {
            try {
              el.currentTime = 0;
            } catch {
              // Ignore seek errors before metadata loads
            }
          } else {
            trySeek(0.04);
          }
          if (!forceSeek) {
            lastReverseSeekRef.current = timestamp;
          }
        }
        return;
      }

      const safeRate = clampMediaPlaybackRate(currentRate * (clipSpeed || 1));
      if (Math.abs(el.playbackRate - safeRate) > 0.001) {
        try {
          el.playbackRate = safeRate;
        } catch {
          // Ignore browser NotSupportedError on playbackRate
        }
      }

      if (playing) {
        trySeek(0.25);
        if (el.paused) el.play().catch(() => {});
      } else {
        if (!el.paused) el.pause();
        trySeek(0.03);
      }
    },
    [],
  );

  const syncAllMedia = useCallback(
    (currentPlayhead: number, timestamp: number, forceSeek = false) => {
      const state = useEditorStore.getState();
      const currentRate = state.playbackRate;
      const playing = state.isPlaying;

      const index = playbackIndexRef.current;
      if (index.entries.length === 0) {
        const v = fallbackVideoRef.current;
        if (v) {
          syncElement(v, Math.max(0, currentPlayhead), 1, 1, false, currentRate, playing, timestamp, forceSeek);
        }
        return;
      }

      const evalState = evaluateTimelineFromIndex(index, currentPlayhead);
      const activeVisualIds = new Set<string>();
      const activeAudioIds = new Set<string>();

      const syncClipAudio = (
        el: HTMLMediaElement | undefined,
        active: (typeof evalState.visualClips)[number],
        kfProps: Record<string, number>,
      ) => {
        if (!el) return;
        const baseVol = kfProps.volume !== undefined ? kfProps.volume : active.clip.volume;
        const trackVol =
          typeof active.track.volume === 'number' && Number.isFinite(active.track.volume)
            ? Math.max(0, Math.min(2, active.track.volume))
            : 1;
        syncElement(
          el,
          active.sourceTime,
          active.clip.speed,
          baseVol * trackVol * computeClipAudioFadeMultiplier(active.clip, currentPlayhead),
          isTrackAudioMuted(active.track.id) || Boolean(active.clip.muted),
          currentRate,
          playing,
          timestamp,
          forceSeek,
        );
      };

      for (const active of evalState.visualClips) {
        const kfProps = getClipKeyframeProps(active.clip.id, currentPlayhead);
        const effects = buildClipVisualEffects(active.clip, currentPlayhead, kfProps);
        const combinedTransform = computeClipCombinedTransform(active.clip, effects.transform);
        const visualEl =
          active.media?.type === 'image'
            ? imageElsRef.current.get(active.clip.id)
            : videoElsRef.current.get(active.clip.id);

        if (visualEl) {
          const maskStyle = buildShapeMaskPreviewStyle(active.clip.shapeMask);
          visualEl.style.opacity = String(effects.opacity);
          visualEl.style.filter = effects.filter ?? '';
          visualEl.style.transform = combinedTransform;
          visualEl.style.clipPath = maskStyle.clipPath ?? effects.clipPath ?? '';
          visualEl.style.maskImage = maskStyle.maskImage ?? '';
          visualEl.style.setProperty('-webkit-mask-image', maskStyle.WebkitMaskImage ?? '');
        }

        const vignetteEl = vignetteElsRef.current.get(active.clip.id);
        if (vignetteEl) {
          vignetteEl.style.background = computeVignetteBackground(effects.vignetteIntensity);
        }

        if (active.media?.type !== 'video' || isMediaFileOffline(active.media)) continue;
        activeVisualIds.add(active.clip.id);
        syncClipAudio(videoElsRef.current.get(active.clip.id), active, kfProps);
      }

      for (const active of evalState.audioClips) {
        if (!active.media || isMediaFileOffline(active.media)) continue;
        activeAudioIds.add(active.clip.id);
        syncClipAudio(
          audioElsRef.current.get(active.clip.id),
          active,
          getClipKeyframeProps(active.clip.id, currentPlayhead),
        );
      }

      const pauseInactive = (map: Map<string, HTMLMediaElement>, activeIds: Set<string>) => {
        for (const [clipId, el] of map.entries()) {
          if (!activeIds.has(clipId) && !el.paused) el.pause();
        }
      };
      pauseInactive(videoElsRef.current, activeVisualIds);
      pauseInactive(audioElsRef.current, activeAudioIds);
    },
    [syncElement, isTrackAudioMuted],
  );

  // Playback timer loop (forward & reverse shuttle via rAF)
  const isReverseShuttle = playbackRate < 0;
  useEffect(() => {
    if (!isPlaying) return;
    let rafId = 0;
    let last: number | null = null;
    lastReverseSeekRef.current = -Infinity;

    const tick = (now: number) => {
      if (last === null) {
        last = now;
        rafId = requestAnimationFrame(tick);
        return;
      }
      const dt = Math.min(2, Math.max(0, (now - last) / 1000));
      last = now;

      const state = useEditorStore.getState();
      if (!state.isPlaying) return;

      const hasValidInOut =
        state.inPoint !== null && state.outPoint !== null && state.outPoint > state.inPoint;
      const loopStart = hasValidInOut ? state.inPoint! : 0;
      const loopEnd = hasValidInOut
        ? Math.min(state.outPoint!, effectiveDuration)
        : effectiveDuration;

      const nextTime = state.playhead + dt * state.playbackRate;
      if (state.loopPlayback) {
        if (state.playbackRate < 0 && nextTime <= loopStart) {
          state.setPlayhead(loopEnd);
          syncAllMedia(loopEnd, now, true);
          rafId = requestAnimationFrame(tick);
          return;
        }
        if (state.playbackRate >= 0 && nextTime >= loopEnd) {
          state.setPlayhead(loopStart);
          syncAllMedia(loopStart, now, true);
          rafId = requestAnimationFrame(tick);
          return;
        }
      } else {
        if (state.playbackRate < 0 && nextTime <= 0) {
          state.setPlayhead(0);
          state.setPlaying(false);
          state.setPlaybackRate(1);
          syncAllMedia(0, now, true);
          return;
        }
        if (state.playbackRate >= 0 && nextTime >= effectiveDuration) {
          state.setPlayhead(effectiveDuration);
          state.setPlaying(false);
          syncAllMedia(effectiveDuration, now, true);
          return;
        }
      }

      state.setPlayhead(nextTime);
      syncAllMedia(nextTime, now, false);
      rafId = requestAnimationFrame(tick);
    };

    rafId = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(rafId);
  }, [isPlaying, isReverseShuttle, effectiveDuration, syncAllMedia]);

  // Sync media elements when playhead, playbackRate, volume, muted, keyframes, or tracks change (0 re-renders on playhead ticks)
  useEffect(() => {
    syncAllMedia(useEditorStore.getState().playhead, performance.now(), true);
    const unsubEditor = useEditorStore.subscribe((state, prev) => {
      if (state.playhead !== prev.playhead && !state.isPlaying) {
        syncAllMedia(state.playhead, performance.now(), true);
      }
    });
    const unsubKeyframes = useKeyframeStore.subscribe(() => {
      syncAllMedia(useEditorStore.getState().playhead, performance.now(), false);
    });
    return () => {
      unsubEditor();
      unsubKeyframes();
    };
  }, [isPlaying, playbackRate, volume, muted, tracks, clips, activeClipSignature, proxyMode, syncAllMedia]);

  useEffect(() => {
    const handler = () => setIsFullscreen(!!document.fullscreenElement);
    document.addEventListener('fullscreenchange', handler);
    return () => document.removeEventListener('fullscreenchange', handler);
  }, []);

  const handleImportFiles = useCallback(
    async (files: FileList | null) => {
      if (!files || files.length === 0) return;
      const { importEditorFiles } = await import('@/lib/editorFileImport');
      await importEditorFiles(files, {
        importMediaBatchToTimeline,
        subtitleSource: 'imported-subtitle',
      });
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

  const handleTogglePlay = useCallback(() => {
    if (playbackRate < 0) {
      setPlaybackRate(1);
    }
    setPlaying(!isPlaying);
  }, [isPlaying, playbackRate, setPlaybackRate, setPlaying]);

  // Interactive on-canvas drag to reposition active visual clip
  const handleStageDrag = (e: React.MouseEvent) => {
    if (!transformMode || !primaryVisualClip || !stageRef.current) return;
    if (e.button !== 0) return;
    e.preventDefault();
    const rect = stageRef.current.getBoundingClientRect();
    const startX = e.clientX;
    const startY = e.clientY;
    const init = primaryVisualClip.transform || DEFAULT_CLIP_TRANSFORM;

    const onMove = (me: MouseEvent) => {
      const dxPct = ((me.clientX - startX) / rect.width) * 100;
      const dyPct = ((me.clientY - startY) / rect.height) * 100;
      updateClipTransform(primaryVisualClip.id, {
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

  // Interactive corner drag to scale active visual clip
  const handleScaleDrag = (e: React.MouseEvent) => {
    if (!primaryVisualClip) return;
    e.stopPropagation();
    e.preventDefault();
    const startX = e.clientX;
    const initScale = primaryVisualClip.transform?.scale ?? 1;
    const onMove = (me: MouseEvent) => {
      const delta = (me.clientX - startX) / 150;
      const nextScale = Math.max(0.15, Math.min(4, Number((initScale + delta).toFixed(2))));
      updateClipTransform(primaryVisualClip.id, { scale: nextScale });
    };
    const onUp = () => {
      window.removeEventListener('mousemove', onMove);
      window.removeEventListener('mouseup', onUp);
    };
    window.addEventListener('mousemove', onMove);
    window.addEventListener('mouseup', onUp);
  };

  // Interactive on-canvas drag to reposition a text clip
  const handleTextOverlayDrag = (e: React.PointerEvent, tc: Clip) => {
    if (editingTextClipId === tc.id) return;
    if (e.button !== 0) return;
    e.stopPropagation();
    selectClip(tc.id);
    if (!stageRef.current) return;

    const rect = stageRef.current.getBoundingClientRect();
    const startX = e.clientX;
    const startY = e.clientY;
    const init = tc.transform || DEFAULT_CLIP_TRANSFORM;

    const onMove = (pe: PointerEvent) => {
      const next = computeTextOverlayDragPosition(
        init.x,
        init.y,
        pe.clientX - startX,
        pe.clientY - startY,
        rect.width,
        rect.height,
      );
      updateClipTransform(tc.id, next);
    };
    const onUp = () => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
    };
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
  };

  // Interactive corner drag to resize a text clip
  const handleTextOverlayResize = (e: React.PointerEvent, tc: Clip) => {
    if (e.button !== 0) return;
    e.stopPropagation();
    e.preventDefault();
    const startX = e.clientX;
    const startY = e.clientY;
    const initScale = tc.transform?.scale ?? 1;

    const onMove = (pe: PointerEvent) => {
      const nextScale = computeTextOverlayScale(
        initScale,
        pe.clientX - startX,
        pe.clientY - startY,
      );
      updateClipTransform(tc.id, { scale: nextScale });
    };
    const onUp = () => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
    };
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
  };

  const commitInlineTextEdit = (tc: Clip) => {
    if (tc.textContent) {
      updateClip(tc.id, {
        label: editingTextDraft.slice(0, 24) || 'Text',
        textContent: { ...tc.textContent, text: editingTextDraft },
      });
    }
    setEditingTextClipId(null);
  };

  const toggleFullscreen = useCallback(() => {
    if (document.fullscreenElement) {
      document.exitFullscreen().catch(() => {});
      return;
    }
    stageRef.current?.requestFullscreen().catch(() => {});
  }, []);

  const handleCaptureSnapshot = useCallback(async () => {
    if (capturingSnapshot) return;
    setCapturingSnapshot(true);
    try {
      const activeVideoEl = primaryVisualClip
        ? videoElsRef.current.get(primaryVisualClip.id) ?? null
        : fallbackVideoRef.current;

      const {
        captureVideoFrameToPngBlob,
        downloadPngBlob,
        formatSnapshotTimecode,
      } = await import('@/lib/frameSnapshot');

      const blob = await captureVideoFrameToPngBlob(activeVideoEl, {
        filter: activeVideoEl?.style.filter || undefined,
      });

      if (!blob) {
        const msg = 'No active video frame available to capture';
        setSnapshotStatus(msg);
        toast.error(msg);
        return;
      }

      const state = useEditorStore.getState();
      const tc = formatSnapshotTimecode(state.playhead);
      const filename = `${state.projectName || 'clipsafe'}-frame-${tc}.png`;
      const downloaded = downloadPngBlob(blob, filename);
      if (downloaded) {
        const msg = `Saved PNG frame snapshot (${tc})`;
        setSnapshotStatus(msg);
        toast.success(msg);
      } else {
        const msg = 'Could not download frame snapshot';
        setSnapshotStatus(msg);
        toast.error(msg);
      }
    } catch {
      const msg = 'Failed to capture video frame';
      setSnapshotStatus(msg);
      toast.error(msg);
    } finally {
      setCapturingSnapshot(false);
    }
  }, [capturingSnapshot, primaryVisualClip]);

  const primaryVisualTrackLocked = useMemo(() => {
    if (!primaryVisualClip) return false;
    return Boolean(tracks.find((t) => t.id === primaryVisualClip.trackId)?.locked);
  }, [primaryVisualClip, tracks]);

  const canInsertFreezeFrame = Boolean(
    primaryVisualClip &&
      primaryVisualClip.type !== 'audio' &&
      primaryVisualClip.type !== 'text' &&
      !primaryVisualTrackLocked &&
      !isMediaFileOffline(mediaFiles.find((m) => m.id === primaryVisualClip.sourceFileId)),
  );

  const handleInsertFreezeFrame = useCallback(async () => {
    if (insertingFreezeFrame) return;
    if (!primaryVisualClip || primaryVisualTrackLocked) {
      const msg = primaryVisualTrackLocked
        ? 'Unlock the active video track before inserting a freeze frame'
        : 'Move the playhead over an active video frame to insert a freeze frame';
      setSnapshotStatus(msg);
      toast.error(msg);
      return;
    }

    setInsertingFreezeFrame(true);
    try {
      const activeVideoEl = videoElsRef.current.get(primaryVisualClip.id) ?? fallbackVideoRef.current;
      const { captureVideoFrameToPngBlob, formatSnapshotTimecode } = await import('@/lib/frameSnapshot');
      const blob = await captureVideoFrameToPngBlob(activeVideoEl, {
        filter: activeVideoEl?.style.filter || undefined,
      });

      if (!blob) {
        const msg = 'No active video frame available for freeze frame';
        setSnapshotStatus(msg);
        toast.error(msg);
        return;
      }

      const state = useEditorStore.getState();
      const tc = formatSnapshotTimecode(state.playhead);
      const filename = `${state.projectName || 'clipsafe'}-freeze-${tc}.png`;
      const file = new File([blob], filename, { type: 'image/png' });
      const rawUrl = URL.createObjectURL(file);
      const safeUrl = toSafeBlobUrl(rawUrl);
      if (!safeUrl) {
        URL.revokeObjectURL(rawUrl);
        const msg = 'Could not create safe URL for freeze frame';
        setSnapshotStatus(msg);
        toast.error(msg);
        return;
      }

      const insertedId = state.insertFreezeFrame(file, safeUrl, 3);
      if (insertedId) {
        const msg = `Inserted 3s freeze frame at ${tc}`;
        setSnapshotStatus(msg);
        toast.success(msg);
      } else {
        URL.revokeObjectURL(rawUrl);
        const msg = 'Could not insert freeze frame (track may be locked)';
        setSnapshotStatus(msg);
        toast.error(msg);
      }
    } catch {
      const msg = 'Failed to insert freeze frame';
      setSnapshotStatus(msg);
      toast.error(msg);
    } finally {
      setInsertingFreezeFrame(false);
    }
  }, [insertingFreezeFrame, primaryVisualClip, primaryVisualTrackLocked]);

  const showBlackFrame =
    hasClips &&
    visibleVisualClips.length === 0 &&
    activeTextClips.length === 0 &&
    activeTextOverlays.length === 0;

  return (
    <div className="h-full flex bg-background">
      <div className="flex-1 flex flex-col min-w-0">
        {/* Preview Top Bar: Aspect Ratio, Export-only Badge & Transform Toggle */}
        <div className="h-8 px-3 border-b border-border bg-card/80 flex items-center justify-between gap-2 flex-shrink-0">
          <div className="flex items-center gap-1.5 min-w-0">
            <div className="flex items-center gap-1">
              {ASPECT_RATIOS.map((ratio) => (
                <button
                  key={ratio}
                  type="button"
                  onClick={() => setAspectRatio(ratio)}
                  className={cn(
                    'px-1.5 py-0.5 rounded text-3xs font-mono transition-colors',
                    aspectRatio === ratio
                      ? 'bg-primary text-primary-foreground font-semibold'
                      : 'text-muted-foreground hover:text-foreground hover:bg-muted',
                  )}
                >
                  {ratio}
                </button>
              ))}
            </div>
            {exportOnlyFilters.length > 0 && (
              <span
                data-testid="export-only-filter-badge"
                title={`Export-only filters (${exportOnlyFilters.join(', ')}) apply during export`}
                className="px-2 py-0.5 rounded bg-muted/70 border border-border text-3xs text-muted-foreground whitespace-nowrap"
              >
                {exportOnlyFilters.length} export-only {exportOnlyFilters.length === 1 ? 'filter' : 'filters'}
              </span>
            )}
          </div>

          <div className="flex items-center gap-1.5 text-3xs font-mono text-muted-foreground">
            <span>{dims.width}×{dims.height} · {fps}fps</span>
            {primaryVisualClip && (
              <>
                <Button
                  variant={transformMode ? 'secondary' : 'ghost'}
                  size="sm"
                  className="h-5 px-1.5 text-3xs gap-1"
                  onClick={() => setTransformMode((v) => !v)}
                  title="Toggle interactive on-canvas transform"
                >
                  <Move className="w-2.5 h-2.5" /> Transform
                </Button>
                <Button
                  variant="ghost"
                  size="icon"
                  className="h-5 w-5"
                  aria-label="Reset transform"
                  onClick={() => updateClipTransform(primaryVisualClip.id, { ...DEFAULT_CLIP_TRANSFORM })}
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
          {hasContent ? (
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
              {/* Timeline gap black frame */}
              {showBlackFrame && (
                <div data-testid="preview-black-frame" className="absolute inset-0 bg-black" />
              )}

              {/* Active visual timeline clips */}
              {visibleVisualClips.map((active) => {
                const media = active.media;
                if (!media) return null;
                if (isMediaFileOffline(media)) {
                  return (
                    <div
                      key={active.clip.id}
                      data-testid={`preview-offline-clip-${active.clip.id}`}
                      className="absolute inset-0 flex flex-col items-center justify-center bg-zinc-900/95 text-amber-300 px-4 text-center gap-1"
                    >
                      <span className="text-xs font-semibold uppercase tracking-wider">Media Offline</span>
                      <span className="text-3xs text-zinc-300 truncate max-w-full">{media.name}</span>
                      <span className="text-3xs text-zinc-400">Relink in Media Bin to restore preview</span>
                    </div>
                  );
                }
                const kfProps = getClipKeyframeProps(active.clip.id, playheadAtChange);
                const effects = buildClipVisualEffects(active.clip, playheadAtChange, kfProps);
                const combinedTransform = computeClipCombinedTransform(active.clip, effects.transform) || undefined;
                const maskStyle = buildShapeMaskPreviewStyle(active.clip.shapeMask);
                const chromaKeySummary = buildChromaKeyPreviewSummary(active.clip.chromaKey);
                const isPrimary = primaryVisualClip?.id === active.clip.id;

                return (
                  <div
                    key={active.clip.id}
                    data-testid={`preview-visual-clip-${active.clip.id}`}
                    className={cn(
                      'absolute inset-0 flex items-center justify-center',
                      isPrimary && transformMode && 'cursor-move',
                    )}
                    onMouseDown={isPrimary ? handleStageDrag : undefined}
                  >
                    {media.type === 'image' ? (
                      <img
                        ref={(el) => {
                          if (el) imageElsRef.current.set(active.clip.id, el);
                          else imageElsRef.current.delete(active.clip.id);
                        }}
                        src={media.url}
                        alt={media.name}
                        className="w-full h-full object-contain pointer-events-none select-none"
                        style={{
                          filter: effects.filter,
                          transform: combinedTransform,
                          opacity: effects.opacity,
                          clipPath: maskStyle.clipPath ?? effects.clipPath,
                          maskImage: maskStyle.maskImage,
                          WebkitMaskImage: maskStyle.WebkitMaskImage,
                        }}
                      />
                    ) : (
                      <video
                        ref={(el) => {
                          if (el) videoElsRef.current.set(active.clip.id, el);
                          else videoElsRef.current.delete(active.clip.id);
                        }}
                        src={resolveMediaPlaybackUrl(media, proxyMode)}
                        className="w-full h-full object-contain pointer-events-none select-none"
                        muted={muted || isTrackAudioMuted(active.track.id) || playbackRate < 0}
                        playsInline
                        style={{
                          filter: effects.filter,
                          transform: combinedTransform,
                          opacity: effects.opacity,
                          clipPath: maskStyle.clipPath ?? effects.clipPath,
                          maskImage: maskStyle.maskImage,
                          WebkitMaskImage: maskStyle.WebkitMaskImage,
                        }}
                      />
                    )}

                    {/* Subtle non-interactive studio chroma key status pill */}
                    {chromaKeySummary && (
                      <div
                        data-testid={`preview-chroma-key-badge-${active.clip.id}`}
                        className="absolute top-2 left-2 z-20 pointer-events-none select-none inline-flex items-center gap-1.5 rounded-full bg-zinc-950/80 border border-emerald-500/40 px-2 py-0.5 text-3xs font-mono text-zinc-100 shadow-sm"
                      >
                        <span
                          className="w-2 h-2 rounded-full border border-white/40 flex-shrink-0"
                          style={{ backgroundColor: chromaKeySummary.keyColor }}
                          aria-hidden="true"
                        />
                        <span>{chromaKeySummary.label}</span>
                      </div>
                    )}

                    {/* Live Vignette overlay (always mounted for imperative DOM updates) */}
                    <div
                      ref={(el) => {
                        if (el) vignetteElsRef.current.set(active.clip.id, el);
                        else vignetteElsRef.current.delete(active.clip.id);
                      }}
                      data-testid={`preview-vignette-${active.clip.id}`}
                      className="absolute inset-0 pointer-events-none"
                      style={{
                        background: computeVignetteBackground(effects.vignetteIntensity),
                      }}
                    />

                    {/* Interactive Transform Selection Box */}
                    {isPrimary && transformMode && selection.includes(active.clip.id) && (
                      <div className="absolute inset-0 border border-primary/80 pointer-events-none">
                        <div
                          className="absolute -bottom-1.5 -right-1.5 w-3.5 h-3.5 rounded-full bg-primary border-2 border-background cursor-nwse-resize pointer-events-auto"
                          onMouseDown={handleScaleDrag}
                          title="Drag to scale"
                        />
                      </div>
                    )}
                  </div>
                );
              })}

              {/* Hidden audio-only elements for active audio tracks */}
              {evaluation.audioClips.map((active) =>
                active.media && !isMediaFileOffline(active.media) ? (
                  <audio
                    key={active.clip.id}
                    ref={(el) => {
                      if (el) audioElsRef.current.set(active.clip.id, el);
                      else audioElsRef.current.delete(active.clip.id);
                    }}
                    src={active.media.url}
                    muted={muted || isTrackAudioMuted(active.track.id) || playbackRate < 0}
                  />
                ) : null,
              )}

              {/* Fallback media preview when media is imported without timeline clips */}
              {!hasClips && fallbackMedia && (
                <div className="relative w-full h-full flex items-center justify-center">
                  {fallbackMedia.type === 'image' ? (
                    <img
                      src={fallbackMedia.url}
                      alt={fallbackMedia.name}
                      className="w-full h-full object-contain pointer-events-none select-none"
                    />
                  ) : (
                    <video
                      ref={fallbackVideoRef}
                      src={resolveMediaPlaybackUrl(fallbackMedia, proxyMode)}
                      className="w-full h-full object-contain pointer-events-none select-none"
                      muted={muted || playbackRate < 0}
                      playsInline
                    />
                  )}
                </div>
              )}

              {/* Normalized clip filter text overlays */}
              <TextOverlays overlays={activeTextOverlays} />

              {/* Active Text Track Clips (Interactive on-canvas drag, resize, arrow nudge & double-click inline edit) */}
              {activeTextClips.map((tc) => {
                const cfg = tc.textContent!;
                const t = tc.transform || DEFAULT_CLIP_TRANSFORM;
                const isSelected = selection.includes(tc.id);
                const isEditing = editingTextClipId === tc.id;
                const textEffects = buildClipVisualEffects(tc, playheadAtChange);

                return (
                  <div
                    key={tc.id}
                    data-testid={`canvas-text-clip-${tc.id}`}
                    tabIndex={0}
                    role="button"
                    aria-label={`Text overlay: ${cfg.text}. Double-click to edit, drag or use arrow keys to move.`}
                    aria-pressed={isSelected}
                    onPointerDown={(e) => handleTextOverlayDrag(e, tc)}
                    onClick={(e) => {
                      e.stopPropagation();
                      selectClip(tc.id);
                    }}
                    onDoubleClick={(e) => {
                      e.stopPropagation();
                      selectClip(tc.id);
                      setEditingTextDraft(cfg.text);
                      setEditingTextClipId(tc.id);
                    }}
                    onKeyDown={(e) => {
                      if (isEditing) return;
                      if (e.key === 'Enter' || e.key === 'F2') {
                        e.preventDefault();
                        e.stopPropagation();
                        setEditingTextDraft(cfg.text);
                        setEditingTextClipId(tc.id);
                        return;
                      }
                      const nudged = computeTextOverlayArrowNudge(t.x, t.y, e.key, e.shiftKey);
                      if (nudged) {
                        e.preventDefault();
                        e.stopPropagation();
                        updateClipTransform(tc.id, nudged);
                      }
                    }}
                    className={cn(
                      'absolute select-none px-3 py-1 rounded max-w-[90%] z-20 cursor-move focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary',
                      isSelected && 'ring-1 ring-primary/90',
                    )}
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
                      opacity: textEffects.opacity,
                      clipPath: textEffects.clipPath,
                    }}
                  >
                    {isEditing ? (
                      <input
                        data-testid={`canvas-text-input-${tc.id}`}
                        aria-label="Edit text overlay"
                        value={editingTextDraft}
                        onChange={(e) => setEditingTextDraft(e.target.value)}
                        onBlur={() => commitInlineTextEdit(tc)}
                        onKeyDown={(e) => {
                          e.stopPropagation();
                          if (e.key === 'Enter') {
                            e.preventDefault();
                            commitInlineTextEdit(tc);
                          } else if (e.key === 'Escape') {
                            e.preventDefault();
                            setEditingTextClipId(null);
                          }
                        }}
                        onPointerDown={(e) => e.stopPropagation()}
                        autoFocus
                        className="bg-transparent border-none outline-none text-inherit font-inherit text-center min-w-[4ch]"
                        style={{ color: cfg.color, fontFamily: cfg.fontFamily }}
                      />
                    ) : (
                      cfg.text
                    )}

                    {isSelected && !isEditing && (
                      <div
                        data-testid={`canvas-text-resize-${tc.id}`}
                        role="slider"
                        aria-label="Resize text overlay"
                        aria-valuemin={25}
                        aria-valuemax={400}
                        aria-valuenow={Math.round(t.scale * 100)}
                        tabIndex={0}
                        onPointerDown={(e) => handleTextOverlayResize(e, tc)}
                        onClick={(e) => e.stopPropagation()}
                        title="Drag to resize text"
                        className="absolute -bottom-1.5 -right-1.5 w-3 h-3 rounded-full bg-primary border-2 border-background cursor-nwse-resize"
                      />
                    )}
                  </div>
                );
              })}

              {/* Caption Overlay */}
              {hasCaptions && (
                <Suspense fallback={null}>
                  <LazyCaptionOverlay
                    captionStyle={captionStyle}
                    onStyleChange={setCaptionStyle}
                    onCaptionClick={() => setShowCaptionProps(true)}
                    containerRef={stageRef}
                  />
                </Suspense>
              )}

              {/* Non-exported Preview Composition & Safe-Zone Guides */}
              {guideMode !== 'off' && (
                <Suspense fallback={null}>
                  <LazyPreviewGuideOverlay mode={guideMode} aspectRatio={aspectRatio} />
                </Suspense>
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
              <div className="flex flex-wrap items-center justify-center gap-2">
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
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  disabled={loadingSample}
                  className="gap-1.5 text-muted-foreground hover:text-foreground"
                  onClick={(e) => {
                    e.stopPropagation();
                    void handleTrySampleVideo();
                  }}
                >
                  {loadingSample ? (
                    <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />
                  ) : (
                    <Sparkles className="w-4 h-4" aria-hidden="true" />
                  )}
                  <span>{loadingSample ? 'Creating Sample...' : 'Try with Sample Video'}</span>
                </Button>
              </div>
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

          {dragOver && hasContent && (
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
              onClick={handleTogglePlay}
            >
              {isPlaying ? <Pause className="w-3.5 h-3.5" aria-hidden="true" /> : <Play className="w-3.5 h-3.5" aria-hidden="true" />}
            </IconButton>
            <IconButton variant="ghost" className="h-7 w-7" title="Next frame (Shift+Right)" aria-label="Next frame" onClick={() => stepFrame(1)}>
              <ChevronRight className="w-3.5 h-3.5" aria-hidden="true" />
            </IconButton>
            <IconButton variant="ghost" className="h-7 w-7" title="Jump to end (End)" aria-label="Jump to end" onClick={() => setPlayhead(effectiveDuration)}>
              <SkipForward className="w-3.5 h-3.5" aria-hidden="true" />
            </IconButton>
            <IconButton
              variant={loopPlayback ? 'secondary' : 'ghost'}
              className={cn('h-7 w-7 min-h-[24px] min-w-[24px]', loopPlayback && 'text-primary')}
              title={loopPlayback ? 'Loop playback on (loops In/Out range if set)' : 'Toggle loop playback'}
              aria-label={loopPlayback ? 'Disable loop playback' : 'Enable loop playback'}
              aria-pressed={loopPlayback}
              data-testid="loop-playback-toggle"
              onClick={toggleLoopPlayback}
            >
              <Repeat className="w-3.5 h-3.5" aria-hidden="true" />
            </IconButton>

            <PreviewTimecode effectiveDuration={effectiveDuration} fps={fps} setPlayhead={setPlayhead} />

            <div className="flex-1" />

            {snapshotStatus && (
              <span role="status" aria-live="polite" className="sr-only">
                {snapshotStatus}
              </span>
            )}

            {shuttleIndicator && (
              <span
                data-testid="shuttle-speed-badge"
                className={
                  shuttleIndicator.direction === 'reverse'
                    ? 'px-2 py-0.5 rounded-full bg-amber-500/20 border border-amber-500/50 text-amber-400 text-3xs font-semibold font-mono whitespace-nowrap'
                    : 'px-2 py-0.5 rounded-full bg-primary/15 border border-primary/40 text-primary text-3xs font-semibold font-mono whitespace-nowrap'
                }
              >
                {shuttleIndicator.label}
              </span>
            )}

            <select
              value={selectRate}
              onChange={(e) => setPlaybackRate(parseFloat(e.target.value))}
              className="h-6 text-3xs bg-transparent border border-border rounded px-1 text-muted-foreground cursor-pointer"
              aria-label="Playback rate"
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

            <IconButton
              variant={guideMode !== 'off' ? 'secondary' : 'ghost'}
              className={cn('h-7 w-7 min-h-[24px] min-w-[24px]', guideMode !== 'off' && 'text-primary')}
              data-testid="preview-guide-toggle"
              aria-label={`Preview guide: ${getPreviewGuideLabel(guideMode)}. Click to cycle Off, Rule of Thirds, and Safe Zones.`}
              aria-pressed={guideMode !== 'off'}
              title={`Preview guide: ${getPreviewGuideLabel(guideMode)} (not exported)`}
              onMouseEnter={() => { void prefetchPreviewGuideOverlay(); }}
              onFocus={() => { void prefetchPreviewGuideOverlay(); }}
              onClick={handleCycleGuideMode}
            >
              <Grid3x3 className="w-3.5 h-3.5" aria-hidden="true" />
            </IconButton>

            <IconButton
              variant="ghost"
              className="h-7 w-7 min-h-[24px] min-w-[24px]"
              aria-label="Capture current frame as PNG"
              title="Snapshot current frame as PNG"
              disabled={capturingSnapshot}
              onClick={() => void handleCaptureSnapshot()}
            >
              <Camera className="w-3.5 h-3.5" aria-hidden="true" />
            </IconButton>

            <Button
              type="button"
              variant="ghost"
              size="sm"
              className="h-7 min-h-[24px] px-1.5 text-3xs gap-1"
              aria-label="Freeze Frame (3s)"
              title={
                primaryVisualTrackLocked
                  ? 'Unlock track to insert freeze frame'
                  : 'Insert 3-second freeze frame at playhead'
              }
              disabled={!canInsertFreezeFrame || insertingFreezeFrame}
              onClick={() => void handleInsertFreezeFrame()}
            >
              <Snowflake className="w-3.5 h-3.5" aria-hidden="true" />
              <span className="hidden md:inline">Freeze Frame (3s)</span>
            </Button>

            <IconButton variant="ghost" className="h-7 w-7" aria-label={isFullscreen ? 'Exit fullscreen' : 'Enter fullscreen'} onClick={toggleFullscreen}>
              {isFullscreen ? <Minimize className="w-3.5 h-3.5" aria-hidden="true" /> : <Maximize className="w-3.5 h-3.5" aria-hidden="true" />}
            </IconButton>
          </div>
        </div>
      </div>

      {showCaptionProps && hasCaptions && (
        <div className="w-[260px] border-l border-border flex-shrink-0 overflow-hidden">
          <LazyPanelBoundary panelName="Caption Style">
            <LazyCaptionPropertiesPanel
              style={captionStyle}
              onChange={setCaptionStyle}
              onClose={() => setShowCaptionProps(false)}
            />
          </LazyPanelBoundary>
        </div>
      )}
    </div>
  );
}
