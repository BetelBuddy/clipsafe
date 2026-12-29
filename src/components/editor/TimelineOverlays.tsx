import { memo, useMemo } from 'react';
import { Captions, Music } from 'lucide-react';
import { useEditorStore } from '@/stores/editorStore';
import { useCaptionsStore } from '@/stores/captionsStore';
import { groupActiveCaptionWords } from '@/lib/subtitleUtils';
import { cn } from '@/lib/utils';

const TRACK_HEADER_WIDTH = 148;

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

export function BeatMarkers({ zoom }: { zoom: number }) {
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
