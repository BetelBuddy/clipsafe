import { useState, useCallback, useMemo, useRef, useId } from 'react';
import { useVideoStore } from '@/stores/videoStore';
import { runFFmpegCommand, formatBytes, formatTime, type ExtraInputFile } from '@/lib/ffmpeg';
import { FileDropZone } from '@/components/FileDropZone';
import { DownloadOutput } from '@/components/DownloadOutput';
import { ProcessingOverlay } from '@/components/ProcessingOverlay';
import { BatchQueuePanel } from '@/components/tools/BatchQueuePanel';
import { Button } from '@/components/ui/button';
import { Slider } from '@/components/ui/slider';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { Label } from '@/components/ui/label';
import { Switch } from '@/components/ui/switch';
import {
  Zap, RotateCcw, Plus, Trash2, Upload, AlertCircle, Copy, Check, Download, Sparkles, Layers, FileVideo, RotateCw, X,
} from 'lucide-react';
import { cn } from '@/lib/utils';

export type ParamType = 'slider' | 'select' | 'number' | 'text' | 'textarea' | 'color' | 'toggle';
export type ParamValue = number | string | boolean;
export type ParamRecord = Record<string, ParamValue>;

export interface ToolParam {
  id: string;
  label: string;
  type: ParamType;
  defaultValue: ParamValue;
  description?: string;
  unit?: string;
  min?: number;
  max?: number;
  step?: number;
  options?: { label: string; value: string }[];
  placeholder?: string;
}

export interface ToolPreset {
  label: string;
  description?: string;
  values: Partial<ParamRecord>;
}

export interface MultiInputConfig {
  label: string;
  description?: string;
  accept?: string;
  minExtra?: number;
  maxExtra: number;
  /** Optional prefix used when mounting extra files in FFmpeg MEMFS (defaults to 'input_') */
  filePrefix?: string;
}

export interface ExtraFileConfig {
  id: string;
  label: string;
  description?: string;
  accept: string;
  mountName: string;
  required?: boolean;
}

export interface BuildArgsContext {
  duration: number;
  width: number;
  height: number;
  extraVideoCount: number;
  extraVideoNames: string[];
  hasExtraFile: boolean;
  extraFileName?: string;
  hasAudio: boolean;
}

export interface BuildArgsResult {
  args: string[];
  outputFileName: string;
  outputPattern?: { prefix: string; ext: string; maxPreviews?: number };
  analyzeOnly?: boolean;
}

export interface AnalysisSummary {
  headline: string;
  metrics: { label: string; value: string }[];
  columns?: string[];
  rows?: (string | number)[][];
  rawJson?: unknown;
}

export interface PreviewOverlayConfig {
  text: string;
  position?: 'top' | 'center' | 'bottom';
  color?: string;
  bgColor?: string;
  fontSize?: number;
  uppercase?: boolean;
}

export interface FilterToolConfig {
  id?: string;
  title: string;
  description: string;
  badge?: string;
  params: ToolParam[];
  presets?: ToolPreset[];
  multiInput?: MultiInputConfig;
  extraFile?: ExtraFileConfig;
  validate?: (params: ParamRecord, ctx: BuildArgsContext) => string | null;
  buildArgs: (params: ParamRecord, inputExt: string, ctx?: Partial<BuildArgsContext>) => BuildArgsResult;
  getPreviewStyle?: (params: ParamRecord) => React.CSSProperties;
  getPreviewOverlay?: (params: ParamRecord) => PreviewOverlayConfig | null;
  parseAnalysis?: (logs: string[], params: ParamRecord, ctx: BuildArgsContext) => AnalysisSummary;
  actionLabel?: string;
}

interface Props {
  config: FilterToolConfig;
}

function createInitialValues(params: ToolParam[]): ParamRecord {
  const init: ParamRecord = {};
  params.forEach((p) => { init[p.id] = p.defaultValue; });
  return init;
}

function clampNumericValue(raw: number, param: ToolParam): number {
  if (!Number.isFinite(raw)) {
    return typeof param.defaultValue === 'number' ? param.defaultValue : 0;
  }
  let next = raw;
  if (param.min !== undefined) next = Math.max(param.min, next);
  if (param.max !== undefined) next = Math.min(param.max, next);
  return next;
}

function formatParamValue(val: ParamValue, unit?: string): string {
  const str = String(val ?? '');
  if (!unit) return str;
  const compactUnits = new Set(['%', '×', 'x', '°', 'px']);
  return compactUnits.has(unit) ? `${str}${unit}` : `${str} ${unit}`;
}

export default function GenericFilterTool({ config }: Props) {
  const baseId = useId();
  const {
    file,
    fileUrl,
    fileDuration,
    fileWidth,
    fileHeight,
    isProcessing,
    outputUrl,
    fileName,
  } = useVideoStore();

  const [values, setValues] = useState<ParamRecord>(() => createInitialValues(config.params));
  const [extraVideos, setExtraVideos] = useState<File[]>([]);
  const [extraFile, setExtraFile] = useState<File | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [analysis, setAnalysis] = useState<AnalysisSummary | null>(null);
  const [copiedJson, setCopiedJson] = useState(false);
  const [batchMode, setBatchMode] = useState(false);

  const extraVideoInputRef = useRef<HTMLInputElement>(null);
  const extraFileInputRef = useRef<HTMLInputElement>(null);

  const supportsBatch = !config.multiInput && !config.extraFile && !config.parseAnalysis;

  const hasModifiedParams = useMemo(
    () => config.params.some((p) => values[p.id] !== p.defaultValue),
    [config.params, values]
  );

  const activePreset = useMemo(() => {
    if (!config.presets || config.presets.length === 0) return null;
    return (
      config.presets.find((preset) => {
        const entries = Object.entries(preset.values);
        return entries.length > 0 && entries.every(([k, v]) => values[k] === v);
      }) ?? null
    );
  }, [config.presets, values]);

  const setValue = useCallback((id: string, val: ParamValue) => {
    setValues((prev) => ({ ...prev, [id]: val }));
    setErrorMsg(null);
  }, []);

  const applyPreset = useCallback((preset: ToolPreset) => {
    setValues((prev) => {
      const next: ParamRecord = { ...prev };
      for (const [k, v] of Object.entries(preset.values)) {
        if (v !== undefined) {
          next[k] = v;
        }
      }
      return next;
    });
    setErrorMsg(null);
  }, []);

  const handleReset = useCallback(() => {
    setValues(createInitialValues(config.params));
    setErrorMsg(null);
  }, [config.params]);

  const buildCtx = useMemo<BuildArgsContext>(() => {
    const prefix = config.multiInput?.filePrefix || 'input_';
    return {
      duration: fileDuration || 10,
      width: fileWidth || 1280,
      height: fileHeight || 720,
      extraVideoCount: extraVideos.length,
      extraVideoNames: extraVideos.map((_, i) => `${prefix}${i + 1}`),
      hasExtraFile: Boolean(extraFile),
      extraFileName: extraFile ? config.extraFile?.mountName : undefined,
      hasAudio: true,
    };
  }, [fileDuration, fileWidth, fileHeight, extraVideos, extraFile, config.multiInput, config.extraFile]);

  const previewStyle = useMemo<React.CSSProperties>(() => {
    try {
      return config.getPreviewStyle ? config.getPreviewStyle(values) : {};
    } catch {
      return {};
    }
  }, [config, values]);

  const previewOverlay = useMemo<PreviewOverlayConfig | null>(() => {
    try {
      return config.getPreviewOverlay ? config.getPreviewOverlay(values) : null;
    } catch {
      return null;
    }
  }, [config, values]);

  const handleAddExtraVideos = (files: FileList | null) => {
    if (!files || !config.multiInput) return;
    const max = config.multiInput.maxExtra;
    const added = Array.from(files);
    setExtraVideos((prev) => [...prev, ...added].slice(0, max));
    setErrorMsg(null);
  };

  const handleProcess = async () => {
    if (!file) return;
    setErrorMsg(null);
    setAnalysis(null);

    if (config.extraFile?.required && !extraFile) {
      setErrorMsg(`Please upload a ${config.extraFile.label} first.`);
      return;
    }

    if (config.multiInput?.minExtra && extraVideos.length < config.multiInput.minExtra) {
      setErrorMsg(`Please add at least ${config.multiInput.minExtra} additional clip(s).`);
      return;
    }

    if (config.validate) {
      const validationError = config.validate(values, buildCtx);
      if (validationError) {
        setErrorMsg(validationError);
        return;
      }
    }

    const ext = fileName.split('.').pop()?.toLowerCase() || 'mp4';
    const built = config.buildArgs(values, ext, buildCtx);

    const extraInputs: ExtraInputFile[] = [];
    const prefix = config.multiInput?.filePrefix || 'input_';
    extraVideos.forEach((f, idx) => {
      extraInputs.push({ name: `${prefix}${idx + 1}`, file: f });
    });
    if (extraFile && config.extraFile) {
      extraInputs.push({ name: config.extraFile.mountName, file: extraFile });
    }

    try {
      const result = await runFFmpegCommand(file, built.args, built.outputFileName, {
        label: `Running ${config.title}...`,
        extraInputs,
        outputPattern: built.outputPattern,
        analyzeOnly: built.analyzeOnly,
      });

      if (result && built.analyzeOnly && config.parseAnalysis) {
        setAnalysis(config.parseAnalysis(result.logs || [], values, buildCtx));
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Processing failed. Check your input file and parameters.';
      setErrorMsg(msg);
    }
  };

  const handleCopyJson = () => {
    if (!analysis) return;
    navigator.clipboard.writeText(JSON.stringify(analysis.rawJson ?? analysis, null, 2));
    setCopiedJson(true);
    setTimeout(() => setCopiedJson(false), 2000);
  };

  const handleDownloadJson = () => {
    if (!analysis) return;
    const blob = new Blob([JSON.stringify(analysis.rawJson ?? analysis, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${(config.id || config.title.toLowerCase().replace(/\s+/g, '_'))}_report.json`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 10000);
  };

  const renderControlsPanel = (showApplyButton: boolean) => (
    <div className="space-y-4 bg-card border border-border rounded-lg p-5">
      {config.presets && config.presets.length > 0 && (
        <div className="space-y-2 pb-3 border-b border-border/60">
          <div className="flex items-center justify-between gap-2">
            <Label className="text-xs uppercase tracking-wider text-muted-foreground flex items-center gap-1.5">
              <Sparkles className="w-3.5 h-3.5 text-primary" aria-hidden="true" />
              Quick Presets
            </Label>
            {hasModifiedParams && (
              <Button
                type="button"
                variant="ghost"
                size="sm"
                onClick={handleReset}
                className="h-6 px-2 text-xs text-muted-foreground hover:text-foreground"
              >
                <RotateCcw className="w-3 h-3 mr-1" aria-hidden="true" />
                Reset
              </Button>
            )}
          </div>
          <div className="flex flex-wrap gap-1.5" role="group" aria-label="Tool presets">
            {config.presets.map((preset) => {
              const isActive = activePreset?.label === preset.label;
              return (
                <Button
                  key={preset.label}
                  type="button"
                  variant={isActive ? 'default' : 'outline'}
                  size="sm"
                  aria-pressed={isActive}
                  title={preset.description}
                  className="h-7 text-xs px-2.5"
                  onClick={() => applyPreset(preset)}
                >
                  {preset.label}
                </Button>
              );
            })}
          </div>
          {activePreset?.description && (
            <p className="text-xs text-muted-foreground">{activePreset.description}</p>
          )}
        </div>
      )}

      {config.params.map((param) => {
        const fieldId = `${baseId}-${param.id}`;
        const labelId = `${fieldId}-label`;
        const descId = param.description ? `${fieldId}-desc` : undefined;

        return (
          <div key={param.id} className="space-y-1.5">
            <div className="flex items-center justify-between gap-2">
              {param.type === 'slider' ? (
                <Label id={labelId} className="text-sm font-medium">
                  {param.label}
                </Label>
              ) : (
                <Label htmlFor={fieldId} className="text-sm font-medium">
                  {param.label}
                </Label>
              )}
              {param.type === 'slider' && (
                <span className="text-xs font-mono text-muted-foreground tabular-nums">
                  {formatParamValue(values[param.id], param.unit)}
                </span>
              )}
              {param.type === 'number' && (param.min !== undefined || param.max !== undefined) && (
                <span className="text-[11px] font-mono text-muted-foreground tabular-nums">
                  {param.min !== undefined && param.max !== undefined
                    ? `${param.min}–${param.max}${param.unit ? ` ${param.unit}` : ''}`
                    : param.min !== undefined
                      ? `Min ${param.min}`
                      : `Max ${param.max}`}
                </span>
              )}
            </div>

            {param.description && (
              <p id={descId} className="text-xs text-muted-foreground">{param.description}</p>
            )}

            {param.type === 'slider' && (
              <Slider
                aria-labelledby={labelId}
                aria-describedby={descId}
                value={[Number(values[param.id])]}
                onValueChange={([v]) => setValue(param.id, clampNumericValue(v, param))}
                min={param.min ?? 0}
                max={param.max ?? 100}
                step={param.step ?? 1}
                className="py-1"
              />
            )}

            {param.type === 'select' && (
              <Select value={String(values[param.id])} onValueChange={(v) => setValue(param.id, v)}>
                <SelectTrigger id={fieldId} aria-describedby={descId}><SelectValue /></SelectTrigger>
                <SelectContent>
                  {param.options?.map((o) => (
                    <SelectItem key={o.value} value={o.value}>{o.label}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
            )}

            {param.type === 'number' && (
              <div className="flex items-center gap-2">
                <Input
                  id={fieldId}
                  type="number"
                  aria-describedby={descId}
                  value={Number(values[param.id])}
                  onChange={(e) => {
                    const parsed = parseFloat(e.target.value);
                    if (Number.isFinite(parsed)) {
                      setValue(param.id, clampNumericValue(parsed, param));
                    }
                  }}
                  onBlur={(e) => {
                    const parsed = parseFloat(e.target.value);
                    setValue(param.id, clampNumericValue(parsed, param));
                  }}
                  placeholder={param.placeholder}
                  min={param.min}
                  max={param.max}
                  step={param.step}
                />
                {param.unit && (
                  <span className="text-xs font-mono text-muted-foreground shrink-0">{param.unit}</span>
                )}
              </div>
            )}

            {param.type === 'text' && (
              <Input
                id={fieldId}
                type="text"
                aria-describedby={descId}
                value={String(values[param.id])}
                onChange={(e) => setValue(param.id, e.target.value)}
                placeholder={param.placeholder}
              />
            )}

            {param.type === 'textarea' && (
              <Textarea
                id={fieldId}
                aria-describedby={descId}
                value={String(values[param.id])}
                onChange={(e) => setValue(param.id, e.target.value)}
                placeholder={param.placeholder}
                rows={3}
              />
            )}

            {param.type === 'color' && (
              <div className="flex items-center gap-2">
                <input
                  id={fieldId}
                  type="color"
                  aria-describedby={descId}
                  value={String(values[param.id]).startsWith('#') ? String(values[param.id]) : '#ffffff'}
                  onChange={(e) => setValue(param.id, e.target.value)}
                  className="h-9 w-12 rounded border border-border bg-background cursor-pointer p-0.5"
                />
                <Input
                  type="text"
                  aria-label={`${param.label} hex value`}
                  value={String(values[param.id])}
                  onChange={(e) => setValue(param.id, e.target.value)}
                  className="font-mono text-xs"
                />
              </div>
            )}

            {param.type === 'toggle' && (
              <div className="flex items-center gap-2 pt-0.5">
                <Switch
                  id={fieldId}
                  aria-describedby={descId}
                  checked={Boolean(values[param.id])}
                  onCheckedChange={(v) => setValue(param.id, v)}
                />
                <span className="text-xs text-muted-foreground">
                  {values[param.id] ? 'Enabled' : 'Disabled'}
                </span>
              </div>
            )}
          </div>
        );
      })}

      {showApplyButton && errorMsg && (
        <div
          role="alert"
          className="rounded-md border border-destructive/50 bg-destructive/10 p-3 text-xs text-destructive space-y-2"
        >
          <div className="flex items-start gap-2">
            <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" aria-hidden="true" />
            <span className="whitespace-pre-wrap break-words flex-1">{errorMsg}</span>
            <button
              type="button"
              aria-label="Dismiss error"
              onClick={() => setErrorMsg(null)}
              className="text-destructive/70 hover:text-destructive p-0.5 rounded"
            >
              <X className="w-3.5 h-3.5" aria-hidden="true" />
            </button>
          </div>
          {file && (
            <div className="flex items-center gap-2 pl-6">
              <Button
                type="button"
                variant="outline"
                size="sm"
                className="h-6 px-2 text-xs"
                onClick={handleProcess}
              >
                <RotateCw className="w-3 h-3 mr-1" aria-hidden="true" />
                Retry
              </Button>
              {hasModifiedParams && (
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  className="h-6 px-2 text-xs"
                  onClick={handleReset}
                >
                  Reset Defaults
                </Button>
              )}
            </div>
          )}
        </div>
      )}

      {showApplyButton && (
        <Button onClick={handleProcess} disabled={isProcessing} className="w-full mt-2" size="lg">
          <Zap className="w-4 h-4 mr-2" aria-hidden="true" />
          {config.actionLabel || `Apply ${config.title}`}
        </Button>
      )}
    </div>
  );

  return (
    <div className="max-w-5xl mx-auto space-y-6">
      <div className="flex items-start justify-between gap-4 flex-wrap">
        <div>
          <div className="flex items-center gap-2">
            <h1 className="text-2xl font-bold">{config.title}</h1>
            {config.badge && (
              <span className="text-xs px-2 py-0.5 rounded-full bg-primary/15 text-primary font-medium">
                {config.badge}
              </span>
            )}
          </div>
          <p className="text-muted-foreground text-sm mt-1">{config.description}</p>
        </div>

        <div className="flex items-center gap-2 flex-wrap">
          {supportsBatch && (
            <div
              role="group"
              aria-label="Processing mode"
              className="inline-flex items-center rounded-lg border border-border bg-muted/40 p-0.5 text-xs"
            >
              <button
                type="button"
                aria-pressed={!batchMode}
                onClick={() => setBatchMode(false)}
                className={cn(
                  'px-2.5 py-1 rounded-md font-medium transition-colors inline-flex items-center gap-1',
                  !batchMode
                    ? 'bg-background text-foreground shadow-sm'
                    : 'text-muted-foreground hover:text-foreground'
                )}
              >
                <FileVideo className="w-3.5 h-3.5" aria-hidden="true" />
                Single File
              </button>
              <button
                type="button"
                aria-pressed={batchMode}
                onClick={() => setBatchMode(true)}
                className={cn(
                  'px-2.5 py-1 rounded-md font-medium transition-colors inline-flex items-center gap-1',
                  batchMode
                    ? 'bg-background text-foreground shadow-sm'
                    : 'text-muted-foreground hover:text-foreground'
                )}
              >
                <Layers className="w-3.5 h-3.5" aria-hidden="true" />
                Batch Mode
              </button>
            </div>
          )}

          {(file || batchMode) && config.params.length > 0 && hasModifiedParams && (
            <Button variant="ghost" size="sm" onClick={handleReset} className="text-muted-foreground">
              <RotateCcw className="w-3.5 h-3.5 mr-1.5" aria-hidden="true" />
              Reset Defaults
            </Button>
          )}
        </div>
      </div>

      {batchMode && supportsBatch ? (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          <BatchQueuePanel
            toolTitle={config.title}
            values={values}
            buildArgs={config.buildArgs}
            validate={config.validate}
          />
          {renderControlsPanel(false)}
        </div>
      ) : (
        <>
          {!file && <FileDropZone />}

          {file && fileUrl && (
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
              {/* Preview Column */}
              <div className="space-y-3">
                <div className="rounded-lg overflow-hidden bg-card border border-border relative">
                  <video
                    src={fileUrl}
                    controls
                    style={previewStyle}
                    className="w-full aspect-video object-contain bg-background transition-all duration-150"
                  />
                  {previewOverlay && previewOverlay.text && (
                    <div
                      className={`pointer-events-none absolute inset-x-4 flex justify-center ${
                        previewOverlay.position === 'top'
                          ? 'top-4'
                          : previewOverlay.position === 'center'
                          ? 'top-1/2 -translate-y-1/2'
                          : 'bottom-12'
                      }`}
                    >
                      <span
                        className="px-3 py-1 rounded text-center font-bold drop-shadow-md max-w-full truncate"
                        style={{
                          color: previewOverlay.color || '#ffffff',
                          backgroundColor: previewOverlay.bgColor || 'rgba(0,0,0,0.45)',
                          fontSize: `${Math.max(12, Math.min(34, Math.round((previewOverlay.fontSize || 36) * 0.45)))}px`,
                          textTransform: previewOverlay.uppercase ? 'uppercase' : 'none',
                        }}
                      >
                        {previewOverlay.text}
                      </span>
                    </div>
                  )}
                </div>

                <div className="flex items-center justify-between text-xs text-muted-foreground px-1">
                  <span className="truncate max-w-[60%] font-mono">{fileName}</span>
                  <span className="font-mono">
                    {fileWidth > 0 ? `${fileWidth}×${fileHeight}` : ''}{fileDuration > 0 ? ` · ${formatTime(fileDuration)}` : ''}
                  </span>
                </div>

                {/* Multi-video clip selector */}
                {config.multiInput && (
                  <div
                    className={cn(
                      'rounded-lg border bg-card p-4 space-y-3',
                      config.multiInput.minExtra && extraVideos.length < config.multiInput.minExtra
                        ? 'border-amber-500/40'
                        : 'border-border'
                    )}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <div>
                        <div className="flex items-center gap-1.5">
                          <Label className="text-sm font-medium">{config.multiInput.label}</Label>
                          {config.multiInput.minExtra && config.multiInput.minExtra > 0 && (
                            <span className="text-[10px] uppercase tracking-wide font-semibold px-1.5 py-0.5 rounded bg-amber-500/15 text-amber-700 dark:text-amber-400">
                              Required
                            </span>
                          )}
                        </div>
                        {config.multiInput.description && (
                          <p className="text-xs text-muted-foreground mt-0.5">{config.multiInput.description}</p>
                        )}
                      </div>
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        disabled={extraVideos.length >= config.multiInput.maxExtra}
                        onClick={() => extraVideoInputRef.current?.click()}
                      >
                        <Plus className="w-3.5 h-3.5 mr-1" />
                        Add Clip ({extraVideos.length}/{config.multiInput.maxExtra})
                      </Button>
                      <input
                        ref={extraVideoInputRef}
                        type="file"
                        accept={config.multiInput.accept || 'video/*'}
                        multiple={config.multiInput.maxExtra > 1}
                        className="hidden"
                        onChange={(e) => {
                          handleAddExtraVideos(e.target.files);
                          e.target.value = '';
                        }}
                      />
                    </div>

                    {extraVideos.length > 0 ? (
                      <div className="space-y-1.5">
                        {extraVideos.map((v, i) => (
                          <div key={`${v.name}-${i}`} className="flex items-center justify-between text-xs bg-muted/40 rounded px-2.5 py-1.5">
                            <span className="truncate font-mono">
                              Clip {i + 2}: {v.name} ({formatBytes(v.size)})
                            </span>
                            <Button
                              type="button"
                              variant="ghost"
                              size="icon"
                              aria-label={`Remove clip ${i + 2}`}
                              className="h-6 w-6"
                              onClick={() => setExtraVideos((prev) => prev.filter((_, idx) => idx !== i))}
                            >
                              <Trash2 className="w-3.5 h-3.5 text-muted-foreground hover:text-destructive" />
                            </Button>
                          </div>
                        ))}
                      </div>
                    ) : (
                      <p className="text-xs text-muted-foreground italic">
                        {config.multiInput.minExtra
                          ? `Add at least ${config.multiInput.minExtra} more video clip(s) to compose.`
                          : 'Optional: add another clip to compose multiple videos, or run on the primary video alone.'}
                      </p>
                    )}
                  </div>
                )}

                {/* Secondary file input (Image overlay, .cube LUT, .srt) */}
                {config.extraFile && (
                  <div
                    className={cn(
                      'rounded-lg border bg-card p-4 space-y-2',
                      config.extraFile.required && !extraFile ? 'border-amber-500/40' : 'border-border'
                    )}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <div>
                        <div className="flex items-center gap-1.5">
                          <Label className="text-sm font-medium">{config.extraFile.label}</Label>
                          {config.extraFile.required && (
                            <span className="text-[10px] uppercase tracking-wide font-semibold px-1.5 py-0.5 rounded bg-amber-500/15 text-amber-700 dark:text-amber-400">
                              Required
                            </span>
                          )}
                        </div>
                        {config.extraFile.description && (
                          <p className="text-xs text-muted-foreground mt-0.5">{config.extraFile.description}</p>
                        )}
                      </div>
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        onClick={() => extraFileInputRef.current?.click()}
                      >
                        <Upload className="w-3.5 h-3.5 mr-1.5" />
                        {extraFile ? 'Change File' : 'Upload File'}
                      </Button>
                      <input
                        ref={extraFileInputRef}
                        type="file"
                        accept={config.extraFile.accept}
                        className="hidden"
                        onChange={(e) => {
                          const f = e.target.files?.[0] || null;
                          setExtraFile(f);
                          setErrorMsg(null);
                          e.target.value = '';
                        }}
                      />
                    </div>
                    {extraFile && (
                      <div className="flex items-center justify-between text-xs bg-muted/40 rounded px-2.5 py-1.5">
                        <span className="truncate font-mono">{extraFile.name} ({formatBytes(extraFile.size)})</span>
                        <Button
                          type="button"
                          variant="ghost"
                          size="icon"
                          aria-label="Remove secondary file"
                          className="h-6 w-6"
                          onClick={() => setExtraFile(null)}
                        >
                          <Trash2 className="w-3.5 h-3.5 text-muted-foreground hover:text-destructive" />
                        </Button>
                      </div>
                    )}
                  </div>
                )}
              </div>

              {/* Controls Column */}
              {renderControlsPanel(true)}
            </div>
          )}

          {/* Analysis Results Panel */}
          {analysis && (
            <div className="rounded-lg border border-border bg-card p-6 space-y-4">
              <div className="flex items-center justify-between flex-wrap gap-2">
                <h3 className="font-semibold text-base">{analysis.headline}</h3>
                <div className="flex gap-2">
                  <Button variant="outline" size="sm" onClick={handleCopyJson}>
                    {copiedJson ? <Check className="w-3.5 h-3.5 mr-1" /> : <Copy className="w-3.5 h-3.5 mr-1" />}
                    {copiedJson ? 'Copied' : 'Copy JSON'}
                  </Button>
                  <Button variant="outline" size="sm" onClick={handleDownloadJson}>
                    <Download className="w-3.5 h-3.5 mr-1" />
                    Export JSON
                  </Button>
                </div>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                {analysis.metrics.map((m) => (
                  <div key={m.label} className="rounded-md border border-border/60 bg-muted/40 p-3">
                    <span className="text-xs text-muted-foreground block">{m.label}</span>
                    <span className="font-mono font-semibold text-sm">{m.value}</span>
                  </div>
                ))}
              </div>

              {analysis.columns && analysis.rows && analysis.rows.length > 0 && (
                <div className="overflow-x-auto rounded-md border border-border">
                  <table className="w-full text-xs">
                    <thead className="bg-muted/60">
                      <tr>
                        {analysis.columns.map((c) => (
                          <th key={c} className="text-left px-3 py-2 font-medium text-muted-foreground">{c}</th>
                        ))}
                      </tr>
                    </thead>
                    <tbody>
                      {analysis.rows.map((row, rIdx) => (
                        <tr key={rIdx} className="border-t border-border/50">
                          {row.map((cell, cIdx) => (
                            <td key={cIdx} className="px-3 py-2 font-mono">{cell}</td>
                          ))}
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          )}
        </>
      )}

      <ProcessingOverlay />
      {!batchMode && outputUrl && <DownloadOutput />}
    </div>
  );
}
