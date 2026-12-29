import { useState, useEffect, useId } from 'react';
import { useShallow } from 'zustand/react/shallow';
import { useVideoStore } from '@/stores/videoStore';
import { ToolPageShell } from '@/components/tools/ToolPageShell';
import { runFFmpegCommand } from '@/lib/ffmpeg';
import { ensureEven } from '@/lib/ffmpegHelpers';
import {
  RESIZE_PRESETS,
  buildResizeArgs,
  buildCropArgs,
  type ResizeFitMode,
} from '@/lib/standaloneToolBuilders';
import { Button } from '@/components/ui/button';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { Toggle } from '@/components/ui/toggle';
import { ToggleGroup, ToggleGroupItem } from '@/components/ui/toggle-group';
import { Lock, Unlock, AlertCircle } from 'lucide-react';

const cropRatios = [
  { label: 'Free', value: null },
  { label: '1:1', value: 1 },
  { label: '16:9', value: 16 / 9 },
  { label: '9:16', value: 9 / 16 },
  { label: '4:5', value: 4 / 5 },
  { label: '4:3', value: 4 / 3 },
];

const padColors = [
  { label: 'Black', value: 'black' },
  { label: 'White', value: 'white' },
  { label: 'Dark Gray', value: '#18181b' },
  { label: 'Navy', value: '#0f172a' },
];

const QUICK_SOCIAL_PRESETS: readonly {
  id: string;
  label: string;
  w: number;
  h: number;
}[] = [
  { id: 'youtube', label: 'YouTube 1080p (1920×1080)', w: 1920, h: 1080 },
  { id: '720p', label: 'HD 720p (1280×720)', w: 1280, h: 720 },
  { id: 'reels', label: 'TikTok / Reels (1080×1920)', w: 1080, h: 1920 },
  { id: 'square', label: 'Instagram Square (1080×1080)', w: 1080, h: 1080 },
  { id: 'portrait-4-5', label: 'Instagram 4:5 (1080×1350)', w: 1080, h: 1350 },
];

export default function ResizeTool() {
  const { file, fileUrl, fileWidth, fileHeight, isProcessing } = useVideoStore(
    useShallow((s) => ({
      file: s.file,
      fileUrl: s.fileUrl,
      fileWidth: s.fileWidth,
      fileHeight: s.fileHeight,
      isProcessing: s.isProcessing,
    })),
  );
  const baseId = useId();
  const resizeErrorId = `${baseId}-resize-error`;
  const cropErrorId = `${baseId}-crop-error`;
  const [width, setWidth] = useState(1280);
  const [height, setHeight] = useState(720);
  const [selectedPreset, setSelectedPreset] = useState<string>('720p');
  const [lockAspect, setLockAspect] = useState(true);
  const [fitMode, setFitMode] = useState<ResizeFitMode>('pad');
  const [padColor, setPadColor] = useState('black');
  const [cropW, setCropW] = useState(0);
  const [cropH, setCropH] = useState(0);
  const [cropX, setCropX] = useState(0);
  const [cropY, setCropY] = useState(0);
  const [cropError, setCropError] = useState<string | null>(null);

  const widthInvalid = width < 64 || width > 7680;
  const heightInvalid = height < 64 || height > 4320;
  const resizeError = widthInvalid
    ? 'Width must be between 64 and 7680 pixels.'
    : heightInvalid
      ? 'Height must be between 64 and 4320 pixels.'
      : null;

  useEffect(() => {
    if (fileWidth > 0 && fileHeight > 0) {
      setWidth(ensureEven(fileWidth, 64));
      setHeight(ensureEven(fileHeight, 64));
      setCropW(ensureEven(fileWidth, 16));
      setCropH(ensureEven(fileHeight, 16));
      setCropX(0);
      setCropY(0);
    }
  }, [fileWidth, fileHeight]);

  const safeW = ensureEven(width, 64);
  const safeH = ensureEven(height, 64);

  const applyPreset = (id: string, w: number, h: number) => {
    setSelectedPreset(id);
    setWidth(ensureEven(w, 64));
    setHeight(ensureEven(h, 64));
  };

  const activePresetValue =
    RESIZE_PRESETS.find((p) => p.id === selectedPreset && p.w === safeW && p.h === safeH)?.id ??
    RESIZE_PRESETS.find((p) => p.w === safeW && p.h === safeH)?.id ??
    '';

  const handleResize = async () => {
    if (!file) return;
    const { args, outputFileName } = buildResizeArgs({
      width,
      height,
      fitMode,
      padColor,
    });
    useVideoStore.getState().setProcessing(true, 'Resizing video...');
    await runFFmpegCommand(file, args, outputFileName, {
      label: `Resizing to ${safeW}×${safeH}...`,
    });
  };

  const handleCrop = async () => {
    if (!file) return;
    const { args, outputFileName, error } = buildCropArgs({
      cropW,
      cropH,
      cropX,
      cropY,
      sourceWidth: fileWidth || undefined,
      sourceHeight: fileHeight || undefined,
    });
    if (error) {
      setCropError(error);
      return;
    }
    setCropError(null);
    useVideoStore.getState().setProcessing(true, 'Cropping video...');
    await runFFmpegCommand(file, args, outputFileName, {
      label: 'Cropping video...',
    });
  };

  return (
    <ToolPageShell
      title="Resize & Crop"
      description="Change resolution with social presets, fit modes, or crop to any dimension"
    >
      {file && fileUrl && (
        <Tabs defaultValue="resize" className="space-y-4">
          <TabsList className="bg-surface-elevated border border-border">
            <TabsTrigger value="resize">Resize</TabsTrigger>
            <TabsTrigger value="crop">Crop</TabsTrigger>
          </TabsList>

          <TabsContent value="resize" className="space-y-4">
            <div className="rounded-lg bg-card border border-border p-4 flex flex-wrap items-center justify-between gap-2">
              <div>
                <p className="text-xs text-muted-foreground">Current Resolution</p>
                <p className="font-mono font-medium">
                  {fileWidth > 0 && fileHeight > 0 ? `${fileWidth} × ${fileHeight}` : 'Auto'}
                </p>
              </div>
              <div className="text-right">
                <p className="text-xs text-muted-foreground">Output (H.264 Even-Safe)</p>
                <p className="font-mono font-medium text-primary">
                  {safeW} × {safeH}
                </p>
              </div>
            </div>

            <div className="space-y-1.5">
              <p className="text-xs font-medium text-muted-foreground">Quick Social &amp; Standard Presets</p>
              <div
                role="group"
                aria-label="Quick social and standard resolution presets"
                className="flex flex-wrap gap-1.5"
              >
                {QUICK_SOCIAL_PRESETS.map((preset) => {
                  const active = safeW === preset.w && safeH === preset.h;
                  return (
                    <button
                      key={preset.id}
                      type="button"
                      aria-pressed={active}
                      onClick={() => applyPreset(preset.id, preset.w, preset.h)}
                      className={`min-h-7 min-w-7 px-2.5 py-1 rounded-md text-xs border transition-colors ${
                        active
                          ? 'border-primary bg-primary/10 text-foreground font-medium'
                          : 'border-border bg-card text-muted-foreground hover:border-muted-foreground hover:text-foreground'
                      }`}
                    >
                      {preset.label}
                    </button>
                  );
                })}
              </div>
            </div>

            <ToggleGroup
              type="single"
              variant="unstyled"
              size="none"
              value={activePresetValue}
              onValueChange={(v) => {
                if (!v) return;
                const preset = RESIZE_PRESETS.find((p) => p.id === v);
                if (preset) applyPreset(preset.id, preset.w, preset.h);
              }}
              aria-label="Resolution presets"
              className="flex flex-wrap justify-start gap-2"
            >
              {RESIZE_PRESETS.map((p) => (
                <ToggleGroupItem
                  key={p.id}
                  value={p.id}
                  className={`px-3 py-2 rounded-md text-xs sm:text-sm border transition-all ${
                    activePresetValue === p.id
                      ? 'border-primary bg-primary/5 text-foreground font-medium'
                      : 'border-border bg-card text-muted-foreground hover:border-muted-foreground'
                  }`}
                >
                  {p.label} <span className="text-[11px] opacity-70 font-mono">({p.aspect})</span>
                </ToggleGroupItem>
              ))}
            </ToggleGroup>

            <div className="flex items-center gap-3">
              <div className="flex-1">
                <label htmlFor="resize-width" className="text-xs text-muted-foreground">Width (px)</label>
                <input
                  id="resize-width"
                  type="number"
                  min={64}
                  max={7680}
                  step={2}
                  value={width}
                  aria-invalid={widthInvalid ? 'true' : undefined}
                  aria-describedby={resizeError ? resizeErrorId : undefined}
                  onChange={(e) => {
                    const w = parseInt(e.target.value, 10) || 0;
                    setWidth(w);
                    if (lockAspect && fileWidth > 0 && w > 0) {
                      setHeight(ensureEven(Math.round((w * fileHeight) / fileWidth), 64));
                    }
                  }}
                  className="w-full bg-surface-elevated border border-border rounded-md px-3 py-2 font-mono text-sm"
                />
              </div>
              <Toggle
                variant="unstyled"
                size="none"
                pressed={lockAspect}
                onPressedChange={setLockAspect}
                aria-label={lockAspect ? 'Unlock aspect ratio' : 'Lock aspect ratio'}
                className="mt-5 p-2 rounded-md hover:bg-surface-hover text-muted-foreground border border-border"
              >
                {lockAspect ? <Lock className="w-4 h-4 text-primary" aria-hidden="true" /> : <Unlock className="w-4 h-4" aria-hidden="true" />}
              </Toggle>
              <div className="flex-1">
                <label htmlFor="resize-height" className="text-xs text-muted-foreground">Height (px)</label>
                <input
                  id="resize-height"
                  type="number"
                  min={64}
                  max={4320}
                  step={2}
                  value={height}
                  aria-invalid={heightInvalid ? 'true' : undefined}
                  aria-describedby={resizeError ? resizeErrorId : undefined}
                  onChange={(e) => {
                    const h = parseInt(e.target.value, 10) || 0;
                    setHeight(h);
                    if (lockAspect && fileHeight > 0 && h > 0) {
                      setWidth(ensureEven(Math.round((h * fileWidth) / fileHeight), 64));
                    }
                  }}
                  className="w-full bg-surface-elevated border border-border rounded-md px-3 py-2 font-mono text-sm"
                />
              </div>
            </div>

            {resizeError && (
              <div
                id={resizeErrorId}
                role="alert"
                className="rounded-md border border-destructive/50 bg-destructive/10 p-3 text-xs text-destructive flex items-center gap-2"
              >
                <AlertCircle className="w-4 h-4 shrink-0" aria-hidden="true" />
                <span>{resizeError}</span>
              </div>
            )}

            {/* Fit mode selector */}
            <div className="rounded-lg bg-card border border-border p-4 space-y-3">
              <p className="text-xs font-medium text-muted-foreground">Aspect Fit Mode</p>
              <div className="grid grid-cols-3 gap-2">
                {(
                  [
                    { id: 'pad', label: 'Fit (Pad)', desc: 'Keep entire frame, add bars' },
                    { id: 'crop', label: 'Fill (Crop)', desc: 'Zoom & center-crop to fill' },
                    { id: 'stretch', label: 'Stretch', desc: 'Scale directly to W×H' },
                  ] as { id: ResizeFitMode; label: string; desc: string }[]
                ).map((m) => (
                  <button
                    key={m.id}
                    type="button"
                    onClick={() => setFitMode(m.id)}
                    className={`text-left rounded-md border p-2.5 transition-all ${
                      fitMode === m.id
                        ? 'border-primary bg-primary/5 ring-1 ring-primary/20'
                        : 'border-border bg-surface-elevated hover:border-muted-foreground'
                    }`}
                  >
                    <p className="text-xs font-semibold">{m.label}</p>
                    <p className="text-[11px] text-muted-foreground mt-0.5">{m.desc}</p>
                  </button>
                ))}
              </div>

              {fitMode === 'pad' && (
                <div className="flex flex-wrap items-center gap-2 pt-2 border-t border-border/60">
                  <span className="text-xs text-muted-foreground">Padding Background:</span>
                  {padColors.map((c) => (
                    <button
                      key={c.value}
                      type="button"
                      onClick={() => setPadColor(c.value)}
                      className={`px-2.5 py-1 rounded text-xs border ${
                        padColor === c.value
                          ? 'border-primary bg-primary/10 text-primary'
                          : 'border-border text-muted-foreground'
                      }`}
                    >
                      {c.label}
                    </button>
                  ))}
                  <input
                    type="color"
                    aria-label="Custom padding color"
                    value={padColor.startsWith('#') ? padColor : padColor === 'white' ? '#ffffff' : '#000000'}
                    onChange={(e) => setPadColor(e.target.value)}
                    className="w-7 h-7 rounded border border-border cursor-pointer bg-transparent"
                  />
                </div>
              )}
            </div>

            <Button onClick={handleResize} disabled={isProcessing} className="w-full bg-primary hover:bg-primary/90 text-primary-foreground">
              Resize to {safeW}×{safeH}
            </Button>
          </TabsContent>

          <TabsContent value="crop" className="space-y-4">
            <div className="rounded-lg bg-card border border-border p-4 space-y-4">
              <p className="text-sm text-muted-foreground">Set crop dimensions (automatically snapped to even pixels)</p>
              <div className="flex flex-wrap gap-2">
                {cropRatios.map((r) => (
                  <button
                    key={r.label}
                    type="button"
                    onClick={() => {
                      setCropError(null);
                      if (r.value && fileWidth > 0 && fileHeight > 0) {
                        const maxByH = Math.round(fileHeight * r.value);
                        const rawCw = Math.min(fileWidth, maxByH);
                        const cw = Math.max(2, Math.floor(rawCw / 2) * 2);
                        const rawCh = Math.min(fileHeight, Math.round(cw / r.value));
                        const ch = Math.max(2, Math.floor(rawCh / 2) * 2);
                        setCropW(cw);
                        setCropH(ch);
                        setCropX(Math.max(0, Math.floor((fileWidth - cw) / 2)));
                        setCropY(Math.max(0, Math.floor((fileHeight - ch) / 2)));
                      }
                    }}
                    className="px-3 py-1.5 rounded-md text-sm border border-border bg-card hover:border-muted-foreground"
                  >
                    {r.label}
                  </button>
                ))}
              </div>

              <div className="grid grid-cols-2 gap-3">
                {[
                  { id: 'crop-width', label: 'Width', value: cropW, set: setCropW },
                  { id: 'crop-height', label: 'Height', value: cropH, set: setCropH },
                  { id: 'crop-x', label: 'X Offset', value: cropX, set: setCropX },
                  { id: 'crop-y', label: 'Y Offset', value: cropY, set: setCropY },
                ].map((field) => (
                  <div key={field.label}>
                    <label htmlFor={`${baseId}-${field.id}`} className="text-xs text-muted-foreground">{field.label}</label>
                    <input
                      id={`${baseId}-${field.id}`}
                      type="number"
                      min={0}
                      value={field.value}
                      aria-invalid={cropError ? 'true' : undefined}
                      aria-describedby={cropError ? cropErrorId : undefined}
                      onChange={(e) => {
                        setCropError(null);
                        field.set(Math.max(0, parseInt(e.target.value, 10) || 0));
                      }}
                      className="w-full bg-surface-elevated border border-border rounded-md px-3 py-2 font-mono text-sm"
                    />
                  </div>
                ))}
              </div>

              {cropError && (
                <div
                  id={cropErrorId}
                  role="alert"
                  className="rounded-md border border-destructive/50 bg-destructive/10 p-3 text-xs text-destructive flex items-center gap-2"
                >
                  <AlertCircle className="w-4 h-4 shrink-0" aria-hidden="true" />
                  <span>{cropError}</span>
                </div>
              )}

              {cropW > 0 && cropH > 0 && (
                <p className="text-sm text-muted-foreground">
                  Cropping to {Math.floor(cropW / 2) * 2}×{Math.floor(cropH / 2) * 2} from {fileWidth}×{fileHeight}
                </p>
              )}

              <Button onClick={handleCrop} disabled={isProcessing || !cropW || !cropH} className="w-full bg-primary hover:bg-primary/90 text-primary-foreground">
                Crop Video
              </Button>
            </div>
          </TabsContent>
        </Tabs>
      )}
    </ToolPageShell>
  );
}
