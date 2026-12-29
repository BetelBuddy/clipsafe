import { useState, useEffect, useMemo } from 'react';
import { ToolPageShell } from '@/components/tools/ToolPageShell';
import { useShallow } from 'zustand/react/shallow';
import { useVideoStore } from '@/stores/videoStore';
import { runFFmpegCommand, formatTime, formatBytes } from '@/lib/ffmpeg';
import {
  GIF_DITHER_MODES,
  GIF_LOOP_PRESETS,
  buildGifArgs,
  clampTrimRange,
  estimateGifSizeBytes,
  type GifDitherMode,
} from '@/lib/standaloneToolBuilders';
import { Button } from '@/components/ui/button';
import { Slider } from '@/components/ui/slider';
import { ToggleGroup, ToggleGroupItem } from '@/components/ui/toggle-group';
import { cn } from '@/lib/utils';
import { AlertCircle } from 'lucide-react';

const resolutions = [
  { label: '720px', value: 720 },
  { label: '480px', value: 480 },
  { label: '360px', value: 360 },
  { label: '320px', value: 320 },
  { label: '240px', value: 240 },
  { label: '160px', value: 160 },
];

const GIF_QUICK_PRESETS: ReadonlyArray<{
  id: 'discord-sticker' | 'high-quality' | 'tiny-share';
  label: string;
  description: string;
  fps: number;
  maxWidth: number;
  dither: GifDitherMode;
}> = [
  {
    id: 'discord-sticker',
    label: 'Discord Sticker',
    description: '15 fps · 480px · balanced palette',
    fps: 15,
    maxWidth: 480,
    dither: 'sierra2_4a',
  },
  {
    id: 'high-quality',
    label: 'High Quality',
    description: '24 fps · 720px · smooth motion',
    fps: 24,
    maxWidth: 720,
    dither: 'floyd_steinberg',
  },
  {
    id: 'tiny-share',
    label: 'Tiny Share',
    description: '10 fps · 320px · ultra-compact',
    fps: 10,
    maxWidth: 320,
    dither: 'bayer',
  },
];

export interface GifMakerToolProps {
  embedded?: boolean;
}

export default function GifMakerTool({ embedded = false }: GifMakerToolProps = {}) {
  const { file, fileDuration, outputUrl, isProcessing } = useVideoStore(
    useShallow((s) => ({
      file: s.file,
      fileDuration: s.fileDuration,
      outputUrl: s.outputUrl,
      isProcessing: s.isProcessing,
    })),
  );
  const [fps, setFps] = useState(12);
  const [maxWidth, setMaxWidth] = useState(480);
  const [startTime, setStartTime] = useState(0);
  const [endTime, setEndTime] = useState(5);
  const [dither, setDither] = useState<GifDitherMode>('sierra2_4a');
  const [loopCount, setLoopCount] = useState(0);

  useEffect(() => {
    if (fileDuration > 0) {
      setStartTime(0);
      setEndTime(Number(Math.min(5, fileDuration).toFixed(2)));
    }
  }, [fileDuration]);

  const { start, end, error: rangeError } = useMemo(
    () => clampTrimRange(startTime, endTime, fileDuration > 0 ? fileDuration : undefined),
    [startTime, endTime, fileDuration]
  );

  const clipDuration = Math.max(0, end - start);
  const estimatedFrames = Math.round(clipDuration * fps);
  const estimatedBytes = useMemo(
    () => estimateGifSizeBytes({ durationSec: clipDuration, fps, width: maxWidth, dither }),
    [clipDuration, fps, maxWidth, dither]
  );

  const handleConvert = async () => {
    if (!file) return;
    const { args, outputFileName, error } = buildGifArgs({
      startTime,
      endTime,
      duration: fileDuration > 0 ? fileDuration : undefined,
      fps,
      width: maxWidth,
      dither,
      loopCount,
    });
    if (error) return;
    await runFFmpegCommand(file, args, outputFileName, {
      label: 'Generating 2-pass palette GIF...',
    });
  };

  return (
    <ToolPageShell
      title="GIF Maker"
      description="Convert any video clip to a crisp 2-pass palette animated GIF"
      maxWidth="3xl"
      subtitleSize="base"
      hideHeader={embedded}
    >
      {file && !outputUrl && (
        <div className="space-y-6 rounded-lg bg-card border border-border p-6">
          <div>
            <span className="text-sm font-medium mb-2 block">Quick Quality Presets</span>
            <div
              role="group"
              aria-label="GIF quality presets"
              className="flex flex-wrap gap-2"
            >
              {GIF_QUICK_PRESETS.map((preset) => {
                const isActive = fps === preset.fps && maxWidth === preset.maxWidth;
                return (
                  <button
                    key={preset.id}
                    type="button"
                    aria-pressed={isActive}
                    data-testid={`gif-preset-${preset.id}`}
                    title={preset.description}
                    onClick={() => {
                      setFps(preset.fps);
                      setMaxWidth(preset.maxWidth);
                      setDither(preset.dither);
                    }}
                    className={cn(
                      'min-h-[24px] min-w-[24px] px-3 py-1.5 rounded-md text-xs font-medium border transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
                      isActive
                        ? 'border-primary bg-primary/10 text-primary'
                        : 'border-border text-muted-foreground hover:text-foreground',
                    )}
                  >
                    {preset.label}
                  </button>
                );
              })}
            </div>
          </div>

          <div>
            <label className="text-sm font-medium mb-2 block">Time Range (seconds)</label>
            <div className="flex flex-wrap gap-3 items-center font-mono-tech text-sm">
              <input
                type="number"
                aria-label="GIF start time"
                min={0}
                max={fileDuration || undefined}
                step={0.1}
                value={startTime}
                onChange={(e) => setStartTime(Math.max(0, Number(e.target.value) || 0))}
                className="w-24 bg-muted border border-border rounded px-2 py-1"
              />
              <span className="text-muted-foreground">to</span>
              <input
                type="number"
                aria-label="GIF end time"
                min={0}
                max={fileDuration || undefined}
                step={0.1}
                value={endTime}
                onChange={(e) => setEndTime(Math.max(0, Number(e.target.value) || 0))}
                className="w-24 bg-muted border border-border rounded px-2 py-1"
              />
              <span className="text-muted-foreground">
                ({formatTime(clipDuration)} · ~{estimatedFrames} frames)
              </span>
            </div>
            {rangeError && (
              <div className="mt-2 rounded-md border border-destructive/50 bg-destructive/10 p-2.5 text-xs text-destructive flex items-center gap-2">
                <AlertCircle className="w-4 h-4 shrink-0" />
                <span>{rangeError}</span>
              </div>
            )}
          </div>

          <div>
            <div className="flex items-center justify-between mb-2">
              <label className="text-sm font-medium">Frame Rate: {fps} FPS</label>
              <div className="flex gap-1.5">
                {[10, 15, 24].map((presetFps) => (
                  <button
                    key={presetFps}
                    type="button"
                    onClick={() => setFps(presetFps)}
                    className={cn(
                      'px-2 py-0.5 rounded text-xs border transition-colors',
                      fps === presetFps
                        ? 'border-primary bg-primary/10 text-primary'
                        : 'border-border text-muted-foreground hover:text-foreground'
                    )}
                  >
                    {presetFps}
                  </button>
                ))}
              </div>
            </div>
            <Slider min={5} max={30} step={1} value={[fps]} onValueChange={(v) => setFps(v[0])} />
          </div>

          <div>
            <label className="text-sm font-medium mb-2 block">Max Width</label>
            <ToggleGroup
              type="single"
              variant="unstyled"
              size="none"
              value={String(maxWidth)}
              onValueChange={(v) => {
                if (v) setMaxWidth(Number(v));
              }}
              aria-label="Max width"
              className="flex-wrap justify-start gap-2"
            >
              {resolutions.map((r) => (
                <ToggleGroupItem
                  key={r.value}
                  value={String(r.value)}
                  className={cn(
                    'px-3.5 py-2 rounded-md text-sm border transition-colors',
                    maxWidth === r.value
                      ? 'border-primary bg-primary/10 text-primary'
                      : 'border-border text-muted-foreground hover:text-foreground'
                  )}
                >
                  {r.label}
                </ToggleGroupItem>
              ))}
            </ToggleGroup>
          </div>

          <div>
            <label className="text-sm font-medium mb-2 block">Palette Dithering Mode</label>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              {GIF_DITHER_MODES.map((m) => (
                <button
                  key={m.id}
                  type="button"
                  onClick={() => setDither(m.id)}
                  className={cn(
                    'text-left px-3 py-2 rounded-md border transition-colors',
                    dither === m.id
                      ? 'border-primary bg-primary/10 text-foreground'
                      : 'border-border text-muted-foreground hover:text-foreground'
                  )}
                >
                  <p className="text-xs font-semibold">{m.label}</p>
                  <p className="text-[11px] opacity-80">{m.desc}</p>
                </button>
              ))}
            </div>
          </div>

          <div>
            <label className="text-sm font-medium mb-2 block">Loop Count</label>
            <div className="flex flex-wrap gap-2">
              {GIF_LOOP_PRESETS.map((lp) => (
                <button
                  key={lp.value}
                  type="button"
                  onClick={() => setLoopCount(lp.value)}
                  className={cn(
                    'px-3 py-1.5 rounded-md text-xs border transition-colors',
                    loopCount === lp.value
                      ? 'border-primary bg-primary/10 text-primary font-medium'
                      : 'border-border text-muted-foreground hover:text-foreground'
                  )}
                >
                  {lp.label}
                </button>
              ))}
            </div>
          </div>

          <div
            role="status"
            aria-live="polite"
            data-testid="gif-estimated-size"
            className="rounded-lg bg-surface-elevated border border-border p-3 flex flex-wrap items-center justify-between gap-2 text-xs"
          >
            <span className="text-muted-foreground">Estimated GIF size (2-pass palette):</span>
            <span className="font-mono font-semibold text-foreground">
              ~{formatBytes(estimatedBytes)} ({estimatedFrames} frames @ {maxWidth}px)
            </span>
          </div>

          <Button
            onClick={handleConvert}
            disabled={isProcessing || Boolean(rangeError)}
            className="w-full bg-primary hover:bg-primary/90 text-primary-foreground"
          >
            Create GIF
          </Button>
        </div>
      )}
    </ToolPageShell>
  );
}
