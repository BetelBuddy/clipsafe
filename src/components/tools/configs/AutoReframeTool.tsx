import { useState, useRef, useId } from 'react';
import { useShallow } from 'zustand/react/shallow';
import { useVideoStore } from '@/stores/videoStore';
import { ToolPageShell } from '@/components/tools/ToolPageShell';
import { runFFmpegCommand } from '@/lib/ffmpeg';
import { STABILIZE_AI_CONFIGS } from '@/lib/toolConfigs/stabilizeAi';
import { buildVideoFilterArgs } from '@/lib/toolConfigs/shared';
import type { TargetAspect } from '@/lib/smartCrop';
import { Button } from '@/components/ui/button';
import { Label } from '@/components/ui/label';
import { Slider } from '@/components/ui/slider';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { ToggleGroup, ToggleGroupItem } from '@/components/ui/toggle-group';
import { Cpu, SlidersHorizontal, Zap, AlertCircle, Loader2 } from 'lucide-react';
import { cn } from '@/lib/utils';

type ReframePreset = {
  value: '1080x1920' | '1080x1080' | '1080x1350' | '1920x1080';
  label: string;
  aspect: TargetAspect;
  width: number;
  height: number;
};

const REFRAME_PRESETS: ReframePreset[] = [
  { value: '1080x1920', label: '9:16 Vertical (1080×1920)', aspect: '9:16', width: 1080, height: 1920 },
  { value: '1080x1080', label: '1:1 Square (1080×1080)', aspect: '1:1', width: 1080, height: 1080 },
  { value: '1080x1350', label: '4:5 Portrait (1080×1350)', aspect: '4:5', width: 1080, height: 1350 },
  { value: '1920x1080', label: '16:9 Landscape (1920×1080)', aspect: '16:9', width: 1920, height: 1080 },
];

type TrackingMode = 'auto' | 'manual';

export default function AutoReframeTool() {
  const baseId = useId();
  const { file, fileUrl, fileWidth, fileHeight, fileDuration, isProcessing } = useVideoStore(
    useShallow((s) => ({
      file: s.file,
      fileUrl: s.fileUrl,
      fileWidth: s.fileWidth,
      fileHeight: s.fileHeight,
      fileDuration: s.fileDuration,
      isProcessing: s.isProcessing,
    })),
  );

  const [presetValue, setPresetValue] = useState<ReframePreset['value']>('1080x1920');
  const [trackingMode, setTrackingMode] = useState<TrackingMode>('auto');
  const [focusX, setFocusX] = useState(50);
  const [crf, setCrf] = useState(23);
  const [format, setFormat] = useState('mp4');
  const [analyzing, setAnalyzing] = useState(false);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const videoRef = useRef<HTMLVideoElement>(null);

  const selectedPreset =
    REFRAME_PRESETS.find((p) => p.value === presetValue) ?? REFRAME_PRESETS[0];

  const handleProcess = async () => {
    if (!file || isProcessing || analyzing) return;
    setErrorMsg(null);
    setStatusMsg(null);

    const ext = file.name.split('.').pop()?.toLowerCase() || 'mp4';

    try {
      if (trackingMode === 'auto' && videoRef.current) {
        const probeCanvas = document.createElement('canvas');
        const hasCanvas2d =
          typeof probeCanvas.getContext === 'function' && Boolean(probeCanvas.getContext('2d'));

        if (hasCanvas2d) {
          setAnalyzing(true);
          setStatusMsg('Analyzing frames on-device for subject motion & focus...');
          try {
            const { analyzeVideoForReframe, buildReframeCropArgs } = await import('@/lib/smartCrop');
            const regions = await analyzeVideoForReframe(
              videoRef.current,
              selectedPreset.aspect,
              0.75,
            );
            if (regions.length > 0) {
              const vf = buildReframeCropArgs(regions, selectedPreset.width, selectedPreset.height);
              setStatusMsg(`Tracked subject across ${regions.length} sampled frames. Encoding...`);
              const built = buildVideoFilterArgs(
                vf,
                { crf, format },
                ext,
                { prefix: 'reframed_tracked' },
              );
              await runFFmpegCommand(file, built.args, built.outputFileName, {
                label: `Reframing (${selectedPreset.aspect}) with on-device subject tracking...`,
              });
              setStatusMsg(`Exported ${selectedPreset.aspect} reframed video using on-device subject tracking.`);
              return;
            }
          } catch {
            // Fall through cleanly to manual pan filter if canvas sampling is unavailable
            setStatusMsg('Canvas frame sampling unavailable — falling back to manual pan offset.');
          } finally {
            setAnalyzing(false);
          }
        }
      }

      const built = STABILIZE_AI_CONFIGS.AutoReframeTool.buildArgs(
        { preset: selectedPreset.value, focusX, crf, format },
        ext,
        {
          duration: fileDuration || 10,
          width: fileWidth || 1280,
          height: fileHeight || 720,
          extraVideoCount: 0,
          extraVideoNames: [],
          hasExtraFile: false,
          hasAudio: true,
        },
      );
      await runFFmpegCommand(file, built.args, built.outputFileName, {
        label: `Reframing video to ${selectedPreset.aspect}...`,
      });
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to reframe video.');
    }
  };

  return (
    <ToolPageShell
      title="Auto Reframe for Socials"
      description="Reframe widescreen footage into vertical, square, or portrait deliverables using on-device canvas subject tracking or manual pan offset — 100% in your browser."
      badge="On-Device Tracking"
      maxWidth="5xl"
    >
      {file && fileUrl && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          {/* Preview */}
          <div className="lg:col-span-7 space-y-3">
            <div className="rounded-lg border border-border bg-black overflow-hidden">
              <video
                ref={videoRef}
                src={fileUrl}
                controls
                crossOrigin="anonymous"
                className="w-full max-h-[420px] object-contain"
              />
            </div>
            {statusMsg && (
              <div role="status" className="rounded-md border border-primary/30 bg-primary/5 px-3 py-2 text-xs text-foreground">
                {statusMsg}
              </div>
            )}
            {errorMsg && (
              <div role="alert" className="rounded-md border border-destructive/40 bg-destructive/10 px-3 py-2 text-xs text-destructive flex items-center gap-2">
                <AlertCircle className="w-4 h-4 shrink-0" aria-hidden="true" />
                <span>{errorMsg}</span>
              </div>
            )}
          </div>

          {/* Controls */}
          <div className="lg:col-span-5 rounded-lg border border-border bg-card p-5 space-y-5">
            <div className="space-y-2">
              <Label id={`${baseId}-mode-label`} className="text-xs font-medium text-muted-foreground">
                Framing Method
              </Label>
              <ToggleGroup
                type="single"
                variant="unstyled"
                size="none"
                value={trackingMode}
                onValueChange={(v) => {
                  if (v === 'auto' || v === 'manual') setTrackingMode(v);
                }}
                aria-labelledby={`${baseId}-mode-label`}
                className="grid grid-cols-2 gap-2"
              >
                <ToggleGroupItem
                  value="auto"
                  className={cn(
                    'flex items-center justify-center gap-1.5 px-3 py-2 rounded-lg border text-xs font-medium transition-colors',
                    trackingMode === 'auto'
                      ? 'border-primary bg-primary/15 text-foreground'
                      : 'border-border bg-muted/20 text-muted-foreground hover:text-foreground',
                  )}
                >
                  <Cpu className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                  <span>Subject Tracking</span>
                </ToggleGroupItem>
                <ToggleGroupItem
                  value="manual"
                  className={cn(
                    'flex items-center justify-center gap-1.5 px-3 py-2 rounded-lg border text-xs font-medium transition-colors',
                    trackingMode === 'manual'
                      ? 'border-primary bg-primary/15 text-foreground'
                      : 'border-border bg-muted/20 text-muted-foreground hover:text-foreground',
                  )}
                >
                  <SlidersHorizontal className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                  <span>Manual Pan</span>
                </ToggleGroupItem>
              </ToggleGroup>
              <p className="text-[11px] text-muted-foreground">
                {trackingMode === 'auto'
                  ? 'Samples frames locally with HTML5 Canvas motion/skin/edge heuristics to keep the main subject centered.'
                  : 'Crops statically using the horizontal pan offset below.'}
              </p>
            </div>

            <div className="space-y-1.5">
              <Label htmlFor={`${baseId}-preset`}>Social Aspect Preset</Label>
              <Select
                value={presetValue}
                onValueChange={(v) => setPresetValue(v as ReframePreset['value'])}
              >
                <SelectTrigger id={`${baseId}-preset`} aria-label="Social Aspect Preset">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {REFRAME_PRESETS.map((p) => (
                    <SelectItem key={p.value} value={p.value}>
                      {p.label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            {trackingMode === 'manual' && (
              <div className="space-y-2">
                <div className="flex items-center justify-between text-xs">
                  <Label htmlFor={`${baseId}-focus`}>Pan Offset</Label>
                  <span className="font-mono text-muted-foreground">{focusX}%</span>
                </div>
                <Slider
                  id={`${baseId}-focus`}
                  value={[focusX]}
                  min={0}
                  max={100}
                  step={5}
                  onValueChange={([v]) => setFocusX(v)}
                />
              </div>
            )}

            <div className="space-y-2">
              <div className="flex items-center justify-between text-xs">
                <Label htmlFor={`${baseId}-crf`}>Quality (CRF — lower = sharper)</Label>
                <span className="font-mono text-muted-foreground">{crf}</span>
              </div>
              <Slider
                id={`${baseId}-crf`}
                value={[crf]}
                min={16}
                max={32}
                step={1}
                onValueChange={([v]) => setCrf(v)}
              />
            </div>

            <div className="space-y-1.5">
              <Label htmlFor={`${baseId}-format`}>Output Format</Label>
              <Select value={format} onValueChange={setFormat}>
                <SelectTrigger id={`${baseId}-format`} aria-label="Output Format">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="mp4">MP4 (H.264)</SelectItem>
                  <SelectItem value="webm">WebM (VP9)</SelectItem>
                  <SelectItem value="mov">MOV (QuickTime)</SelectItem>
                </SelectContent>
              </Select>
            </div>

            <Button
              type="button"
              onClick={() => {
                void handleProcess();
              }}
              disabled={isProcessing || analyzing}
              className="w-full gap-1.5"
            >
              {analyzing ? (
                <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />
              ) : (
                <Zap className="w-4 h-4" aria-hidden="true" />
              )}
              {analyzing ? 'Tracking Subject On-Device...' : `Apply Auto Reframe (${selectedPreset.aspect})`}
            </Button>
          </div>
        </div>
      )}
    </ToolPageShell>
  );
}
