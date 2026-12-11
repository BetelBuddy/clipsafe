import { useRef, useCallback, useMemo, useState, useEffect, memo, type MouseEvent, type KeyboardEvent, type RefObject } from 'react';
import { useShallow } from 'zustand/react/shallow';
import { useEditorStore, type Track, type Clip, getNextClipColor } from '@/stores/editorStore';
import { useCaptionsStore } from '@/stores/captionsStore';
import { useAccessibleNudge } from '@/hooks/useAccessibleNudge';
import { cn } from '@/lib/utils';
import {
  Volume2, VolumeX, Lock, Unlock, Plus, ZoomIn, ZoomOut, Trash2, Scissors, Copy,
  GripVertical, Film, Captions, Music, ChevronLeft, ChevronRight, ChevronUp, ChevronDown,
  ArrowRightToLine, ArrowLeftToLine,
} from 'lucide-react';
import { Button, IconButton } from '@/components/ui/button';
import { buildMediaFiles } from '@/lib/mediaImport';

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
  const step = zoom < 30 ? 10 : zoom < 80 ? 5 : zoom < 200 ? 1 : 0.5;
  for (let t = 0; t <= duration; t += step) marks.push(t);

  return (
    <div className="h-6 border-b border-border relative bg-surface flex-shrink-0" style={{ width: duration * zoom }}>
      {marks.map((t) => (
        <div key={t} className="absolute top-0 h-full flex flex-col items-center" style={{ left: t * zoom }}>
          <div className="w-px h-2 bg-border" />
          <span className="text-[9px] text-muted-foreground font-mono mt-0.5">
            {t >= 60 ? `${Math.floor(t / 60)}:${(t % 60).toString().padStart(2, '0')}` : `${t}s`}
          </span>
        </div>
      ))}
    </div>
  );
});

/* ───── Context menu ───── */
function ClipContextMenu({ x, y, clipId, onClose }: { x: number; y: number; clipId: string; onClose: () => void }) {
  const { splitClipAtPlayhead, duplicateSelected, deleteSelected, selectClip } = useEditorStore(
    useShallow((s) => ({
      splitClipAtPlayhead: s.splitClipAtPlayhead,
      duplicateSelected: s.duplicateSelected,
      deleteSelected: s.deleteSelected,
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
    { label: 'Delete', icon: <Trash2 className="w-3 h-3" />, key: 'Del', action: () => { selectClip(clipId); deleteSelected(); }, destructive: true },
  ];
  return (
    <>
      <div className="fixed inset-0 z-40" onClick={onClose} />
      <div
        role="menu"
        aria-label="Clip actions"
        className="fixed z-50 bg-popover border border-border rounded-md shadow-lg py-1 min-w-[160px]"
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
            <span className="text-muted-foreground text-[10px]">{a.key}</span>
          </button>
        ))}
      </div>
    </>
  );
}

/* ───── Timeline Clip (with trim handles) - MEMOIZED ───── */
const TimelineClip = memo(function TimelineClip({
  clip, trackLabel, zoom, duration, isSelected, onSelect, onOpenContextMenu, onDragStart,
}: {
  clip: Clip;
  trackLabel: string;
  zoom: number;
  duration: number;
  isSelected: boolean;
  onSelect: (clipId: string, multi: boolean) => void;
  onOpenContextMenu: (x: number, y: number, clipId: string) => void;
  onDragStart: (e: MouseEvent, clip: Clip, edge?: 'left' | 'right') => void;
}) {
  const width = Math.max(clip.duration * zoom, 8);
  const showHandles = width > 24 || isSelected;

  const { onKeyDown: handleNudgeKeyDown } = useAccessibleNudge({
    onLeft: (fine) => useEditorStore.getState().nudgeClip(clip.id, fine ? -0.1 : -0.5),
    onRight: (fine) => useEditorStore.getState().nudgeClip(clip.id, fine ? 0.1 : 0.5),
    onUp: () => useEditorStore.getState().moveClipToAdjacentTrack(clip.id, 'up'),
    onDown: () => useEditorStore.getState().moveClipToAdjacentTrack(clip.id, 'down'),
    requireAlt: true,
  });

  const handleClipKeyDown = useCallback(
    (e: KeyboardEvent<HTMLDivElement>) => {
      if (e.key === 'Enter' || e.key === ' ') {
        e.preventDefault();
        e.stopPropagation();
        onSelect(clip.id, e.shiftKey);
        return;
      }
      if ((e.shiftKey && e.key === 'F10') || e.key === 'ContextMenu') {
        e.preventDefault();
        e.stopPropagation();
        const rect = e.currentTarget.getBoundingClientRect();
        onOpenContextMenu(rect.left + 12, rect.bottom + 4, clip.id);
        return;
      }
      handleNudgeKeyDown(e);
    },
    [clip.id, onSelect, onOpenContextMenu, handleNudgeKeyDown],
  );

  const handleTrimKeyDown = useCallback(
    (edge: 'left' | 'right') => (e: KeyboardEvent<HTMLDivElement>) => {
      if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return;
      e.preventDefault();
      e.stopPropagation();
      const step = e.shiftKey ? 0.1 : 0.5;
      const delta = e.key === 'ArrowLeft' ? -step : step;
      useEditorStore.getState().trimClipEdge(clip.id, edge, delta);
    },
    [clip.id],
  );

  const clipEnd = Number((clip.startOnTimeline + clip.duration).toFixed(2));
  const leftMax = Number(Math.max(0, clip.startOnTimeline + clip.duration - 0.1).toFixed(2));
  const rightMin = Number((clip.startOnTimeline + 0.1).toFixed(2));
  const rightMax = Number(Math.max(duration, clipEnd).toFixed(2));

  return (
    <div
      className={cn(
        'absolute top-1 bottom-1 rounded-sm transition-shadow text-[10px] font-medium overflow-visible select-none group',
        isSelected ? 'ring-2 ring-amber-400 shadow-lg z-[5]' : 'hover:ring-1 hover:ring-primary/50'
      )}
      style={{
        left: clip.startOnTimeline * zoom,
        width,
        backgroundColor: clip.color,
        opacity: clip.opacity ?? 1,
      }}
    >
      {/* Main focusable clip body (sibling to trim sliders to avoid nested interactive roles) */}
      <div
        tabIndex={0}
        role="button"
        aria-pressed={isSelected}
        aria-label={`${clip.label} on track ${trackLabel}, starts at ${clip.startOnTimeline.toFixed(2)}s, duration ${clip.duration.toFixed(2)}s`}
        className="w-full h-full rounded-sm cursor-grab overflow-hidden focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-400 focus-visible:ring-offset-1 focus-visible:ring-offset-background"
        onClick={(e) => onSelect(clip.id, e.shiftKey)}
        onContextMenu={(e) => {
          e.preventDefault();
          onOpenContextMenu(e.clientX, e.clientY, clip.id);
        }}
        onMouseDown={(e) => { if (e.button === 0) onDragStart(e, clip); }}
        onKeyDown={handleClipKeyDown}
      >
        <div className="px-2.5 py-0.5 truncate text-foreground/90 mix-blend-difference pointer-events-none flex items-center justify-between gap-1">
          <span className="truncate">
            {clip.label}
            {clip.filters.length > 0 && <span className="ml-1 opacity-60">({clip.filters.length}fx)</span>}
          </span>
          {width > 64 && (
            <span className="text-[9px] font-mono opacity-80 flex-shrink-0">{clip.duration.toFixed(1)}s</span>
          )}
        </div>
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
            'absolute left-0 top-0 bottom-0 w-2 cursor-col-resize z-10 flex items-center justify-center rounded-l-sm transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-400',
            isSelected ? 'bg-amber-500/90 hover:bg-amber-400' : 'bg-foreground/0 hover:bg-foreground/25 focus-visible:bg-amber-500/90',
          )}
          onMouseDown={(e) => { e.stopPropagation(); onDragStart(e, clip, 'left'); }}
          onClick={(e) => e.stopPropagation()}
          onKeyDown={handleTrimKeyDown('left')}
        >
          <span className={cn('w-0.5 h-4 rounded-full', isSelected ? 'bg-background/80' : 'bg-transparent group-hover:bg-background/60')} aria-hidden="true" />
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
            'absolute right-0 top-0 bottom-0 w-2 cursor-col-resize z-10 flex items-center justify-center rounded-r-sm transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-400',
            isSelected ? 'bg-amber-500/90 hover:bg-amber-400' : 'bg-foreground/0 hover:bg-foreground/25 focus-visible:bg-amber-500/90',
          )}
          onMouseDown={(e) => { e.stopPropagation(); onDragStart(e, clip, 'right'); }}
          onClick={(e) => e.stopPropagation()}
          onKeyDown={handleTrimKeyDown('right')}
        >
          <span className={cn('w-0.5 h-4 rounded-full', isSelected ? 'bg-background/80' : 'bg-transparent group-hover:bg-background/60')} aria-hidden="true" />
        </div>
      )}
    </div>
  );
}, (prev, next) => {
  // Custom equality check for better performance (avoids re-rendering unselected clips)
  return (
    prev.clip.id === next.clip.id &&
    prev.clip.trackId === next.clip.trackId &&
    prev.clip.startOnTimeline === next.clip.startOnTimeline &&
    prev.clip.duration === next.clip.duration &&
    prev.clip.trimStart === next.clip.trimStart &&
    prev.clip.trimEnd === next.clip.trimEnd &&
    prev.clip.label === next.clip.label &&
    prev.clip.color === next.clip.color &&
    prev.clip.opacity === next.clip.opacity &&
    prev.clip.filters.length === next.clip.filters.length &&
    prev.trackLabel === next.trackLabel &&
    prev.zoom === next.zoom &&
    prev.duration === next.duration &&
    prev.isSelected === next.isSelected
  );
});

/* ───── Track row - MEMOIZED ───── */
export const TrackRow = memo(function TrackRow({
  track, clips, zoom, duration, trackIndex, allTracks,
}: {
  track: Track;
  clips: Clip[];
  zoom: number;
  duration: number;
  trackIndex: number;
  allTracks: Track[];
}) {
  const { toggleTrackMute, toggleTrackLock, removeTrack, selectClip, selection, moveClip, updateClip, snapEnabled } = useEditorStore(
    useShallow((s) => ({
      toggleTrackMute: s.toggleTrackMute,
      toggleTrackLock: s.toggleTrackLock,
      removeTrack: s.removeTrack,
      selectClip: s.selectClip,
      selection: s.selection,
      moveClip: s.moveClip,
      updateClip: s.updateClip,
      snapEnabled: s.snapEnabled,
    }))
  );
  const [contextMenu, setContextMenu] = useState<{ x: number; y: number; clipId: string } | null>(null);

  const handleSelectClip = useCallback((clipId: string, multi: boolean) => {
    selectClip(clipId, multi);
  }, [selectClip]);

  const handleOpenContextMenu = useCallback((x: number, y: number, clipId: string) => {
    selectClip(clipId);
    setContextMenu({ x, y, clipId });
  }, [selectClip]);

  const handleDragStart = useCallback((e: MouseEvent, clip: Clip, edge?: 'left' | 'right') => {
    e.preventDefault();
    const startX = e.clientX;
    const startY = e.clientY;
    const originalStart = clip.startOnTimeline;
    const originalDuration = clip.duration;
    const originalTrimStart = clip.trimStart;
    const originalTrackId = clip.trackId;
    let currentTrackId = originalTrackId;

    const onMove = (me: globalThis.MouseEvent) => {
      const dx = (me.clientX - startX) / zoom;
      const dy = me.clientY - startY;

      if (edge === 'left') {
        const newStart = Math.max(0, originalStart + dx);
        const trimDelta = newStart - originalStart;
        updateClip(clip.id, {
          startOnTimeline: newStart,
          trimStart: originalTrimStart + trimDelta,
          duration: Math.max(0.1, originalDuration - trimDelta),
        });
      } else if (edge === 'right') {
        updateClip(clip.id, { duration: Math.max(0.1, originalDuration + dx) });
      } else {
        let newStart = Math.max(0, originalStart + dx);
        if (snapEnabled) {
          const snapThreshold = 5 / zoom;
          const state = useEditorStore.getState();
          const edges = [state.playhead, 0];
          Object.values(state.clips).forEach((c) => {
            if (c.id === clip.id) return;
            edges.push(c.startOnTimeline, c.startOnTimeline + c.duration);
          });
          for (const snapEdge of edges) {
            if (Math.abs(newStart - snapEdge) < snapThreshold) { newStart = snapEdge; break; }
            if (Math.abs(newStart + clip.duration - snapEdge) < snapThreshold) { newStart = snapEdge - clip.duration; break; }
          }
        }

        // Vertical track switching: detect which track row the mouse is over
        const trackHeight = track.height;
        const trackDelta = Math.round(dy / trackHeight);
        if (trackDelta !== 0) {
          const newTrackIndex = Math.max(0, Math.min(allTracks.length - 1, trackIndex + trackDelta));
          const newTrack = allTracks[newTrackIndex];
          if (newTrack && newTrack.id !== currentTrackId) {
            currentTrackId = newTrack.id;
          }
        }

        moveClip(clip.id, newStart, currentTrackId !== originalTrackId ? currentTrackId : undefined);
      }
    };
    const onUp = () => {
      window.removeEventListener('mousemove', onMove);
      window.removeEventListener('mouseup', onUp);
    };
    window.addEventListener('mousemove', onMove);
    window.addEventListener('mouseup', onUp);
  }, [zoom, moveClip, updateClip, snapEnabled, track.height, trackIndex, allTracks]);

  return (
    <div
      className="flex border-b border-border"
      style={{ height: track.height }}
    >
      <div className="w-28 flex-shrink-0 border-r border-border flex items-center gap-1 px-2 bg-surface">
        <GripVertical className="w-3 h-3 text-muted-foreground/40 cursor-grab" aria-hidden="true" />
        <span className="text-[10px] font-semibold text-muted-foreground w-6">{track.label}</span>
        <button
          type="button"
          onClick={() => toggleTrackMute(track.id)}
          aria-label={track.muted ? `Unmute track ${track.label}` : `Mute track ${track.label}`}
          aria-pressed={track.muted}
          className="text-muted-foreground hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring rounded"
        >
          {track.muted ? <VolumeX className="w-3 h-3" /> : <Volume2 className="w-3 h-3" />}
        </button>
        <button
          type="button"
          onClick={() => toggleTrackLock(track.id)}
          aria-label={track.locked ? `Unlock track ${track.label}` : `Lock track ${track.label}`}
          aria-pressed={track.locked}
          className="text-muted-foreground hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring rounded"
        >
          {track.locked ? <Lock className="w-3 h-3" /> : <Unlock className="w-3 h-3 opacity-40" />}
        </button>
        <button
          type="button"
          onClick={() => removeTrack(track.id)}
          aria-label={`Remove track ${track.label}`}
          className="text-muted-foreground hover:text-destructive ml-auto focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring rounded"
        >
          <Trash2 className="w-3 h-3" />
        </button>
      </div>
      <div className="flex-1 relative bg-muted/10 dark:bg-surface-elevated/30">
        {clips.map((clip) => (
          <TimelineClip
            key={clip.id}
            clip={clip}
            trackLabel={track.label}
            zoom={zoom}
            duration={duration}
            isSelected={selection.includes(clip.id)}
            onSelect={handleSelectClip}
            onOpenContextMenu={handleOpenContextMenu}
            onDragStart={handleDragStart}
          />
        ))}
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
  const left = block.start * zoom;
  const width = Math.max((block.end - block.start) * zoom, 4);

  return (
    <div
      className={cn(
        'absolute top-1 bottom-1 rounded-sm text-[9px] font-medium overflow-hidden select-none px-1.5 flex items-center',
        isActive
          ? 'bg-primary/30 ring-1 ring-primary text-primary-foreground'
          : 'bg-accent/60 text-accent-foreground hover:bg-accent/80'
      )}
      style={{ left, width }}
      title={block.text}
    >
      <span className="truncate">{block.text}</span>
    </div>
  );
});

/* ───── Caption Track Row ───── */
export const CaptionTrackRow = memo(function CaptionTrackRow({ zoom }: { zoom: number; duration: number }) {
  const segments = useCaptionsStore((s) => s.segments);

  // Group words into display blocks
  const captionBlocks = useMemo(() => {
    const allWords = segments.flatMap(s =>
      s.words.filter(w => !w.deleted && w.type !== 'silence')
    );
    const blocks: { text: string; start: number; end: number }[] = [];
    let current: typeof allWords = [];

    for (const w of allWords) {
      if (current.length > 0) {
        const gap = w.start - current[current.length - 1].end;
        if (gap > 0.5 || current.length >= 10) {
          blocks.push({
            text: current.map(cw => cw.text).join(' '),
            start: current[0].start,
            end: current[current.length - 1].end,
          });
          current = [];
        }
      }
      current.push(w);
    }
    if (current.length > 0) {
      blocks.push({
        text: current.map(cw => cw.text).join(' '),
        start: current[0].start,
        end: current[current.length - 1].end,
      });
    }
    return blocks;
  }, [segments]);

  if (segments.length === 0) return null;

  return (
    <div className="flex border-b border-border" style={{ height: 36 }}>
      <div className="w-28 flex-shrink-0 border-r border-border flex items-center gap-1 px-2 bg-surface">
        <Captions className="w-3 h-3 text-muted-foreground" />
        <span className="text-[10px] font-semibold text-muted-foreground">CC</span>
      </div>
      <div className="flex-1 relative bg-surface-elevated/30">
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
      {/* BPM indicator */}
      <div className="absolute top-7 left-2 z-30 flex items-center gap-1 bg-accent/80 px-1.5 py-0.5 rounded text-[9px] font-mono text-accent-foreground">
        <Music className="w-3 h-3" />
        {bpm} BPM
      </div>
      {/* Beat lines */}
      {beatMarkers.map((beat, i) => (
        <div
          key={i}
          className="absolute top-6 bottom-0 w-px pointer-events-none z-10"
          style={{
            left: 112 + beat.time * zoom,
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
      const x = latestClientX - rect.left + scrollEl.scrollLeft - 112;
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
      className="group absolute top-0 bottom-0 w-px bg-primary z-20 pointer-events-auto cursor-col-resize focus:outline-none"
      style={{ left: 112, transform: `translateX(${playhead * zoom}px)` }}
      onMouseDown={handlePlayheadDrag}
      onKeyDown={handlePlayheadKeyDown}
    >
      <div className="w-3 h-3 bg-primary rounded-full -translate-x-1/2 -translate-y-0.5 group-focus-visible:ring-2 group-focus-visible:ring-amber-400 group-focus-visible:ring-offset-1 group-focus-visible:ring-offset-background" />
    </div>
  );
});

/* ───── Main Timeline ───── */
export function Timeline() {
  const {
    tracks, clips, setPlayhead, zoom, setZoom, duration, addTrack, addClip,
    mediaFiles, selection, clearSelection, splitClipAtPlayhead, duplicateSelected,
    deleteSelected, importMediaBatchToTimeline, nudgeClip, trimClipEdge,
    moveClipToAdjacentTrack, announce,
  } = useEditorStore(
    useShallow((s) => ({
      tracks: s.tracks,
      clips: s.clips,
      setPlayhead: s.setPlayhead,
      zoom: s.zoom,
      setZoom: s.setZoom,
      duration: s.duration,
      addTrack: s.addTrack,
      addClip: s.addClip,
      mediaFiles: s.mediaFiles,
      selection: s.selection,
      clearSelection: s.clearSelection,
      splitClipAtPlayhead: s.splitClipAtPlayhead,
      duplicateSelected: s.duplicateSelected,
      deleteSelected: s.deleteSelected,
      importMediaBatchToTimeline: s.importMediaBatchToTimeline,
      nudgeClip: s.nudgeClip,
      trimClipEdge: s.trimClipEdge,
      moveClipToAdjacentTrack: s.moveClipToAdjacentTrack,
      announce: s.announce,
    }))
  );
  const scrollRef = useRef<HTMLDivElement>(null);

  const hasClips = Object.keys(clips).length > 0;
  const selectedClipId = selection.length === 1 && clips[selection[0]] ? selection[0] : null;

  const clipsByTrack = useMemo(() => {
    const map: Record<string, Clip[]> = {};
    tracks.forEach((t) => { map[t.id] = []; });
    Object.values(clips).forEach((c) => {
      if (map[c.trackId]) map[c.trackId].push(c);
    });
    return map;
  }, [tracks, clips]);

  const handleRulerClick = useCallback((e: MouseEvent<HTMLDivElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    const x = e.clientX - rect.left + (scrollRef.current?.scrollLeft || 0);
    const nextTime = Math.max(0, Math.min(duration, x / zoom));
    setPlayhead(nextTime);
    announce(`Playhead at ${formatPlayheadTime(nextTime)}`);
  }, [zoom, duration, setPlayhead, announce]);


  const handleDrop = useCallback(async (e: React.DragEvent) => {
    e.preventDefault();

    const mediaId = e.dataTransfer.getData('media-id');
    if (mediaId) {
      const media = mediaFiles.find((f) => f.id === mediaId);
      if (!media) return;
      const rect = e.currentTarget.getBoundingClientRect();
      const x = e.clientX - rect.left + (scrollRef.current?.scrollLeft || 0);
      const startTime = Math.max(0, x / zoom);
      const trackType = media.type === 'audio' ? 'audio' : 'video';
      let track = tracks.find((t) => t.type === trackType);
      if (!track) {
        addTrack(trackType);
        track = useEditorStore.getState().tracks.find((t) => t.type === trackType)!;
      }
      addClip({
        id: crypto.randomUUID(),
        trackId: track.id,
        sourceFileId: media.id,
        sourceFileName: media.name,
        startOnTimeline: startTime,
        trimStart: 0,
        trimEnd: media.duration,
        duration: media.duration,
        filters: [],
        color: getNextClipColor(),
        label: media.name.split('.')[0],
        opacity: 1,
        volume: 1,
        speed: 1,
      });
      return;
    }

    if (e.dataTransfer.files.length > 0) {
      const mediaList = await buildMediaFiles(e.dataTransfer.files);
      importMediaBatchToTimeline(mediaList);
    }
  }, [mediaFiles, zoom, tracks, addTrack, addClip, importMediaBatchToTimeline]);

  const handleWheel = useCallback((e: React.WheelEvent) => {
    if (e.ctrlKey || e.metaKey) {
      e.preventDefault();
      setZoom(zoom * (e.deltaY < 0 ? 1.15 : 0.87));
    }
  }, [zoom, setZoom]);

  return (
    <div className="h-full flex flex-col bg-card" onClick={(e) => { if (e.target === e.currentTarget) clearSelection(); }}>
      {/* Timeline header */}
      <div className="flex items-center gap-1 px-2 py-1 border-b border-border flex-shrink-0">
        <IconButton variant="ghost" className="h-6 w-6" onClick={() => addTrack('video')} aria-label="Add video track">
          <Plus className="w-3 h-3" aria-hidden="true" />
        </IconButton>
        <span className="text-[10px] text-muted-foreground">Add Track</span>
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
              className="h-5 w-5"
              aria-label="Move clip left"
              title="Move clip left (Alt+Left)"
              onClick={() => nudgeClip(selectedClipId, -0.5)}
            >
              <ChevronLeft className="w-3 h-3" aria-hidden="true" />
            </IconButton>
            <IconButton
              variant="ghost"
              className="h-5 w-5"
              aria-label="Move clip right"
              title="Move clip right (Alt+Right)"
              onClick={() => nudgeClip(selectedClipId, 0.5)}
            >
              <ChevronRight className="w-3 h-3" aria-hidden="true" />
            </IconButton>
            <IconButton
              variant="ghost"
              className="h-5 w-5"
              aria-label="Move clip to track above"
              title="Move clip to track above (Alt+Up)"
              onClick={() => moveClipToAdjacentTrack(selectedClipId, 'up')}
            >
              <ChevronUp className="w-3 h-3" aria-hidden="true" />
            </IconButton>
            <IconButton
              variant="ghost"
              className="h-5 w-5"
              aria-label="Move clip to track below"
              title="Move clip to track below (Alt+Down)"
              onClick={() => moveClipToAdjacentTrack(selectedClipId, 'down')}
            >
              <ChevronDown className="w-3 h-3" aria-hidden="true" />
            </IconButton>
            <div className="w-px h-3.5 bg-border mx-0.5" />
            <IconButton
              variant="ghost"
              className="h-5 w-5"
              aria-label="Trim clip start"
              title="Trim clip start inward"
              onClick={() => trimClipEdge(selectedClipId, 'left', 0.5)}
            >
              <ArrowRightToLine className="w-3 h-3" aria-hidden="true" />
            </IconButton>
            <IconButton
              variant="ghost"
              className="h-5 w-5"
              aria-label="Trim clip end"
              title="Trim clip end inward"
              onClick={() => trimClipEdge(selectedClipId, 'right', -0.5)}
            >
              <ArrowLeftToLine className="w-3 h-3" aria-hidden="true" />
            </IconButton>
          </div>
        )}

        <Button type="button" variant="ghost" size="sm" className="h-6 text-[10px] gap-1" onClick={splitClipAtPlayhead}>
          <Scissors className="w-3 h-3" aria-hidden="true" /> Split
        </Button>
        <Button type="button" variant="ghost" size="sm" className="h-6 text-[10px] gap-1" onClick={duplicateSelected}>
          <Copy className="w-3 h-3" aria-hidden="true" /> Dup
        </Button>
        <Button type="button" variant="ghost" size="sm" className="h-6 text-[10px] gap-1 text-destructive" onClick={deleteSelected}>
          <Trash2 className="w-3 h-3" aria-hidden="true" /> Del
        </Button>
        <div className="w-px h-4 bg-border mx-1" />
        <IconButton variant="ghost" className="h-6 w-6" onClick={() => setZoom(zoom * 0.75)} aria-label="Zoom out timeline">
          <ZoomOut className="w-3 h-3" aria-hidden="true" />
        </IconButton>
        <span className="text-[10px] text-muted-foreground font-mono w-8 text-center">{Math.round(zoom)}%</span>
        <IconButton variant="ghost" className="h-6 w-6" onClick={() => setZoom(zoom * 1.33)} aria-label="Zoom in timeline">
          <ZoomIn className="w-3 h-3" aria-hidden="true" />
        </IconButton>
      </div>

      {/* Timeline body */}
      <div
        className="flex-1 overflow-auto relative"
        ref={scrollRef}
        onDrop={handleDrop}
        onDragOver={(e) => e.preventDefault()}
        onWheel={handleWheel}
      >
        {!hasClips && mediaFiles.length === 0 ? (
          <div className="flex flex-col items-center justify-center h-full text-muted-foreground gap-3">
            <Film className="w-12 h-12 opacity-20" />
            <p className="text-sm">Import media to start editing</p>
            <p className="text-xs opacity-60">Drop files here, or press <kbd className="px-1.5 py-0.5 bg-muted rounded text-[10px] font-mono">I</kbd> to import</p>
          </div>
        ) : (
          <div style={{ width: Math.max(duration * zoom, 800), minHeight: '100%' }}>
            {/* Ruler */}
            <div onClick={handleRulerClick} className="cursor-crosshair sticky top-0 z-10">
              <TimeRuler zoom={zoom} duration={duration} />
            </div>

            {/* Tracks */}
            {tracks.map((track, idx) => (
              <TrackRow
                key={track.id}
                track={track}
                clips={clipsByTrack[track.id] || []}
                zoom={zoom}
                duration={duration}
                trackIndex={idx}
                allTracks={tracks}
              />
            ))}

            {/* Caption Track */}
            <CaptionTrackRow zoom={zoom} duration={duration} />

            {/* Beat Markers */}
            <BeatMarkers zoom={zoom} />

            {/* Playhead - isolated leaf component with keyboard slider accessibility */}
            <PlayheadCursor scrollRef={scrollRef} />
          </div>
        )}
      </div>
    </div>
  );
}
