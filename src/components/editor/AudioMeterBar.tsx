import { useEffect, useMemo, useState } from 'react';
import { HStack } from '@astryxdesign/core/HStack';
import { Badge } from '@/components/ui/badge';
import {
  BROADCAST_EBU_R128_LUFS,
  PODCAST_LUFS,
  YOUTUBE_LUFS,
  computeStereoMeterMetrics,
  dbfsToMeterPercent,
  formatMeterDb,
  type StereoMeterMetrics,
} from '@/lib/audioMetering';
import { cn } from '@/lib/utils';

export interface AudioMeterBarProps {
  /** Optional pre-computed stereo meter metrics. */
  metrics?: StereoMeterMetrics | null;
  /** Optional raw left PCM samples (used if `metrics` is not passed). */
  leftSamples?: Float32Array | null;
  /** Optional raw right PCM samples (used if `metrics` is not passed). */
  rightSamples?: Float32Array | null;
  /** Layout orientation. */
  orientation?: 'horizontal' | 'vertical';
  /** Target loudness standard for readout context. */
  targetStandard?: 'youtube' | 'podcast' | 'broadcast';
  className?: string;
}

const TARGET_LUFS_MAP = new Map<'youtube' | 'podcast' | 'broadcast', { label: string; lufs: number }>([
  ['youtube', { label: 'YouTube', lufs: YOUTUBE_LUFS }],
  ['podcast', { label: 'Podcast', lufs: PODCAST_LUFS }],
  ['broadcast', { label: 'EBU R128', lufs: BROADCAST_EBU_R128_LUFS }],
]);

const SILENT_METRICS: StereoMeterMetrics = {
  leftPeakDb: -Infinity,
  rightPeakDb: -Infinity,
  leftRmsDb: -Infinity,
  rightRmsDb: -Infinity,
  momentaryLufs: -Infinity,
  phaseCorrelation: 0,
  isClipping: false,
};

function getMeterFillClass(db: number): string {
  if (!Number.isFinite(db)) return 'bg-muted';
  if (db >= -0.1) return 'bg-red-500';
  if (db >= -6) return 'bg-amber-400';
  return 'bg-emerald-500';
}

export function AudioMeterBar({
  metrics,
  leftSamples,
  rightSamples,
  orientation = 'horizontal',
  targetStandard = 'youtube',
  className,
}: AudioMeterBarProps) {
  const resolvedMetrics = useMemo<StereoMeterMetrics>(() => {
    if (metrics) return metrics;
    if (leftSamples && rightSamples) {
      return computeStereoMeterMetrics(leftSamples, rightSamples);
    }
    return SILENT_METRICS;
  }, [leftSamples, metrics, rightSamples]);

  const [peakHold, setPeakHold] = useState<{ left: number; right: number }>({
    left: resolvedMetrics.leftPeakDb,
    right: resolvedMetrics.rightPeakDb,
  });

  useEffect(() => {
    setPeakHold((prev) => ({
      left: Math.max(prev.left, resolvedMetrics.leftPeakDb),
      right: Math.max(prev.right, resolvedMetrics.rightPeakDb),
    }));
  }, [resolvedMetrics.leftPeakDb, resolvedMetrics.rightPeakDb]);

  const leftPct = dbfsToMeterPercent(resolvedMetrics.leftPeakDb);
  const rightPct = dbfsToMeterPercent(resolvedMetrics.rightPeakDb);
  const leftHoldPct = dbfsToMeterPercent(peakHold.left);
  const rightHoldPct = dbfsToMeterPercent(peakHold.right);
  const target = TARGET_LUFS_MAP.get(targetStandard) ?? { label: 'YouTube', lufs: YOUTUBE_LUFS };

  const isVertical = orientation === 'vertical';

  return (
    <div
      data-testid="audio-meter-bar"
      aria-label="Stereo dBFS and LUFS audio meter"
      className={cn(
        'flex items-center gap-2 rounded border border-border bg-card px-2 py-1 text-3xs font-mono',
        isVertical ? 'flex-col w-14' : 'flex-row',
        className,
      )}
    >
      <div
        className={cn(
          'flex gap-1',
          isVertical ? 'flex-row h-24 items-end' : 'flex-col w-32',
        )}
      >
        {[
          { label: 'L', db: resolvedMetrics.leftPeakDb, pct: leftPct, holdPct: leftHoldPct },
          { label: 'R', db: resolvedMetrics.rightPeakDb, pct: rightPct, holdPct: rightHoldPct },
        ].map((ch) => (
          <div
            key={ch.label}
            className={cn(
              'flex items-center gap-1',
              isVertical ? 'flex-col-reverse h-full' : 'flex-row w-full',
            )}
          >
            <span className="text-muted-foreground w-2.5 text-center">{ch.label}</span>
            <div
              role="meter"
              aria-label={`${ch.label} channel level`}
              aria-valuemin={-60}
              aria-valuemax={0}
              aria-valuenow={Number.isFinite(ch.db) ? Number(Math.max(-60, Math.min(0, ch.db)).toFixed(1)) : -60}
              className={cn(
                'relative overflow-hidden rounded bg-muted/40',
                isVertical ? 'w-2 h-full' : 'h-2 flex-1',
              )}
            >
              <div
                className={cn('absolute transition-all', getMeterFillClass(ch.db), isVertical ? 'bottom-0 inset-x-0' : 'left-0 inset-y-0')}
                style={isVertical ? { height: `${ch.pct}%` } : { width: `${ch.pct}%` }}
              />
              {ch.holdPct > 0 && (
                <div
                  data-testid={`audio-meter-peak-hold-${ch.label}`}
                  className={cn(
                    'absolute bg-foreground',
                    isVertical ? 'inset-x-0 h-0.5' : 'inset-y-0 w-0.5',
                  )}
                  style={isVertical ? { bottom: `${Math.min(98, ch.holdPct)}%` } : { left: `${Math.min(98, ch.holdPct)}%` }}
                />
              )}
            </div>
          </div>
        ))}
      </div>

      <HStack
        role="status"
        aria-live="polite"
        data-testid="audio-meter-readout"
        align="center"
        gap={1.5}
        className="text-muted-foreground whitespace-nowrap"
      >
        <span>{formatMeterDb(resolvedMetrics.momentaryLufs, 'LUFS')}</span>
        <span className="opacity-70">
          ({target.label} {target.lufs})
        </span>
        {resolvedMetrics.isClipping && (
          <Badge
            variant="destructive"
            data-testid="audio-meter-clip-badge"
            className="rounded border border-red-500/60 bg-red-500/15 px-1 py-0 text-3xs text-red-400 font-semibold"
          >
            CLIP 0 dBFS
          </Badge>
        )}
      </HStack>
    </div>
  );
}
