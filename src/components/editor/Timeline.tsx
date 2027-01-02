import { useRef, useCallback, useMemo, useState, useEffect, memo, Suspense, type MouseEvent, type KeyboardEvent, type RefObject } from 'react';
import { useShallow } from 'zustand/react/shallow';
import {
  useEditorStore,
  type Track,
  type TrackType,
  type Clip,
  type EditorToolMode,
  getNextClipColor,
} from '@/stores/editorStore';
import {
  computeRulerTicks,
  computeSnapPoints,
  computeVisibleTimeWindow,
  filterVisibleClips,
  formatSmpteTimecode,
  type VisibleTimeWindow,
} from '@/lib/timelineVirtualizer';
import { requestClipFilmstrip, type FilmstripFrameEntry } from '@/lib/filmstripCache';
import { detectWebCodecsCapabilities } from '@/lib/webcodecsEngine';
import { useCaptionsStore } from '@/stores/captionsStore';
import { useKeyframeStore } from '@/stores/keyframeStore';
import { useAccessibleNudge } from '@/hooks/useAccessibleNudge';
import {
  LazyBeatMarkers,
  LazyCaptionTrackRow,
  LazyChapterMarkerBar,
  LazyClipKeyframeDiamonds,
  LazyClipWaveform,
  LazyCopyChaptersButton,
  LazyTrackVolumePopover,
  LazyTransitionSeamDialog,
  prefetchTrackVolumePopover,
} from './lazyPanels';
import { cn } from '@/lib/utils';
import {
  Volume2, VolumeX, Lock, Unlock, Plus, ZoomIn, ZoomOut, Trash2, Scissors,
  Copy, Film, Music, Type, Sparkles, Eye, EyeOff, Headphones, Magnet,
  ChevronLeft, ChevronRight, ChevronUp, ChevronDown, ArrowRightToLine, ArrowLeftToLine, Bookmark, X,
  Pencil, Rows3,
} from 'lucide-react';
import { Button, IconButton } from '@/components/ui/button';
import { Divider } from '@astryxdesign/core/Divider';
import { Text } from '@astryxdesign/core/Text';
import { Toggle } from '@/components/ui/toggle';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import {
  clampTransitionDuration,
  getTransitionLabel,
  normalizeTransitionType,
} from '@/lib/transitions';

const TRACK_HEADER_WIDTH = 148;
const TIMELINE_DENSITY_STORAGE_KEY = 'clipsafe-timeline-density';
const DEFAULT_VIEWPORT_WIDTH_PX = 1200;
const VIRTUALIZER_OVERSCAN_PX = 320;

const PRO_NLE_TOOLS: ReadonlyArray<{ id: EditorToolMode; label: string; key: string }> = [
  { id: 'select', label: 'Select', key: 'V' },
  { id: 'blade', label: 'Blade', key: 'B' },
  { id: 'ripple', label: 'Ripple', key: 'R' },
  { id: 'roll', label: 'Roll', key: 'N' },
  { id: 'slip', label: 'Slip', key: 'Y' },
  { id: 'slide', label: 'Slide', key: 'U' },
  { id: 'range', label: 'Range', key: 'G' },
];

type TimelineDensity = 'compact' | 'standard' | 'tall';

const TIMELINE_DENSITY_ORDER: readonly TimelineDensity[] = ['compact', 'standard', 'tall'] as const;

function readSavedTimelineDensity(): TimelineDensity {
  try {
    const raw = window.localStorage.getItem(TIMELINE_DENSITY_STORAGE_KEY);
    if (raw === 'compact' || raw === 'standard' || raw === 'tall') return raw;
  } catch {
    // Ignore storage errors (private browsing / restricted iframes)
  }
  return 'standard';
}

function getEffectiveTrackHeight(baseHeight: number, density: TimelineDensity): number {
  if (density === 'compact') return Math.max(44, Math.round(baseHeight * 0.72));
  if (density === 'tall') return Math.min(128, Math.round(baseHeight * 1.38));
  return baseHeight;
}

function formatPlayheadTime(seconds: number): string {
  const clamped = Math.max(0, seconds);
  const mins = Math.floor(clamped / 60);
  const secs = clamped % 60;
  if (mins > 0) {
    return `${mins}:${secs.toFixed(1).padStart(4, '0')}`;
  }
  return `${secs.toFixed(2)}s`;
}

export const TimeRuler = memo(function TimeRuler({
  zoom,
  duration,
  visibleWindow,
}: {
  zoom: number;
  duration: number;
  visibleWindow?: VisibleTimeWindow;
}) {
  const { inPoint, outPoint, fps } = useEditorStore(
    useShallow((s) => ({
      inPoint: s.inPoint,
      outPoint: s.outPoint,
      fps: s.fps,
    })),
  );
  const ticks = useMemo(() => {
    const startSec = visibleWindow ? Math.max(0, visibleWindow.startTimeSec) : 0;
    const endSec = visibleWindow ? Math.min(duration, visibleWindow.endTimeSec) : duration;
    const windowForTicks: VisibleTimeWindow = {
      startTimeSec: startSec,
      endTimeSec: Math.max(startSec, endSec),
      totalVisibleSec: Math.max(0, endSec - startSec),
    };
    return computeRulerTicks(windowForTicks, zoom, fps);
  }, [visibleWindow, duration, zoom, fps]);

  const hasValidRange = inPoint !== null && outPoint !== null && outPoint > inPoint;

  return (
    <div className="flex border-b border-border bg-muted/30 flex-shrink-0">
      <div className="flex-shrink-0 border-r border-border px-2 flex items-center text-3xs font-mono text-muted-foreground" style={{ width: TRACK_HEADER_WIDTH }}>
        TIMELINE
      </div>
      <div className="h-6 relative flex-shrink-0" style={{ width: duration * zoom }} data-testid="timeline-ruler">
        {hasValidRange && (
          <div
            data-testid="timeline-in-out-range"
            aria-label={`Export range from ${formatPlayheadTime(inPoint)} to ${formatPlayheadTime(outPoint)}`}
            className="absolute top-0 bottom-0 bg-primary/20 border-x-2 border-primary pointer-events-none z-10"
            style={{
              left: inPoint * zoom,
              width: Math.max(2, (outPoint - inPoint) * zoom),
            }}
          />
        )}
        {inPoint !== null && (
          <div
            data-testid="timeline-in-marker"
            title={`In point: ${formatPlayheadTime(inPoint)} (I)`}
            className="absolute top-0 bottom-0 w-0.5 bg-primary pointer-events-none z-20"
            style={{ left: inPoint * zoom }}
          >
            <span className="absolute top-0 left-0 px-1 rounded-br bg-primary text-primary-foreground text-[9px] font-bold leading-tight">
              I
            </span>
          </div>
        )}
        {outPoint !== null && (
          <div
            data-testid="timeline-out-marker"
            title={`Out point: ${formatPlayheadTime(outPoint)} (O)`}
            className="absolute top-0 bottom-0 w-0.5 bg-primary pointer-events-none z-20"
            style={{ left: outPoint * zoom }}
          >
            <span className="absolute top-0 right-0 px-1 rounded-bl bg-primary text-primary-foreground text-[9px] font-bold leading-tight">
              O
            </span>
          </div>
        )}
        {ticks.map((tick) => (
          <div
            key={tick.timeSec}
            data-ruler-tick={tick.isMajor ? 'major' : 'minor'}
            className="absolute top-0 h-full flex flex-col items-start pointer-events-none"
            style={{ left: tick.timeSec * zoom }}
          >
            <div className={cn('w-px bg-border', tick.isMajor ? 'h-2.5' : 'h-1.5 opacity-60')} />
            {tick.isMajor && (
              <span className="text-3xs text-muted-foreground font-mono pl-1 whitespace-nowrap">
                {tick.label}
              </span>
            )}
          </div>
        ))}
      </div>
    </div>
  );
});

function ClipContextMenu({ x, y, clipId, onClose }: { x: number; y: number; clipId: string; onClose: () => void }) {
  const { splitClipAtPlayhead, duplicateSelected, deleteSelected, rippleDeleteClip, selectClip } = useEditorStore(
    useShallow((s) => ({
      splitClipAtPlayhead: s.splitClipAtPlayhead,
      duplicateSelected: s.duplicateSelected,
      deleteSelected: s.deleteSelected,
      rippleDeleteClip: s.rippleDeleteClip,
      selectClip: s.selectClip,
    }))
  );
  const firstBtnRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    firstBtnRef.current?.focus();
    const onKeyDown = (e: globalThis.KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [onClose]);
  const actions = [
    { label: 'Split at playhead', icon: <Scissors className="w-3 h-3" />, key: 'S', action: () => { selectClip(clipId); splitClipAtPlayhead(); } },
    { label: 'Duplicate', icon: <Copy className="w-3 h-3" />, key: 'Ctrl+D', action: () => { selectClip(clipId); duplicateSelected(); } },
    { label: 'Ripple Delete', icon: <Trash2 className="w-3 h-3" />, key: 'Shift+Del', action: () => rippleDeleteClip(clipId), destructive: true },
    { label: 'Delete', icon: <Trash2 className="w-3 h-3" />, key: 'Del', action: () => { selectClip(clipId); deleteSelected(); }, destructive: true },
  ];

  return (
    <>
      <div className="fixed inset-0 z-40" onClick={onClose} />
      <div
        role="menu"
        aria-label="Clip actions"
        className="fixed z-50 bg-popover border border-border rounded-md shadow-xl py-1 min-w-[170px]"
        style={{ left: x, top: y }}
      >
        {actions.map((a, idx) => (
          <button
            key={a.label}
            ref={idx === 0 ? firstBtnRef : undefined}
            type="button"
            role="menuitem"
            className={cn(
              'flex items-center gap-2 w-full px-3 py-1.5 text-xs hover:bg-accent focus-visible:bg-accent focus-visible:outline-none transition-colors',
              a.destructive && 'text-destructive hover:text-destructive',
            )}
            onClick={() => { a.action(); onClose(); }}
          >
            {a.icon}
            <span className="flex-1 text-left">{a.label}</span>
            <span className="text-muted-foreground text-3xs">{a.key}</span>
          </button>
        ))}
      </div>
    </>
  );
}

const COLOR_LABEL_STYLES: Record<string, { border: string; header: string }> = {
  blue: { border: 'border-blue-400/80', header: 'bg-blue-500/35' },
  emerald: { border: 'border-emerald-400/80', header: 'bg-emerald-500/35' },
  amber: { border: 'border-amber-400/80', header: 'bg-amber-500/35' },
  rose: { border: 'border-rose-400/80', header: 'bg-rose-500/35' },
  violet: { border: 'border-violet-400/80', header: 'bg-violet-500/35' },
};

const ClipFilmstripTiles = memo(function ClipFilmstripTiles({
  sourceFileId,
  trimStart,
  duration,
  widthPx,
}: {
  sourceFileId: string;
  trimStart: number;
  duration: number;
  widthPx: number;
}) {
  const mediaFile = useEditorStore((s) => s.mediaFiles.find((m) => m.id === sourceFileId)?.file);
  const [frames, setFrames] = useState<FilmstripFrameEntry[]>([]);

  const tileCount = Math.max(1, Math.min(12, Math.floor(widthPx / 64)));

  useEffect(() => {
    if (!mediaFile || widthPx < 64 || !detectWebCodecsCapabilities().videoDecode) {
      return;
    }
    const controller = new AbortController();
    const timestamps: number[] = [];
    for (let i = 0; i < tileCount; i++) {
      const ratio = tileCount === 1 ? 0.5 : i / (tileCount - 1);
      timestamps.push(Math.max(0, trimStart + ratio * Math.max(0.1, duration)));
    }

    void requestClipFilmstrip({
      mediaId: sourceFileId,
      file: mediaFile,
      timestampsSec: timestamps,
      maxWidth: 96,
      quality: 0.65,
      signal: controller.signal,
    }).then((result) => {
      if (!controller.signal.aborted && result.length > 0) {
        setFrames(result);
      }
    });

    return () => {
      controller.abort();
    };
  }, [mediaFile, sourceFileId, trimStart, duration, tileCount, widthPx]);

  if (frames.length === 0) return null;

  return (
    <div
      data-testid="clip-filmstrip"
      aria-hidden="true"
      className="absolute inset-0 flex overflow-hidden opacity-35 pointer-events-none"
    >
      {frames.map((frame) => (
        <img
          key={frame.key}
          src={frame.url}
          alt=""
          draggable={false}
          className="h-full flex-1 object-cover min-w-0"
        />
      ))}
    </div>
  );
});

export const TimelineClip = memo(function TimelineClip({
  clipId, trackLabel, zoom, duration, locked, muted = false, activeTool = 'select',
  onSelect, onOpenContextMenu, onDragStart,
}: {
  clipId: string;
  trackLabel: string;
  zoom: number;
  duration: number;
  locked: boolean;
  muted?: boolean;
  activeTool?: EditorToolMode;
  onSelect: (clipId: string, multi: boolean) => void;
  onOpenContextMenu: (x: number, y: number, clipId: string) => void;
  onDragStart: (e: MouseEvent, clip: Clip, edge?: 'left' | 'right') => void;
}) {
  const clip = useEditorStore((s) => s.clips[clipId]);
  const isSelected = useEditorStore((s) => s.selection.includes(clipId));
  const thumbnailUrl = useEditorStore((s) => {
    const sourceId = s.clips[clipId]?.sourceFileId;
    return sourceId ? s.mediaFiles.find((m) => m.id === sourceId)?.thumbnailUrl : undefined;
  });

  const { onKeyDown: handleNudgeKeyDown } = useAccessibleNudge({
    onLeft: (fine) => useEditorStore.getState().nudgeClip(clipId, fine ? -0.1 : -0.5),
    onRight: (fine) => useEditorStore.getState().nudgeClip(clipId, fine ? 0.1 : 0.5),
    onUp: () => useEditorStore.getState().moveClipToAdjacentTrack(clipId, 'up'),
    onDown: () => useEditorStore.getState().moveClipToAdjacentTrack(clipId, 'down'),
    requireAlt: true,
  });

  const hasWaveform = useEditorStore((s) =>
    clip
      ? Boolean(s.mediaFiles.find((m) => m.id === clip.sourceFileId)?.waveform?.length)
      : false,
  );
  const hasKeyframes = useKeyframeStore((s) =>
    s.keyframes.some((k) => k.clipId === clipId),
  );

  const handleClipKeyDown = useCallback(
    (e: KeyboardEvent<HTMLDivElement>) => {
      if (e.key === 'Enter' || e.key === ' ') {
        e.preventDefault();
        e.stopPropagation();
        onSelect(clipId, e.shiftKey || e.ctrlKey || e.metaKey);
        return;
      }
      if ((e.shiftKey && e.key === 'F10') || e.key === 'ContextMenu') {
        e.preventDefault();
        e.stopPropagation();
        const rect = e.currentTarget.getBoundingClientRect();
        onOpenContextMenu(rect.left + 12, rect.bottom + 4, clipId);
        return;
      }
      handleNudgeKeyDown(e);
    },
    [clipId, onSelect, onOpenContextMenu, handleNudgeKeyDown],
  );

  const handleTrimKeyDown = useCallback(
    (edge: 'left' | 'right') => (e: KeyboardEvent<HTMLDivElement>) => {
      if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return;
      e.preventDefault();
      e.stopPropagation();
      const step = e.shiftKey ? 0.1 : 0.5;
      const delta = e.key === 'ArrowLeft' ? -step : step;
      useEditorStore.getState().trimClipEdge(clipId, edge, delta);
    },
    [clipId],
  );

  if (!clip) return null;

  const width = Math.max(clip.duration * zoom, 12);
  const showHandles = (width > 24 || isSelected) && !locked;
  const clipEnd = Number((clip.startOnTimeline + clip.duration).toFixed(2));
  const leftMax = Number(Math.max(0, clip.startOnTimeline + clip.duration - 0.1).toFixed(2));
  const rightMin = Number((clip.startOnTimeline + 0.1).toFixed(2));
  const rightMax = Number(Math.max(duration, clipEnd).toFixed(2));
  const isDisabled = Boolean(clip.disabled);
  const labelTint = clip.colorLabel && clip.colorLabel !== 'default' ? COLOR_LABEL_STYLES[clip.colorLabel] : undefined;

  const bodyCursorClass = locked
    ? 'cursor-not-allowed'
    : activeTool === 'blade'
      ? 'cursor-crosshair'
      : activeTool === 'roll'
        ? 'cursor-col-resize'
        : activeTool === 'slip' || activeTool === 'slide'
          ? 'cursor-ew-resize'
          : 'cursor-grab active:cursor-grabbing';

  return (
    <div
      data-clip-id={clip.id}
      data-active-tool={activeTool}
      data-color-label={clip.colorLabel ?? 'default'}
      data-disabled={isDisabled ? 'true' : undefined}
      className={cn(
        'absolute top-1 bottom-1 rounded-md text-3xs font-medium overflow-visible select-none group border transition-shadow',
        locked ? 'cursor-not-allowed opacity-70 border-border' : labelTint ? labelTint.border : 'border-white/15',
        isDisabled && 'grayscale-[40%]',
        isSelected ? 'ring-2 ring-amber-400 shadow-lg z-10' : 'hover:ring-1 hover:ring-primary/60',
      )}
      style={{
        left: clip.startOnTimeline * zoom,
        width,
        backgroundColor: clip.color,
        opacity: isDisabled ? 0.42 : Math.max(0.35, clip.opacity ?? 1),
      }}
    >
      {/* Main focusable clip body (sibling to trim sliders to avoid nested interactive roles) */}
      <div
        tabIndex={0}
        role="button"
        aria-pressed={isSelected}
        aria-label={`${clip.label} on track ${trackLabel}, starts at ${clip.startOnTimeline.toFixed(2)}s, duration ${clip.duration.toFixed(2)}s${isDisabled ? ', disabled' : ''}`}
        className={cn(
          'relative w-full h-full rounded-md overflow-hidden focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-400 focus-visible:ring-offset-1 focus-visible:ring-offset-background',
          bodyCursorClass,
        )}
        onClick={(e) => {
          e.stopPropagation();
          if (activeTool === 'blade') {
            if (locked) return;
            const minCut = clip.startOnTimeline + 0.055;
            const maxCut = clip.startOnTimeline + clip.duration - 0.055;
            if (maxCut > minCut && zoom > 0) {
              const rect = e.currentTarget.getBoundingClientRect();
              const rawTime = clip.startOnTimeline + (e.clientX - rect.left) / zoom;
              const cutTime = Number(Math.max(minCut, Math.min(maxCut, rawTime)).toFixed(3));
              useEditorStore.getState().splitClipAtTimestamps(clip.id, [cutTime]);
            }
            return;
          }
          onSelect(clip.id, e.shiftKey || e.ctrlKey || e.metaKey);
        }}
        onContextMenu={(e) => {
          e.preventDefault();
          onOpenContextMenu(e.clientX, e.clientY, clip.id);
        }}
        onMouseDown={(e) => {
          if (e.button === 0 && !locked && activeTool !== 'blade') {
            onDragStart(e, clip);
          }
        }}
        onKeyDown={handleClipKeyDown}
      >
        {/* Disabled diagonal stripe overlay */}
        {isDisabled && (
          <div
            aria-hidden="true"
            className="absolute inset-0 pointer-events-none z-[5]"
            style={{
              backgroundImage:
                'repeating-linear-gradient(-45deg, rgba(0,0,0,0.28) 0px, rgba(0,0,0,0.28) 4px, transparent 4px, transparent 8px)',
            }}
          />
        )}

        {/* Thumbnail strip background for video/image clips */}
        {thumbnailUrl && (
          <div
            className="absolute inset-0 opacity-30 bg-repeat-x bg-contain pointer-events-none"
            style={{ backgroundImage: `url(${thumbnailUrl})` }}
          />
        )}

        {/* Lazy-populated Mediabunny LRU filmstrip tiles for visible video clips */}
        {clip.type === 'video' && width >= 64 && (
          <ClipFilmstripTiles
            sourceFileId={clip.sourceFileId}
            trimStart={clip.trimStart}
            duration={clip.duration}
            widthPx={width}
          />
        )}

        {/* Trim-aligned audio waveform visualization bars (render-isolated, lazy-loaded) */}
        {hasWaveform && clip.type !== 'text' && clip.type !== 'image' && clip.type !== 'overlay' && (
          <Suspense fallback={null}>
            <LazyClipWaveform
              sourceFileId={clip.sourceFileId}
              trimStart={clip.trimStart}
              clipDuration={clip.duration}
              sourceDuration={clip.sourceDuration}
              muted={muted || clip.volume === 0 || isDisabled}
              targetBars={Math.max(8, Math.min(48, Math.floor(width / 4)))}
            />
          </Suspense>
        )}

        <div className={cn('relative z-10 px-2.5 py-0.5 flex items-center gap-1 text-white drop-shadow pointer-events-none', labelTint?.header)}>
          <span className="truncate font-semibold">{clip.label}</span>
          {isDisabled && (
            <span
              data-testid="clip-disabled-badge"
              className="text-3xs bg-black/65 px-1 rounded uppercase tracking-tight flex-shrink-0"
            >
              Disabled
            </span>
          )}
          {clip.speed !== 1 && <span className="text-3xs bg-black/40 px-1 rounded">{clip.speed}×</span>}
          {clip.filters.length > 0 && (
            <span className="text-3xs bg-black/40 px-1 rounded">{clip.filters.length}fx</span>
          )}
          {width > 72 && (
            <span className="text-3xs font-mono opacity-80 ml-auto flex-shrink-0">{clip.duration.toFixed(1)}s</span>
          )}
        </div>

        {/* Keyframe diamonds on clip (lazy-loaded only when clip has keyframes) */}
        {hasKeyframes && (
          <Suspense fallback={null}>
            <LazyClipKeyframeDiamonds
              clipId={clip.id}
              clipStart={clip.startOnTimeline}
              clipDuration={clip.duration}
              zoom={zoom}
            />
          </Suspense>
        )}
      </div>

      {showHandles && (
        <div
          tabIndex={0}
          role="slider"
          aria-label={`Trim start of ${clip.label}`}
          aria-orientation="horizontal"
          aria-valuemin={0}
          aria-valuemax={leftMax}
          aria-valuenow={Number(clip.startOnTimeline.toFixed(2))}
          aria-valuetext={`${clip.startOnTimeline.toFixed(2)} seconds`}
          className={cn(
            'absolute left-0 top-0 bottom-0 w-2 cursor-col-resize z-20 flex items-center justify-center rounded-l-md transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-400',
            isSelected ? 'bg-amber-500/90 hover:bg-amber-400' : 'bg-black/0 hover:bg-white/40 focus-visible:bg-amber-500/90',
          )}
          onMouseDown={(e) => { e.stopPropagation(); onDragStart(e, clip, 'left'); }}
          onClick={(e) => e.stopPropagation()}
          onKeyDown={handleTrimKeyDown('left')}
          title="Trim start"
        >
          <span className={cn('w-0.5 h-4 rounded-full', isSelected ? 'bg-background/80' : 'bg-transparent group-hover:bg-background/60 group-focus-within:bg-background/60')} aria-hidden="true" />
        </div>
      )}

      {showHandles && (
        <div
          tabIndex={0}
          role="slider"
          aria-label={`Trim end of ${clip.label}`}
          aria-orientation="horizontal"
          aria-valuemin={rightMin}
          aria-valuemax={rightMax}
          aria-valuenow={clipEnd}
          aria-valuetext={`${clipEnd.toFixed(2)} seconds`}
          className={cn(
            'absolute right-0 top-0 bottom-0 w-2 cursor-col-resize z-20 flex items-center justify-center rounded-r-md transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-400',
            isSelected ? 'bg-amber-500/90 hover:bg-amber-400' : 'bg-black/0 hover:bg-white/40 focus-visible:bg-amber-500/90',
          )}
          onMouseDown={(e) => { e.stopPropagation(); onDragStart(e, clip, 'right'); }}
          onClick={(e) => e.stopPropagation()}
          onKeyDown={handleTrimKeyDown('right')}
          title="Trim end"
        >
          <span className={cn('w-0.5 h-4 rounded-full', isSelected ? 'bg-background/80' : 'bg-transparent group-hover:bg-background/60 group-focus-within:bg-background/60')} aria-hidden="true" />
        </div>
      )}
    </div>
  );
});

const TrackTypeIcon = ({ type }: { type: TrackType }) => {
  switch (type) {
    case 'video': return <Film className="w-3 h-3 text-blue-400" aria-hidden="true" />;
    case 'audio': return <Music className="w-3 h-3 text-emerald-400" aria-hidden="true" />;
    case 'text': return <Type className="w-3 h-3 text-purple-400" aria-hidden="true" />;
    case 'overlay': return <Sparkles className="w-3 h-3 text-amber-400" aria-hidden="true" />;
  }
};

/* ───── Clickable Transition Seam Badges - MEMOIZED ───── */
interface TransitionSeam {
  key: string;
  leftClipId: string;
  rightClipId: string;
  seamTime: number;
  transitionType?: string;
  duration: number;
  maxDuration: number;
}

const TrackTransitionSeams = memo(function TrackTransitionSeams({
  trackId,
  trackType,
  zoom,
  locked,
}: {
  trackId: string;
  trackType: TrackType;
  zoom: number;
  locked: boolean;
}) {
  const [openSeamKey, setOpenSeamKey] = useState<string | null>(null);
  const setClipTransition = useEditorStore((s) => s.setClipTransition);

  // Primitive string selector guarantees stable Object.is comparison and full render isolation per track
  const seamSignature = useEditorStore((s) => {
    if (trackType === 'audio') return '';
    const parts: string[] = [];
    for (const c of Object.values(s.clips)) {
      if (c.trackId !== trackId) continue;
      parts.push(
        `${c.id}:${c.startOnTimeline}:${c.duration}:${c.transitionIn ?? ''}:${c.transitionOut ?? ''}:${c.transitionDuration ?? ''}`,
      );
    }
    if (parts.length < 2) return '';
    parts.sort();
    return parts.join('|');
  });

  const seams = useMemo<TransitionSeam[]>(() => {
    if (!seamSignature || trackType === 'audio') return [];
    const clips = useEditorStore.getState().clips;
    const trackClips = Object.values(clips)
      .filter((c) => c.trackId === trackId)
      .sort((a, b) => a.startOnTimeline - b.startOnTimeline);
    if (trackClips.length < 2) return [];

    const out: TransitionSeam[] = [];
    for (let i = 0; i < trackClips.length - 1; i++) {
      const left = trackClips[i];
      const right = trackClips[i + 1];
      const leftEnd = left.startOnTimeline + left.duration;
      if (Math.abs(right.startOnTimeline - leftEnd) > 0.15) continue;

      const maxDuration = Math.max(0.05, Math.min(left.duration, right.duration) / 2);
      const activeType =
        normalizeTransitionType(right.transitionIn) ??
        normalizeTransitionType(left.transitionOut);
      const duration = activeType
        ? clampTransitionDuration(
            right.duration,
            left.duration,
            right.transitionDuration ?? left.transitionDuration,
          )
        : clampTransitionDuration(right.duration, left.duration, 0.5);

      out.push({
        key: `${left.id}__${right.id}`,
        leftClipId: left.id,
        rightClipId: right.id,
        seamTime: right.startOnTimeline,
        transitionType: activeType,
        duration,
        maxDuration: Number(maxDuration.toFixed(3)),
      });
    }
    return out;
  }, [seamSignature, trackId, trackType]);

  useEffect(() => {
    if (!openSeamKey) return;
    const handleKey = (e: globalThis.KeyboardEvent) => {
      if (e.key === 'Escape') setOpenSeamKey(null);
    };
    const handleClickOutside = () => setOpenSeamKey(null);
    window.addEventListener('keydown', handleKey);
    window.addEventListener('click', handleClickOutside);
    return () => {
      window.removeEventListener('keydown', handleKey);
      window.removeEventListener('click', handleClickOutside);
    };
  }, [openSeamKey]);

  if (seams.length === 0) return null;

  return (
    <>
      {seams.map((seam) => {
        const isOpen = openSeamKey === seam.key;
        return (
          <div
            key={seam.key}
            className="absolute top-1/2 -translate-y-1/2 -translate-x-1/2 z-30"
            style={{ left: seam.seamTime * zoom }}
            onClick={(e) => e.stopPropagation()}
          >
            <button
              type="button"
              disabled={locked}
              data-testid={`transition-seam-${seam.rightClipId}`}
              aria-expanded={isOpen}
              aria-haspopup="dialog"
              aria-label={
                seam.transitionType
                  ? `Edit ${getTransitionLabel(seam.transitionType)} transition (${seam.duration.toFixed(2)}s)`
                  : 'Add transition between clips'
              }
              title={
                seam.transitionType
                  ? `${getTransitionLabel(seam.transitionType)} (${seam.duration.toFixed(2)}s)`
                  : 'Add transition between clips'
              }
              onClick={(e) => {
                e.stopPropagation();
                setOpenSeamKey((prev) => (prev === seam.key ? null : seam.key));
              }}
              className={cn(
                'h-5 min-w-5 px-1 rounded-full border text-3xs font-mono flex items-center justify-center gap-0.5 shadow-sm transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
                seam.transitionType
                  ? 'bg-primary text-primary-foreground border-primary hover:bg-primary/90'
                  : 'bg-card/90 text-muted-foreground border-control-border hover:text-foreground hover:border-primary',
              )}
            >
              <Sparkles className="w-2.5 h-2.5 shrink-0" aria-hidden="true" />
              {seam.transitionType && <span>{seam.duration.toFixed(1)}s</span>}
            </button>
            {isOpen && (
              <Suspense fallback={null}>
                <LazyTransitionSeamDialog
                  leftClipId={seam.leftClipId}
                  rightClipId={seam.rightClipId}
                  transitionType={seam.transitionType}
                  duration={seam.duration}
                  maxDuration={seam.maxDuration}
                  onSetTransition={setClipTransition}
                />
              </Suspense>
            )}
          </div>
        );
      })}
    </>
  );
});

/* ───── Track row - MEMOIZED ───── */
export const TrackRow = memo(function TrackRow({
  track, zoom, duration, trackIndex, allTracks, onSnapLine, density = 'standard', visibleWindow, activeTool = 'select',
}: {
  track: Track;
  clips?: Clip[];
  zoom: number;
  duration: number;
  trackIndex: number;
  allTracks: Track[];
  onSnapLine?: (time: number | null) => void;
  density?: TimelineDensity;
  visibleWindow?: VisibleTimeWindow;
  activeTool?: EditorToolMode;
}) {
  const {
    toggleTrackMute, toggleTrackSolo, toggleTrackLock, toggleTrackVisibility,
    removeTrack, reorderTracks, renameTrack, selectClip, moveClip, trimClipLeft, trimClipRight,
    snapEnabled,
  } = useEditorStore(
    useShallow((s) => ({
      toggleTrackMute: s.toggleTrackMute,
      toggleTrackSolo: s.toggleTrackSolo,
      toggleTrackLock: s.toggleTrackLock,
      toggleTrackVisibility: s.toggleTrackVisibility,
      removeTrack: s.removeTrack,
      reorderTracks: s.reorderTracks,
      renameTrack: s.renameTrack,
      selectClip: s.selectClip,
      moveClip: s.moveClip,
      trimClipLeft: s.trimClipLeft,
      trimClipRight: s.trimClipRight,
      snapEnabled: s.snapEnabled,
    }))
  );
  const clipIds = useEditorStore(
    useShallow((s) => {
      const trackClips: Clip[] = [];
      for (const c of Object.values(s.clips)) {
        if (c.trackId === track.id) trackClips.push(c);
      }
      if (!visibleWindow) {
        return trackClips.map((c) => c.id);
      }
      return filterVisibleClips(trackClips, visibleWindow).visible.map((c) => c.id);
    }),
  );
  const [contextMenu, setContextMenu] = useState<{ x: number; y: number; clipId: string } | null>(null);
  const [isRenaming, setIsRenaming] = useState(false);
  const [draftLabel, setDraftLabel] = useState(track.label);
  const [showVolumePopover, setShowVolumePopover] = useState(false);

  const rowHeight = getEffectiveTrackHeight(track.height, density);
  const trackVolume = typeof track.volume === 'number' && Number.isFinite(track.volume)
    ? Math.max(0, Math.min(2, track.volume))
    : 1;
  const trackVolumePct = Math.round(trackVolume * 100);

  const startRenaming = useCallback(() => {
    setDraftLabel(track.label);
    setIsRenaming(true);
  }, [track.label]);

  const commitRename = useCallback(() => {
    setIsRenaming(false);
    const trimmed = draftLabel.trim();
    if (trimmed && trimmed !== track.label) {
      renameTrack(track.id, trimmed);
    }
  }, [draftLabel, renameTrack, track.id, track.label]);

  const cancelRename = useCallback(() => {
    setIsRenaming(false);
    setDraftLabel(track.label);
  }, [track.label]);

  const handleSelectClip = useCallback((clipId: string, multi: boolean) => {
    selectClip(clipId, multi);
  }, [selectClip]);

  const handleOpenContextMenu = useCallback((x: number, y: number, clipId: string) => {
    selectClip(clipId);
    setContextMenu({ x, y, clipId });
  }, [selectClip]);

  const handleDragStart = useCallback(
    (e: MouseEvent, clip: Clip, edge?: 'left' | 'right') => {
      if (track.locked) return;
      if (activeTool === 'blade') return;
      e.preventDefault();

      const startX = e.clientX;
      const startY = e.clientY;

      // Pro-NLE Slip (Y), Slide (U), and Roll (N) single-snapshot pointer-drag interactions
      if (!edge && (activeTool === 'slip' || activeTool === 'slide')) {
        let lastMoveX: number | null = null;
        const onToolMove = (me: globalThis.MouseEvent) => {
          lastMoveX = me.clientX;
        };
        const onToolUp = (ue: globalThis.MouseEvent) => {
          window.removeEventListener('mousemove', onToolMove);
          window.removeEventListener('mouseup', onToolUp);
          const endX = ue.clientX !== 0 || lastMoveX === null ? ue.clientX : lastMoveX;
          const deltaSec = (endX - startX) / zoom;
          if (!Number.isFinite(deltaSec) || Math.abs(deltaSec) < 0.005) return;
          const store = useEditorStore.getState();
          if (activeTool === 'slip') {
            store.slipClip(clip.id, deltaSec);
          } else {
            store.slideClip(clip.id, deltaSec);
          }
        };
        window.addEventListener('mousemove', onToolMove);
        window.addEventListener('mouseup', onToolUp);
        return;
      }

      if (activeTool === 'roll') {
        const state = useEditorStore.getState();
        const trackClips = Object.values(state.clips)
          .filter((c) => c.trackId === clip.trackId)
          .sort((a, b) => a.startOnTimeline - b.startOnTimeline || a.id.localeCompare(b.id));
        const idx = trackClips.findIndex((c) => c.id === clip.id);
        const TOUCH_EPS = 0.05;
        const prevCandidate = idx > 0 ? trackClips[idx - 1] : undefined;
        const nextCandidate = idx >= 0 && idx < trackClips.length - 1 ? trackClips[idx + 1] : undefined;
        const prevTouching =
          prevCandidate && Math.abs(prevCandidate.startOnTimeline + prevCandidate.duration - clip.startOnTimeline) <= TOUCH_EPS
            ? prevCandidate
            : undefined;
        const nextTouching =
          nextCandidate && Math.abs(nextCandidate.startOnTimeline - (clip.startOnTimeline + clip.duration)) <= TOUCH_EPS
            ? nextCandidate
            : undefined;

        let pair: [string, string] | null = null;
        if (edge === 'left' && prevTouching) {
          pair = [prevTouching.id, clip.id];
        } else if (edge === 'right' && nextTouching) {
          pair = [clip.id, nextTouching.id];
        } else if (prevTouching && nextTouching) {
          const rect = e.currentTarget.getBoundingClientRect();
          const relX = rect.width > 0 ? (e.clientX - rect.left) / rect.width : 0.5;
          pair = relX < 0.5 ? [prevTouching.id, clip.id] : [clip.id, nextTouching.id];
        } else if (prevTouching) {
          pair = [prevTouching.id, clip.id];
        } else if (nextTouching) {
          pair = [clip.id, nextTouching.id];
        }

        if (!pair) return;
        const [leftClipId, rightClipId] = pair;
        let lastMoveX: number | null = null;
        const onRollMove = (me: globalThis.MouseEvent) => {
          lastMoveX = me.clientX;
        };
        const onRollUp = (ue: globalThis.MouseEvent) => {
          window.removeEventListener('mousemove', onRollMove);
          window.removeEventListener('mouseup', onRollUp);
          const endX = ue.clientX !== 0 || lastMoveX === null ? ue.clientX : lastMoveX;
          const deltaSec = (endX - startX) / zoom;
          if (!Number.isFinite(deltaSec) || Math.abs(deltaSec) < 0.005) return;
          useEditorStore.getState().rollEdit(leftClipId, rightClipId, deltaSec);
        };
        window.addEventListener('mousemove', onRollMove);
        window.addEventListener('mouseup', onRollUp);
        return;
      }
      const originalStart = clip.startOnTimeline;
      const originalDuration = clip.duration;
      const originalTrackId = clip.trackId;
      let currentTrackId = originalTrackId;
      let hasRecordedHistory = false;
      let lastAppliedStart = originalStart;
      let lastAppliedDuration = originalDuration;
      let lastAppliedTrackId = originalTrackId;
      let lastSnapLine: number | null = null;

      // Snapshot clips, playhead, and chapter markers once per drag gesture for fast magnetic snapping
      let snapContext: { clips: Clip[]; playhead: number; markers: number[] } | null = null;
      if (snapEnabled) {
        const state = useEditorStore.getState();
        snapContext = {
          clips: Object.values(state.clips),
          playhead: state.playhead,
          markers: state.chapters.map((ch) => ch.time),
        };
      }

      const snapThreshold = 8 / zoom;
      const clipEnd = originalStart + originalDuration;
      const minLeftStart = Math.max(0, originalStart - clip.trimStart);
      const maxLeftStart = clipEnd - 0.1;
      const maxRightDur = clip.sourceDuration && clip.type !== 'image' && clip.type !== 'text'
        ? Math.max(0.1, clip.sourceDuration - clip.trimStart)
        : 3600;

      let rafId: number | null = null;
      let latestClientX: number | null = null;
      let latestClientY: number | null = null;

      const applyPosition = (clientX: number, clientY: number) => {
        const dx = (clientX - startX) / zoom;
        const dy = clientY - startY;

        if (edge === 'left') {
          let nextStart = Math.max(minLeftStart, Math.min(maxLeftStart, originalStart + dx));
          let snappedTo: number | null = null;
          if (snapContext) {
            const snap = computeSnapPoints(
              snapContext.clips,
              snapContext.playhead,
              snapContext.markers,
              clip.id,
              snapThreshold,
              nextStart,
            );
            if (snap.guideTimeSec !== null && snap.snappedTimeSec >= minLeftStart && snap.snappedTimeSec <= maxLeftStart) {
              nextStart = snap.snappedTimeSec;
              snappedTo = snap.guideTimeSec;
            }
          }
          if (snappedTo !== lastSnapLine) {
            lastSnapLine = snappedTo;
            onSnapLine?.(snappedTo);
          }
          if (nextStart !== lastAppliedStart) {
            trimClipLeft(clip.id, nextStart, { recordHistory: !hasRecordedHistory });
            hasRecordedHistory = true;
            lastAppliedStart = nextStart;
          }
        } else if (edge === 'right') {
          let nextDur = Math.max(0.1, Math.min(maxRightDur, originalDuration + dx));
          let snappedTo: number | null = null;
          if (snapContext) {
            const snap = computeSnapPoints(
              snapContext.clips,
              snapContext.playhead,
              snapContext.markers,
              clip.id,
              snapThreshold,
              originalStart + nextDur,
            );
            if (snap.guideTimeSec !== null) {
              const snappedDur = snap.snappedTimeSec - originalStart;
              if (snappedDur >= 0.1 && snappedDur <= maxRightDur) {
                nextDur = snappedDur;
                snappedTo = snap.guideTimeSec;
              }
            }
          }
          if (snappedTo !== lastSnapLine) {
            lastSnapLine = snappedTo;
            onSnapLine?.(snappedTo);
          }
          if (nextDur !== lastAppliedDuration) {
            trimClipRight(clip.id, nextDur, { recordHistory: !hasRecordedHistory });
            hasRecordedHistory = true;
            lastAppliedDuration = nextDur;
          }
        } else {
          let newStart = Math.max(0, originalStart + dx);
          let snappedTo: number | null = null;

          if (snapContext) {
            const startSnap = computeSnapPoints(
              snapContext.clips,
              snapContext.playhead,
              snapContext.markers,
              clip.id,
              snapThreshold,
              newStart,
            );
            const endSnap = computeSnapPoints(
              snapContext.clips,
              snapContext.playhead,
              snapContext.markers,
              clip.id,
              snapThreshold,
              newStart + clip.duration,
            );
            if (startSnap.guideTimeSec !== null && endSnap.guideTimeSec !== null) {
              if (Math.abs(newStart - startSnap.snappedTimeSec) <= Math.abs(newStart + clip.duration - endSnap.snappedTimeSec)) {
                newStart = startSnap.snappedTimeSec;
                snappedTo = startSnap.guideTimeSec;
              } else {
                newStart = endSnap.snappedTimeSec - clip.duration;
                snappedTo = endSnap.guideTimeSec;
              }
            } else if (startSnap.guideTimeSec !== null) {
              newStart = startSnap.snappedTimeSec;
              snappedTo = startSnap.guideTimeSec;
            } else if (endSnap.guideTimeSec !== null) {
              newStart = endSnap.snappedTimeSec - clip.duration;
              snappedTo = endSnap.guideTimeSec;
            }
          }
          newStart = Math.max(0, newStart);
          if (snappedTo !== lastSnapLine) {
            lastSnapLine = snappedTo;
            onSnapLine?.(snappedTo);
          }

          const trackDelta = Math.round(dy / rowHeight);
          const newIdx = Math.max(0, Math.min(allTracks.length - 1, trackIndex + trackDelta));
          const candidate = allTracks[newIdx];
          if (candidate && !candidate.locked) {
            currentTrackId = candidate.id;
          }

          if (newStart !== lastAppliedStart || currentTrackId !== lastAppliedTrackId) {
            moveClip(
              clip.id,
              newStart,
              currentTrackId !== lastAppliedTrackId ? currentTrackId : undefined,
              { recordHistory: !hasRecordedHistory },
            );
            hasRecordedHistory = true;
            lastAppliedStart = newStart;
            lastAppliedTrackId = currentTrackId;
          }
        }
      };

      const flush = () => {
        rafId = null;
        if (latestClientX === null || latestClientY === null) return;
        const x = latestClientX;
        const y = latestClientY;
        latestClientX = null;
        latestClientY = null;
        applyPosition(x, y);
      };

      const onMove = (me: globalThis.MouseEvent) => {
        latestClientX = me.clientX;
        latestClientY = me.clientY;
        if (rafId === null) {
          rafId = requestAnimationFrame(flush);
        }
      };

      const onUp = () => {
        if (rafId !== null) {
          cancelAnimationFrame(rafId);
          flush();
        }
        useEditorStore.getState().commitHistoryTransaction();
        if (lastSnapLine !== null) {
          lastSnapLine = null;
          onSnapLine?.(null);
        }
        window.removeEventListener('mousemove', onMove);
        window.removeEventListener('mouseup', onUp);
      };

      window.addEventListener('mousemove', onMove);
      window.addEventListener('mouseup', onUp);
    },
    [track.locked, activeTool, rowHeight, zoom, trimClipLeft, trimClipRight, snapEnabled, onSnapLine, allTracks, trackIndex, moveClip],
  );

  return (
    <div className="flex border-b border-border" style={{ height: rowHeight }} data-testid={`track-row-${track.id}`}>
      {/* Track controls header */}
      <div
        className="relative flex-shrink-0 border-r border-border flex flex-col justify-center gap-0.5 px-1.5 bg-card/90"
        style={{ width: TRACK_HEADER_WIDTH }}
      >
        <div className="flex items-center gap-0.5 min-w-0">
          <TrackTypeIcon type={track.type} />
          {isRenaming ? (
            <input
              type="text"
              value={draftLabel}
              maxLength={60}
              autoFocus
              aria-label={`Rename track ${track.label}`}
              onChange={(e) => setDraftLabel(e.target.value)}
              onBlur={commitRename}
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  e.preventDefault();
                  commitRename();
                } else if (e.key === 'Escape') {
                  e.preventDefault();
                  cancelRename();
                }
              }}
              className="flex-1 min-w-0 h-5 px-1 text-3xs font-semibold rounded border border-primary bg-background text-foreground focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring"
            />
          ) : (
            <span
              className="text-3xs font-semibold text-foreground/80 flex-1 truncate cursor-text"
              title={`${track.label} (double-click to rename)`}
              onDoubleClick={startRenaming}
            >
              {track.label}
            </span>
          )}
          {!isRenaming && (
            <button
              type="button"
              onClick={startRenaming}
              className="min-h-6 min-w-6 inline-flex items-center justify-center text-muted-foreground/50 hover:text-foreground hover:bg-muted rounded focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              title={`Rename track ${track.label}`}
              aria-label={`Rename track ${track.label}`}
            >
              <Pencil className="w-2.5 h-2.5" aria-hidden="true" />
            </button>
          )}
          <button
            type="button"
            disabled={trackIndex === 0}
            onClick={() => reorderTracks(trackIndex, trackIndex - 1)}
            className="min-h-6 min-w-6 inline-flex items-center justify-center text-muted-foreground/60 hover:text-foreground hover:bg-muted disabled:opacity-30 disabled:pointer-events-none rounded focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            title={`Move track ${track.label} up`}
            aria-label={`Move track ${track.label} up`}
          >
            <ChevronUp className="w-3 h-3" aria-hidden="true" />
          </button>
          <button
            type="button"
            disabled={trackIndex >= allTracks.length - 1}
            onClick={() => reorderTracks(trackIndex, trackIndex + 1)}
            className="min-h-6 min-w-6 inline-flex items-center justify-center text-muted-foreground/60 hover:text-foreground hover:bg-muted disabled:opacity-30 disabled:pointer-events-none rounded focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            title={`Move track ${track.label} down`}
            aria-label={`Move track ${track.label} down`}
          >
            <ChevronDown className="w-3 h-3" aria-hidden="true" />
          </button>
          <button
            type="button"
            onClick={() => removeTrack(track.id)}
            className="min-h-6 min-w-6 inline-flex items-center justify-center text-muted-foreground/50 hover:text-destructive hover:bg-muted rounded focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            title="Delete track"
            aria-label={`Remove track ${track.label}`}
          >
            <Trash2 className="w-3 h-3" aria-hidden="true" />
          </button>
        </div>

        <div className="flex items-center gap-0.5">
          <Toggle
            variant="unstyled"
            size="none"
            pressed={track.muted}
            onPressedChange={() => toggleTrackMute(track.id)}
            className={cn('min-h-6 min-w-6 inline-flex items-center justify-center rounded hover:bg-muted', track.muted ? 'text-destructive' : 'text-muted-foreground')}
            title={track.muted ? 'Unmute track' : 'Mute track'}
            aria-label={track.muted ? `Unmute track ${track.label}` : `Mute track ${track.label}`}
          >
            {track.muted ? <VolumeX className="w-3 h-3" aria-hidden="true" /> : <Volume2 className="w-3 h-3" aria-hidden="true" />}
          </Toggle>

          <button
            type="button"
            onClick={() => toggleTrackSolo(track.id)}
            className={cn(
              'min-h-6 min-w-6 inline-flex items-center justify-center rounded text-3xs font-bold hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
              track.solo ? 'bg-amber-500/20 text-amber-400' : 'text-muted-foreground',
            )}
            title="Solo track"
            aria-label={`Solo track ${track.label}`}
            aria-pressed={Boolean(track.solo)}
          >
            S
          </button>

          <Toggle
            variant="unstyled"
            size="none"
            pressed={track.locked}
            onPressedChange={() => toggleTrackLock(track.id)}
            className={cn('min-h-6 min-w-6 inline-flex items-center justify-center rounded hover:bg-muted', track.locked ? 'text-primary' : 'text-muted-foreground/50')}
            title={track.locked ? 'Unlock track' : 'Lock track'}
            aria-label={track.locked ? `Unlock track ${track.label}` : `Lock track ${track.label}`}
          >
            {track.locked ? <Lock className="w-3 h-3" aria-hidden="true" /> : <Unlock className="w-3 h-3" aria-hidden="true" />}
          </Toggle>

          {track.type !== 'audio' && (
            <button
              type="button"
              onClick={() => toggleTrackVisibility(track.id)}
              className={cn('min-h-6 min-w-6 inline-flex items-center justify-center rounded hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring', track.visible === false ? 'text-muted-foreground/40' : 'text-muted-foreground')}
              title="Toggle visibility"
              aria-label={track.visible === false ? `Show track ${track.label}` : `Hide track ${track.label}`}
              aria-pressed={track.visible === false}
            >
              {track.visible === false ? <EyeOff className="w-3 h-3" aria-hidden="true" /> : <Eye className="w-3 h-3" aria-hidden="true" />}
            </button>
          )}

          {(track.type === 'audio' || track.type === 'video') && (
            <button
              type="button"
              onClick={() => setShowVolumePopover((v) => !v)}
              onPointerEnter={prefetchTrackVolumePopover}
              onFocus={prefetchTrackVolumePopover}
              aria-label={`Adjust volume for track ${track.label} (${trackVolumePct}%)`}
              aria-expanded={showVolumePopover}
              title={`Track volume: ${trackVolumePct}%`}
              className={cn(
                'min-h-6 min-w-6 px-1 inline-flex items-center justify-center rounded text-[10px] font-mono hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
                trackVolumePct !== 100 ? 'text-primary font-semibold bg-primary/10' : 'text-muted-foreground',
              )}
            >
              {trackVolumePct}%
            </button>
          )}
        </div>

        {showVolumePopover && (
          <Suspense fallback={null}>
            <LazyTrackVolumePopover
              trackId={track.id}
              trackLabel={track.label}
              volume={trackVolume}
              muted={track.muted}
              onClose={() => setShowVolumePopover(false)}
            />
          </Suspense>
        )}
      </div>

      {/* Track lane */}
      <div className={cn('flex-1 relative', track.locked ? 'bg-muted/20' : 'bg-muted/5')}>
        {clipIds.map((clipId) => (
          <TimelineClip
            key={clipId}
            clipId={clipId}
            trackLabel={track.label}
            zoom={zoom}
            duration={duration}
            locked={track.locked}
            muted={track.muted}
            activeTool={activeTool}
            onSelect={handleSelectClip}
            onOpenContextMenu={handleOpenContextMenu}
            onDragStart={handleDragStart}
          />
        ))}
        <TrackTransitionSeams
          trackId={track.id}
          trackType={track.type}
          zoom={zoom}
          locked={track.locked}
        />
        {contextMenu && (
          <ClipContextMenu x={contextMenu.x} y={contextMenu.y} clipId={contextMenu.clipId} onClose={() => setContextMenu(null)} />
        )}
      </div>
    </div>
  );
});

/* ───── Playhead Cursor Leaf ───── */
export const PlayheadCursor = memo(function PlayheadCursor({
  scrollRef,
}: {
  scrollRef: RefObject<HTMLDivElement | null>;
}) {
  const { playhead, zoom, duration, setPlayhead, announce } = useEditorStore(
    useShallow((s) => ({
      playhead: s.playhead,
      zoom: s.zoom,
      duration: s.duration,
      setPlayhead: s.setPlayhead,
      announce: s.announce,
    }))
  );

  const handlePlayheadDrag = useCallback((e: MouseEvent) => {
    e.preventDefault();
    const scrollEl = scrollRef.current;
    if (!scrollEl) return;

    let rafId: number | null = null;
    let latestClientX: number | null = null;

    const flush = () => {
      rafId = null;
      if (latestClientX === null) return;
      const rect = scrollEl.getBoundingClientRect();
      const x = latestClientX - rect.left + scrollEl.scrollLeft - TRACK_HEADER_WIDTH;
      setPlayhead(Math.max(0, Math.min(duration, x / zoom)));
      latestClientX = null;
    };

    const onMove = (me: globalThis.MouseEvent) => {
      latestClientX = me.clientX;
      if (rafId === null) {
        rafId = requestAnimationFrame(flush);
      }
    };

    const onUp = () => {
      if (rafId !== null) {
        cancelAnimationFrame(rafId);
        flush();
      }
      window.removeEventListener('mousemove', onMove);
      window.removeEventListener('mouseup', onUp);
    };

    window.addEventListener('mousemove', onMove);
    window.addEventListener('mouseup', onUp);
  }, [zoom, duration, setPlayhead, scrollRef]);

  const handlePlayheadKeyDown = useCallback((e: KeyboardEvent<HTMLDivElement>) => {
    const step = e.shiftKey ? 1 / 30 : 1;
    let nextTime: number | null = null;

    if (e.key === 'ArrowLeft') {
      nextTime = Math.max(0, playhead - step);
    } else if (e.key === 'ArrowRight') {
      nextTime = Math.min(duration, playhead + step);
    } else if (e.key === 'Home') {
      nextTime = 0;
    } else if (e.key === 'End') {
      nextTime = duration;
    }

    if (nextTime !== null) {
      e.preventDefault();
      e.stopPropagation();
      const rounded = Number(nextTime.toFixed(3));
      setPlayhead(rounded);
      announce(`Playhead at ${formatPlayheadTime(rounded)}`);
    }
  }, [playhead, duration, setPlayhead, announce]);

  return (
    <div
      id="playhead-cursor"
      tabIndex={0}
      role="slider"
      aria-label="Timeline playhead"
      aria-orientation="horizontal"
      aria-valuemin={0}
      aria-valuemax={Number(duration.toFixed(2))}
      aria-valuenow={Number(playhead.toFixed(2))}
      aria-valuetext={formatPlayheadTime(playhead)}
      className="group absolute top-0 bottom-0 w-0.5 bg-primary z-30 pointer-events-auto cursor-col-resize focus:outline-none"
      style={{ left: TRACK_HEADER_WIDTH, transform: `translateX(${playhead * zoom}px)` }}
      onMouseDown={handlePlayheadDrag}
      onKeyDown={handlePlayheadKeyDown}
    >
      <div className="w-3 h-3 bg-primary rounded-b-sm -translate-x-[5px] group-focus-visible:ring-2 group-focus-visible:ring-amber-400 group-focus-visible:ring-offset-1 group-focus-visible:ring-offset-background" />
    </div>
  );
});

/* ───── Snap Guide Leaf (isolated from Timeline re-renders) ───── */
const SnapGuideLine = memo(function SnapGuideLine({
  zoom,
  subscribe,
}: {
  zoom: number;
  subscribe: (listener: (time: number | null) => void) => () => void;
}) {
  const [snapLineTime, setSnapLineTime] = useState<number | null>(null);

  useEffect(() => subscribe(setSnapLineTime), [subscribe]);

  if (snapLineTime === null) return null;

  return (
    <div
      data-testid="timeline-snap-guide"
      className="absolute top-6 bottom-0 w-px bg-amber-400 z-20 pointer-events-none"
      style={{ left: TRACK_HEADER_WIDTH + snapLineTime * zoom }}
    />
  );
});

/* ───── FCP-Style Hover Skimmer Leaf (isolated from Timeline re-renders) ───── */
const SkimmerLine = memo(function SkimmerLine({ zoom }: { zoom: number }) {
  const { skimmerTime, skimmerEnabled, fps } = useEditorStore(
    useShallow((s) => ({
      skimmerTime: s.skimmerTime,
      skimmerEnabled: s.skimmerEnabled,
      fps: s.fps,
    })),
  );

  if (!skimmerEnabled || skimmerTime === null) return null;

  return (
    <div
      data-testid="timeline-skimmer-line"
      aria-hidden="true"
      className="absolute top-0 bottom-0 w-px bg-amber-500/90 z-20 pointer-events-none"
      style={{ left: TRACK_HEADER_WIDTH + skimmerTime * zoom }}
    >
      <span
        data-testid="timeline-skimmer-timecode"
        className="absolute top-0 left-1 px-1 py-0.5 rounded bg-amber-500 text-background text-[9px] font-mono font-semibold leading-none whitespace-nowrap shadow-sm"
      >
        {formatSmpteTimecode(skimmerTime, fps)}
      </span>
    </div>
  );
});

/* ───── Main Timeline ───── */
export function Timeline() {
  const {
    tracks, setPlayhead, zoom, setZoom, duration, addTrack, addClip, addTextClip,
    selectedClipId, selectedCount, clearSelection, splitClipAtPlayhead, duplicateClip, duplicateSelected,
    deleteSelected, importMediaBatchToTimeline, snapEnabled, toggleSnap, rippleMode, toggleRippleMode,
    activeTool, setActiveTool, skimmerEnabled, toggleSkimmer,
    nudgeClip, trimClipEdge, moveClipToAdjacentTrack, announce,
    hasChapters, hasBeatMarkers, inPoint, outPoint, clearInOutRange,
  } = useEditorStore(
    useShallow((s) => ({
      tracks: s.tracks,
      setPlayhead: s.setPlayhead,
      zoom: s.zoom,
      setZoom: s.setZoom,
      duration: s.duration,
      addTrack: s.addTrack,
      addClip: s.addClip,
      addTextClip: s.addTextClip,
      selectedClipId: s.selection.length === 1 && s.clips[s.selection[0]] ? s.selection[0] : null,
      selectedCount: s.selection.length,
      clearSelection: s.clearSelection,
      splitClipAtPlayhead: s.splitClipAtPlayhead,
      duplicateClip: s.duplicateClip,
      duplicateSelected: s.duplicateSelected,
      deleteSelected: s.deleteSelected,
      importMediaBatchToTimeline: s.importMediaBatchToTimeline,
      snapEnabled: s.snapEnabled,
      toggleSnap: s.toggleSnap,
      rippleMode: s.rippleMode,
      toggleRippleMode: s.toggleRippleMode,
      activeTool: s.activeTool,
      setActiveTool: s.setActiveTool,
      skimmerEnabled: s.skimmerEnabled,
      toggleSkimmer: s.toggleSkimmer,
      nudgeClip: s.nudgeClip,
      trimClipEdge: s.trimClipEdge,
      moveClipToAdjacentTrack: s.moveClipToAdjacentTrack,
      announce: s.announce,
      hasChapters: s.chapters.length > 0,
      hasBeatMarkers: s.beatMarkers.length > 0,
      inPoint: s.inPoint,
      outPoint: s.outPoint,
      clearInOutRange: s.clearInOutRange,
    }))
  );
  const hasCaptions = useCaptionsStore((s) => s.segments.length > 0);
  const [density, setDensity] = useState<TimelineDensity>(readSavedTimelineDensity);
  const [viewportMetrics, setViewportMetrics] = useState<{ scrollLeft: number; viewportWidth: number }>({
    scrollLeft: 0,
    viewportWidth: DEFAULT_VIEWPORT_WIDTH_PX,
  });
  const scrollRef = useRef<HTMLDivElement>(null);
  const snapListenerRef = useRef<((time: number | null) => void) | null>(null);
  const scrollRafRef = useRef<number | null>(null);

  useEffect(() => {
    const el = scrollRef.current;
    if (!el) return;
    const syncSize = () => {
      const nextWidth = el.clientWidth > 0 ? el.clientWidth : DEFAULT_VIEWPORT_WIDTH_PX;
      setViewportMetrics((prev) =>
        prev.viewportWidth === nextWidth ? prev : { ...prev, viewportWidth: nextWidth },
      );
    };
    syncSize();
    const ro = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(syncSize) : null;
    ro?.observe(el);
    return () => {
      ro?.disconnect();
      if (scrollRafRef.current !== null) {
        cancelAnimationFrame(scrollRafRef.current);
        scrollRafRef.current = null;
      }
    };
  }, []);

  const visibleWindow = useMemo(
    () =>
      computeVisibleTimeWindow(
        viewportMetrics.scrollLeft,
        viewportMetrics.viewportWidth,
        zoom,
        VIRTUALIZER_OVERSCAN_PX,
      ),
    [viewportMetrics.scrollLeft, viewportMetrics.viewportWidth, zoom],
  );

  const handleTimelineScroll = useCallback(() => {
    const el = scrollRef.current;
    if (!el) return;
    if (scrollRafRef.current !== null) return;
    scrollRafRef.current = requestAnimationFrame(() => {
      scrollRafRef.current = null;
      const nextScroll = el.scrollLeft;
      const nextWidth = el.clientWidth > 0 ? el.clientWidth : DEFAULT_VIEWPORT_WIDTH_PX;
      setViewportMetrics((prev) =>
        prev.scrollLeft === nextScroll && prev.viewportWidth === nextWidth
          ? prev
          : { scrollLeft: nextScroll, viewportWidth: nextWidth },
      );
    });
  }, []);

  const handleTimelineMouseMove = useCallback(
    (e: MouseEvent<HTMLDivElement>) => {
      const state = useEditorStore.getState();
      if (!state.skimmerEnabled) return;
      const el = scrollRef.current;
      if (!el) return;
      const rect = el.getBoundingClientRect();
      const x = e.clientX - rect.left + el.scrollLeft - TRACK_HEADER_WIDTH;
      if (x < 0) {
        state.setSkimmerTime(null);
        return;
      }
      const nextTime = Math.max(0, Math.min(duration, x / zoom));
      state.setSkimmerTime(nextTime);
    },
    [duration, zoom],
  );

  const handleTimelineMouseLeave = useCallback(() => {
    useEditorStore.getState().setSkimmerTime(null);
  }, []);

  const cycleDensity = useCallback(() => {
    setDensity((prev) => {
      const next = TIMELINE_DENSITY_ORDER[(TIMELINE_DENSITY_ORDER.indexOf(prev) + 1) % TIMELINE_DENSITY_ORDER.length];
      try {
        window.localStorage.setItem(TIMELINE_DENSITY_STORAGE_KEY, next);
      } catch {
        // Ignore storage errors
      }
      announce(`Timeline track density: ${next}`);
      return next;
    });
  }, [announce]);

  const subscribeSnapLine = useCallback((listener: (time: number | null) => void) => {
    snapListenerRef.current = listener;
    return () => {
      if (snapListenerRef.current === listener) {
        snapListenerRef.current = null;
      }
    };
  }, []);

  const handleSnapLine = useCallback((time: number | null) => {
    snapListenerRef.current?.(time);
  }, []);

  const handleRulerClick = useCallback(
    (e: MouseEvent<HTMLDivElement>) => {
      const rect = e.currentTarget.getBoundingClientRect();
      const x = e.clientX - rect.left + (scrollRef.current?.scrollLeft || 0) - TRACK_HEADER_WIDTH;
      if (x >= 0) {
        const nextTime = Math.max(0, Math.min(duration, x / zoom));
        setPlayhead(nextTime);
        announce(`Playhead at ${formatPlayheadTime(nextTime)}`);
      }
    },
    [zoom, duration, setPlayhead, announce],
  );

  const handleDrop = useCallback(
    async (e: React.DragEvent) => {
      e.preventDefault();
      const mediaId = e.dataTransfer.getData('media-id');
      if (mediaId) {
        const media = useEditorStore.getState().mediaFiles.find((f) => f.id === mediaId);
        if (!media) return;
        const rect = e.currentTarget.getBoundingClientRect();
        const x = e.clientX - rect.left + (scrollRef.current?.scrollLeft || 0) - TRACK_HEADER_WIDTH;
        const startTime = Math.max(0, x / zoom);
        const trackType: TrackType = media.type === 'audio' ? 'audio' : 'video';
        let track = tracks.find((t) => t.type === trackType && !t.locked);
        if (!track) {
          const id = addTrack(trackType);
          track = useEditorStore.getState().tracks.find((t) => t.id === id)!;
        }
        const clipDur = media.duration || 5;
        addClip({
          id: crypto.randomUUID(),
          trackId: track.id,
          type: media.type,
          sourceFileId: media.id,
          sourceFileName: media.name,
          startOnTimeline: startTime,
          trimStart: 0,
          trimEnd: clipDur,
          duration: clipDur,
          sourceDuration: clipDur,
          filters: [],
          color: getNextClipColor(),
          label: media.name.replace(/\.[^/.]+$/, ''),
          opacity: 1,
          volume: 1,
          speed: 1,
        });
        return;
      }

      if (e.dataTransfer.files.length > 0) {
        const { importEditorFiles } = await import('@/lib/editorFileImport');
        await importEditorFiles(e.dataTransfer.files, {
          importMediaBatchToTimeline,
          subtitleSource: 'dropped-sub',
        });
      }
    },
    [zoom, tracks, addTrack, addClip, importMediaBatchToTimeline],
  );

  const handleWheel = useCallback(
    (e: React.WheelEvent) => {
      if (e.ctrlKey || e.metaKey) {
        e.preventDefault();
        setZoom(zoom * (e.deltaY < 0 ? 1.15 : 0.87));
      }
    },
    [zoom, setZoom],
  );

  return (
    <div className="h-full flex flex-col bg-card" onClick={(e) => { if (e.target === e.currentTarget) clearSelection(); }}>
      {/* Timeline toolbar */}
      <div className="flex items-center gap-1 px-2 py-1 border-b border-border flex-shrink-0 overflow-x-auto">
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <Button variant="outline" size="sm" className="h-6 text-3xs gap-1">
              <Plus className="w-3 h-3" aria-hidden="true" /> Add Track
            </Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="start">
            <DropdownMenuItem onClick={() => addTrack('video')} className="text-xs gap-2">
              <Film className="w-3.5 h-3.5 text-blue-400" aria-hidden="true" /> Video Track
            </DropdownMenuItem>
            <DropdownMenuItem onClick={() => addTrack('audio')} className="text-xs gap-2">
              <Headphones className="w-3.5 h-3.5 text-emerald-400" aria-hidden="true" /> Audio Track
            </DropdownMenuItem>
            <DropdownMenuItem onClick={() => addTrack('text')} className="text-xs gap-2">
              <Type className="w-3.5 h-3.5 text-purple-400" aria-hidden="true" /> Text / Caption Track
            </DropdownMenuItem>
            <DropdownMenuItem onClick={() => addTrack('overlay')} className="text-xs gap-2">
              <Sparkles className="w-3.5 h-3.5 text-amber-400" aria-hidden="true" /> Overlay / Effect Track
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>

        <Button type="button" variant="ghost" size="sm" className="h-6 text-3xs gap-1" onClick={() => addTextClip('New Title')}>
          <Type className="w-3 h-3" aria-hidden="true" /> + Text
        </Button>

        <Button
          type="button"
          variant="ghost"
          size="sm"
          className="h-6 min-h-[24px] text-3xs gap-1"
          title="Add chapter marker at playhead (M)"
          onClick={() => {
            const s = useEditorStore.getState();
            s.addChapter(s.playhead);
          }}
        >
          <Bookmark className="w-3 h-3 text-amber-500" aria-hidden="true" /> + Chapter
        </Button>

        {hasChapters && (
          <Suspense fallback={null}>
            <LazyCopyChaptersButton compact />
          </Suspense>
        )}

        {(inPoint !== null || outPoint !== null) && (
          <div
            data-testid="timeline-in-out-badge"
            className="inline-flex items-center gap-1 pl-2 pr-0.5 h-6 rounded bg-primary/15 border border-primary/30 text-3xs font-mono text-primary flex-shrink-0"
          >
            <Text as="span" className="text-3xs font-mono text-primary">
              {inPoint !== null && outPoint !== null && outPoint > inPoint
                ? `In/Out ${(outPoint - inPoint).toFixed(1)}s`
                : inPoint !== null
                  ? `In ${inPoint.toFixed(1)}s`
                  : `Out ${(outPoint ?? 0).toFixed(1)}s`}
            </Text>
            <button
              type="button"
              onClick={clearInOutRange}
              aria-label="Clear In/Out"
              title="Clear In/Out range (Alt+X)"
              className="min-h-[24px] min-w-[24px] h-6 px-1 inline-flex items-center justify-center rounded hover:bg-primary/20 text-primary transition-colors"
            >
              <X className="w-3 h-3" aria-hidden="true" />
            </button>
          </div>
        )}

        <Divider orientation="vertical" className="h-4 mx-0.5" />

        <Button type="button" variant={snapEnabled ? 'secondary' : 'ghost'} size="sm" className="h-6 text-3xs gap-1" onClick={toggleSnap} aria-pressed={snapEnabled}>
          <Magnet className="w-3 h-3" aria-hidden="true" /> Snap
        </Button>
        <Button type="button" variant={rippleMode ? 'secondary' : 'ghost'} size="sm" className="h-6 text-3xs gap-1" onClick={toggleRippleMode} aria-pressed={rippleMode}>
          Ripple
        </Button>
        <Button
          type="button"
          variant={skimmerEnabled ? 'secondary' : 'ghost'}
          size="sm"
          data-testid="skimmer-toggle"
          className="h-6 text-3xs gap-1"
          onClick={toggleSkimmer}
          aria-pressed={skimmerEnabled}
          title="Toggle hover skimmer (Shift+S)"
        >
          Skim
        </Button>

        <Divider orientation="vertical" className="h-4 mx-0.5" />

        <div
          role="group"
          aria-label="Edit tool modes"
          className="inline-flex items-center gap-0.5 flex-shrink-0"
        >
          {PRO_NLE_TOOLS.map((tool) => {
            const isActive = activeTool === tool.id;
            return (
              <button
                key={tool.id}
                type="button"
                data-testid={`tool-mode-${tool.id}`}
                aria-pressed={isActive}
                aria-label={`${tool.label} tool (${tool.key})`}
                title={`${tool.label} (${tool.key})`}
                onClick={() => setActiveTool(tool.id)}
                className={cn(
                  'h-6 px-1.5 rounded border text-3xs font-mono font-medium transition-colors focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring',
                  isActive
                    ? 'border-primary bg-primary text-primary-foreground'
                    : 'border-border bg-muted/20 text-muted-foreground hover:text-foreground hover:bg-muted/40',
                )}
              >
                {tool.key}
              </button>
            );
          })}
        </div>

        <div className="flex-1" />

        {selectedCount > 1 && (
          <div
            data-testid="timeline-selection-count"
            className="inline-flex items-center gap-1 pl-2 pr-0.5 h-6 rounded bg-amber-500/15 border border-amber-500/40 text-3xs font-medium text-amber-400 flex-shrink-0"
          >
            <span>{selectedCount} selected</span>
            <button
              type="button"
              onClick={clearSelection}
              aria-label="Clear clip selection"
              title="Clear selection (Esc)"
              className="min-h-[24px] min-w-[24px] h-6 px-1 inline-flex items-center justify-center rounded hover:bg-amber-500/20 text-amber-400 transition-colors"
            >
              <X className="w-3 h-3" aria-hidden="true" />
            </button>
          </div>
        )}

        {/* Inline single-pointer controls for selected clip */}
        {selectedClipId && (
          <div
            role="group"
            aria-label="Selected clip controls"
            className="flex items-center gap-0.5 px-1 py-0.5 mr-1 rounded bg-surface border border-border"
          >
            <IconButton
              variant="ghost"
              className="h-6 w-6"
              aria-label="Move clip left"
              title="Move clip left (Alt+Left)"
              onClick={() => nudgeClip(selectedClipId, -0.5)}
            >
              <ChevronLeft className="w-3 h-3" aria-hidden="true" />
            </IconButton>
            <IconButton
              variant="ghost"
              className="h-6 w-6"
              aria-label="Move clip right"
              title="Move clip right (Alt+Right)"
              onClick={() => nudgeClip(selectedClipId, 0.5)}
            >
              <ChevronRight className="w-3 h-3" aria-hidden="true" />
            </IconButton>
            <IconButton
              variant="ghost"
              className="h-6 w-6"
              aria-label="Move clip to track above"
              title="Move clip to track above (Alt+Up)"
              onClick={() => moveClipToAdjacentTrack(selectedClipId, 'up')}
            >
              <ChevronUp className="w-3 h-3" aria-hidden="true" />
            </IconButton>
            <IconButton
              variant="ghost"
              className="h-6 w-6"
              aria-label="Move clip to track below"
              title="Move clip to track below (Alt+Down)"
              onClick={() => moveClipToAdjacentTrack(selectedClipId, 'down')}
            >
              <ChevronDown className="w-3 h-3" aria-hidden="true" />
            </IconButton>
            <div className="w-px h-3.5 bg-border mx-0.5" />
            <IconButton
              variant="ghost"
              className="h-6 w-6"
              aria-label="Trim clip start"
              title="Trim clip start inward"
              onClick={() => trimClipEdge(selectedClipId, 'left', 0.5)}
            >
              <ArrowRightToLine className="w-3 h-3" aria-hidden="true" />
            </IconButton>
            <IconButton
              variant="ghost"
              className="h-6 w-6"
              aria-label="Trim clip end"
              title="Trim clip end inward"
              onClick={() => trimClipEdge(selectedClipId, 'right', -0.5)}
            >
              <ArrowLeftToLine className="w-3 h-3" aria-hidden="true" />
            </IconButton>
            <div className="w-px h-3.5 bg-border mx-0.5" />
            <IconButton
              variant="ghost"
              className="h-6 w-6"
              aria-label="Duplicate selected clip"
              title="Duplicate clip (Ctrl/Cmd+D)"
              onClick={() => duplicateClip(selectedClipId)}
            >
              <Copy className="w-3 h-3" aria-hidden="true" />
            </IconButton>
          </div>
        )}

        <Button type="button" variant="ghost" size="sm" className="h-6 text-3xs gap-1" onClick={splitClipAtPlayhead}>
          <Scissors className="w-3 h-3" aria-hidden="true" /> Split (S)
        </Button>
        <Button type="button" variant="ghost" size="sm" className="h-6 text-3xs gap-1" onClick={duplicateSelected}>
          <Copy className="w-3 h-3" aria-hidden="true" /> Dup
        </Button>
        <Button type="button" variant="ghost" size="sm" className="h-6 text-3xs gap-1 text-destructive" onClick={deleteSelected}>
          <Trash2 className="w-3 h-3" aria-hidden="true" /> Del
        </Button>

        <div className="w-px h-4 bg-border mx-1" />
        <Button
          type="button"
          variant={density !== 'standard' ? 'secondary' : 'ghost'}
          size="sm"
          data-testid="timeline-density-toggle"
          className="h-6 min-h-[24px] min-w-[24px] px-1.5 text-3xs gap-1 capitalize"
          onClick={cycleDensity}
          aria-label={`Track height density: ${density}. Click to cycle`}
          title={`Track height density: ${density}`}
        >
          <Rows3 className="w-3 h-3" aria-hidden="true" />
          <span className="hidden sm:inline">{density}</span>
        </Button>

        <div className="w-px h-4 bg-border mx-1" />
        <IconButton variant="ghost" className="h-6 w-6" onClick={() => setZoom(zoom * 0.75)} aria-label="Zoom out timeline">
          <ZoomOut className="w-3 h-3" aria-hidden="true" />
        </IconButton>
        <span className="text-3xs text-muted-foreground font-mono w-9 text-center">{Math.round(zoom)}%</span>
        <IconButton variant="ghost" className="h-6 w-6" onClick={() => setZoom(zoom * 1.33)} aria-label="Zoom in timeline">
          <ZoomIn className="w-3 h-3" aria-hidden="true" />
        </IconButton>
      </div>

      {/* Multi-track lanes */}
      <div
        className="flex-1 overflow-auto relative"
        ref={scrollRef}
        data-timeline-viewport="true"
        onScroll={handleTimelineScroll}
        onMouseMove={handleTimelineMouseMove}
        onMouseLeave={handleTimelineMouseLeave}
        onDrop={handleDrop}
        onDragOver={(e) => e.preventDefault()}
        onWheel={handleWheel}
      >
        <div style={{ width: Math.max(duration * zoom + TRACK_HEADER_WIDTH, 900), minHeight: '100%' }} className="relative">
          <div onClick={handleRulerClick} className="cursor-crosshair sticky top-0 z-20">
            <TimeRuler zoom={zoom} duration={duration} visibleWindow={visibleWindow} />
            {hasChapters && (
              <Suspense fallback={null}>
                <LazyChapterMarkerBar zoom={zoom} duration={duration} />
              </Suspense>
            )}
          </div>

          {tracks.map((track, idx) => (
            <TrackRow
              key={track.id}
              track={track}
              zoom={zoom}
              duration={duration}
              trackIndex={idx}
              allTracks={tracks}
              onSnapLine={handleSnapLine}
              density={density}
              visibleWindow={visibleWindow}
              activeTool={activeTool}
            />
          ))}

          {hasCaptions && (
            <Suspense fallback={null}>
              <LazyCaptionTrackRow zoom={zoom} />
            </Suspense>
          )}

          {/* Beat Markers */}
          {hasBeatMarkers && (
            <Suspense fallback={null}>
              <LazyBeatMarkers zoom={zoom} />
            </Suspense>
          )}

          {/* Snap guide line (isolated leaf) */}
          <SnapGuideLine zoom={zoom} subscribe={subscribeSnapLine} />

          {/* Hover skimmer line (isolated leaf) */}
          <SkimmerLine zoom={zoom} />

          {/* Playhead - isolated leaf component with keyboard slider accessibility */}
          <PlayheadCursor scrollRef={scrollRef} />
        </div>
      </div>
    </div>
  );
}
