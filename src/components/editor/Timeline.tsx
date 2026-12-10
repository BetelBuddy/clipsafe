import { useRef, useCallback, useMemo, useState, memo, type MouseEvent } from 'react';
import {
  useEditorStore,
  type Track,
  type TrackType,
  type Clip,
  getNextClipColor,
} from '@/stores/editorStore';
import { useCaptionsStore } from '@/stores/captionsStore';
import { ClipKeyframeDiamonds } from './KeyframeTimeline';
import { cn } from '@/lib/utils';
import {
  Volume2, VolumeX, Lock, Unlock, Plus, ZoomIn, ZoomOut, Trash2, Scissors,
  Copy, Film, Captions, Music, Type, Sparkles, Eye, EyeOff, Headphones, Magnet,
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { buildMediaFile, isSubtitleFile, parseSubtitleText } from '@/lib/mediaImport';
import { toast } from 'sonner';

const TRACK_HEADER_WIDTH = 148;

function TimeRuler({ zoom, duration }: { zoom: number; duration: number }) {
  const marks: number[] = [];
  const step = zoom < 25 ? 10 : zoom < 70 ? 5 : zoom < 180 ? 1 : 0.5;
  for (let t = 0; t <= duration; t += step) marks.push(Number(t.toFixed(2)));

  return (
    <div className="flex border-b border-border bg-muted/30 flex-shrink-0">
      <div className="flex-shrink-0 border-r border-border px-2 flex items-center text-[10px] font-mono text-muted-foreground" style={{ width: TRACK_HEADER_WIDTH }}>
        TIMELINE
      </div>
      <div className="h-6 relative flex-shrink-0" style={{ width: duration * zoom }}>
        {marks.map((t) => (
          <div key={t} className="absolute top-0 h-full flex flex-col items-start" style={{ left: t * zoom }}>
            <div className="w-px h-2 bg-border" />
            <span className="text-[9px] text-muted-foreground font-mono pl-1">
              {t >= 60 ? `${Math.floor(t / 60)}:${String(Math.floor(t % 60)).padStart(2, '0')}` : `${t}s`}
            </span>
          </div>
        ))}
      </div>
    </div>
  );
}

function ClipContextMenu({ x, y, clipId, onClose }: { x: number; y: number; clipId: string; onClose: () => void }) {
  const { splitClipAtPlayhead, duplicateSelected, deleteSelected, rippleDeleteClip, selectClip } = useEditorStore();
  const actions = [
    { label: 'Split at playhead', icon: <Scissors className="w-3 h-3" />, key: 'S', action: () => { selectClip(clipId); splitClipAtPlayhead(); } },
    { label: 'Duplicate', icon: <Copy className="w-3 h-3" />, key: 'Ctrl+D', action: () => { selectClip(clipId); duplicateSelected(); } },
    { label: 'Ripple Delete', icon: <Trash2 className="w-3 h-3" />, key: 'Shift+Del', action: () => rippleDeleteClip(clipId), destructive: true },
    { label: 'Delete', icon: <Trash2 className="w-3 h-3" />, key: 'Del', action: () => { selectClip(clipId); deleteSelected(); }, destructive: true },
  ];

  return (
    <>
      <div className="fixed inset-0 z-40" onClick={onClose} />
      <div className="fixed z-50 bg-popover border border-border rounded-md shadow-xl py-1 min-w-[170px]" style={{ left: x, top: y }}>
        {actions.map((a) => (
          <button
            key={a.label}
            type="button"
            className={cn(
              'flex items-center gap-2 w-full px-3 py-1.5 text-xs hover:bg-accent transition-colors',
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

const TimelineClip = memo(function TimelineClip({
  clip, zoom, isSelected, thumbnailUrl, waveform, locked, onClick, onContextMenu, onDragStart,
}: {
  clip: Clip;
  zoom: number;
  isSelected: boolean;
  thumbnailUrl?: string;
  waveform?: number[];
  locked: boolean;
  onClick: (e: MouseEvent) => void;
  onContextMenu: (e: MouseEvent) => void;
  onDragStart: (e: MouseEvent, edge?: 'left' | 'right') => void;
}) {
  const width = Math.max(clip.duration * zoom, 12);
  const showHandles = width > 24 && !locked;

  return (
    <div
      className={cn(
        'absolute top-1 bottom-1 rounded-md text-[10px] font-medium overflow-hidden select-none group border transition-shadow',
        locked ? 'cursor-not-allowed opacity-70 border-border' : 'cursor-grab active:cursor-grabbing border-white/15',
        isSelected ? 'ring-2 ring-primary shadow-md z-10' : 'hover:ring-1 hover:ring-primary/60',
      )}
      style={{
        left: clip.startOnTimeline * zoom,
        width,
        backgroundColor: clip.color,
        opacity: Math.max(0.35, clip.opacity ?? 1),
      }}
      onClick={onClick}
      onContextMenu={onContextMenu}
      onMouseDown={(e) => { if (e.button === 0 && !locked) onDragStart(e); }}
    >
      {/* Thumbnail strip background for video/image clips */}
      {thumbnailUrl && (
        <div
          className="absolute inset-0 opacity-30 bg-repeat-x bg-contain pointer-events-none"
          style={{ backgroundImage: `url(${thumbnailUrl})` }}
        />
      )}

      {/* Audio waveform visualization bars */}
      {waveform && waveform.length > 0 && (
        <div className="absolute inset-x-1 bottom-1 h-4 flex items-end gap-px pointer-events-none opacity-65">
          {waveform.map((peak, i) => (
            <div
              key={i}
              className="flex-1 bg-white/80 rounded-t-sm"
              style={{ height: `${Math.max(15, Math.round(peak * 100))}%` }}
            />
          ))}
        </div>
      )}

      {/* Left trim handle */}
      {showHandles && (
        <div
          className="absolute left-0 top-0 bottom-0 w-2 cursor-col-resize bg-black/0 hover:bg-white/40 transition-colors z-20"
          onMouseDown={(e) => { e.stopPropagation(); onDragStart(e, 'left'); }}
          title="Trim start"
        />
      )}

      <div className="relative z-10 px-2 py-0.5 flex items-center gap-1 text-white drop-shadow pointer-events-none">
        <span className="truncate font-semibold">{clip.label}</span>
        {clip.speed !== 1 && <span className="text-[9px] bg-black/40 px-1 rounded">{clip.speed}×</span>}
        {clip.filters.length > 0 && (
          <span className="text-[9px] bg-black/40 px-1 rounded">{clip.filters.length}fx</span>
        )}
      </div>

      {/* Keyframe diamonds on clip */}
      <ClipKeyframeDiamonds clipId={clip.id} zoom={zoom} />

      {/* Right trim handle */}
      {showHandles && (
        <div
          className="absolute right-0 top-0 bottom-0 w-2 cursor-col-resize bg-black/0 hover:bg-white/40 transition-colors z-20"
          onMouseDown={(e) => { e.stopPropagation(); onDragStart(e, 'right'); }}
          title="Trim end"
        />
      )}
    </div>
  );
});

const TrackTypeIcon = ({ type }: { type: TrackType }) => {
  switch (type) {
    case 'video': return <Film className="w-3 h-3 text-blue-400" />;
    case 'audio': return <Music className="w-3 h-3 text-emerald-400" />;
    case 'text': return <Type className="w-3 h-3 text-purple-400" />;
    case 'overlay': return <Sparkles className="w-3 h-3 text-amber-400" />;
  }
};

const TrackRow = memo(function TrackRow({
  track, clips, zoom, trackIndex, allTracks, onSnapLine,
}: {
  track: Track;
  clips: Clip[];
  zoom: number;
  trackIndex: number;
  allTracks: Track[];
  onSnapLine: (time: number | null) => void;
}) {
  const {
    toggleTrackMute, toggleTrackSolo, toggleTrackLock, toggleTrackVisibility,
    removeTrack, selectClip, selection, moveClip, trimClipLeft, trimClipRight,
    snapEnabled, playhead, pushHistory, mediaFiles,
  } = useEditorStore();
  const [contextMenu, setContextMenu] = useState<{ x: number; y: number; clipId: string } | null>(null);

  const mediaById = useMemo(() => {
    const map = new Map(mediaFiles.map((m) => [m.id, m]));
    return map;
  }, [mediaFiles]);

  const handleDragStart = useCallback(
    (e: MouseEvent, clip: Clip, edge?: 'left' | 'right') => {
      if (track.locked) return;
      e.preventDefault();
      pushHistory(edge ? 'Trim clip' : 'Move clip');

      const startX = e.clientX;
      const startY = e.clientY;
      const originalStart = clip.startOnTimeline;
      const originalDuration = clip.duration;
      const originalTrackId = clip.trackId;
      let currentTrackId = originalTrackId;

      const onMove = (me: globalThis.MouseEvent) => {
        const dx = (me.clientX - startX) / zoom;
        const dy = me.clientY - startY;

        if (edge === 'left') {
          trimClipLeft(clip.id, originalStart + dx);
        } else if (edge === 'right') {
          trimClipRight(clip.id, originalDuration + dx);
        } else {
          let newStart = Math.max(0, originalStart + dx);
          let snappedTo: number | null = null;

          if (snapEnabled) {
            const snapThreshold = 8 / zoom;
            const edges = [0, playhead];
            Object.values(useEditorStore.getState().clips).forEach((c) => {
              if (c.id === clip.id) return;
              edges.push(c.startOnTimeline, c.startOnTimeline + c.duration);
            });
            for (const snapEdge of edges) {
              if (Math.abs(newStart - snapEdge) < snapThreshold) {
                newStart = snapEdge;
                snappedTo = snapEdge;
                break;
              }
              if (Math.abs(newStart + clip.duration - snapEdge) < snapThreshold) {
                newStart = snapEdge - clip.duration;
                snappedTo = snapEdge;
                break;
              }
            }
          }
          onSnapLine(snappedTo);

          const trackDelta = Math.round(dy / track.height);
          if (trackDelta !== 0) {
            const newIdx = Math.max(0, Math.min(allTracks.length - 1, trackIndex + trackDelta));
            const candidate = allTracks[newIdx];
            if (candidate && !candidate.locked) {
              currentTrackId = candidate.id;
            }
          }

          moveClip(clip.id, newStart, currentTrackId !== originalTrackId ? currentTrackId : undefined, false);
        }
      };

      const onUp = () => {
        onSnapLine(null);
        window.removeEventListener('mousemove', onMove);
        window.removeEventListener('mouseup', onUp);
      };

      window.addEventListener('mousemove', onMove);
      window.addEventListener('mouseup', onUp);
    },
    [track.locked, track.height, zoom, pushHistory, trimClipLeft, trimClipRight, snapEnabled, playhead, onSnapLine, allTracks, trackIndex, moveClip],
  );

  return (
    <div className="flex border-b border-border" style={{ height: track.height }}>
      {/* Track controls header */}
      <div
        className="flex-shrink-0 border-r border-border flex items-center gap-1 px-2 bg-card/90"
        style={{ width: TRACK_HEADER_WIDTH }}
      >
        <TrackTypeIcon type={track.type} />
        <span className="text-[10px] font-semibold text-foreground/80 w-7 truncate">{track.label}</span>

        <button
          type="button"
          onClick={() => toggleTrackMute(track.id)}
          className={cn('p-0.5 rounded hover:bg-muted', track.muted ? 'text-destructive' : 'text-muted-foreground')}
          title={track.muted ? 'Unmute track' : 'Mute track'}
          aria-label={`Mute ${track.label}`}
        >
          {track.muted ? <VolumeX className="w-3 h-3" /> : <Volume2 className="w-3 h-3" />}
        </button>

        <button
          type="button"
          onClick={() => toggleTrackSolo(track.id)}
          className={cn(
            'px-1 rounded text-[9px] font-bold hover:bg-muted',
            track.solo ? 'bg-amber-500/20 text-amber-400' : 'text-muted-foreground',
          )}
          title="Solo track"
          aria-label={`Solo ${track.label}`}
        >
          S
        </button>

        <button
          type="button"
          onClick={() => toggleTrackLock(track.id)}
          className={cn('p-0.5 rounded hover:bg-muted', track.locked ? 'text-primary' : 'text-muted-foreground/50')}
          title={track.locked ? 'Unlock track' : 'Lock track'}
          aria-label={`Lock ${track.label}`}
        >
          {track.locked ? <Lock className="w-3 h-3" /> : <Unlock className="w-3 h-3" />}
        </button>

        {track.type !== 'audio' && (
          <button
            type="button"
            onClick={() => toggleTrackVisibility(track.id)}
            className={cn('p-0.5 rounded hover:bg-muted', track.visible === false ? 'text-muted-foreground/40' : 'text-muted-foreground')}
            title="Toggle visibility"
          >
            {track.visible === false ? <EyeOff className="w-3 h-3" /> : <Eye className="w-3 h-3" />}
          </button>
        )}

        <button
          type="button"
          onClick={() => removeTrack(track.id)}
          className="text-muted-foreground/50 hover:text-destructive ml-auto p-0.5"
          title="Delete track"
        >
          <Trash2 className="w-3 h-3" />
        </button>
      </div>

      {/* Track lane */}
      <div className={cn('flex-1 relative', track.locked ? 'bg-muted/20' : 'bg-muted/5')}>
        {clips.map((clip) => {
          const media = mediaById.get(clip.sourceFileId);
          return (
            <TimelineClip
              key={clip.id}
              clip={clip}
              zoom={zoom}
              isSelected={selection.includes(clip.id)}
              thumbnailUrl={media?.thumbnailUrl}
              waveform={media?.waveform}
              locked={track.locked}
              onClick={(e) => { e.stopPropagation(); selectClip(clip.id, e.shiftKey); }}
              onContextMenu={(e) => {
                e.preventDefault();
                selectClip(clip.id);
                setContextMenu({ x: e.clientX, y: e.clientY, clipId: clip.id });
              }}
              onDragStart={(e, edge) => handleDragStart(e, clip, edge)}
            />
          );
        })}
        {contextMenu && (
          <ClipContextMenu x={contextMenu.x} y={contextMenu.y} clipId={contextMenu.clipId} onClose={() => setContextMenu(null)} />
        )}
      </div>
    </div>
  );
});

function CaptionTrackRow({ zoom }: { zoom: number }) {
  const { segments } = useCaptionsStore();
  const { playhead, setPlayhead } = useEditorStore();

  const captionBlocks = useMemo(() => {
    const allWords = segments.flatMap((s) => s.words.filter((w) => !w.deleted && w.type !== 'silence'));
    const blocks: { text: string; start: number; end: number }[] = [];
    let current: typeof allWords = [];

    for (const w of allWords) {
      if (current.length > 0 && (w.start - current[current.length - 1].end > 0.5 || current.length >= 10)) {
        blocks.push({ text: current.map((cw) => cw.text).join(' '), start: current[0].start, end: current[current.length - 1].end });
        current = [];
      }
      current.push(w);
    }
    if (current.length > 0) {
      blocks.push({ text: current.map((cw) => cw.text).join(' '), start: current[0].start, end: current[current.length - 1].end });
    }
    return blocks;
  }, [segments]);

  if (segments.length === 0) return null;

  return (
    <div className="flex border-b border-border" style={{ height: 34 }}>
      <div className="flex-shrink-0 border-r border-border flex items-center gap-1.5 px-2 bg-card/90" style={{ width: TRACK_HEADER_WIDTH }}>
        <Captions className="w-3 h-3 text-cyan-400" />
        <span className="text-[10px] font-semibold text-muted-foreground">Captions</span>
      </div>
      <div className="flex-1 relative bg-muted/10">
        {captionBlocks.map((block, i) => {
          const left = block.start * zoom;
          const width = Math.max((block.end - block.start) * zoom, 10);
          const isActive = playhead >= block.start && playhead <= block.end;
          return (
            <button
              type="button"
              key={i}
              onClick={() => setPlayhead(block.start)}
              className={cn(
                'absolute top-1 bottom-1 rounded text-[9px] font-medium overflow-hidden px-1.5 flex items-center text-left',
                isActive ? 'bg-cyan-500/35 ring-1 ring-cyan-400 text-foreground' : 'bg-cyan-500/15 text-foreground/80 hover:bg-cyan-500/25',
              )}
              style={{ left, width }}
              title={block.text}
            >
              <span className="truncate">{block.text}</span>
            </button>
          );
        })}
      </div>
    </div>
  );
}

export function Timeline() {
  const {
    tracks, clips, playhead, setPlayhead, zoom, setZoom, duration,
    addTrack, addClip, addTextClip, mediaFiles, clearSelection,
    splitClipAtPlayhead, duplicateSelected, deleteSelected,
    importAndAddToTimeline, snapEnabled, toggleSnap, rippleMode, toggleRippleMode,
  } = useEditorStore();
  const scrollRef = useRef<HTMLDivElement>(null);
  const [snapLineTime, setSnapLineTime] = useState<number | null>(null);

  const clipsByTrack = useMemo(() => {
    const map: Record<string, Clip[]> = {};
    tracks.forEach((t) => { map[t.id] = []; });
    Object.values(clips).forEach((c) => {
      if (map[c.trackId]) map[c.trackId].push(c);
    });
    return map;
  }, [tracks, clips]);

  const handleRulerClick = useCallback(
    (e: MouseEvent<HTMLDivElement>) => {
      const rect = e.currentTarget.getBoundingClientRect();
      const x = e.clientX - rect.left + (scrollRef.current?.scrollLeft || 0) - TRACK_HEADER_WIDTH;
      if (x >= 0) setPlayhead(x / zoom);
    },
    [zoom, setPlayhead],
  );

  const handlePlayheadDrag = useCallback(
    (e: MouseEvent) => {
      e.preventDefault();
      const scrollEl = scrollRef.current;
      if (!scrollEl) return;
      const onMove = (me: globalThis.MouseEvent) => {
        const rect = scrollEl.getBoundingClientRect();
        const x = me.clientX - rect.left + scrollEl.scrollLeft - TRACK_HEADER_WIDTH;
        setPlayhead(Math.max(0, x / zoom));
      };
      const onUp = () => {
        window.removeEventListener('mousemove', onMove);
        window.removeEventListener('mouseup', onUp);
      };
      window.addEventListener('mousemove', onMove);
      window.addEventListener('mouseup', onUp);
    },
    [zoom, setPlayhead],
  );

  const handleDrop = useCallback(
    async (e: React.DragEvent) => {
      e.preventDefault();
      const mediaId = e.dataTransfer.getData('media-id');
      if (mediaId) {
        const media = mediaFiles.find((f) => f.id === mediaId);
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
        for (const file of Array.from(e.dataTransfer.files)) {
          if (isSubtitleFile(file)) {
            const segs = parseSubtitleText(await file.text());
            if (segs.length > 0) {
              useCaptionsStore.getState().setSegments(segs, 'dropped-sub');
              toast.success(`Imported captions from ${file.name}`);
            }
            continue;
          }
          const media = await buildMediaFile(file);
          importAndAddToTimeline(media);
        }
      }
    },
    [mediaFiles, zoom, tracks, addTrack, addClip, importAndAddToTimeline],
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
            <Button variant="outline" size="sm" className="h-6 text-[10px] gap-1">
              <Plus className="w-3 h-3" /> Add Track
            </Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="start">
            <DropdownMenuItem onClick={() => addTrack('video')} className="text-xs gap-2">
              <Film className="w-3.5 h-3.5 text-blue-400" /> Video Track
            </DropdownMenuItem>
            <DropdownMenuItem onClick={() => addTrack('audio')} className="text-xs gap-2">
              <Headphones className="w-3.5 h-3.5 text-emerald-400" /> Audio Track
            </DropdownMenuItem>
            <DropdownMenuItem onClick={() => addTrack('text')} className="text-xs gap-2">
              <Type className="w-3.5 h-3.5 text-purple-400" /> Text / Caption Track
            </DropdownMenuItem>
            <DropdownMenuItem onClick={() => addTrack('overlay')} className="text-xs gap-2">
              <Sparkles className="w-3.5 h-3.5 text-amber-400" /> Overlay / Effect Track
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>

        <Button variant="ghost" size="sm" className="h-6 text-[10px] gap-1" onClick={() => addTextClip('New Title')}>
          <Type className="w-3 h-3" /> + Text
        </Button>

        <div className="w-px h-4 bg-border mx-0.5" />

        <Button variant={snapEnabled ? 'secondary' : 'ghost'} size="sm" className="h-6 text-[10px] gap-1" onClick={toggleSnap}>
          <Magnet className="w-3 h-3" /> Snap
        </Button>
        <Button variant={rippleMode ? 'secondary' : 'ghost'} size="sm" className="h-6 text-[10px] gap-1" onClick={toggleRippleMode}>
          Ripple
        </Button>

        <div className="flex-1" />

        <Button variant="ghost" size="sm" className="h-6 text-[10px] gap-1" onClick={splitClipAtPlayhead}>
          <Scissors className="w-3 h-3" /> Split (S)
        </Button>
        <Button variant="ghost" size="sm" className="h-6 text-[10px] gap-1" onClick={duplicateSelected}>
          <Copy className="w-3 h-3" /> Dup
        </Button>
        <Button variant="ghost" size="sm" className="h-6 text-[10px] gap-1 text-destructive" onClick={deleteSelected}>
          <Trash2 className="w-3 h-3" /> Del
        </Button>

        <div className="w-px h-4 bg-border mx-1" />

        <Button variant="ghost" size="icon" className="h-6 w-6" onClick={() => setZoom(zoom * 0.75)}>
          <ZoomOut className="w-3 h-3" />
        </Button>
        <span className="text-[10px] text-muted-foreground font-mono w-9 text-center">{Math.round(zoom)}%</span>
        <Button variant="ghost" size="icon" className="h-6 w-6" onClick={() => setZoom(zoom * 1.33)}>
          <ZoomIn className="w-3 h-3" />
        </Button>
      </div>

      {/* Multi-track lanes */}
      <div
        className="flex-1 overflow-auto relative"
        ref={scrollRef}
        onDrop={handleDrop}
        onDragOver={(e) => e.preventDefault()}
        onWheel={handleWheel}
      >
        <div style={{ width: Math.max(duration * zoom + TRACK_HEADER_WIDTH, 900), minHeight: '100%' }} className="relative">
          <div onClick={handleRulerClick} className="cursor-crosshair sticky top-0 z-20">
            <TimeRuler zoom={zoom} duration={duration} />
          </div>

          {tracks.map((track, idx) => (
            <TrackRow
              key={track.id}
              track={track}
              clips={clipsByTrack[track.id] || []}
              zoom={zoom}
              trackIndex={idx}
              allTracks={tracks}
              onSnapLine={setSnapLineTime}
            />
          ))}

          <CaptionTrackRow zoom={zoom} />

          {/* Snap guide line */}
          {snapLineTime !== null && (
            <div
              className="absolute top-6 bottom-0 w-px bg-amber-400 z-20 pointer-events-none"
              style={{ left: TRACK_HEADER_WIDTH + snapLineTime * zoom }}
            />
          )}

          {/* Playhead */}
          <div
            id="playhead-cursor"
            className="absolute top-0 bottom-0 w-0.5 bg-primary z-30 cursor-col-resize"
            style={{ left: TRACK_HEADER_WIDTH, transform: `translateX(${playhead * zoom}px)` }}
            onMouseDown={handlePlayheadDrag}
          >
            <div className="w-3 h-3 bg-primary rounded-b-sm -translate-x-[5px]" />
          </div>
        </div>
      </div>
    </div>
  );
}
