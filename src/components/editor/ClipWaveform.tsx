import { memo, useMemo } from 'react';
import { useShallow } from 'zustand/react/shallow';
import { useEditorStore } from '@/stores/editorStore';
import { sliceWaveformForClip } from '@/lib/waveform';
import { cn } from '@/lib/utils';

export interface ClipWaveformProps {
  sourceFileId: string;
  trimStart: number;
  clipDuration: number;
  /** Optional fallback duration when media duration is unknown */
  sourceDuration?: number;
  /** Render dimmed when track or clip audio is muted */
  muted?: boolean;
  /** Target number of rendered waveform bars */
  targetBars?: number;
  /** Optional pre-supplied peaks (bypasses store lookup when provided) */
  peaks?: number[];
  /** Optional pre-supplied full media duration (paired with `peaks`) */
  mediaDuration?: number;
}

/**
 * Lightweight, render-isolated audio waveform bar strip rendered behind clip labels.
 * Subscribes only to the source media item's `waveform` and `duration` so playhead
 * ticks and unrelated clip drags never trigger re-renders.
 */
export const ClipWaveform = memo(function ClipWaveform({
  sourceFileId,
  trimStart,
  clipDuration,
  sourceDuration,
  muted = false,
  targetBars,
  peaks: peaksProp,
  mediaDuration: mediaDurationProp,
}: ClipWaveformProps) {
  const { storeWaveform, storeDuration } = useEditorStore(
    useShallow((s) => {
      if (peaksProp !== undefined) {
        return { storeWaveform: undefined, storeDuration: 0 };
      }
      const media = sourceFileId ? s.mediaFiles.find((m) => m.id === sourceFileId) : undefined;
      return {
        storeWaveform: media?.waveform,
        storeDuration: media?.duration ?? 0,
      };
    }),
  );

  const peaks = peaksProp ?? storeWaveform;
  const resolvedMediaDuration =
    mediaDurationProp ??
    (storeDuration > 0 ? storeDuration : (sourceDuration && sourceDuration > 0 ? sourceDuration : clipDuration));

  const bars = useMemo(() => {
    if (!peaks || peaks.length === 0) return [];
    return sliceWaveformForClip(peaks, resolvedMediaDuration, trimStart, clipDuration, targetBars);
  }, [peaks, resolvedMediaDuration, trimStart, clipDuration, targetBars]);

  if (bars.length === 0) return null;

  return (
    <div
      data-testid="clip-waveform"
      data-muted={muted ? 'true' : 'false'}
      aria-hidden="true"
      className={cn(
        'absolute inset-x-1 bottom-1 h-4 flex items-end gap-px pointer-events-none transition-opacity',
        muted ? 'opacity-25' : 'opacity-65',
      )}
    >
      {bars.map((peak, i) => (
        <div
          key={i}
          className="flex-1 bg-white/80 rounded-t-sm"
          style={{ height: `${Math.max(15, Math.round(peak * 100))}%` }}
        />
      ))}
    </div>
  );
});
