import { useState, useMemo } from 'react';
import { useShallow } from 'zustand/react/shallow';
import { useVideoStore } from '@/stores/videoStore';
import { ToolPageShell } from '@/components/tools/ToolPageShell';
import { runFFmpegCommand, formatBytes, formatTime } from '@/lib/ffmpeg';
import {
  COMPRESS_PRESETS,
  buildCompressArgs,
  calculateTargetBitrate,
  estimateCompressedSizeBytes,
} from '@/lib/standaloneToolBuilders';
import {
  TARGET_SIZE_PRESETS,
  buildTargetSizeCompressArgs,
  calculateTargetCompressionPlan,
  type TargetSizePreset,
} from '@/lib/compressPresets';
import { clearToolPreset, loadToolPreset, saveToolPreset } from '@/lib/toolPresetMemory';
import { Button } from '@/components/ui/button';
import { ToggleGroup, ToggleGroupItem } from '@/components/ui/toggle-group';

const COMPRESS_TOOL_MEMORY_ID = 'compress';

interface RestoredCompressSettings {
  preset: string;
  activeTargetPresetId: TargetSizePreset['id'] | null;
  customTargetMB: number;
  removeAudio: boolean;
  hasSavedPreset: boolean;
}

function restoreCompressSettings(defaultPreset: string): RestoredCompressSettings {
  const saved = loadToolPreset(COMPRESS_TOOL_MEMORY_ID);
  if (!saved) {
    return {
      preset: defaultPreset,
      activeTargetPresetId: null,
      customTargetMB: 10,
      removeAudio: false,
      hasSavedPreset: false,
    };
  }

  const savedMap = new Map(Object.entries(saved));
  const validPresetIds = new Set([...COMPRESS_PRESETS.map((p) => p.id), 'custom']);
  const savedPreset = savedMap.get('preset');
  const preset =
    typeof savedPreset === 'string' && validPresetIds.has(savedPreset)
      ? savedPreset
      : defaultPreset;

  const savedTarget = savedMap.get('activeTargetPresetId');
  const validTarget =
    typeof savedTarget === 'string'
      ? (TARGET_SIZE_PRESETS.find((tp) => tp.id === savedTarget)?.id ?? null)
      : null;

  const savedCustomMB = savedMap.get('customTargetMB');
  const customTargetMB =
    typeof savedCustomMB === 'number' && Number.isFinite(savedCustomMB)
      ? Math.max(1, Math.min(2048, Math.round(savedCustomMB)))
      : 10;

  const savedRemoveAudio = savedMap.get('removeAudio');
  const removeAudio = typeof savedRemoveAudio === 'boolean' ? savedRemoveAudio : false;

  return {
    preset,
    activeTargetPresetId: validTarget,
    customTargetMB,
    removeAudio,
    hasSavedPreset: true,
  };
}

export interface CompressToolProps {
  defaultPreset?: string;
  embedded?: boolean;
}

export default function CompressTool({ defaultPreset = 'balanced', embedded = false }: CompressToolProps = {}) {
  const { file, fileUrl, fileSize, fileDuration, outputUrl, outputSize, isProcessing } = useVideoStore(
    useShallow((s) => ({
      file: s.file,
      fileUrl: s.fileUrl,
      fileSize: s.fileSize,
      fileDuration: s.fileDuration,
      outputUrl: s.outputUrl,
      outputSize: s.outputSize,
      isProcessing: s.isProcessing,
    })),
  );
  const initialSettings = useMemo(() => restoreCompressSettings(defaultPreset), [defaultPreset]);
  const [preset, setPreset] = useState(initialSettings.preset);
  const [activeTargetPresetId, setActiveTargetPresetId] = useState<TargetSizePreset['id'] | null>(
    initialSettings.activeTargetPresetId,
  );
  const [customTargetMB, setCustomTargetMB] = useState(initialSettings.customTargetMB);
  const [removeAudio, setRemoveAudio] = useState(initialSettings.removeAudio);
  const [hasSavedPreset, setHasSavedPreset] = useState(initialSettings.hasSavedPreset);

  const isModifiedFromDefaults =
    preset !== defaultPreset ||
    activeTargetPresetId !== null ||
    customTargetMB !== 10 ||
    removeAudio;

  const handleResetDefaults = () => {
    setPreset(defaultPreset);
    setActiveTargetPresetId(null);
    setCustomTargetMB(10);
    setRemoveAudio(false);
    clearToolPreset(COMPRESS_TOOL_MEMORY_ID);
    setHasSavedPreset(false);
  };

  const activeTargetPreset = useMemo(
    () => TARGET_SIZE_PRESETS.find((p) => p.id === activeTargetPresetId) ?? null,
    [activeTargetPresetId],
  );

  const targetPlan = useMemo(() => {
    if (!activeTargetPreset) return null;
    return calculateTargetCompressionPlan(
      activeTargetPreset.targetMb,
      fileDuration,
      fileSize,
      removeAudio,
    );
  }, [activeTargetPreset, fileDuration, fileSize, removeAudio]);

  const selectedPreset = useMemo(
    () => COMPRESS_PRESETS.find((p) => p.id === preset),
    [preset]
  );

  const targetMB = activeTargetPreset
    ? activeTargetPreset.targetMb
    : preset === 'custom'
      ? customTargetMB
      : selectedPreset?.targetMB;

  const bitratePreview = useMemo(() => {
    if (targetPlan && fileDuration > 0.1) {
      return {
        videoBitrateKbps: targetPlan.targetVideoBitrateKbps,
        audioBitrateKbps: targetPlan.targetAudioBitrateKbps,
        maxHeight: targetPlan.recommendedMaxHeight ?? undefined,
        usedTargetSize: true,
      };
    }
    if (!targetMB || !fileDuration || fileDuration <= 0.1) return null;
    return calculateTargetBitrate(targetMB, fileDuration, removeAudio);
  }, [targetPlan, targetMB, fileDuration, removeAudio]);

  const estimatedBytes = useMemo(() => {
    if (targetPlan) {
      return targetPlan.estimatedOutputBytes;
    }
    return estimateCompressedSizeBytes({
      presetId: preset,
      durationSec: fileDuration,
      originalSizeBytes: fileSize,
      customTargetMB,
      removeAudio,
    });
  }, [targetPlan, preset, fileDuration, fileSize, customTargetMB, removeAudio]);

  const estimatedSavingsPct =
    fileSize > 0 ? Math.max(0, Math.round(((fileSize - estimatedBytes) / fileSize) * 100)) : 0;

  const actualSavingsPct =
    fileSize > 0 && outputSize > 0 ? Math.round(((fileSize - outputSize) / fileSize) * 100) : null;

  const alreadyUnderTarget = targetPlan
    ? targetPlan.alreadyUnderTarget
    : targetMB !== undefined && fileSize > 0 && fileSize <= targetMB * 1024 * 1024;

  const handleCompress = async () => {
    if (!file) return;
    if (
      saveToolPreset(COMPRESS_TOOL_MEMORY_ID, {
        preset,
        activeTargetPresetId: activeTargetPresetId ?? '',
        customTargetMB,
        removeAudio,
      })
    ) {
      setHasSavedPreset(true);
    }
    const { args, outputFileName } = targetPlan
      ? buildTargetSizeCompressArgs(targetPlan, fileDuration, removeAudio)
      : buildCompressArgs({
          presetId: preset,
          durationSec: fileDuration,
          originalSizeBytes: fileSize,
          customTargetMB,
          removeAudio,
        });
    useVideoStore.getState().setProcessing(true, 'Compressing video...');
    await runFFmpegCommand(file, args, outputFileName, {
      label: 'Compressing video...',
    });
  };

  return (
    <ToolPageShell
      title="Compress Video"
      description="Hit exact target file sizes for Discord, WhatsApp & Email or compress by quality"
      hideHeader={embedded}
    >
      {file && fileUrl && (
        <>
          <div className="rounded-lg bg-card border border-border p-4 grid grid-cols-2 sm:grid-cols-4 gap-3 text-sm">
            <div>
              <span className="text-xs text-muted-foreground block">Original Size</span>
              <span className="font-mono font-medium text-foreground">{formatBytes(fileSize)}</span>
            </div>
            <div>
              <span className="text-xs text-muted-foreground block">Duration</span>
              <span className="font-mono font-medium text-foreground">
                {fileDuration > 0 ? formatTime(fileDuration) : '—'}
              </span>
            </div>
            <div>
              <span className="text-xs text-muted-foreground block">Est. Output</span>
              <span className="font-mono font-medium text-foreground">{formatBytes(estimatedBytes)}</span>
            </div>
            <div>
              <span className="text-xs text-muted-foreground block">Est. Savings</span>
              <span className="font-mono font-medium text-emerald-600 dark:text-emerald-400">
                {estimatedSavingsPct > 0 ? `~${estimatedSavingsPct}% smaller` : 'Minimal'}
              </span>
            </div>
          </div>

          <div className="space-y-3">
            {/* One-Click Target-Size Presets */}
            <div className="rounded-lg bg-card border border-border p-3.5 space-y-2.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                  One-Click Target Size
                </span>
                <div className="flex items-center gap-2">
                  {activeTargetPreset && (
                    <button
                      type="button"
                      onClick={() => setActiveTargetPresetId(null)}
                      className="min-h-[24px] px-2 rounded text-xs text-muted-foreground hover:text-foreground underline underline-offset-2 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                    >
                      Clear target
                    </button>
                  )}
                  {(isModifiedFromDefaults || hasSavedPreset) && (
                    <button
                      type="button"
                      data-testid="compress-reset-defaults-btn"
                      onClick={handleResetDefaults}
                      className="min-h-[24px] px-2 rounded text-xs text-muted-foreground hover:text-foreground underline underline-offset-2 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                    >
                      Reset Defaults
                    </button>
                  )}
                </div>
              </div>
              <div
                role="group"
                aria-label="One-click target file size presets"
                className="flex flex-wrap gap-2"
              >
                {TARGET_SIZE_PRESETS.map((tp) => {
                  const isActive = activeTargetPresetId === tp.id;
                  return (
                    <button
                      key={tp.id}
                      type="button"
                      data-testid={`target-preset-${tp.id}`}
                      aria-pressed={isActive}
                      onClick={() => setActiveTargetPresetId(isActive ? null : tp.id)}
                      className={`min-h-[32px] min-w-[32px] px-3 py-1.5 rounded-md border text-xs font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring ${
                        isActive
                          ? 'border-primary bg-primary/15 text-foreground ring-1 ring-primary/30'
                          : 'border-border bg-surface-elevated text-foreground hover:border-muted-foreground'
                      }`}
                    >
                      {tp.label}
                    </button>
                  );
                })}
              </div>
              {activeTargetPreset && targetPlan && (
                <div
                  role="status"
                  aria-live="polite"
                  data-testid="target-preset-status"
                  className="rounded-md border border-border/80 bg-muted/30 px-3 py-2 text-xs text-foreground"
                >
                  {targetPlan.alreadyUnderTarget ? (
                    <span>
                      Already under {activeTargetPreset.targetMb} MB — no re-encoding needed unless you want it smaller.
                    </span>
                  ) : (
                    <span>
                      <strong>{activeTargetPreset.label}:</strong> Est. output{' '}
                      <span className="font-mono">{formatBytes(targetPlan.estimatedOutputBytes)}</span> ·{' '}
                      <span className="font-mono">
                        {targetPlan.targetVideoBitrateKbps} kbps video
                        {targetPlan.targetAudioBitrateKbps > 0
                          ? ` + ${targetPlan.targetAudioBitrateKbps} kbps audio`
                          : ' (muted)'}
                      </span>
                      {targetPlan.recommendedMaxHeight
                        ? ` · auto-scale ≤${targetPlan.recommendedMaxHeight}p`
                        : ''}
                    </span>
                  )}
                </div>
              )}
            </div>

            <ToggleGroup
              type="single"
              variant="unstyled"
              size="none"
              value={activeTargetPresetId ? '' : preset}
              onValueChange={(v) => {
                if (v) {
                  setActiveTargetPresetId(null);
                  setPreset(v);
                }
              }}
              aria-label="Compression preset"
              className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3 items-stretch justify-start"
            >
              {COMPRESS_PRESETS.map((p) => (
                <ToggleGroupItem
                  key={p.id}
                  value={p.id}
                  className={`flex flex-col items-start justify-start text-left rounded-lg border p-3.5 transition-all ${
                    preset === p.id
                      ? 'border-primary bg-primary/5 ring-1 ring-primary/20'
                      : 'border-border bg-card hover:border-muted-foreground'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2 w-full">
                    <p className="font-medium text-sm">{p.label}</p>
                    {p.badge && (
                      <span className="text-[11px] font-mono px-1.5 py-0.5 rounded bg-surface-elevated border border-border text-muted-foreground">
                        {p.badge}
                      </span>
                    )}
                  </div>
                  <p className="text-xs text-muted-foreground mt-1">{p.desc}</p>
                </ToggleGroupItem>
              ))}

              <ToggleGroupItem
                value="custom"
                className={`flex flex-col items-start justify-start text-left rounded-lg border p-3.5 transition-all ${
                  preset === 'custom'
                    ? 'border-primary bg-primary/5 ring-1 ring-primary/20'
                    : 'border-border bg-card hover:border-muted-foreground'
                }`}
              >
                <div className="flex items-center justify-between gap-2 w-full">
                  <p className="font-medium text-sm">Custom Target Size</p>
                  <span className="text-[11px] font-mono px-1.5 py-0.5 rounded bg-surface-elevated border border-border text-muted-foreground">
                    {customTargetMB} MB
                  </span>
                </div>
                <p className="text-xs text-muted-foreground mt-1">
                  Pick any exact MB cap using calculated bitrate
                </p>
              </ToggleGroupItem>
            </ToggleGroup>

            {!activeTargetPreset && preset === 'custom' && (
              <div className="rounded-lg bg-card border border-border p-4 flex flex-wrap items-center gap-4">
                <label htmlFor="compress-target-mb" className="text-sm font-medium">
                  Target Size (MB)
                </label>
                <input
                  id="compress-target-mb"
                  type="number"
                  min={1}
                  max={2048}
                  step={1}
                  value={customTargetMB}
                  onChange={(e) => setCustomTargetMB(Math.max(1, Number(e.target.value) || 1))}
                  className="w-28 bg-surface-elevated border border-border rounded-md px-3 py-1.5 font-mono text-sm"
                />
                <span className="text-xs text-muted-foreground">
                  Includes 6% MP4 container margin so uploads stay under limit
                </span>
              </div>
            )}

            <div className="rounded-lg bg-card border border-border p-4 flex flex-wrap items-center justify-between gap-3 text-sm">
              <label className="flex items-center gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={removeAudio}
                  onChange={(e) => setRemoveAudio(e.target.checked)}
                  className="rounded accent-primary"
                />
                <span>Remove audio track (saves extra space)</span>
              </label>

              {bitratePreview && (
                <span className="text-xs font-mono text-muted-foreground">
                  Target: {bitratePreview.videoBitrateKbps} kbps video
                  {bitratePreview.audioBitrateKbps > 0 ? ` + ${bitratePreview.audioBitrateKbps} kbps audio` : ' (muted)'}
                  {bitratePreview.maxHeight ? ` · auto-scale ≤${bitratePreview.maxHeight}p` : ''}
                </span>
              )}
            </div>

            {alreadyUnderTarget && !activeTargetPreset && (
              <div className="rounded-lg border border-amber-500/30 bg-amber-500/10 p-3 text-xs text-amber-700 dark:text-amber-300">
                Your video ({formatBytes(fileSize)}) is already smaller than the {targetMB} MB target. You can still compress to shrink it further.
              </div>
            )}
          </div>

          <Button
            onClick={handleCompress}
            disabled={isProcessing}
            className="w-full bg-primary hover:bg-primary/90 text-primary-foreground"
          >
            Compress Video
          </Button>
          {outputUrl && actualSavingsPct !== null && (
            <div className="rounded-lg border border-emerald-500/30 bg-emerald-500/10 p-3 text-sm flex flex-wrap items-center justify-between gap-2">
              <span className="font-medium text-emerald-700 dark:text-emerald-300">
                {formatBytes(fileSize)} → {formatBytes(outputSize)}
              </span>
              <span className="font-mono text-xs font-semibold text-emerald-700 dark:text-emerald-300">
                {actualSavingsPct >= 0
                  ? `${actualSavingsPct}% smaller (${formatBytes(Math.max(0, fileSize - outputSize))} saved)`
                  : `${Math.abs(actualSavingsPct)}% larger than source`}
              </span>
            </div>
          )}
        </>
      )}
    </ToolPageShell>
  );
}
