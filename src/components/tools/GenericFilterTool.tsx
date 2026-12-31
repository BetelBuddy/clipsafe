import { useState, useCallback, useMemo, useRef, useId, useEffect } from 'react';
import { useShallow } from 'zustand/react/shallow';
import { useVideoStore } from '@/stores/videoStore';
import { runFFmpegCommand, formatBytes, formatTime, type ExtraInputFile } from '@/lib/ffmpeg';
import { loadVideoFileIntoStore } from '@/lib/videoStoreLoader';
import { parseSubtitlesRobust, serializeSrtCues } from '@/lib/standaloneToolBuilders';
import { clearToolPreset, loadToolPreset, saveToolPreset } from '@/lib/toolPresetMemory';
import { ToolPageShell } from '@/components/tools/ToolPageShell';
import { BatchQueuePanel } from '@/components/tools/BatchQueuePanel';
import { MediaGuardBanner } from '@/components/MediaGuardBanner';
import { Button } from '@/components/ui/button';
import { Slider } from '@/components/ui/slider';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { Label } from '@/components/ui/label';
import { Switch } from '@/components/ui/switch';
import {
  Zap, RotateCcw, Plus, Trash2, Upload, AlertCircle, Copy, Check, Download, Sparkles, Layers, FileVideo, RotateCw, X, Cpu, Loader2, RefreshCw,
} from 'lucide-react';
import { cn } from '@/lib/utils';

export type ParamType = 'slider' | 'select' | 'number' | 'text' | 'textarea' | 'color' | 'toggle' | 'file';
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
  accept?: string;
  required?: boolean;
  mountName?: string;
}

export interface ToolPreset {
  label: string;
  description?: string;
  values: Partial<ParamRecord>;
  getValues?: (ctx: BuildArgsContext) => Partial<ParamRecord>;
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
  extraFileText?: string;
  hasAudio: boolean;
}

export interface BuildArgsResult {
  args: string[];
  outputFileName: string;
  extraInputs?: ExtraInputFile[];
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
  getLiveStatus?: (params: ParamRecord, ctx: BuildArgsContext) => string | null;
  parseAnalysis?: (logs: string[], params: ParamRecord, ctx: BuildArgsContext) => AnalysisSummary;
  actionLabel?: string;
}

interface Props {
  config?: FilterToolConfig;
  configLoader?: () => Promise<FilterToolConfig>;
}

function createInitialValues(params: ToolParam[]): ParamRecord {
  const entries: Array<[string, ParamValue]> = params.map((p) => [p.id, p.defaultValue]);
  return Object.fromEntries(entries);
}

function getToolMemoryId(config: FilterToolConfig): string {
  return config.id || config.title.toLowerCase().replace(/\s+/g, '-');
}

function restoreToolValues(
  config: FilterToolConfig,
): { values: ParamRecord; hasSavedPreset: boolean } {
  const defaults = createInitialValues(config.params);
  const saved = loadToolPreset(getToolMemoryId(config));
  if (!saved) {
    return { values: defaults, hasSavedPreset: false };
  }

  const savedMap = new Map(Object.entries(saved));
  const merged = new Map<string, ParamValue>(Object.entries(defaults));
  let restoredAny = false;

  for (const param of config.params) {
    if (param.type === 'file') continue;
    const raw = savedMap.get(param.id);
    if (raw === undefined) continue;

    if (typeof param.defaultValue === 'number' && typeof raw === 'number' && Number.isFinite(raw)) {
      merged.set(param.id, clampNumericValue(raw, param));
      restoredAny = true;
    } else if (typeof param.defaultValue === 'boolean' && typeof raw === 'boolean') {
      merged.set(param.id, raw);
      restoredAny = true;
    } else if (typeof param.defaultValue === 'string' && typeof raw === 'string') {
      if (param.type === 'select' && param.options && !param.options.some((o) => o.value === raw)) {
        continue;
      }
      merged.set(param.id, raw);
      restoredAny = true;
    }
  }

  return {
    values: Object.fromEntries(merged),
    hasSavedPreset: restoredAny,
  };
}

function isTextSecondaryFile(file: File): boolean {
  return (
    file.type.startsWith('text/') ||
    /\.(srt|vtt|txt|cube|3dl)$/i.test(file.name)
  );
}

async function readFileAsText(file: File): Promise<string> {
  if (typeof file.text === 'function') {
    return file.text();
  }
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(typeof reader.result === 'string' ? reader.result : '');
    reader.onerror = () => reject(reader.error ?? new Error('Failed to read file'));
    reader.readAsText(file);
  });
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

export default function GenericFilterTool({ config, configLoader }: Props) {
  const [loadedConfig, setLoadedConfig] = useState<FilterToolConfig | null>(config ?? null);
  const [loadError, setLoadError] = useState<string | null>(null);

  useEffect(() => {
    if (config) {
      setLoadedConfig(config);
      setLoadError(null);
      return;
    }
    if (!configLoader) return;
    let active = true;
    setLoadedConfig(null);
    setLoadError(null);
    void configLoader()
      .then((resolved) => {
        if (active) setLoadedConfig(resolved);
      })
      .catch((err) => {
        if (active) {
          setLoadError(err instanceof Error ? err.message : 'Failed to load tool configuration.');
        }
      });
    return () => {
      active = false;
    };
  }, [config, configLoader]);

  if (loadError) {
    return (
      <div
        role="alert"
        className="mx-auto max-w-xl my-12 rounded-lg border border-destructive/50 bg-destructive/10 p-4 text-sm text-destructive flex items-start gap-2.5"
      >
        <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" aria-hidden="true" />
        <span>{loadError}</span>
      </div>
    );
  }

  if (!loadedConfig) {
    return (
      <div className="flex items-center justify-center py-20" role="status" aria-label="Loading tool configuration">
        <div className="w-8 h-8 border-2 border-primary border-t-transparent rounded-full animate-spin" />
      </div>
    );
  }

  return <GenericFilterToolInner key={loadedConfig.id} config={loadedConfig} />;
}

function GenericFilterToolInner({ config }: { config: FilterToolConfig }) {
  const baseId = useId();
  const errorId = `${baseId}-error`;
  const {
    file,
    fileUrl,
    fileDuration,
    fileWidth,
    fileHeight,
    fileDecodeFailed,
    isProcessing,
    fileName,
    clearFile,
  } = useVideoStore(
    useShallow((s) => ({
      file: s.file,
      fileUrl: s.fileUrl,
      fileDuration: s.fileDuration,
      fileWidth: s.fileWidth,
      fileHeight: s.fileHeight,
      fileDecodeFailed: s.fileDecodeFailed,
      isProcessing: s.isProcessing,
      fileName: s.fileName,
      clearFile: s.clearFile,
    }))
  );

  const toolMemoryId = getToolMemoryId(config);
  const initialRestored = useMemo(() => restoreToolValues(config), [config]);
  const [values, setValues] = useState<ParamRecord>(() => initialRestored.values);
  const [hasSavedPreset, setHasSavedPreset] = useState<boolean>(() => initialRestored.hasSavedPreset);
  const [extraVideos, setExtraVideos] = useState<File[]>([]);
  const [extraFile, setExtraFile] = useState<File | null>(null);
  const [extraFileText, setExtraFileText] = useState<string | undefined>(undefined);
  const [extraFilePreviewUrl, setExtraFilePreviewUrl] = useState<string | null>(null);
  const [paramFiles, setParamFiles] = useState<Record<string, File | null>>({});
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [analysis, setAnalysis] = useState<AnalysisSummary | null>(null);
  const [copiedJson, setCopiedJson] = useState(false);
  const [batchMode, setBatchMode] = useState(false);
  const [whisperGenerating, setWhisperGenerating] = useState(false);
  const [whisperStatus, setWhisperStatus] = useState('');

  const extraVideoInputRef = useRef<HTMLInputElement>(null);
  const extraFileInputRef = useRef<HTMLInputElement>(null);
  const replaceVideoInputRef = useRef<HTMLInputElement>(null);
  const presetGroupRef = useRef<HTMLDivElement>(null);

  const isSubtitleExtraFile = Boolean(
    config.extraFile?.accept &&
      (config.extraFile.accept.includes('.srt') || config.extraFile.accept.includes('.vtt')),
  );

  const parsedSubtitlePreview = useMemo(() => {
    if (!isSubtitleExtraFile || !extraFileText) return null;
    return parseSubtitlesRobust(extraFileText);
  }, [isSubtitleExtraFile, extraFileText]);

  const handleGenerateLocalSrt = useCallback(async () => {
    if (!file || whisperGenerating) return;
    setWhisperGenerating(true);
    setErrorMsg(null);
    setWhisperStatus('Decoding audio locally (16 kHz mono)...');
    try {
      const { LocalWhisperClient, decodeAudioTo16kMono, WHISPER_MODELS } = await import(
        '@/lib/videoLink/localWhisper'
      );
      const decoded = await decodeAudioTo16kMono(file, (msg) => setWhisperStatus(msg));
      const client = new LocalWhisperClient();
      try {
        const result = await client.transcribeAudio({
          audio: decoded.samples,
          duration: decoded.duration,
          modelId: WHISPER_MODELS[0].id,
          onProgress: (p) => {
            if (p.status) setWhisperStatus(p.status);
          },
        });
        const cues = result.segments
          .filter((seg) => seg.text.trim().length > 0)
          .map((seg, idx) => ({
            id: idx + 1,
            start: seg.start,
            end: seg.end,
            text: seg.text.trim(),
          }));
        if (cues.length === 0) {
          setErrorMsg('No speech detected in this video.');
          setWhisperStatus('');
        } else {
          const srt = serializeSrtCues(cues);
          const generatedFile = new File([srt], 'whisper-auto-captions.srt', { type: 'text/plain' });
          setExtraFile(generatedFile);
          setExtraFileText(srt);
          setWhisperStatus(`Generated ${cues.length} timed subtitle cue(s) on-device.`);
        }
      } finally {
        client.terminate();
      }
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'On-device Whisper transcription failed.');
      setWhisperStatus('');
    } finally {
      setWhisperGenerating(false);
    }
  }, [file, whisperGenerating]);

  useEffect(() => {
    if (!extraFile || !extraFile.type.startsWith('image/') || typeof URL.createObjectURL !== 'function') {
      setExtraFilePreviewUrl(null);
      return;
    }
    const url = URL.createObjectURL(extraFile);
    setExtraFilePreviewUrl(url);
    return () => {
      URL.revokeObjectURL(url);
    };
  }, [extraFile]);

  const handleSelectExtraFile = useCallback((f: File | null) => {
    setExtraFile(f);
    setExtraFileText(undefined);
    setErrorMsg(null);
    if (f && isTextSecondaryFile(f)) {
      void readFileAsText(f)
        .then((text) => setExtraFileText(text))
        .catch(() => setExtraFileText(''));
    }
  }, []);

  const supportsBatch = !config.multiInput && !config.extraFile && !config.parseAnalysis;

  const hasModifiedParams = useMemo(
    () => config.params.some((p) => values[p.id] !== p.defaultValue),
    [config.params, values]
  );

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
      extraFileText,
      hasAudio: true,
    };
  }, [fileDuration, fileWidth, fileHeight, extraVideos, extraFile, extraFileText, config.multiInput, config.extraFile]);

  const activePreset = useMemo(() => {
    if (!config.presets || config.presets.length === 0) return null;
    const valuesMap = new Map<string, ParamValue>(Object.entries(values));
    return (
      config.presets.find((preset) => {
        const resolved = preset.getValues ? preset.getValues(buildCtx) : preset.values;
        const entries = Object.entries(resolved);
        return entries.length > 0 && entries.every(([k, v]) => valuesMap.get(k) === v);
      }) ?? null
    );
  }, [config.presets, values, buildCtx]);

  const setValue = useCallback((id: string, val: ParamValue) => {
    setValues((prev) => ({ ...prev, [id]: val }));
    setErrorMsg(null);
  }, []);

  const applyPreset = useCallback((preset: ToolPreset) => {
    const resolved = preset.getValues ? preset.getValues(buildCtx) : preset.values;
    setValues((prev) => {
      const nextMap = new Map<string, ParamValue>(Object.entries(prev));
      for (const [k, v] of Object.entries(resolved)) {
        if (v !== undefined) {
          nextMap.set(k, v);
        }
      }
      return Object.fromEntries(nextMap);
    });
    setErrorMsg(null);
  }, [buildCtx]);

  const handleReset = useCallback(() => {
    setValues(createInitialValues(config.params));
    clearToolPreset(toolMemoryId);
    setHasSavedPreset(false);
    setErrorMsg(null);
    const groupEl = presetGroupRef.current;
    if (groupEl) {
      if (
        typeof document !== 'undefined' &&
        document.activeElement instanceof HTMLElement &&
        groupEl.contains(document.activeElement)
      ) {
        document.activeElement.blur();
      }
      for (const btn of groupEl.querySelectorAll<HTMLElement>('[data-astryx-press]')) {
        btn.removeAttribute('data-astryx-press');
      }
    }
  }, [config.params, toolMemoryId]);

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

  const liveStatusText = useMemo<string | null>(() => {
    if (!config.getLiveStatus || !file) {
      return null;
    }
    const hasDuration = Number.isFinite(fileDuration) && fileDuration > 0;
    const hasDimensions = Number.isFinite(fileWidth) && fileWidth > 0 && Number.isFinite(fileHeight) && fileHeight > 0;
    if (!hasDuration && !hasDimensions) {
      return null;
    }
    try {
      return config.getLiveStatus(values, {
        ...buildCtx,
        duration: hasDuration ? fileDuration : 0,
      });
    } catch {
      return null;
    }
  }, [config, file, fileDuration, fileWidth, fileHeight, values, buildCtx]);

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

    for (const param of config.params) {
      if (param.type === 'file' && param.required && !paramFiles[param.id]) {
        setErrorMsg(`Please upload a ${param.label} first.`);
        return;
      }
    }

    let resolvedExtraText = extraFileText;
    if (extraFile && resolvedExtraText === undefined && isTextSecondaryFile(extraFile)) {
      try {
        resolvedExtraText = await readFileAsText(extraFile);
        setExtraFileText(resolvedExtraText);
      } catch {
        resolvedExtraText = '';
      }
    }

    const effectiveCtx: BuildArgsContext = {
      ...buildCtx,
      extraFileText: resolvedExtraText,
    };

    if (config.validate) {
      const validationError = config.validate(values, effectiveCtx);
      if (validationError) {
        setErrorMsg(validationError);
        return;
      }
    }

    const persistableEntries: Array<[string, ParamValue]> = [];
    const valuesMap = new Map(Object.entries(values));
    for (const param of config.params) {
      if (param.type === 'file') continue;
      const v = valuesMap.get(param.id);
      if (v !== undefined) {
        persistableEntries.push([param.id, v]);
      }
    }
    if (persistableEntries.length > 0 && saveToolPreset(toolMemoryId, Object.fromEntries(persistableEntries))) {
      setHasSavedPreset(true);
    }

    const ext = fileName.split('.').pop()?.toLowerCase() || 'mp4';
    const built = config.buildArgs(values, ext, effectiveCtx);

    const extraInputs: ExtraInputFile[] = [];
    const prefix = config.multiInput?.filePrefix || 'input_';
    extraVideos.forEach((f, idx) => {
      extraInputs.push({ name: `${prefix}${idx + 1}`, file: f });
    });
    if (extraFile && config.extraFile) {
      extraInputs.push({ name: config.extraFile.mountName, file: extraFile });
    }
    for (const param of config.params) {
      if (param.type === 'file' && paramFiles[param.id]) {
        extraInputs.push({
          name: param.mountName || param.id,
          file: paramFiles[param.id]!,
        });
      }
    }
    if (built.extraInputs && built.extraInputs.length > 0) {
      extraInputs.push(...built.extraInputs);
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
            {(hasModifiedParams || hasSavedPreset) && (
              <Button
                type="button"
                variant="ghost"
                size="sm"
                onClick={handleReset}
                className="h-6 min-h-[24px] px-2 text-xs text-muted-foreground hover:text-foreground"
              >
                <RotateCcw className="w-3 h-3 mr-1" aria-hidden="true" />
                Reset
              </Button>
            )}
          </div>
          <div ref={presetGroupRef} className="flex flex-wrap gap-1.5" role="group" aria-label="Tool presets">
            {config.presets.map((preset) => {
              const isActive = activePreset?.label === preset.label;
              return (
                <Button
                  key={preset.label}
                  type="button"
                  variant={isActive ? 'default' : 'outline'}
                  size="sm"
                  aria-pressed={isActive}
                  data-active={isActive ? 'true' : 'false'}
                  title={preset.description}
                  className={cn(
                    'h-7 min-h-[24px] min-w-[24px] text-xs px-2.5',
                    isActive
                      ? 'bg-primary text-primary-foreground border-primary'
                      : 'bg-background text-foreground border-control-border',
                  )}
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
                  aria-invalid={errorMsg ? 'true' : undefined}
                  aria-describedby={[descId, errorMsg ? errorId : undefined].filter(Boolean).join(' ') || undefined}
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
                aria-invalid={errorMsg ? 'true' : undefined}
                aria-describedby={[descId, errorMsg ? errorId : undefined].filter(Boolean).join(' ') || undefined}
                value={String(values[param.id])}
                onChange={(e) => setValue(param.id, e.target.value)}
                placeholder={param.placeholder}
              />
            )}

            {param.type === 'textarea' && (
              <Textarea
                id={fieldId}
                aria-invalid={errorMsg ? 'true' : undefined}
                aria-describedby={[descId, errorMsg ? errorId : undefined].filter(Boolean).join(' ') || undefined}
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

            {param.type === 'file' && (
              <div className="flex items-center gap-2">
                <Input
                  id={fieldId}
                  type="file"
                  aria-invalid={errorMsg && param.required && !paramFiles[param.id] ? 'true' : undefined}
                  aria-describedby={[descId, errorMsg ? errorId : undefined].filter(Boolean).join(' ') || undefined}
                  accept={param.accept}
                  onChange={(e) => {
                    const selected = e.target.files?.[0] || null;
                    setParamFiles((prev) => ({ ...prev, [param.id]: selected }));
                    setValue(param.id, selected ? selected.name : '');
                  }}
                />
              </div>
            )}
          </div>
        );
      })}

      {liveStatusText && (
        <div
          role="status"
          aria-live="polite"
          data-testid="tool-live-status"
          className="rounded-md border border-border/60 bg-muted/40 px-3 py-2 text-xs text-muted-foreground font-mono"
        >
          {liveStatusText}
        </div>
      )}

      {showApplyButton && errorMsg && (
        <div
          id={errorId}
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
        <Button
          data-testid="tool-primary-action"
          onClick={handleProcess}
          disabled={isProcessing}
          className="w-full mt-2"
          size="lg"
        >
          <Zap className="w-4 h-4 mr-2" aria-hidden="true" />
          {config.actionLabel || `Apply ${config.title}`}
        </Button>
      )}
    </div>
  );

  const headerAction =
    supportsBatch || ((file || batchMode) && config.params.length > 0 && hasModifiedParams) ? (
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

        {(file || batchMode) && config.params.length > 0 && (hasModifiedParams || hasSavedPreset) && (
          <Button
            type="button"
            variant="ghost"
            size="sm"
            data-testid="reset-defaults-btn"
            onClick={handleReset}
            className="text-muted-foreground"
          >
            <RotateCcw className="w-3.5 h-3.5 mr-1.5" aria-hidden="true" />
            Reset Defaults
          </Button>
        )}
      </div>
    ) : undefined;

  return (
    <ToolPageShell
      title={config.title}
      description={config.description}
      maxWidth="5xl"
      dropZone={batchMode && supportsBatch ? 'none' : 'when-empty'}
      showDownloadOutput={!batchMode}
      badge={config.badge}
      headerAction={headerAction}
    >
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
                  {config.id === 'image-overlay' && extraFilePreviewUrl && (
                    <img
                      src={extraFilePreviewUrl}
                      alt="Overlay preview"
                      className="pointer-events-none absolute max-w-[40%] max-h-[40%] object-contain transition-all duration-150"
                      style={{
                        opacity: Number(values.opacity ?? 0.9),
                        width: `${Math.max(10, Math.min(45, Math.round((Number(values.width ?? 180) / 1280) * 100)))}%`,
                        ...(values.position === 'top-left'
                          ? { top: `${Math.min(48, Number(values.margin ?? 24))}px`, left: `${Math.min(48, Number(values.margin ?? 24))}px` }
                          : values.position === 'bottom-left'
                          ? { bottom: '48px', left: `${Math.min(48, Number(values.margin ?? 24))}px` }
                          : values.position === 'bottom-right'
                          ? { bottom: '48px', right: `${Math.min(48, Number(values.margin ?? 24))}px` }
                          : values.position === 'center'
                          ? { top: '50%', left: '50%', transform: 'translate(-50%, -50%)' }
                          : { top: `${Math.min(48, Number(values.margin ?? 24))}px`, right: `${Math.min(48, Number(values.margin ?? 24))}px` }),
                      }}
                    />
                  )}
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

                <div className="flex items-center justify-between gap-2 flex-wrap text-xs text-muted-foreground px-1">
                  <div className="flex items-center gap-2 min-w-0 flex-1">
                    <span className="truncate font-mono text-foreground">{fileName}</span>
                    <span className="font-mono shrink-0">
                      {fileWidth > 0 ? `${fileWidth}×${fileHeight}` : ''}{fileDuration > 0 ? ` · ${formatTime(fileDuration)}` : ''}
                    </span>
                  </div>
                  <div className="flex items-center gap-1.5 shrink-0">
                    <input
                      ref={replaceVideoInputRef}
                      type="file"
                      accept="video/*"
                      tabIndex={-1}
                      aria-hidden="true"
                      className="hidden"
                      onChange={(e) => {
                        const next = e.target.files?.[0];
                        if (next) {
                          setErrorMsg(null);
                          setAnalysis(null);
                          void loadVideoFileIntoStore(next);
                        }
                        e.currentTarget.value = '';
                      }}
                    />
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      className="h-7 px-2 text-xs gap-1"
                      disabled={isProcessing}
                      onClick={() => replaceVideoInputRef.current?.click()}
                    >
                      <RefreshCw className="w-3 h-3" aria-hidden="true" />
                      <span>Replace File</span>
                    </Button>
                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      className="h-7 px-2 text-xs gap-1 text-muted-foreground hover:text-foreground"
                      disabled={isProcessing}
                      onClick={() => {
                        setErrorMsg(null);
                        setAnalysis(null);
                        clearFile();
                      }}
                    >
                      <X className="w-3.5 h-3.5" aria-hidden="true" />
                      <span>Clear</span>
                    </Button>
                  </div>
                </div>

                <MediaGuardBanner file={file} decodeFailed={fileDecodeFailed} />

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
                        aria-label={config.multiInput.label}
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
                      <div className="flex flex-wrap items-center gap-2 shrink-0">
                        {isSubtitleExtraFile && file && (
                          <Button
                            type="button"
                            variant="secondary"
                            size="sm"
                            disabled={whisperGenerating || isProcessing}
                            onClick={() => {
                              void handleGenerateLocalSrt();
                            }}
                          >
                            {whisperGenerating ? (
                              <Loader2 className="w-3.5 h-3.5 mr-1.5 animate-spin" aria-hidden="true" />
                            ) : (
                              <Cpu className="w-3.5 h-3.5 mr-1.5" aria-hidden="true" />
                            )}
                            {whisperGenerating ? 'Transcribing...' : 'Auto-Generate SRT (Whisper)'}
                          </Button>
                        )}
                        <Button
                          type="button"
                          variant="outline"
                          size="sm"
                          onClick={() => extraFileInputRef.current?.click()}
                        >
                          <Upload className="w-3.5 h-3.5 mr-1.5" aria-hidden="true" />
                          {extraFile ? 'Change File' : 'Upload File'}
                        </Button>
                      </div>
                      <input
                        ref={extraFileInputRef}
                        type="file"
                        aria-label={config.extraFile.label}
                        accept={config.extraFile.accept}
                        className="hidden"
                        onChange={(e) => {
                          const f = e.target.files?.[0] || null;
                          handleSelectExtraFile(f);
                          e.target.value = '';
                        }}
                      />
                    </div>
                    {extraFile && (
                      <div className="flex items-center justify-between gap-2 text-xs bg-muted/40 rounded px-2.5 py-1.5">
                        <div className="flex items-center gap-2 min-w-0">
                          {extraFilePreviewUrl && (
                            <img
                              src={extraFilePreviewUrl}
                              alt=""
                              className="w-7 h-7 rounded object-cover border border-border shrink-0 bg-muted"
                            />
                          )}
                          <span className="truncate font-mono">{extraFile.name} ({formatBytes(extraFile.size)})</span>
                        </div>
                        <Button
                          type="button"
                          variant="ghost"
                          size="icon"
                          aria-label="Remove secondary file"
                          className="h-6 w-6 shrink-0"
                          onClick={() => handleSelectExtraFile(null)}
                        >
                          <Trash2 className="w-3.5 h-3.5 text-muted-foreground hover:text-destructive" />
                        </Button>
                      </div>
                    )}
                    {isSubtitleExtraFile && whisperStatus && (
                      <div role="status" className="text-xs text-primary bg-primary/5 border border-primary/20 rounded px-2.5 py-1.5">
                        {whisperStatus}
                      </div>
                    )}
                    {isSubtitleExtraFile && parsedSubtitlePreview && (
                      <div className="rounded border border-border/60 bg-muted/30 p-2.5 space-y-1 text-xs">
                        {parsedSubtitlePreview.cues.length > 0 ? (
                          <>
                            <p className="font-medium text-foreground">
                              {parsedSubtitlePreview.cues.length} timed subtitle cue{parsedSubtitlePreview.cues.length === 1 ? '' : 's'} validated
                            </p>
                            <div className="space-y-0.5 font-mono text-[11px] text-muted-foreground max-h-24 overflow-y-auto">
                              {parsedSubtitlePreview.cues.slice(0, 3).map((cue) => (
                                <div key={cue.id} className="truncate">
                                  {formatTime(cue.start)}–{formatTime(cue.end)} · {cue.text}
                                </div>
                              ))}
                              {parsedSubtitlePreview.cues.length > 3 && (
                                <div>…and {parsedSubtitlePreview.cues.length - 3} more cue(s)</div>
                              )}
                            </div>
                          </>
                        ) : (
                          <p className="text-destructive">
                            No valid SRT/VTT subtitle cues detected in this file.
                          </p>
                        )}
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
    </ToolPageShell>
  );
}
