import { useState, useMemo } from 'react';
import { ToolPageShell } from '@/components/tools/ToolPageShell';
import { useShallow } from 'zustand/react/shallow';
import { useVideoStore } from '@/stores/videoStore';
import { runFFmpegCommand } from '@/lib/ffmpeg';
import {
  COLOR_PRESETS,
  DEFAULT_COLOR_ADJUSTMENTS,
  buildColorCssFilter,
  buildColorFFmpegArgs,
  type ColorAdjustments,
} from '@/lib/standaloneToolBuilders';
import { Button } from '@/components/ui/button';
import { Slider } from '@/components/ui/slider';
import { ToggleGroup, ToggleGroupItem } from '@/components/ui/toggle-group';
import { cn } from '@/lib/utils';
import { RotateCcw, Eye } from 'lucide-react';

export default function ColorTool() {
  const { file, fileUrl, outputUrl, isProcessing } = useVideoStore(
    useShallow((s) => ({
      file: s.file,
      fileUrl: s.fileUrl,
      outputUrl: s.outputUrl,
      isProcessing: s.isProcessing,
    })),
  );
  const [adj, setAdj] = useState<ColorAdjustments>(DEFAULT_COLOR_ADJUSTMENTS);
  const [showOriginal, setShowOriginal] = useState(false);

  const cssFilter = useMemo(() => buildColorCssFilter(adj), [adj]);

  const updateField = <K extends keyof ColorAdjustments>(key: K, value: ColorAdjustments[K]) => {
    setAdj((prev) => ({ ...prev, [key]: value, presetId: 'custom' }));
  };

  const applyPreset = (presetId: string) => {
    const p = COLOR_PRESETS.find((x) => x.id === presetId);
    if (!p) return;
    setAdj({ ...p.values, presetId: p.id });
  };

  const handleReset = () => {
    setAdj(DEFAULT_COLOR_ADJUSTMENTS);
  };

  const handleApply = async () => {
    if (!file) return;
    const { args, outputFileName } = buildColorFFmpegArgs(adj);
    await runFFmpegCommand(file, args, outputFileName, {
      label: 'Applying color grade...',
    });
  };

  return (
    <ToolPageShell
      title="Color & Brightness"
      description="Live color grading preview with cinematic presets, temperature, vignette, and sharpness"
      maxWidth="3xl"
      subtitleSize="base"
    >
      {file && fileUrl && !outputUrl && (
        <div className="space-y-6 rounded-lg bg-card border border-border p-6">
          {/* Live synchronized preview */}
          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <span className="text-xs font-medium text-muted-foreground">
                Live Preview {showOriginal ? '(Original)' : '(Graded)'}
              </span>
              <div className="flex gap-2">
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onMouseDown={() => setShowOriginal(true)}
                  onMouseUp={() => setShowOriginal(false)}
                  onMouseLeave={() => setShowOriginal(false)}
                  onClick={() => setShowOriginal((v) => !v)}
                >
                  <Eye className="w-3.5 h-3.5 mr-1" />
                  {showOriginal ? 'Show Graded' : 'Compare Original'}
                </Button>
                <Button type="button" variant="outline" size="sm" onClick={handleReset}>
                  <RotateCcw className="w-3.5 h-3.5 mr-1" /> Reset
                </Button>
              </div>
            </div>

            <div className="relative rounded-lg overflow-hidden border border-border bg-black aspect-video">
              <video
                src={fileUrl}
                controls
                data-testid="color-preview-video"
                className="w-full h-full object-contain transition-[filter] duration-100"
                style={{ filter: showOriginal ? 'none' : cssFilter }}
              />
              {!showOriginal && adj.vignette > 0.01 && (
                <div
                  aria-hidden="true"
                  className="pointer-events-none absolute inset-0"
                  style={{
                    background: `radial-gradient(circle, transparent ${Math.round(70 - adj.vignette * 35)}%, rgba(0,0,0,${(adj.vignette * 0.85).toFixed(2)}) 100%)`,
                  }}
                />
              )}
            </div>
          </div>

          {/* Cinematic presets */}
          <div>
            <label className="text-sm font-medium mb-2 block">Cinematic Presets</label>
            <ToggleGroup
              type="single"
              variant="unstyled"
              size="none"
              value={COLOR_PRESETS.some((p) => p.id === adj.presetId) ? adj.presetId : ''}
              onValueChange={(v) => {
                if (v) applyPreset(v);
              }}
              aria-label="Color filters"
              className="flex-wrap justify-start gap-2"
            >
              {COLOR_PRESETS.map((p) => (
                <ToggleGroupItem
                  key={p.id}
                  value={p.id}
                  className={cn(
                    'px-3.5 py-1.5 rounded-md text-xs font-medium border transition-colors',
                    adj.presetId === p.id
                      ? 'border-primary bg-primary/10 text-primary'
                      : 'border-border text-muted-foreground hover:text-foreground'
                  )}
                >
                  {p.label}
                </ToggleGroupItem>
              ))}
            </ToggleGroup>
          </div>

          {/* Sliders */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-5">
            <div>
              <label className="text-sm font-medium mb-2 block">
                Brightness: {adj.brightness > 0 ? '+' : ''}{adj.brightness.toFixed(2)}
              </label>
              <Slider
                min={-0.5}
                max={0.5}
                step={0.02}
                value={[adj.brightness]}
                onValueChange={([v]) => updateField('brightness', v)}
              />
            </div>

            <div>
              <label className="text-sm font-medium mb-2 block">
                Contrast: {adj.contrast.toFixed(2)}×
              </label>
              <Slider
                min={0.5}
                max={2}
                step={0.05}
                value={[adj.contrast]}
                onValueChange={([v]) => updateField('contrast', v)}
              />
            </div>

            <div>
              <label className="text-sm font-medium mb-2 block">
                Saturation: {adj.saturation.toFixed(2)}×
              </label>
              <Slider
                min={0}
                max={3}
                step={0.05}
                value={[adj.saturation]}
                onValueChange={([v]) => updateField('saturation', v)}
              />
            </div>

            <div>
              <label className="text-sm font-medium mb-2 block">
                Hue Shift: {Math.round(adj.hue)}°
              </label>
              <Slider
                min={-180}
                max={180}
                step={2}
                value={[adj.hue]}
                onValueChange={([v]) => updateField('hue', v)}
              />
            </div>

            <div>
              <label className="text-sm font-medium mb-2 block">
                Temperature / Warmth: {adj.warmth > 0 ? '+' : ''}{Math.round(adj.warmth * 100)}%
              </label>
              <Slider
                min={-1}
                max={1}
                step={0.05}
                value={[adj.warmth]}
                onValueChange={([v]) => updateField('warmth', v)}
              />
            </div>

            <div>
              <label className="text-sm font-medium mb-2 block">
                Vignette: {Math.round(adj.vignette * 100)}%
              </label>
              <Slider
                min={0}
                max={1}
                step={0.05}
                value={[adj.vignette]}
                onValueChange={([v]) => updateField('vignette', v)}
              />
            </div>

            <div className="sm:col-span-2">
              <label className="text-sm font-medium mb-2 block">
                Sharpen (Unsharp): {adj.sharpen.toFixed(2)}
              </label>
              <Slider
                min={0}
                max={2}
                step={0.1}
                value={[adj.sharpen]}
                onValueChange={([v]) => updateField('sharpen', v)}
              />
            </div>
          </div>

          <Button
            onClick={handleApply}
            disabled={isProcessing}
            className="w-full bg-primary hover:bg-primary/90 text-primary-foreground"
          >
            Apply Adjustments
          </Button>
        </div>
      )}
    </ToolPageShell>
  );
}
