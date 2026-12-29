import { useState } from 'react';
import { ToolPageShell } from '@/components/tools/ToolPageShell';
import { useShallow } from 'zustand/react/shallow';
import { useVideoStore } from '@/stores/videoStore';
import { runFFmpegCommand } from '@/lib/ffmpeg';
import {
  FPS_PRESETS,
  buildFrameRateArgs,
  type FrameRateMode,
} from '@/lib/standaloneToolBuilders';
import { Button } from '@/components/ui/button';
import { ToggleGroup, ToggleGroupItem } from '@/components/ui/toggle-group';
import { cn } from '@/lib/utils';

export default function FrameRateTool() {
  const { file, outputUrl, isProcessing } = useVideoStore(
    useShallow((s) => ({
      file: s.file,
      outputUrl: s.outputUrl,
      isProcessing: s.isProcessing,
    })),
  );
  const [targetFps, setTargetFps] = useState(30);
  const [mode, setMode] = useState<FrameRateMode>('standard');

  const safeFps = Math.max(1, Math.min(120, Math.round(targetFps || 30)));

  const handleChange = async () => {
    if (!file) return;
    const { args, outputFileName } = buildFrameRateArgs({ fps: safeFps, mode });
    await runFFmpegCommand(file, args, outputFileName, {
      label: `Converting to ${safeFps} FPS...`,
    });
  };

  return (
    <ToolPageShell
      title="Frame Rate Changer"
      description="Change your video's FPS — cinema 24fps, smooth 60fps, or compact low-FPS"
      maxWidth="3xl"
      subtitleSize="base"
    >
      {file && !outputUrl && (
        <div className="space-y-5 rounded-lg bg-card border border-border p-6">
          <div>
            <label className="text-sm font-medium mb-3 block">Target Frame Rate: {safeFps} FPS</label>
            <ToggleGroup
              type="single"
              variant="unstyled"
              size="none"
              value={FPS_PRESETS.some((p) => p.fps === safeFps) ? String(safeFps) : ''}
              onValueChange={(v) => {
                if (v) setTargetFps(Number(v));
              }}
              aria-label="Target frame rate"
              className="grid grid-cols-2 sm:grid-cols-3 gap-2 mb-3 items-stretch justify-start"
            >
              {FPS_PRESETS.map((p) => (
                <ToggleGroupItem
                  key={p.fps}
                  value={String(p.fps)}
                  className={cn(
                    'flex flex-col items-start justify-start text-left px-3 py-2 rounded-md border transition-colors',
                    safeFps === p.fps
                      ? 'border-primary bg-primary/10 text-foreground'
                      : 'border-border text-muted-foreground hover:text-foreground'
                  )}
                >
                  <p className="text-sm font-semibold">{p.label}</p>
                  <p className="text-[11px] opacity-75">{p.desc}</p>
                </ToggleGroupItem>
              ))}
            </ToggleGroup>

            <div className="flex items-center gap-2 text-xs">
              <label htmlFor="custom-fps-input" className="text-muted-foreground">Custom FPS (1–120):</label>
              <input
                id="custom-fps-input"
                type="number"
                min={1}
                max={120}
                value={targetFps}
                onChange={(e) => setTargetFps(Math.max(1, Math.min(120, Number(e.target.value) || 1)))}
                className="w-20 bg-muted border border-border rounded px-2 py-1 text-sm font-mono-tech"
              />
            </div>
          </div>

          <div className="space-y-2">
            <label className="text-sm font-medium block">Conversion Method</label>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => setMode('standard')}
                className={cn(
                  'text-left rounded-md border p-3 transition-colors',
                  mode === 'standard'
                    ? 'border-primary bg-primary/10 text-foreground'
                    : 'border-border text-muted-foreground hover:text-foreground'
                )}
              >
                <p className="text-xs font-semibold">Standard (Drop / Duplicate)</p>
                <p className="text-[11px] opacity-80">Fast, sharp frames with zero ghosting</p>
              </button>
              <button
                type="button"
                onClick={() => setMode('blend')}
                className={cn(
                  'text-left rounded-md border p-3 transition-colors',
                  mode === 'blend'
                    ? 'border-primary bg-primary/10 text-foreground'
                    : 'border-border text-muted-foreground hover:text-foreground'
                )}
              >
                <p className="text-xs font-semibold">Frame Blending (Smooth)</p>
                <p className="text-[11px] opacity-80">Blends adjacent frames for motion smoothness</p>
              </button>
            </div>
          </div>

          <p className="text-xs text-muted-foreground">
            Lowering FPS reduces file size. Audio is preserved losslessly and silent clips are handled automatically.
          </p>

          <Button onClick={handleChange} disabled={isProcessing} className="w-full bg-primary hover:bg-primary/90 text-primary-foreground">
            Change Frame Rate to {safeFps} FPS
          </Button>
        </div>
      )}
    </ToolPageShell>
  );
}
