import { useRef, useCallback, useMemo, useState, useEffect, memo, type MouseEvent, type KeyboardEvent, type RefObject } from 'react';
import { useShallow } from 'zustand/react/shallow';
import {
  useEditorStore,
  type Track,
  type TrackType,
  type Clip,
  getNextClipColor,
} from '@/stores/editorStore';
import { useCaptionsStore } from '@/stores/captionsStore';
import { useAccessibleNudge } from '@/hooks/useAccessibleNudge';
import { ClipKeyframeDiamonds } from './KeyframeTimeline';
import { ClipWaveform } from './ClipWaveform';
import { ChapterMarkerBar, CopyChaptersButton } from './ChapterMarkerBar';
import { cn } from '@/lib/utils';
import {
  Volume2, VolumeX, Lock, Unlock, Plus, ZoomIn, ZoomOut, Trash2, Scissors,
  Copy, Film, Captions, Music, Type, Sparkles, Eye, EyeOff, Headphones, Magnet,
  ChevronLeft, ChevronRight, ChevronUp, ChevronDown, ArrowRightToLine, ArrowLeftToLine, Bookmark,
} from 'lucide-react';
import { Button, IconButton } from '@/components/ui/button';
import { Toggle } from '@/components/ui/toggle';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { Slider } from '@/components/ui/slider';
import { buildMediaFiles, isSubtitleFile, parseSubtitleText } from '@/lib/mediaImport';
import { groupActiveCaptionWords } from '@/lib/subtitleUtils';
import {
  clampTransitionDuration,
  getTransitionLabel,
  normalizeTransitionType,
  TRANSITION_PRESETS,
} from '@/lib/transitions';
import { toast } from 'sonner';

const TRACK_HEADER_WIDTH = 148;

function formatPlayheadTime(seconds: number): string {
  const clamped = Math.max(0, seconds);
  const mins = Math.floor(clamped / 60);
  const secs = clamped % 60;
  if (mins > 0) {
    return `${mins}:${secs.toFixed(1).padStart(4, '0')}`;
  }
  return `${secs.toFixed(2)}s`;
}

export const TimeRuler = memo(function TimeRuler({ zoom, duration }: { zoom: number; duration: number }) {
  const marks: number[] = [];
  const step = zoom < 25 ? 10 : zoom < 70 ? 5 : zoom < 180 ? 1 : 0.5;
  for (let t = 0; t <= duration; t += step) marks.push(Number(t.toFixed(2)));

  return (
    <div className="flex border-b border-border bg-muted/30 flex-shrink-0">
      <div className="flex-shrink-0 border-r border-border px-2 flex items-center text-3xs font-mono text-muted-foreground" style={{ width: TRACK_HEADER_WIDTH }}>
        TIMELINE
      </div>
      <div className="h-6 relative flex-shrink-0" style={{ width: duration * zoom }}>
        {marks.map((t) => (
          <div key={t} className="absolute top-0 h-full flex flex-col items-start" style={{ left: t * zoom }}>
            <div className="w-px h-2 bg-border" />
            <span className="text-3xs text-muted-foreground font-mono pl-1">
              {t >= 60 ? `${Math.floor(t / 60)}:${String(Math.floor(t % 60)).padStart(2, '0')}` : `${t}s`}
            </span>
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

export const TimelineClip = memo(function TimelineClip({
  clipId, trackLabel, zoom, duration, locked, muted = false,
  onSelect, onOpenContextMenu, onDragStart,
}: {
  clipId: string;
  trackLabel: string;
  zoom: number;
  duration: number;
  locked: boolean;
  muted?: boolean;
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

  const handleClipKeyDown = useCallback(
    (e: KeyboardEvent<HTMLDivElement>) => {
      if (e.key === 'Enter' || e.key === ' ') {
        e.preventDefault();
        e.stopPropagation();
        onSelect(clipId, e.shiftKey);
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

  return (
    <div
      className={cn(
        'absolute top-1 bottom-1 rounded-md text-3xs font-medium overflow-visible select-none group border transition-shadow',
        locked ? 'cursor-not-allowed opacity-70 border-border' : 'border-white/15',
        isSelected ? 'ring-2 ring-amber-400 shadow-lg z-10' : 'hover:ring-1 hover:ring-primary/60',
      )}
      style={{
        left: clip.startOnTimeline * zoom,
        width,
        backgroundColor: clip.color,
        opacity: Math.max(0.35, clip.opacity ?? 1),
      }}
    >
      {/* Main focusable clip body (sibling to trim sliders to avoid nested interactive roles) */}
      <div
        tabIndex={0}
        role="button"
        aria-pressed={isSelected}
        aria-label={`${clip.label} on track ${trackLabel}, starts at ${clip.startOnTimeline.toFixed(2)}s, duration ${clip.duration.toFixed(2)}s`}
        className={cn(
          'relative w-full h-full rounded-md overflow-hidden focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-400 focus-visible:ring-offset-1 focus-visible:ring-offset-background',
          locked ? 'cursor-not-allowed' : 'cursor-grab active:cursor-grabbing',
        )}
        onClick={(e) => { e.stopPropagation(); onSelect(clip.id, e.shiftKey); }}
        onContextMenu={(e) => {
          e.preventDefault();
          onOpenContextMenu(e.clientX, e.clientY, clip.id);
        }}
        onMouseDown={(e) => { if (e.button === 0 && !locked) onDragStart(e, clip); }}
        onKeyDown={handleClipKeyDown}
      >
        {/* Thumbnail strip background for video/image clips */}
        {thumbnailUrl && (
          <div
            className="absolute inset-0 opacity-30 bg-repeat-x bg-contain pointer-events-none"
            style={{ backgroundImage: `url(${thumbnailUrl})` }}
          />
        )}

        {/* Trim-aligned audio waveform visualization bars (render-isolated) */}
        {clip.type !== 'text' && clip.type !== 'image' && clip.type !== 'overlay' && (
          <ClipWaveform
            sourceFileId={clip.sourceFileId}
            trimStart={clip.trimStart}
            clipDuration={clip.duration}
            sourceDuration={clip.sourceDuration}
            muted={muted || clip.volume === 0}
            targetBars={Math.max(8, Math.min(48, Math.floor(width / 4)))}
          />
        )}

        <div className="relative z-10 px-2.5 py-0.5 flex items-center gap-1 text-white drop-shadow pointer-events-none">
          <span className="truncate font-semibold">{clip.label}</span>
          {clip.speed !== 1 && <span className="text-3xs bg-black/40 px-1 rounded">{clip.speed}×</span>}
          {clip.filters.length > 0 && (
            <span className="text-3xs bg-black/40 px-1 rounded">{clip.filters.length}fx</span>
          )}
          {width > 72 && (
            <span className="text-3xs font-mono opacity-80 ml-auto flex-shrink-0">{clip.duration.toFixed(1)}s</span>
          )}
        </div>

        {/* Keyframe diamonds on clip */}
        <ClipKeyframeDiamonds
          clipId={clip.id}
          clipStart={clip.startOnTimeline}
          clipDuration={clip.duration}
          zoom={zoom}
        />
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

function findNearestSnapEdge(edges: readonly number[], target: number, threshold: number): number | null {
  const len = edges.length;
  if (len === 0) return null;
  let lo = 0;
  let hi = len;
  while (lo < hi) {
    const mid = (lo + hi) >>> 1;
    if (edges[mid] < target) {
      lo = mid + 1;
    } else {
      hi = mid;
    }
  }
  let best: number | null = null;
  let bestDist = threshold;
  if (lo < len) {
    const d = Math.abs(edges[lo] - target);
    if (d < bestDist) {
      bestDist = d;
      best = edges[lo];
    }
  }
  if (lo > 0) {
    const d = Math.abs(edges[lo - 1] - target);
    if (d < bestDist) {
      best = edges[lo - 1];
    }
  }
  return best;
}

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
              <div
                role="dialog"
                aria-label="Clip transition settings"
                className="absolute bottom-full left-1/2 -translate-x-1/2 mb-1.5 z-50 w-60 p-3 space-y-2.5 rounded-md border border-border bg-popover text-popover-foreground shadow-lg"
                onClick={(e) => e.stopPropagation()}
              >
                <div className="flex items-center justify-between">
                  <span className="text-xs font-semibold">Clip Transition</span>
                  {seam.transitionType && (
                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      className="h-6 px-1.5 text-3xs text-destructive hover:text-destructive"
                      onClick={() => {
                        setClipTransition(seam.rightClipId, 'in', undefined);
                        setClipTransition(seam.leftClipId, 'out', undefined);
                      }}
                    >
                      Remove
                    </Button>
                  )}
                </div>
                <div className="grid grid-cols-2 gap-1">
                  {TRANSITION_PRESETS.slice(0, 8).map((preset) => (
                    <button
                      key={preset.id}
                      type="button"
                      onClick={() => setClipTransition(seam.rightClipId, 'in', preset.id, seam.duration)}
                      className={cn(
                        'px-2 py-1 rounded text-3xs text-left border transition-colors truncate',
                        seam.transitionType === preset.id
                          ? 'bg-primary text-primary-foreground border-primary'
                          : 'border-border hover:bg-accent text-foreground',
                      )}
                    >
                      {preset.label}
                    </button>
                  ))}
                </div>
                {seam.transitionType && (
                  <div className="space-y-1 pt-1 border-t border-border">
                    <div className="flex items-center justify-between text-3xs text-muted-foreground">
                      <span>Duration</span>
                      <span className="font-mono">
                        {seam.duration.toFixed(2)}s (max {seam.maxDuration.toFixed(2)}s)
                      </span>
                    </div>
                    <Slider
                      aria-label="Transition duration"
                      value={[seam.duration]}
                      min={Math.min(0.1, seam.maxDuration)}
                      max={seam.maxDuration}
                      step={0.05}
                      onValueChange={([v]) =>
                        setClipTransition(seam.rightClipId, 'in', seam.transitionType, v)
                      }
                    />
                  </div>
                )}
              </div>
            )}
          </div>
        );
      })}
    </>
  );
});

/* ───── Track row - MEMOIZED ───── */
export const TrackRow = memo(function TrackRow({
  track, zoom, duration, trackIndex, allTracks, onSnapLine,
}: {
  track: Track;
  clips?: Clip[];
  zoom: number;
  duration: number;
  trackIndex: number;
  allTracks: Track[];
  onSnapLine?: (time: number | null) => void;
}) {
  const {
    toggleTrackMute, toggleTrackSolo, toggleTrackLock, toggleTrackVisibility,
    removeTrack, reorderTracks, selectClip, moveClip, trimClipLeft, trimClipRight,
    snapEnabled,
  } = useEditorStore(
    useShallow((s) => ({
      toggleTrackMute: s.toggleTrackMute,
      toggleTrackSolo: s.toggleTrackSolo,
      toggleTrackLock: s.toggleTrackLock,
      toggleTrackVisibility: s.toggleTrackVisibility,
      removeTrack: s.removeTrack,
      reorderTracks: s.reorderTracks,
      selectClip: s.selectClip,
      moveClip: s.moveClip,
      trimClipLeft: s.trimClipLeft,
      trimClipRight: s.trimClipRight,
      snapEnabled: s.snapEnabled,
    }))
  );
  const clipIds = useEditorStore(
    useShallow((s) => {
      const ids: string[] = [];
      for (const c of Object.values(s.clips)) {
        if (c.trackId === track.id) ids.push(c.id);
      }
      return ids;
    }),
  );
  const [contextMenu, setContextMenu] = useState<{ x: number; y: number; clipId: string } | null>(null);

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
      e.preventDefault();

      const startX = e.clientX;
      const startY = e.clientY;
      const originalStart = clip.startOnTimeline;
      const originalDuration = clip.duration;
      const originalTrackId = clip.trackId;
      let currentTrackId = originalTrackId;
      let hasRecordedHistory = false;
      let lastAppliedStart = originalStart;
      let lastAppliedDuration = originalDuration;
      let lastAppliedTrackId = originalTrackId;
      let lastSnapLine: number | null = null;

      // Precompute, sort, and deduplicate snap edges once per drag gesture for O(log N) lookup
      let snapEdges: number[] | null = null;
      if (snapEnabled) {
        const state = useEditorStore.getState();
        const rawEdges: number[] = [0, state.playhead, ...state.chapters.map((ch) => ch.time)];
        for (const c of Object.values(state.clips)) {
          if (c.id === clip.id) continue;
          rawEdges.push(c.startOnTimeline, c.startOnTimeline + c.duration);
        }
        rawEdges.sort((a, b) => a - b);
        snapEdges = [];
        for (let i = 0; i < rawEdges.length; i++) {
          if (i === 0 || rawEdges[i] !== rawEdges[i - 1]) {
            snapEdges.push(rawEdges[i]);
          }
        }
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
          if (snapEdges) {
            const leftSnap = findNearestSnapEdge(snapEdges, nextStart, snapThreshold);
            if (leftSnap !== null && leftSnap >= minLeftStart && leftSnap <= maxLeftStart) {
              nextStart = leftSnap;
              snappedTo = leftSnap;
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
          if (snapEdges) {
            const rightSnap = findNearestSnapEdge(snapEdges, originalStart + nextDur, snapThreshold);
            if (rightSnap !== null) {
              const snappedDur = rightSnap - originalStart;
              if (snappedDur >= 0.1 && snappedDur <= maxRightDur) {
                nextDur = snappedDur;
                snappedTo = rightSnap;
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

          if (snapEdges) {
            const startSnap = findNearestSnapEdge(snapEdges, newStart, snapThreshold);
            const endSnap = findNearestSnapEdge(snapEdges, newStart + clip.duration, snapThreshold);
            if (startSnap !== null && endSnap !== null) {
              if (Math.abs(newStart - startSnap) <= Math.abs(newStart + clip.duration - endSnap)) {
                newStart = startSnap;
                snappedTo = startSnap;
              } else {
                newStart = endSnap - clip.duration;
                snappedTo = endSnap;
              }
            } else if (startSnap !== null) {
              newStart = startSnap;
              snappedTo = startSnap;
            } else if (endSnap !== null) {
              newStart = endSnap - clip.duration;
              snappedTo = endSnap;
            }
          }
          newStart = Math.max(0, newStart);
          if (snappedTo !== lastSnapLine) {
            lastSnapLine = snappedTo;
            onSnapLine?.(snappedTo);
          }

          const trackDelta = Math.round(dy / track.height);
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
    [track.locked, track.height, zoom, trimClipLeft, trimClipRight, snapEnabled, onSnapLine, allTracks, trackIndex, moveClip],
  );

  return (
    <div className="flex border-b border-border" style={{ height: track.height }}>
      {/* Track controls header */}
      <div
        className="flex-shrink-0 border-r border-border flex flex-col justify-center gap-0.5 px-1.5 bg-card/90"
        style={{ width: TRACK_HEADER_WIDTH }}
      >
        <div className="flex items-center gap-1 min-w-0">
          <TrackTypeIcon type={track.type} />
          <span className="text-3xs font-semibold text-foreground/80 flex-1 truncate">{track.label}</span>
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
        </div>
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

/* ───── Caption Track Block - MEMOIZED LEAF ───── */
const CaptionTrackBlock = memo(function CaptionTrackBlock({
  block,
  zoom,
}: {
  block: { text: string; start: number; end: number };
  zoom: number;
}) {
  const isActive = useEditorStore((s) => s.playhead >= block.start && s.playhead <= block.end);
  const setPlayhead = useEditorStore((s) => s.setPlayhead);
  const left = block.start * zoom;
  const width = Math.max((block.end - block.start) * zoom, 10);

  return (
    <button
      type="button"
      onClick={() => setPlayhead(block.start)}
      className={cn(
        'absolute top-1 bottom-1 rounded text-3xs font-medium overflow-hidden select-none px-1.5 flex items-center text-left',
        isActive
          ? 'bg-cyan-500/35 ring-1 ring-cyan-400 text-foreground'
          : 'bg-cyan-500/15 text-foreground/80 hover:bg-cyan-500/25',
      )}
      style={{ left, width }}
      title={block.text}
    >
      <span className="truncate">{block.text}</span>
    </button>
  );
});

/* ───── Caption Track Row ───── */
export const CaptionTrackRow = memo(function CaptionTrackRow({ zoom }: { zoom: number; duration?: number }) {
  const segments = useCaptionsStore((s) => s.segments);

  const captionBlocks = useMemo(() => {
    return groupActiveCaptionWords(segments, { maxGapSeconds: 0.5, maxWordsPerGroup: 10 }).map(
      (group) => ({
        text: group.map((cw) => cw.text).join(' '),
        start: group[0].start,
        end: group[group.length - 1].end,
      }),
    );
  }, [segments]);

  if (segments.length === 0) return null;

  return (
    <div className="flex border-b border-border" style={{ height: 34 }}>
      <div className="flex-shrink-0 border-r border-border flex items-center gap-1.5 px-2 bg-card/90" style={{ width: TRACK_HEADER_WIDTH }}>
        <Captions className="w-3 h-3 text-cyan-400" aria-hidden="true" />
        <span className="text-3xs font-semibold text-muted-foreground">Captions</span>
      </div>
      <div className="flex-1 relative bg-muted/10">
        {captionBlocks.map((block, i) => (
          <CaptionTrackBlock key={i} block={block} zoom={zoom} />
        ))}
      </div>
    </div>
  );
});

/* ───── Beat Markers Display ───── */
function BeatMarkers({ zoom }: { zoom: number }) {
  const beatMarkers = useEditorStore((s) => s.beatMarkers);
  const bpm = useEditorStore((s) => s.bpm);

  if (beatMarkers.length === 0) return null;

  return (
    <>
      <div className="absolute top-7 left-2 z-30 flex items-center gap-1 bg-accent/80 px-1.5 py-0.5 rounded text-3xs font-mono text-accent-foreground">
        <Music className="w-3 h-3" aria-hidden="true" />
        {bpm} BPM
      </div>
      {beatMarkers.map((beat, i) => (
        <div
          key={i}
          className="absolute top-6 bottom-0 w-px pointer-events-none z-10"
          style={{
            left: TRACK_HEADER_WIDTH + beat.time * zoom,
            backgroundColor: `hsl(var(--primary) / ${0.3 + beat.strength * 0.5})`,
          }}
        />
      ))}
    </>
  );
}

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
      className="absolute top-6 bottom-0 w-px bg-amber-400 z-20 pointer-events-none"
      style={{ left: TRACK_HEADER_WIDTH + snapLineTime * zoom }}
    />
  );
});

/* ───── Main Timeline ───── */
export function Timeline() {
  const {
    tracks, setPlayhead, zoom, setZoom, duration, addTrack, addClip, addTextClip,
    selectedClipId, clearSelection, splitClipAtPlayhead, duplicateClip, duplicateSelected,
    deleteSelected, importMediaBatchToTimeline, snapEnabled, toggleSnap, rippleMode, toggleRippleMode,
    nudgeClip, trimClipEdge, moveClipToAdjacentTrack, announce,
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
      nudgeClip: s.nudgeClip,
      trimClipEdge: s.trimClipEdge,
      moveClipToAdjacentTrack: s.moveClipToAdjacentTrack,
      announce: s.announce,
    }))
  );
  const scrollRef = useRef<HTMLDivElement>(null);
  const snapListenerRef = useRef<((time: number | null) => void) | null>(null);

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
        const mediaInputs: File[] = [];
        for (const file of Array.from(e.dataTransfer.files)) {
          if (isSubtitleFile(file)) {
            const segs = parseSubtitleText(await file.text());
            if (segs.length > 0) {
              useCaptionsStore.getState().setSegments(segs, 'dropped-sub');
              toast.success(`Imported captions from ${file.name}`);
            }
          } else {
            mediaInputs.push(file);
          }
        }
        if (mediaInputs.length > 0) {
          const mediaList = await buildMediaFiles(mediaInputs);
          importMediaBatchToTimeline(mediaList);
        }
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

        <CopyChaptersButton compact />

        <div className="w-px h-4 bg-border mx-0.5" />

        <Button type="button" variant={snapEnabled ? 'secondary' : 'ghost'} size="sm" className="h-6 text-3xs gap-1" onClick={toggleSnap} aria-pressed={snapEnabled}>
          <Magnet className="w-3 h-3" aria-hidden="true" /> Snap
        </Button>
        <Button type="button" variant={rippleMode ? 'secondary' : 'ghost'} size="sm" className="h-6 text-3xs gap-1" onClick={toggleRippleMode} aria-pressed={rippleMode}>
          Ripple
        </Button>

        <div className="flex-1" />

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
        onDrop={handleDrop}
        onDragOver={(e) => e.preventDefault()}
        onWheel={handleWheel}
      >
        <div style={{ width: Math.max(duration * zoom + TRACK_HEADER_WIDTH, 900), minHeight: '100%' }} className="relative">
          <div onClick={handleRulerClick} className="cursor-crosshair sticky top-0 z-20">
            <TimeRuler zoom={zoom} duration={duration} />
            <ChapterMarkerBar zoom={zoom} duration={duration} />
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
            />
          ))}

          <CaptionTrackRow zoom={zoom} />

          {/* Beat Markers */}
          <BeatMarkers zoom={zoom} />

          {/* Snap guide line (isolated leaf) */}
          <SnapGuideLine zoom={zoom} subscribe={subscribeSnapLine} />

          {/* Playhead - isolated leaf component with keyboard slider accessibility */}
          <PlayheadCursor scrollRef={scrollRef} />
        </div>
      </div>
    </div>
  );
}
