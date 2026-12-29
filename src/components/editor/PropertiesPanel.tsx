import { Suspense, useEffect, useId, useRef, useState } from 'react';
import { useShallow } from 'zustand/react/shallow';
import {
  useEditorStore,
  isMediaFileOffline,
  DEFAULT_CLIP_TRANSFORM,
  type ClipColorLabel,
  type TextClipConfig,
} from '@/stores/editorStore';
import { KeyframePropertyEditor } from './KeyframeTimeline';
import { LazySilenceRemovalModal, prefetchSilenceRemovalModal } from './lazyPanels';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Slider } from '@/components/ui/slider';
import { Switch } from '@/components/ui/switch';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Button, IconButton } from '@/components/ui/button';
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from '@/components/ui/collapsible';
import { ToggleGroup, ToggleGroupItem } from '@/components/ui/toggle-group';
import {
  Trash2, Plus, RotateCcw, FlipHorizontal2, FlipVertical2,
  AlignLeft, AlignCenter, AlignRight, Sparkles, Lock, Unlock, Copy, ClipboardCopy, ClipboardPaste, VolumeX, Volume2, Scissors, EyeOff, Eye, X,
} from 'lucide-react';
import { toast } from 'sonner';
import {
  clampTransitionDuration,
  getTransitionLabel,
  normalizeTransitionType,
  TRANSITION_DURATION_PRESETS,
  TRANSITION_PRESETS,
  type TransitionType,
} from '@/lib/transitions';
import { cn } from '@/lib/utils';
import { parseTimecodeInput } from '@/lib/frameSnapshot';
import { clampClipSpeed } from '@/lib/clipSpeed';
import { SPEED_PRESETS } from '@/lib/speedUtils';
import { TEXT_PRESETS as QUICK_TEXT_PRESETS } from '@/lib/textPresets';
import {
  COLOR_PRESETS,
  detectActiveColorPresetId,
  isColorLookFilter,
} from '@/lib/colorPresets';

function clampAudioFade(seconds: number, clipDuration: number): number {
  if (!Number.isFinite(seconds) || seconds <= 0) return 0;
  const safeDuration = Number.isFinite(clipDuration) && clipDuration > 0 ? clipDuration : 0;
  return Number(Math.min(seconds, safeDuration / 2).toFixed(2));
}

function formatTimingValue(seconds: number): string {
  if (!Number.isFinite(seconds) || seconds < 0) return '0.00';
  if (seconds >= 60) {
    const mins = Math.floor(seconds / 60);
    const secs = (seconds % 60).toFixed(2).padStart(5, '0');
    return `${mins}:${secs}`;
  }
  return seconds.toFixed(2);
}

interface TimecodeFieldProps {
  id: string;
  label: string;
  nudgeLabel: string;
  value: number;
  min: number;
  max: number;
  fps: number;
  disabled: boolean;
  testIdPrefix: string;
  onCommit: (nextSeconds: number) => void;
}

function TimecodeField({
  id,
  label,
  nudgeLabel,
  value,
  min,
  max,
  fps,
  disabled,
  testIdPrefix,
  onCommit,
}: TimecodeFieldProps) {
  const safeFps = Number.isFinite(fps) && fps > 0 ? fps : 30;
  const frameStep = 1 / safeFps;
  const [draft, setDraft] = useState(() => formatTimingValue(value));
  const [focused, setFocused] = useState(false);

  useEffect(() => {
    if (!focused) {
      setDraft(formatTimingValue(value));
    }
  }, [value, focused]);

  const commitValue = (raw: string) => {
    const parsed = parseTimecodeInput(raw, safeFps, max);
    if (parsed === null) {
      setDraft(formatTimingValue(value));
      return;
    }
    const clamped = Number(Math.max(min, Math.min(max, parsed)).toFixed(3));
    setDraft(formatTimingValue(clamped));
    if (Math.abs(clamped - value) > 0.0005) {
      onCommit(clamped);
    }
  };

  const nudge = (direction: -1 | 1) => {
    if (disabled) return;
    const next = Number(Math.max(min, Math.min(max, value + direction * frameStep)).toFixed(3));
    setDraft(formatTimingValue(next));
    if (Math.abs(next - value) > 0.0005) {
      onCommit(next);
    }
  };

  return (
    <div>
      <Label htmlFor={id} className="text-3xs font-normal text-muted-foreground block mb-1">
        {label}
      </Label>
      <div className="flex items-center gap-1">
        <Button
          type="button"
          variant="outline"
          size="sm"
          disabled={disabled || value <= min + 0.0005}
          aria-label={`Nudge ${nudgeLabel} back 1 frame`}
          data-testid={`${testIdPrefix}-dec`}
          title={`−1 frame (${Math.round(frameStep * 1000)}ms)`}
          onClick={() => nudge(-1)}
          className="h-7 w-7 min-h-[24px] min-w-[24px] p-0 text-xs font-mono shrink-0"
        >
          −
        </Button>
        <Input
          id={id}
          type="text"
          inputMode="decimal"
          role="spinbutton"
          aria-valuenow={Number(value.toFixed(3))}
          aria-valuemin={min}
          aria-valuemax={max}
          aria-valuetext={`${formatTimingValue(value)} seconds`}
          data-testid={`${testIdPrefix}-input`}
          disabled={disabled}
          value={draft}
          onFocus={() => setFocused(true)}
          onChange={(e) => setDraft(e.target.value)}
          onBlur={() => {
            setFocused(false);
            commitValue(draft);
          }}
          onKeyDown={(e) => {
            if (e.key === 'Enter') {
              e.preventDefault();
              e.stopPropagation();
              commitValue(draft);
              e.currentTarget.blur();
            } else if (e.key === 'Escape') {
              e.preventDefault();
              e.stopPropagation();
              setDraft(formatTimingValue(value));
              e.currentTarget.blur();
            } else if (e.key === 'ArrowUp') {
              e.preventDefault();
              nudge(1);
            } else if (e.key === 'ArrowDown') {
              e.preventDefault();
              nudge(-1);
            }
          }}
          placeholder="0:00.00"
          className="h-7 text-xs font-mono text-center px-1.5 min-w-0"
        />
        <Button
          type="button"
          variant="outline"
          size="sm"
          disabled={disabled || value >= max - 0.0005}
          aria-label={`Nudge ${nudgeLabel} forward 1 frame`}
          data-testid={`${testIdPrefix}-inc`}
          title={`+1 frame (${Math.round(frameStep * 1000)}ms)`}
          onClick={() => nudge(1)}
          className="h-7 w-7 min-h-[24px] min-w-[24px] p-0 text-xs font-mono shrink-0"
        >
          +
        </Button>
      </div>
    </div>
  );
}

const TEXT_FONT_FAMILIES = [
  { label: 'Inter (Sans)', value: 'Inter, system-ui, sans-serif' },
  { label: 'Poppins (Display)', value: 'Poppins, system-ui, sans-serif' },
  { label: 'Georgia (Serif)', value: 'Georgia, serif' },
  { label: 'JetBrains Mono', value: 'ui-monospace, SFMono-Regular, monospace' },
];

const TEXT_PRESETS: Array<{ value: NonNullable<TextClipConfig['preset']>; label: string }> = [
  { value: 'title', label: 'Title' },
  { value: 'subtitle', label: 'Subtitle' },
  { value: 'lower-third', label: 'Lower Third' },
  { value: 'callout', label: 'Callout' },
];

const CLIP_COLORS = [
  { value: 'hsl(217 91% 60%)', name: 'Blue' },
  { value: 'hsl(262 83% 58%)', name: 'Purple' },
  { value: 'hsl(142 71% 45%)', name: 'Green' },
  { value: 'hsl(38 92% 50%)', name: 'Amber' },
  { value: 'hsl(340 82% 52%)', name: 'Rose' },
  { value: 'hsl(188 86% 43%)', name: 'Cyan' },
];

const CLIP_COLOR_LABEL_SWATCHES: Array<{ value: ClipColorLabel; name: string; swatchClass: string }> = [
  { value: 'default', name: 'Default', swatchClass: 'bg-muted-foreground/40' },
  { value: 'blue', name: 'Blue', swatchClass: 'bg-blue-500' },
  { value: 'emerald', name: 'Emerald', swatchClass: 'bg-emerald-500' },
  { value: 'amber', name: 'Amber', swatchClass: 'bg-amber-500' },
  { value: 'rose', name: 'Rose', swatchClass: 'bg-rose-500' },
  { value: 'violet', name: 'Violet', swatchClass: 'bg-violet-500' },
];

const AVAILABLE_FILTERS: Array<{
  type: string;
  label: string;
  defaults: Record<string, string | number | boolean>;
}> = [
  { type: 'blur', label: 'Blur', defaults: { intensity: 5 } },
  { type: 'sharpen', label: 'Sharpen', defaults: { intensity: 3 } },
  { type: 'color-adjust', label: 'Color Grade', defaults: { brightness: 0, contrast: 1.15, saturation: 1.1 } },
  { type: 'vignette', label: 'Vignette', defaults: { intensity: 0.5 } },
  { type: 'vintage', label: 'Vintage', defaults: {} },
  { type: 'sepia', label: 'Sepia', defaults: {} },
  { type: 'grayscale', label: 'Black & White', defaults: {} },
  { type: 'hue-shift', label: 'Hue Shift', defaults: { value: 30 } },
  { type: 'fade-in', label: 'Fade In', defaults: { duration: 1 } },
  { type: 'fade-out', label: 'Fade Out', defaults: { duration: 1 } },
  { type: 'denoise', label: 'Denoise', defaults: { strength: 5 } },
  { type: 'pixelate', label: 'Pixelate', defaults: { size: 10 } },
];

interface PlayheadTrimButtonsProps {
  clipId: string;
  startOnTimeline: number;
  duration: number;
  isLocked: boolean;
}

function computePlayheadActionsAvailability(
  playhead: number,
  startOnTimeline: number,
  duration: number,
  isLocked: boolean,
) {
  const clampedPlayhead = Math.max(0, Math.round((Number.isFinite(playhead) ? playhead : 0) * 1000) / 1000);
  return {
    canMove: !isLocked && Math.abs(clampedPlayhead - startOnTimeline) > 1e-6,
    canStart:
      !isLocked &&
      playhead > startOnTimeline + 0.0005 &&
      playhead < startOnTimeline + duration - 0.1,
    canEnd:
      !isLocked &&
      playhead > startOnTimeline + 0.1 &&
      playhead < startOnTimeline + duration - 0.0005,
  };
}

function PlayheadTrimButtons({
  clipId,
  startOnTimeline,
  duration,
  isLocked,
}: PlayheadTrimButtonsProps) {
  const moveBtnRef = useRef<HTMLButtonElement | null>(null);
  const startBtnRef = useRef<HTMLButtonElement | null>(null);
  const endBtnRef = useRef<HTMLButtonElement | null>(null);
  const { moveClipToPlayhead, trimClipStartToPlayhead, trimClipEndToPlayhead } = useEditorStore(
    useShallow((s) => ({
      moveClipToPlayhead: s.moveClipToPlayhead,
      trimClipStartToPlayhead: s.trimClipStartToPlayhead,
      trimClipEndToPlayhead: s.trimClipEndToPlayhead,
    })),
  );

  useEffect(() => {
    const syncAvailability = (playhead: number) => {
      const next = computePlayheadActionsAvailability(
        playhead,
        startOnTimeline,
        duration,
        isLocked,
      );
      if (moveBtnRef.current) moveBtnRef.current.disabled = !next.canMove;
      if (startBtnRef.current) startBtnRef.current.disabled = !next.canStart;
      if (endBtnRef.current) endBtnRef.current.disabled = !next.canEnd;
    };

    syncAvailability(useEditorStore.getState().playhead);
    return useEditorStore.subscribe((state, prev) => {
      if (state.playhead !== prev.playhead) {
        syncAvailability(state.playhead);
      }
    });
  }, [startOnTimeline, duration, isLocked]);

  return (
    <div
      role="group"
      aria-label="Trim or move clip to playhead"
      className="flex flex-wrap items-center gap-1"
    >
      <Button
        ref={moveBtnRef}
        type="button"
        variant="outline"
        size="sm"
        disabled={isLocked}
        data-testid="move-to-playhead-btn"
        title="Move clip start position to the current playhead"
        aria-label="Move to Playhead"
        className="h-6 min-h-[24px] min-w-[24px] px-2 text-3xs"
        onClick={() => {
          if (moveBtnRef.current?.disabled) return;
          if (moveClipToPlayhead(clipId)) {
            toast.success('Moved clip to playhead');
          }
        }}
      >
        Move to Playhead
      </Button>
      <Button
        ref={startBtnRef}
        type="button"
        variant="outline"
        size="sm"
        disabled={isLocked}
        data-testid="trim-start-to-playhead-btn"
        title="Trim clip start to playhead ([) — press Q for ripple trim"
        aria-label="Trim Start to Playhead"
        className="h-6 min-h-[24px] min-w-[24px] px-2 text-3xs"
        onClick={() => {
          if (startBtnRef.current?.disabled) return;
          if (trimClipStartToPlayhead(clipId, false)) {
            toast.success('Trimmed clip start to playhead');
          }
        }}
      >
        Trim Start ([)
      </Button>
      <Button
        ref={endBtnRef}
        type="button"
        variant="outline"
        size="sm"
        disabled={isLocked}
        data-testid="trim-end-to-playhead-btn"
        title="Trim clip end to playhead (]) — press W for ripple trim"
        aria-label="Trim End to Playhead"
        className="h-6 min-h-[24px] min-w-[24px] px-2 text-3xs"
        onClick={() => {
          if (endBtnRef.current?.disabled) return;
          if (trimClipEndToPlayhead(clipId, false)) {
            toast.success('Trimmed clip end to playhead');
          }
        }}
      >
        Trim End (])
      </Button>
    </div>
  );
}

export function PropertiesPanel() {
  const baseId = useId();
  const {
    selection, clips, tracks, mediaFiles, fps, toggleTrackLock, updateClip, updateClipTransform,
    addFilterToClip, applyColorPresetToClip, removeFilterFromClip, clearClipFilters, setClipOpacity, setClipVolume, setClipSpeed, setClipTransition, applyTransitionToTrack,
    duplicateClip, detachAudioFromClip, setClipColorLabel, setSelectedClipsColorLabel, selectClipsByColorLabel, setSelectedClipsMuted, toggleSelectedClipsDisabled,
    copiedClipAttributes, copyClipAttributes, pasteClipAttributes, applyTextPresetToClip,
    closeGapBeforeClip, closeAllGapsOnTrack, setPlayhead, selectClipsOnTrack, setInOutToClip, resetClipTrim,
    deleteSelected, rippleDeleteSelected, clearSelection,
  } = useEditorStore(
    useShallow((s) => ({
      selection: s.selection,
      clips: s.clips,
      tracks: s.tracks,
      mediaFiles: s.mediaFiles,
      fps: s.fps,
      toggleTrackLock: s.toggleTrackLock,
      updateClip: s.updateClip,
      updateClipTransform: s.updateClipTransform,
      addFilterToClip: s.addFilterToClip,
      applyColorPresetToClip: s.applyColorPresetToClip,
      removeFilterFromClip: s.removeFilterFromClip,
      clearClipFilters: s.clearClipFilters,
      setClipOpacity: s.setClipOpacity,
      setClipVolume: s.setClipVolume,
      setClipSpeed: s.setClipSpeed,
      setClipTransition: s.setClipTransition,
      applyTransitionToTrack: s.applyTransitionToTrack,
      duplicateClip: s.duplicateClip,
      detachAudioFromClip: s.detachAudioFromClip,
      setClipColorLabel: s.setClipColorLabel,
      setSelectedClipsColorLabel: s.setSelectedClipsColorLabel,
      selectClipsByColorLabel: s.selectClipsByColorLabel,
      setSelectedClipsMuted: s.setSelectedClipsMuted,
      toggleSelectedClipsDisabled: s.toggleSelectedClipsDisabled,
      copiedClipAttributes: s.copiedClipAttributes,
      copyClipAttributes: s.copyClipAttributes,
      pasteClipAttributes: s.pasteClipAttributes,
      applyTextPresetToClip: s.applyTextPresetToClip,
      closeGapBeforeClip: s.closeGapBeforeClip,
      closeAllGapsOnTrack: s.closeAllGapsOnTrack,
      setPlayhead: s.setPlayhead,
      selectClipsOnTrack: s.selectClipsOnTrack,
      setInOutToClip: s.setInOutToClip,
      resetClipTrim: s.resetClipTrim,
      deleteSelected: s.deleteSelected,
      rippleDeleteSelected: s.rippleDeleteSelected,
      clearSelection: s.clearSelection,
    }))
  );
  const [showFilterPicker, setShowFilterPicker] = useState(false);
  const [showSilenceModal, setShowSilenceModal] = useState(false);
  const [attributeFeedback, setAttributeFeedback] = useState('');

  const selectedClip = selection.length === 1 ? clips[selection[0]] : null;

  if (!selectedClip) {
    if (selection.length === 0) {
      return (
        <div className="h-full flex flex-col bg-card">
          <div className="px-3 py-2 border-b border-border">
            <span className="text-xs font-semibold text-muted-foreground uppercase tracking-wider">Inspector</span>
          </div>
          <div className="flex-1 flex flex-col items-center justify-center gap-3 text-muted-foreground text-xs px-4 text-center">
            <span>Select a clip on the timeline to inspect transform, audio, filters, and keyframes.</span>
          </div>
        </div>
      );
    }

    const selectedClipItems = selection
      .map((id) => (Object.hasOwn(clips, id) ? clips[id] : undefined))
      .filter((c): c is NonNullable<typeof c> => Boolean(c));
    const unlockedClips = selectedClipItems.filter(
      (c) => !tracks.find((t) => t.id === c.trackId)?.locked,
    );
    const lockedCount = selectedClipItems.length - unlockedClips.length;
    const hasUnlockedSelection = unlockedClips.length > 0;
    const combinedDuration = selectedClipItems.reduce((sum, c) => sum + (c.duration || 0), 0);
    const allUnlockedMuted = hasUnlockedSelection && unlockedClips.every((c) => Boolean(c.muted));
    const allUnlockedDisabled = hasUnlockedSelection && unlockedClips.every((c) => Boolean(c.disabled));
    const sharedColorLabel: ClipColorLabel | null =
      hasUnlockedSelection &&
      unlockedClips.every((c) => (c.colorLabel ?? 'default') === (unlockedClips[0].colorLabel ?? 'default'))
        ? (unlockedClips[0].colorLabel ?? 'default')
        : null;

    return (
      <div className="h-full flex flex-col bg-card">
        <div className="px-3 py-2 border-b border-border flex items-center justify-between">
          <span className="text-xs font-semibold text-muted-foreground uppercase tracking-wider">Inspector</span>
          <span className="text-3xs font-mono text-muted-foreground uppercase">MULTI</span>
        </div>

        <div className="flex-1 p-3 overflow-y-auto space-y-3 text-xs">
          <div
            data-testid="multi-clip-selection-card"
            className="rounded-md border border-border bg-muted/20 p-3 space-y-3"
          >
            <div className="flex items-center justify-between gap-2">
              <div>
                <p className="text-xs font-semibold text-foreground" data-testid="multi-clip-count">
                  {selection.length} clips selected
                </p>
                <p className="text-3xs font-mono text-muted-foreground" data-testid="multi-clip-duration">
                  Combined duration: {formatTimingValue(combinedDuration)}s
                </p>
              </div>
              <Button
                type="button"
                variant="ghost"
                size="sm"
                data-testid="multi-clear-selection-btn"
                aria-label="Clear Selection"
                title="Clear selection (Esc)"
                className="h-7 min-h-[24px] min-w-[24px] px-2 text-3xs gap-1"
                onClick={() => clearSelection()}
              >
                <X className="w-3 h-3" aria-hidden="true" />
                Clear Selection
              </Button>
            </div>

            {lockedCount > 0 && (
              <div
                role="status"
                data-testid="multi-locked-note"
                className="flex items-center gap-1.5 px-2 py-1.5 rounded border border-amber-500/40 bg-amber-500/10 text-amber-300 text-3xs"
              >
                <Lock className="w-3 h-3 flex-shrink-0" aria-hidden="true" />
                <span>
                  {lockedCount} {lockedCount === 1 ? 'clip' : 'clips'} on locked tracks will be skipped
                </span>
              </div>
            )}

            <div className="flex flex-wrap items-center gap-1.5">
              <Button
                type="button"
                variant={allUnlockedMuted ? 'secondary' : 'outline'}
                size="sm"
                disabled={!hasUnlockedSelection}
                aria-pressed={allUnlockedMuted}
                data-testid="multi-mute-btn"
                className="h-7 min-h-[24px] min-w-[24px] px-2 text-3xs gap-1"
                onClick={() => {
                  const nextMuted = !allUnlockedMuted;
                  const count = setSelectedClipsMuted(nextMuted);
                  if (count > 0) {
                    const msg = `${nextMuted ? 'Muted' : 'Unmuted'} ${count} ${count === 1 ? 'clip' : 'clips'}`;
                    setAttributeFeedback(msg);
                    toast.success(msg);
                  }
                }}
              >
                {allUnlockedMuted ? (
                  <Volume2 className="w-3 h-3" aria-hidden="true" />
                ) : (
                  <VolumeX className="w-3 h-3" aria-hidden="true" />
                )}
                {allUnlockedMuted ? 'Unmute All' : 'Mute All'}
              </Button>

              <Button
                type="button"
                variant={allUnlockedDisabled ? 'secondary' : 'outline'}
                size="sm"
                disabled={!hasUnlockedSelection}
                aria-pressed={allUnlockedDisabled}
                data-testid="multi-disable-btn"
                title="Disable / Enable selected unlocked clips (Shift+E)"
                className="h-7 min-h-[24px] min-w-[24px] px-2 text-3xs gap-1"
                onClick={() => toggleSelectedClipsDisabled()}
              >
                {allUnlockedDisabled ? (
                  <Eye className="w-3 h-3" aria-hidden="true" />
                ) : (
                  <EyeOff className="w-3 h-3" aria-hidden="true" />
                )}
                {allUnlockedDisabled ? 'Enable All' : 'Disable All'}
              </Button>

              <Button
                type="button"
                variant="outline"
                size="sm"
                disabled={!copiedClipAttributes || !hasUnlockedSelection}
                data-testid="paste-attributes-btn"
                className="h-7 min-h-[24px] min-w-[24px] px-2 text-3xs gap-1"
                title="Paste copied attributes to selected unlocked clips (Ctrl/Cmd+Shift+V)"
                aria-label="Paste Attributes"
                onClick={() => {
                  const count = pasteClipAttributes();
                  if (count > 0) {
                    const msg = `Pasted attributes to ${count} ${count === 1 ? 'clip' : 'clips'}`;
                    setAttributeFeedback(msg);
                    toast.success(msg);
                  }
                }}
              >
                <ClipboardPaste className="w-3 h-3" aria-hidden="true" />
                Paste Attributes
              </Button>
            </div>

            <div className="space-y-1.5 pt-2 border-t border-border/60">
              <span className="text-3xs font-normal text-muted-foreground block">Color Label</span>
              <div
                role="group"
                aria-label="Bulk clip color label"
                className="flex flex-wrap items-center gap-1.5"
              >
                {CLIP_COLOR_LABEL_SWATCHES.map((swatch) => {
                  const isActive = sharedColorLabel === swatch.value;
                  return (
                    <button
                      key={swatch.value}
                      type="button"
                      disabled={!hasUnlockedSelection}
                      aria-label={`Set color label to ${swatch.name}`}
                      aria-pressed={isActive}
                      data-testid={`multi-color-label-${swatch.value}`}
                      title={swatch.value === 'default' ? 'Clear color label' : swatch.name}
                      onClick={() => {
                        const count = setSelectedClipsColorLabel(swatch.value);
                        if (count > 0) {
                          const msg = `Updated color label on ${count} ${count === 1 ? 'clip' : 'clips'}`;
                          setAttributeFeedback(msg);
                        }
                      }}
                      className={cn(
                        'h-6 w-6 min-h-[24px] min-w-[24px] rounded-full border flex items-center justify-center transition-colors disabled:opacity-50',
                        isActive ? 'border-primary ring-2 ring-ring' : 'border-border hover:border-foreground/50',
                      )}
                    >
                      <span className={cn('w-3.5 h-3.5 rounded-full block', swatch.swatchClass)} aria-hidden="true" />
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-1.5 pt-2 border-t border-border/60">
              <Button
                type="button"
                variant="outline"
                size="sm"
                disabled={!hasUnlockedSelection}
                data-testid="multi-delete-btn"
                className="h-7 min-h-[24px] min-w-[24px] px-2 text-3xs gap-1 text-destructive hover:text-destructive"
                onClick={() => deleteSelected()}
              >
                <Trash2 className="w-3 h-3" aria-hidden="true" />
                Delete Selected
              </Button>
              <Button
                type="button"
                variant="outline"
                size="sm"
                disabled={!hasUnlockedSelection}
                data-testid="multi-ripple-delete-btn"
                title="Ripple delete selected unlocked clips (Shift+Del)"
                className="h-7 min-h-[24px] min-w-[24px] px-2 text-3xs gap-1 text-destructive hover:text-destructive"
                onClick={() => rippleDeleteSelected()}
              >
                <Scissors className="w-3 h-3" aria-hidden="true" />
                Ripple Delete
              </Button>
            </div>

            {attributeFeedback && (
              <p
                role="status"
                aria-live="polite"
                data-testid="clip-attributes-status"
                className="text-3xs text-foreground"
              >
                {attributeFeedback}
              </p>
            )}
          </div>
        </div>
      </div>
    );
  }

  const clipId = selectedClip.id;
  const transform = selectedClip.transform || DEFAULT_CLIP_TRANSFORM;
  const clipTrack = tracks.find((t) => t.id === selectedClip.trackId);
  const isLocked = Boolean(clipTrack?.locked);
  const clipMedia = mediaFiles.find((m) => m.id === selectedClip.sourceFileId);
  const isClipMediaOffline = isMediaFileOffline(clipMedia);
  const canRemoveSilences =
    (selectedClip.type === 'video' || selectedClip.type === 'audio') &&
    !isClipMediaOffline &&
    Boolean(clipMedia?.waveform?.length);
  const isClipDisabled = Boolean(selectedClip.disabled);
  const activeColorLabel: ClipColorLabel = selectedClip.colorLabel ?? 'default';

  return (
    <div className="h-full flex flex-col bg-card">
      <div className="px-3 py-2 border-b border-border flex items-center justify-between">
        <span className="text-xs font-semibold text-muted-foreground uppercase tracking-wider">Inspector</span>
        <span className="text-3xs font-mono text-muted-foreground uppercase">{selectedClip.type || 'clip'}</span>
      </div>

      <div className="flex-1 p-3 overflow-y-auto space-y-4 text-xs">
        {isLocked && clipTrack && (
          <div
            role="status"
            data-testid="locked-track-banner"
            className="flex items-center justify-between gap-2 px-2.5 py-2 rounded-md border border-amber-500/40 bg-amber-500/10 text-amber-300"
          >
            <div className="flex items-center gap-1.5 min-w-0">
              <Lock className="w-3.5 h-3.5 flex-shrink-0" aria-hidden="true" />
              <span className="text-3xs font-medium truncate">
                Track {clipTrack.label} is locked
              </span>
            </div>
            <Button
              type="button"
              size="sm"
              variant="outline"
              className="h-6 px-2 text-3xs gap-1 flex-shrink-0 border-amber-500/40 text-amber-200 hover:bg-amber-500/20"
              onClick={() => toggleTrackLock(clipTrack.id)}
            >
              <Unlock className="w-3 h-3" aria-hidden="true" />
              Unlock
            </Button>
          </div>
        )}

        <fieldset
          disabled={isLocked}
          aria-disabled={isLocked || undefined}
          className={cn('space-y-4 min-w-0 border-0 p-0 m-0', isLocked && 'opacity-60')}
        >
        {/* Clip Label */}
        <div>
          <Label htmlFor={`${baseId}-label`} className="text-xs font-normal text-muted-foreground block mb-1">Label</Label>
          <Input
            id={`${baseId}-label`}
            value={selectedClip.label}
            onChange={(e) => updateClip(clipId, { label: e.target.value }, false)}
            className="h-7 text-xs"
          />
        </div>

        {/* Pro NLE Clip Actions */}
        <div className="flex flex-wrap items-center gap-1.5">
          <Button
            type="button"
            variant="outline"
            size="sm"
            disabled={isLocked}
            className="h-7 min-h-[24px] min-w-[24px] px-2 text-3xs gap-1"
            title="Duplicate clip (Ctrl/Cmd+D)"
            aria-label="Duplicate clip"
            onClick={() => duplicateClip(clipId)}
          >
            <Copy className="w-3 h-3" aria-hidden="true" />
            Duplicate
          </Button>
          {selectedClip.type === 'video' && (
            <Button
              type="button"
              variant="outline"
              size="sm"
              disabled={isLocked || isClipMediaOffline}
              className="h-7 min-h-[24px] min-w-[24px] px-2 text-3xs gap-1"
              title={
                isClipMediaOffline
                  ? 'Relink offline media before detaching audio'
                  : 'Detach audio onto an unlocked audio track and mute video clip'
              }
              aria-label="Detach audio from clip"
              onClick={() => detachAudioFromClip(clipId)}
            >
              <VolumeX className="w-3 h-3" aria-hidden="true" />
              Detach Audio
            </Button>
          )}
          <Button
            type="button"
            variant={isClipDisabled ? 'secondary' : 'outline'}
            size="sm"
            disabled={isLocked}
            aria-pressed={isClipDisabled}
            data-testid="toggle-clip-disabled-btn"
            className="h-7 min-h-[24px] min-w-[24px] px-2 text-3xs gap-1"
            title={isClipDisabled ? 'Enable clip (Shift+E)' : 'Disable clip (Shift+E)'}
            aria-label={isClipDisabled ? 'Enable Clip (Shift+E)' : 'Disable Clip (Shift+E)'}
            onClick={() => toggleSelectedClipsDisabled()}
          >
            {isClipDisabled ? (
              <Eye className="w-3 h-3" aria-hidden="true" />
            ) : (
              <EyeOff className="w-3 h-3" aria-hidden="true" />
            )}
            {isClipDisabled ? 'Enable Clip' : 'Disable Clip'}
          </Button>
          <Button
            type="button"
            variant="outline"
            size="sm"
            data-testid="copy-attributes-btn"
            className="h-7 min-h-[24px] min-w-[24px] px-2 text-3xs gap-1"
            title="Copy clip attributes (Ctrl/Cmd+Shift+C)"
            aria-label="Copy Attributes"
            onClick={() => {
              if (copyClipAttributes(clipId)) {
                const msg = `Copied attributes from ${selectedClip.label}`;
                setAttributeFeedback(msg);
                toast.success(msg);
              }
            }}
          >
            <ClipboardCopy className="w-3 h-3" aria-hidden="true" />
            Copy Attributes
          </Button>
          <Button
            type="button"
            variant="outline"
            size="sm"
            disabled={!copiedClipAttributes || isLocked}
            data-testid="paste-attributes-btn"
            className="h-7 min-h-[24px] min-w-[24px] px-2 text-3xs gap-1"
            title={
              !copiedClipAttributes
                ? 'Copy attributes from a clip first (Ctrl/Cmd+Shift+C)'
                : isLocked
                  ? 'Unlock track to paste attributes'
                  : 'Paste copied clip attributes (Ctrl/Cmd+Shift+V)'
            }
            aria-label="Paste Attributes"
            onClick={() => {
              const count = pasteClipAttributes([clipId]);
              if (count > 0) {
                const msg = `Pasted attributes to ${selectedClip.label}`;
                setAttributeFeedback(msg);
                toast.success(msg);
              }
            }}
          >
            <ClipboardPaste className="w-3 h-3" aria-hidden="true" />
            Paste Attributes
          </Button>
          {canRemoveSilences && (
            <Button
              type="button"
              variant="outline"
              size="sm"
              disabled={isLocked}
              data-testid="remove-silences-btn"
              className="h-7 min-h-[24px] min-w-[24px] px-2 text-3xs gap-1"
              title="Auto-detect and cut silent pauses from this clip"
              aria-label="Remove Silences"
              onMouseEnter={() => { void prefetchSilenceRemovalModal(); }}
              onFocus={() => { void prefetchSilenceRemovalModal(); }}
              onClick={() => setShowSilenceModal(true)}
            >
              <Scissors className="w-3 h-3" aria-hidden="true" />
              Remove Silences
            </Button>
          )}
        </div>
        {attributeFeedback && (
          <p
            role="status"
            aria-live="polite"
            data-testid="clip-attributes-status"
            className="text-3xs text-muted-foreground"
          >
            {attributeFeedback}
          </p>
        )}

        {/* Text Clip Editor (all 8 TextClipConfig fields) */}
        {selectedClip.type === 'text' && selectedClip.textContent && (
          <div className="space-y-2.5 p-2.5 rounded-md border border-border bg-muted/20">
            <div>
              <Label htmlFor={`${baseId}-text`} className="text-3xs font-semibold uppercase text-muted-foreground block mb-1">Text Content</Label>
              <Input
                id={`${baseId}-text`}
                value={selectedClip.textContent.text}
                onChange={(e) =>
                  updateClip(
                    clipId,
                    {
                      label: e.target.value.slice(0, 24) || 'Text',
                      textContent: { ...selectedClip.textContent!, text: e.target.value },
                    },
                    false,
                  )
                }
                className="h-7 text-xs"
              />
            </div>

            <div className="grid grid-cols-2 gap-2">
              <div>
                <Label htmlFor={`${baseId}-fontfamily`} className="text-3xs font-normal text-muted-foreground block mb-1">Font Family</Label>
                <Select
                  disabled={isLocked}
                  value={selectedClip.textContent.fontFamily}
                  onValueChange={(value) =>
                    updateClip(
                      clipId,
                      { textContent: { ...selectedClip.textContent!, fontFamily: value } },
                      false,
                    )
                  }
                >
                  <SelectTrigger id={`${baseId}-fontfamily`} className="h-7 text-xs">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {TEXT_FONT_FAMILIES.map((f) => (
                      <SelectItem key={f.value} value={f.value}>{f.label}</SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <div>
                <Label htmlFor={`${baseId}-fontsize`} className="text-3xs font-normal text-muted-foreground block mb-1">Font Size</Label>
                <Input
                  id={`${baseId}-fontsize`}
                  type="number"
                  min={8}
                  max={240}
                  value={selectedClip.textContent.fontSize}
                  onChange={(e) =>
                    updateClip(
                      clipId,
                      { textContent: { ...selectedClip.textContent!, fontSize: parseInt(e.target.value, 10) || 36 } },
                      false,
                    )
                  }
                  className="h-7 text-xs font-mono"
                />
              </div>
            </div>

            <div className="grid grid-cols-2 gap-2">
              <div>
                <Label htmlFor={`${baseId}-textcolor`} className="text-3xs font-normal text-muted-foreground block mb-1">Text Color</Label>
                <Input
                  id={`${baseId}-textcolor`}
                  type="color"
                  value={selectedClip.textContent.color.startsWith('#') ? selectedClip.textContent.color : '#ffffff'}
                  onChange={(e) =>
                    updateClip(
                      clipId,
                      { textContent: { ...selectedClip.textContent!, color: e.target.value } },
                      false,
                    )
                  }
                  className="h-7 p-0.5"
                />
              </div>
              <div>
                <Label htmlFor={`${baseId}-bgcolor`} className="text-3xs font-normal text-muted-foreground block mb-1">Background Color</Label>
                <Input
                  id={`${baseId}-bgcolor`}
                  value={selectedClip.textContent.backgroundColor}
                  onChange={(e) =>
                    updateClip(
                      clipId,
                      { textContent: { ...selectedClip.textContent!, backgroundColor: e.target.value } },
                      false,
                    )
                  }
                  placeholder="rgba(0,0,0,0.45) or transparent"
                  className="h-7 text-xs font-mono"
                />
              </div>
            </div>

            <div className="grid grid-cols-2 gap-2 items-end">
              <div>
                <span id={`${baseId}-align`} className="text-3xs font-normal text-muted-foreground block mb-1">Alignment</span>
                <ToggleGroup
                  type="single"
                  disabled={isLocked}
                  value={selectedClip.textContent.align}
                  onValueChange={(val) => {
                    if (val === 'left' || val === 'center' || val === 'right') {
                      updateClip(
                        clipId,
                        { textContent: { ...selectedClip.textContent!, align: val } },
                        false,
                      );
                    }
                  }}
                  aria-labelledby={`${baseId}-align`}
                  className="justify-start gap-1"
                >
                  <ToggleGroupItem value="left" aria-label="Align left" className="h-7 w-7 p-0">
                    <AlignLeft className="w-3.5 h-3.5" aria-hidden="true" />
                  </ToggleGroupItem>
                  <ToggleGroupItem value="center" aria-label="Align center" className="h-7 w-7 p-0">
                    <AlignCenter className="w-3.5 h-3.5" aria-hidden="true" />
                  </ToggleGroupItem>
                  <ToggleGroupItem value="right" aria-label="Align right" className="h-7 w-7 p-0">
                    <AlignRight className="w-3.5 h-3.5" aria-hidden="true" />
                  </ToggleGroupItem>
                </ToggleGroup>
              </div>
              <div className="flex items-center justify-between h-7 px-2 rounded border border-control-border bg-background">
                <Label htmlFor={`${baseId}-bold`} className="text-3xs font-normal text-muted-foreground">Bold</Label>
                <Switch
                  id={`${baseId}-bold`}
                  disabled={isLocked}
                  checked={selectedClip.textContent.bold}
                  onCheckedChange={(checked) =>
                    updateClip(
                      clipId,
                      { textContent: { ...selectedClip.textContent!, bold: checked } },
                      false,
                    )
                  }
                />
              </div>
            </div>

            <div>
              <Label htmlFor={`${baseId}-preset`} className="text-3xs font-normal text-muted-foreground block mb-1">Text Preset</Label>
              <Select
                disabled={isLocked}
                value={selectedClip.textContent.preset ?? 'title'}
                onValueChange={(value) => {
                  const preset = value as NonNullable<TextClipConfig['preset']>;
                  const presetPatch: Partial<TextClipConfig> =
                    preset === 'title'
                      ? { preset, fontSize: 56, bold: true, align: 'center' }
                      : preset === 'subtitle'
                        ? { preset, fontSize: 32, bold: false, align: 'center' }
                        : preset === 'lower-third'
                          ? { preset, fontSize: 28, bold: true, align: 'left' }
                          : { preset, fontSize: 36, bold: true, align: 'center' };
                  updateClip(
                    clipId,
                    { textContent: { ...selectedClip.textContent!, ...presetPatch } },
                    false,
                  );
                }}
              >
                <SelectTrigger id={`${baseId}-preset`} className="h-7 text-xs">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {TEXT_PRESETS.map((p) => (
                    <SelectItem key={p.value} value={p.value}>{p.label}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            <div>
              <span id={`${baseId}-quick-style-presets`} className="text-3xs font-normal text-muted-foreground block mb-1">
                Quick Style Presets
              </span>
              <div
                role="group"
                aria-labelledby={`${baseId}-quick-style-presets`}
                className="flex flex-wrap gap-1"
              >
                {QUICK_TEXT_PRESETS.map((preset) => (
                  <button
                    key={preset.id}
                    type="button"
                    disabled={isLocked}
                    data-testid={`apply-text-preset-${preset.id}`}
                    aria-label={`Apply ${preset.label} style`}
                    title={preset.description}
                    onClick={() => {
                      if (applyTextPresetToClip(clipId, preset.id)) {
                        toast.success(`Applied "${preset.label}" style`);
                      }
                    }}
                    className="min-h-[24px] min-w-[24px] px-2 py-0.5 rounded border border-border bg-background hover:border-primary/50 hover:text-foreground text-3xs font-medium text-muted-foreground transition-colors disabled:opacity-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                  >
                    {preset.label}
                  </button>
                ))}
              </div>
            </div>
          </div>
        )}

        {/* Transform Section */}
        {selectedClip.type !== 'audio' && (
          <div className="space-y-2.5 pt-2 border-t border-border/60">
            <div className="flex items-center justify-between">
              <span className="text-3xs font-semibold uppercase text-muted-foreground">Transform</span>
              <div className="flex items-center gap-1">
                <IconButton
                  variant={transform.flipH ? 'secondary' : 'ghost'}
                  className="h-6 w-6"
                  onClick={() => updateClipTransform(clipId, { flipH: !transform.flipH })}
                  title="Flip Horizontal"
                  aria-label="Flip horizontal"
                  aria-pressed={transform.flipH}
                >
                  <FlipHorizontal2 className="w-3 h-3" aria-hidden="true" />
                </IconButton>
                <IconButton
                  variant={transform.flipV ? 'secondary' : 'ghost'}
                  className="h-6 w-6"
                  onClick={() => updateClipTransform(clipId, { flipV: !transform.flipV })}
                  title="Flip Vertical"
                  aria-label="Flip vertical"
                  aria-pressed={transform.flipV}
                >
                  <FlipVertical2 className="w-3 h-3" aria-hidden="true" />
                </IconButton>
              </div>
            </div>

            {/* Quick Alignment & Reset Transform Controls */}
            <div className="space-y-1.5">
              <div
                role="group"
                aria-label="Align clip position"
                className="flex flex-wrap items-center gap-1"
              >
                {([
                  { id: 'center', label: 'Center', ariaLabel: 'Center clip', patch: { x: 0, y: 0 } },
                  { id: 'top', label: 'Top', ariaLabel: 'Align clip top', patch: { y: -35 } },
                  { id: 'bottom', label: 'Bottom', ariaLabel: 'Align clip bottom', patch: { y: 35 } },
                  { id: 'left', label: 'Left', ariaLabel: 'Align clip left', patch: { x: -35 } },
                  { id: 'right', label: 'Right', ariaLabel: 'Align clip right', patch: { x: 35 } },
                ] as const).map((item) => (
                  <Button
                    key={item.id}
                    type="button"
                    variant="outline"
                    size="sm"
                    disabled={isLocked}
                    data-testid={`align-clip-${item.id}`}
                    aria-label={item.ariaLabel}
                    onClick={() =>
                      updateClip(
                        clipId,
                        { transform: { ...DEFAULT_CLIP_TRANSFORM, ...transform, ...item.patch } },
                        true,
                      )
                    }
                    className="h-6 min-h-[24px] min-w-[24px] px-2 text-3xs"
                  >
                    {item.label}
                  </Button>
                ))}
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  disabled={isLocked}
                  data-testid="reset-transform-btn"
                  aria-label="Reset Transform"
                  title="Reset position, scale, rotation, flip, and opacity"
                  onClick={() =>
                    updateClip(
                      clipId,
                      { transform: { ...DEFAULT_CLIP_TRANSFORM }, opacity: 1 },
                      true,
                    )
                  }
                  className="h-6 min-h-[24px] min-w-[24px] px-2 text-3xs gap-1"
                >
                  <RotateCcw className="w-3 h-3" aria-hidden="true" />
                  Reset Transform
                </Button>
              </div>
            </div>

            <div className="grid grid-cols-2 gap-2">
              <div>
                <Label id={`${baseId}-posx`} className="text-3xs font-normal text-muted-foreground block mb-1">Pos X (%): {transform.x}</Label>
                <Slider disabled={isLocked} aria-labelledby={`${baseId}-posx`} aria-valuetext={`${transform.x}%`} value={[transform.x]} onValueChange={([v]) => updateClipTransform(clipId, { x: v })} min={-100} max={100} step={1} />
              </div>
              <div>
                <Label id={`${baseId}-posy`} className="text-3xs font-normal text-muted-foreground block mb-1">Pos Y (%): {transform.y}</Label>
                <Slider disabled={isLocked} aria-labelledby={`${baseId}-posy`} aria-valuetext={`${transform.y}%`} value={[transform.y]} onValueChange={([v]) => updateClipTransform(clipId, { y: v })} min={-100} max={100} step={1} />
              </div>
            </div>

            <div>
              <Label id={`${baseId}-scale`} className="text-3xs font-normal text-muted-foreground block mb-1">Scale: {Math.round(transform.scale * 100)}%</Label>
              <Slider disabled={isLocked} aria-labelledby={`${baseId}-scale`} aria-valuetext={`${Math.round(transform.scale * 100)}%`} value={[transform.scale * 100]} onValueChange={([v]) => updateClipTransform(clipId, { scale: v / 100 })} min={10} max={300} step={1} />
              <div
                role="group"
                aria-label="Quick scale presets"
                data-testid="quick-scale-presets"
                className="flex flex-wrap items-center gap-1 mt-1.5"
              >
                {([
                  { id: 'pip-50', label: '50% PiP', scale: 0.5 },
                  { id: 'fit-100', label: '100% Fit', scale: 1 },
                  { id: 'punch-115', label: '115% Punch-In', scale: 1.15 },
                  { id: 'closeup-130', label: '130% Close-Up', scale: 1.3 },
                ] as const).map((preset) => {
                  const isActive = Math.abs(transform.scale - preset.scale) < 0.005;
                  return (
                    <Button
                      key={preset.id}
                      type="button"
                      variant={isActive ? 'secondary' : 'outline'}
                      size="sm"
                      disabled={isLocked}
                      aria-pressed={isActive}
                      data-testid={`scale-preset-${preset.id}`}
                      onClick={() =>
                        updateClip(
                          clipId,
                          { transform: { ...DEFAULT_CLIP_TRANSFORM, ...transform, scale: preset.scale } },
                          true,
                        )
                      }
                      className="h-6 min-h-[24px] min-w-[24px] px-2 text-3xs"
                    >
                      {preset.label}
                    </Button>
                  );
                })}
              </div>
            </div>

            <div>
              <Label id={`${baseId}-rotation`} className="text-3xs font-normal text-muted-foreground block mb-1">Rotation: {transform.rotation}°</Label>
              <Slider disabled={isLocked} aria-labelledby={`${baseId}-rotation`} aria-valuetext={`${transform.rotation} degrees`} value={[transform.rotation]} onValueChange={([v]) => updateClipTransform(clipId, { rotation: v })} min={-180} max={360} step={1} />
              <div
                role="group"
                aria-label="Quick rotation presets"
                data-testid="quick-rotation-presets"
                className="flex flex-wrap items-center gap-1 mt-1.5"
              >
                {([
                  { id: '0', label: '0°', degrees: 0 },
                  { id: '90', label: '90°', degrees: 90 },
                  { id: '180', label: '180°', degrees: 180 },
                  { id: '270', label: '270°', degrees: 270 },
                ] as const).map((preset) => {
                  const normalizedRotation = ((Math.round(transform.rotation) % 360) + 360) % 360;
                  const isActive = normalizedRotation === preset.degrees;
                  return (
                    <Button
                      key={preset.id}
                      type="button"
                      variant={isActive ? 'secondary' : 'outline'}
                      size="sm"
                      disabled={isLocked}
                      aria-pressed={isActive}
                      data-testid={`rotation-preset-${preset.id}`}
                      onClick={() =>
                        updateClip(
                          clipId,
                          { transform: { ...DEFAULT_CLIP_TRANSFORM, ...transform, rotation: preset.degrees } },
                          true,
                        )
                      }
                      className="h-6 min-h-[24px] min-w-[24px] px-2 text-3xs font-mono"
                    >
                      {preset.label}
                    </Button>
                  );
                })}
              </div>
            </div>

            <div>
              <Label id={`${baseId}-opacity`} className="text-3xs font-normal text-muted-foreground block mb-1">Opacity: {Math.round((selectedClip.opacity ?? 1) * 100)}%</Label>
              <Slider disabled={isLocked} aria-labelledby={`${baseId}-opacity`} aria-valuetext={`${Math.round((selectedClip.opacity ?? 1) * 100)}%`} value={[(selectedClip.opacity ?? 1) * 100]} onValueChange={([v]) => setClipOpacity(clipId, v / 100)} min={0} max={100} step={1} />
              <div
                role="group"
                aria-label="Quick opacity presets"
                data-testid="quick-opacity-presets"
                className="flex flex-wrap items-center gap-1 mt-1.5"
              >
                {([
                  { id: '25', label: '25%', opacity: 0.25 },
                  { id: '50', label: '50%', opacity: 0.5 },
                  { id: '75', label: '75%', opacity: 0.75 },
                  { id: '100', label: '100%', opacity: 1 },
                ] as const).map((preset) => {
                  const currentOpacity = selectedClip.opacity ?? 1;
                  const isActive = Math.abs(currentOpacity - preset.opacity) < 0.005;
                  return (
                    <Button
                      key={preset.id}
                      type="button"
                      variant={isActive ? 'secondary' : 'outline'}
                      size="sm"
                      disabled={isLocked}
                      aria-pressed={isActive}
                      data-testid={`opacity-preset-${preset.id}`}
                      onClick={() => updateClip(clipId, { opacity: preset.opacity }, true)}
                      className="h-6 min-h-[24px] min-w-[24px] px-2 text-3xs font-mono"
                    >
                      {preset.label}
                    </Button>
                  );
                })}
              </div>
            </div>
          </div>
        )}

        {/* Timing & Trim */}
        <div className="space-y-2.5 pt-2 border-t border-border/60" data-testid="timing-and-trim-section">
          <div className="flex items-center justify-between">
            <span className="text-3xs font-semibold uppercase text-muted-foreground block">Timing &amp; Trim</span>
            <span className="text-3xs font-mono text-muted-foreground">{fps || 30} fps</span>
          </div>
          {(() => {
            const clipSpeed = clampClipSpeed(selectedClip.speed);
            const isMediaClip = selectedClip.type === 'video' || selectedClip.type === 'audio';
            const sourceMediaDuration =
              isMediaClip && clipMedia?.duration && Number.isFinite(clipMedia.duration) && clipMedia.duration > 0
                ? clipMedia.duration
                : undefined;
            const maxClipDuration =
              sourceMediaDuration !== undefined
                ? Math.max(0.1, Number(((sourceMediaDuration - selectedClip.trimStart) / clipSpeed).toFixed(3)))
                : 86400;
            const maxTrimStart =
              sourceMediaDuration !== undefined
                ? Math.max(0, Number((sourceMediaDuration - selectedClip.duration * clipSpeed).toFixed(3)))
                : 86400;

            return (
              <div className="space-y-2">
                <TimecodeField
                  id={`${baseId}-start`}
                  label="Start (s)"
                  nudgeLabel="start time"
                  value={selectedClip.startOnTimeline}
                  min={0}
                  max={86400}
                  fps={fps || 30}
                  disabled={isLocked}
                  testIdPrefix="clip-start"
                  onCommit={(nextStart) =>
                    updateClip(clipId, { startOnTimeline: nextStart }, true)
                  }
                />
                <TimecodeField
                  id={`${baseId}-duration`}
                  label="Duration (s)"
                  nudgeLabel="duration"
                  value={selectedClip.duration}
                  min={0.1}
                  max={maxClipDuration}
                  fps={fps || 30}
                  disabled={isLocked}
                  testIdPrefix="clip-duration"
                  onCommit={(nextDuration) => {
                    if (isMediaClip) {
                      const rawTrimEnd = Number((selectedClip.trimStart + nextDuration * clipSpeed).toFixed(3));
                      const nextTrimEnd =
                        sourceMediaDuration !== undefined
                          ? Math.min(sourceMediaDuration, rawTrimEnd)
                          : rawTrimEnd;
                      updateClip(clipId, { duration: nextDuration, trimEnd: nextTrimEnd }, true);
                    } else {
                      updateClip(clipId, { duration: nextDuration }, true);
                    }
                  }}
                />
                {isMediaClip && (
                  <TimecodeField
                    id={`${baseId}-trim-start`}
                    label="Trim Start (s)"
                    nudgeLabel="trim start"
                    value={selectedClip.trimStart}
                    min={0}
                    max={maxTrimStart}
                    fps={fps || 30}
                    disabled={isLocked}
                    testIdPrefix="clip-trim-start"
                    onCommit={(nextTrimStart) => {
                      const rawTrimEnd = Number((nextTrimStart + selectedClip.duration * clipSpeed).toFixed(3));
                      const nextTrimEnd =
                        sourceMediaDuration !== undefined
                          ? Math.min(sourceMediaDuration, rawTrimEnd)
                          : rawTrimEnd;
                      updateClip(clipId, { trimStart: nextTrimStart, trimEnd: nextTrimEnd }, true);
                    }}
                  />
                )}
              </div>
            );
          })()}
          {(() => {
            const sameTrackClips = Object.values(clips)
              .filter((c) => c.trackId === selectedClip.trackId)
              .sort((a, b) => a.startOnTimeline - b.startOnTimeline || a.id.localeCompare(b.id));
            const selectedIdx = sameTrackClips.findIndex((c) => c.id === clipId);
            const prevEnd =
              selectedIdx <= 0
                ? 0
                : sameTrackClips
                    .slice(0, selectedIdx)
                    .reduce((maxEnd, c) => Math.max(maxEnd, c.startOnTimeline + c.duration), 0);
            const hasGapBeforeSelected = selectedClip.startOnTimeline - prevEnd >= 0.001;
            let trackCursor = 0;
            let hasAnyGapOnTrack = false;
            for (const c of sameTrackClips) {
              if (Math.abs(c.startOnTimeline - trackCursor) >= 0.001) {
                hasAnyGapOnTrack = true;
                break;
              }
              trackCursor += c.duration;
            }
            const isSpeedPresetEligible =
              selectedClip.type !== 'text' && selectedClip.type !== 'image';
            const currentSpeed = clampClipSpeed(selectedClip.speed);
            const isMediaClipForReset = selectedClip.type === 'video' || selectedClip.type === 'audio';
            const resetSourceDuration =
              isMediaClipForReset && clipMedia?.type !== 'image'
                ? clipMedia?.duration && Number.isFinite(clipMedia.duration) && clipMedia.duration > 0
                  ? clipMedia.duration
                  : selectedClip.sourceDuration && Number.isFinite(selectedClip.sourceDuration) && selectedClip.sourceDuration > 0
                    ? selectedClip.sourceDuration
                    : undefined
                : undefined;
            const fullSpeedAdjustedDuration =
              resetSourceDuration !== undefined
                ? Number((resetSourceDuration / currentSpeed).toFixed(3))
                : undefined;
            const isAlreadyUntrimmed =
              fullSpeedAdjustedDuration !== undefined &&
              Math.abs(Number.isFinite(selectedClip.trimStart) ? selectedClip.trimStart : 0) <= 0.005 &&
              Math.abs(selectedClip.duration - fullSpeedAdjustedDuration) <= 0.005;
            const canResetTrim = !isLocked && fullSpeedAdjustedDuration !== undefined && !isAlreadyUntrimmed;

            const roundTime = (value: number) => Math.round(value * 1000) / 1000;

            return (
              <div className="space-y-2.5">
                <div
                  role="group"
                  aria-label="Jump to clip edges or select track clips"
                  className="flex flex-wrap items-center gap-1"
                >
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    data-testid="jump-to-clip-start-btn"
                    title="Move playhead to the start of this clip"
                    aria-label="Jump to Start"
                    className="h-6 min-h-[24px] min-w-[24px] px-2 text-3xs"
                    onClick={() => setPlayhead(roundTime(selectedClip.startOnTimeline))}
                  >
                    Jump to Start
                  </Button>
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    data-testid="jump-to-clip-end-btn"
                    title="Move playhead to the end of this clip"
                    aria-label="Jump to End"
                    className="h-6 min-h-[24px] min-w-[24px] px-2 text-3xs"
                    onClick={() => setPlayhead(roundTime(selectedClip.startOnTimeline + selectedClip.duration))}
                  >
                    Jump to End
                  </Button>
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    data-testid="set-in-out-to-clip-btn"
                    title="Set export In/Out range to this clip"
                    aria-label="Set export In/Out range to this clip"
                    className="h-6 min-h-[24px] min-w-[24px] px-2 text-3xs"
                    onClick={() => {
                      if (setInOutToClip(clipId)) {
                        toast.success('Set In/Out range to clip');
                      }
                    }}
                  >
                    Set In/Out Range
                  </Button>
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    disabled={!canResetTrim}
                    data-testid="reset-clip-trim-btn"
                    title="Reset clip trim to full source duration"
                    aria-label="Reset clip trim to full source duration"
                    className="h-6 min-h-[24px] min-w-[24px] px-2 text-3xs"
                    onClick={() => {
                      if (resetClipTrim(clipId)) {
                        toast.success('Reset clip trim to full duration');
                      }
                    }}
                  >
                    Reset Trim
                  </Button>
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    disabled={isLocked || sameTrackClips.length <= 1}
                    data-testid="select-track-clips-btn"
                    title="Select all clips on this track"
                    aria-label="Select Track Clips"
                    className="h-6 min-h-[24px] min-w-[24px] px-2 text-3xs"
                    onClick={() => {
                      const count = selectClipsOnTrack(selectedClip.trackId);
                      if (count > 0) {
                        toast.success(`Selected ${count} ${count === 1 ? 'clip' : 'clips'} on track`);
                      }
                    }}
                  >
                    Select Track Clips
                  </Button>
                </div>

                <PlayheadTrimButtons
                  clipId={clipId}
                  startOnTimeline={selectedClip.startOnTimeline}
                  duration={selectedClip.duration}
                  isLocked={isLocked}
                />

                <div className="space-y-1.5">
                  <Label id={`${baseId}-speed`} className="text-3xs font-normal text-muted-foreground block">Speed: {currentSpeed.toFixed(2)}×</Label>
                  {isSpeedPresetEligible && (
                    <div
                      role="group"
                      aria-label="Speed presets"
                      className="flex flex-wrap items-center gap-1"
                    >
                      {SPEED_PRESETS.map((preset) => {
                        const isActive = Math.abs(currentSpeed - preset) < 0.01;
                        return (
                          <Button
                            key={preset}
                            type="button"
                            variant={isActive ? 'default' : 'outline'}
                            size="sm"
                            disabled={isLocked}
                            aria-pressed={isActive}
                            data-testid={`speed-preset-${preset}`}
                            className="h-6 min-h-[24px] min-w-[24px] px-2 text-3xs font-mono"
                            onClick={() => setClipSpeed(clipId, preset)}
                          >
                            {`${preset}x`}
                          </Button>
                        );
                      })}
                    </div>
                  )}
                  <Slider disabled={isLocked} aria-labelledby={`${baseId}-speed`} aria-valuetext={`${currentSpeed.toFixed(2)}x`} value={[currentSpeed * 100]} onValueChange={([v]) => setClipSpeed(clipId, v / 100)} min={25} max={400} step={5} />
                </div>

                <div
                  role="group"
                  aria-label="Timeline gap cleanup"
                  className="flex flex-wrap items-center gap-1 pt-1"
                >
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    disabled={isLocked || !hasGapBeforeSelected}
                    data-testid="close-gap-btn"
                    title="Shift this clip and downstream clips left to remove the gap before it"
                    className="h-6 min-h-[24px] min-w-[24px] px-2 text-3xs"
                    onClick={() => {
                      if (closeGapBeforeClip(clipId)) {
                        toast.success('Closed gap before clip');
                      }
                    }}
                  >
                    Close Gap
                  </Button>
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    disabled={isLocked || !hasAnyGapOnTrack}
                    data-testid="close-track-gaps-btn"
                    title="Pack all clips on this track sequentially from 0:00"
                    className="h-6 min-h-[24px] min-w-[24px] px-2 text-3xs"
                    onClick={() => {
                      if (closeAllGapsOnTrack(selectedClip.trackId)) {
                        toast.success('Closed all gaps on track');
                      }
                    }}
                  >
                    Close Track Gaps
                  </Button>
                </div>
              </div>
            );
          })()}
        </div>

        {/* Audio & Fades */}
        {selectedClip.type !== 'text' && selectedClip.type !== 'image' && (
          <div className="space-y-2.5 pt-2 border-t border-border/60" data-testid="audio-and-fades-section">
            <span className="text-3xs font-semibold uppercase text-muted-foreground block">Audio &amp; Fades</span>
            <div
              role="group"
              aria-label="Audio quick presets"
              className="flex flex-wrap items-center gap-1"
            >
              {([
                {
                  id: 'podcast-voice',
                  label: 'Podcast Voice',
                  title: 'Boost voice to 125%, unmute, subtle 0.25s fades',
                  buildPatch: (dur: number) => ({
                    volume: 1.25,
                    muted: false,
                    fadeIn: clampAudioFade(0.25, dur),
                    fadeOut: clampAudioFade(0.25, dur),
                  }),
                },
                {
                  id: 'background-music',
                  label: 'Background Music',
                  title: 'Duck volume to 25%, unmute, smooth 1.0s fades',
                  buildPatch: (dur: number) => ({
                    volume: 0.25,
                    muted: false,
                    fadeIn: clampAudioFade(1, dur),
                    fadeOut: clampAudioFade(1, dur),
                  }),
                },
                {
                  id: 'smooth-fades',
                  label: 'Smooth Fades',
                  title: 'Apply 0.5s fade in & fade out while keeping current volume',
                  buildPatch: (dur: number) => ({
                    fadeIn: clampAudioFade(0.5, dur),
                    fadeOut: clampAudioFade(0.5, dur),
                  }),
                },
                {
                  id: 'reset-audio',
                  label: 'Reset Audio',
                  title: 'Reset volume to 100%, unmute, and clear audio fades',
                  buildPatch: () => ({
                    volume: 1,
                    muted: false,
                    fadeIn: 0,
                    fadeOut: 0,
                  }),
                },
              ] as const).map((preset) => (
                <Button
                  key={preset.id}
                  type="button"
                  variant="outline"
                  size="sm"
                  disabled={isLocked}
                  data-testid={`audio-preset-${preset.id}`}
                  aria-label={preset.label}
                  title={preset.title}
                  onClick={() => updateClip(clipId, preset.buildPatch(selectedClip.duration), true)}
                  className="h-6 min-h-[24px] min-w-[24px] px-2 text-3xs"
                >
                  {preset.label}
                </Button>
              ))}
            </div>
            <div className="space-y-1.5">
              <Label id={`${baseId}-volume`} className="text-3xs font-normal text-muted-foreground block">Volume: {Math.round((selectedClip.volume ?? 1) * 100)}%</Label>
              <div
                role="group"
                aria-label="Quick volume presets"
                className="flex flex-wrap items-center gap-1"
              >
                {([0, 0.5, 1, 1.5, 2] as const).map((preset) => {
                  const pct = Math.round(preset * 100);
                  const effectiveVolume = selectedClip.muted ? 0 : (selectedClip.volume ?? 1);
                  const isActive = Math.abs(effectiveVolume - preset) < 0.01;
                  return (
                    <Button
                      key={pct}
                      type="button"
                      variant={isActive ? 'default' : 'outline'}
                      size="sm"
                      disabled={isLocked}
                      aria-pressed={isActive}
                      data-testid={`volume-preset-${pct}`}
                      className="h-6 min-h-[24px] min-w-[24px] px-2 text-3xs font-mono"
                      onClick={() =>
                        updateClip(
                          clipId,
                          preset > 0 ? { volume: preset, muted: false } : { volume: 0 },
                          true,
                        )
                      }
                    >
                      {`${pct}%`}
                    </Button>
                  );
                })}
              </div>
              <Slider disabled={isLocked} aria-labelledby={`${baseId}-volume`} aria-valuetext={`${Math.round((selectedClip.volume ?? 1) * 100)}%`} value={[(selectedClip.volume ?? 1) * 100]} onValueChange={([v]) => setClipVolume(clipId, v / 100)} min={0} max={200} step={1} />
            </div>
            {(() => {
              const maxFadeSlider = selectedClip.duration > 0
                ? Math.max(0.1, Math.min(5, Number((selectedClip.duration / 2).toFixed(2))))
                : 5;
              const fadePresets = [0, 0.5, 1, 2] as const;
              const currentFadeIn = selectedClip.fadeIn ?? 0;
              const currentFadeOut = selectedClip.fadeOut ?? 0;
              return (
                <div className="grid grid-cols-2 gap-2">
                  <div className="space-y-1.5">
                    <Label id={`${baseId}-fadein`} className="text-3xs font-normal text-muted-foreground block">Fade In: {currentFadeIn.toFixed(2)}s</Label>
                    <div
                      role="group"
                      aria-label="Quick fade in presets"
                      className="flex flex-wrap items-center gap-1"
                    >
                      {fadePresets.map((preset) => {
                        const clamped = clampAudioFade(preset, selectedClip.duration);
                        const isActive = Math.abs(currentFadeIn - preset) < 0.01;
                        return (
                          <Button
                            key={`in-${preset}`}
                            type="button"
                            variant={isActive ? 'default' : 'outline'}
                            size="sm"
                            disabled={isLocked}
                            aria-label={`Set fade in to ${preset}s`}
                            aria-pressed={isActive}
                            data-testid={`fade-in-preset-${preset}`}
                            className="h-6 min-h-[24px] min-w-[24px] px-2 text-3xs font-mono"
                            onClick={() => updateClip(clipId, { fadeIn: clamped }, true)}
                          >
                            {`${preset}s`}
                          </Button>
                        );
                      })}
                    </div>
                    <Slider disabled={isLocked} aria-labelledby={`${baseId}-fadein`} aria-valuetext={`${currentFadeIn.toFixed(2)} seconds`} value={[Math.min(currentFadeIn, maxFadeSlider)]} onValueChange={([v]) => updateClip(clipId, { fadeIn: clampAudioFade(v, selectedClip.duration) }, false)} min={0} max={maxFadeSlider} step={0.05} />
                  </div>
                  <div className="space-y-1.5">
                    <Label id={`${baseId}-fadeout`} className="text-3xs font-normal text-muted-foreground block">Fade Out: {currentFadeOut.toFixed(2)}s</Label>
                    <div
                      role="group"
                      aria-label="Quick fade out presets"
                      className="flex flex-wrap items-center gap-1"
                    >
                      {fadePresets.map((preset) => {
                        const clamped = clampAudioFade(preset, selectedClip.duration);
                        const isActive = Math.abs(currentFadeOut - preset) < 0.01;
                        return (
                          <Button
                            key={`out-${preset}`}
                            type="button"
                            variant={isActive ? 'default' : 'outline'}
                            size="sm"
                            disabled={isLocked}
                            aria-label={`Set fade out to ${preset}s`}
                            aria-pressed={isActive}
                            data-testid={`fade-out-preset-${preset}`}
                            className="h-6 min-h-[24px] min-w-[24px] px-2 text-3xs font-mono"
                            onClick={() => updateClip(clipId, { fadeOut: clamped }, true)}
                          >
                            {`${preset}s`}
                          </Button>
                        );
                      })}
                    </div>
                    <Slider disabled={isLocked} aria-labelledby={`${baseId}-fadeout`} aria-valuetext={`${currentFadeOut.toFixed(2)} seconds`} value={[Math.min(currentFadeOut, maxFadeSlider)]} onValueChange={([v]) => updateClip(clipId, { fadeOut: clampAudioFade(v, selectedClip.duration) }, false)} min={0} max={maxFadeSlider} step={0.05} />
                  </div>
                </div>
              );
            })()}
          </div>
        )}

        {/* Transitions */}
        {selectedClip.type !== 'audio' && (() => {
          const activeTransitionIn = normalizeTransitionType(selectedClip.transitionIn);
          const activeTransitionOut = normalizeTransitionType(selectedClip.transitionOut);
          const activeTransition = activeTransitionIn ?? activeTransitionOut;
          const currentTransDuration = clampTransitionDuration(
            selectedClip.duration,
            undefined,
            selectedClip.transitionDuration,
          );
          const trackVisualClipCount = Object.values(clips).filter(
            (c) => c.trackId === selectedClip.trackId && c.type !== 'audio',
          ).length;

          return (
          <div className="space-y-2.5 pt-2 border-t border-border/60" data-testid="transitions-section">
            <div className="flex items-center justify-between gap-2">
              <span className="text-3xs font-semibold uppercase text-muted-foreground flex items-center gap-1">
                <Sparkles className="w-3 h-3 text-primary" aria-hidden="true" />
                Transitions
              </span>
              <Button
                type="button"
                variant="outline"
                size="sm"
                disabled={isLocked || trackVisualClipCount < 2}
                className="h-6 min-h-[24px] px-2 text-3xs"
                onClick={() => {
                  const targetType = (activeTransition ?? 'none') as TransitionType | 'none';
                  const updated = applyTransitionToTrack(
                    selectedClip.trackId,
                    targetType,
                    activeTransition ? currentTransDuration : undefined,
                  );
                  if (updated > 0) {
                    toast.success(
                      activeTransition
                        ? `Applied ${getTransitionLabel(activeTransition)} (${currentTransDuration.toFixed(1)}s) to ${updated} clip${updated === 1 ? '' : 's'} on track`
                        : `Cleared transitions on ${updated} clip${updated === 1 ? '' : 's'}`,
                    );
                  } else {
                    toast.success('All clips on this track already match');
                  }
                }}
              >
                Apply to Track
              </Button>
            </div>
            <div className="grid grid-cols-2 gap-2">
              <div>
                <Label htmlFor={`${baseId}-trans-in`} className="text-3xs font-normal text-muted-foreground block mb-1">Transition In</Label>
                <Select
                  disabled={isLocked}
                  value={activeTransitionIn ?? 'none'}
                  onValueChange={(val) =>
                    setClipTransition(clipId, 'in', val === 'none' ? undefined : val, selectedClip.transitionDuration)
                  }
                >
                  <SelectTrigger id={`${baseId}-trans-in`} className="h-7 text-xs">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="none">None</SelectItem>
                    {TRANSITION_PRESETS.map((p) => (
                      <SelectItem key={p.id} value={p.id}>{p.label}</SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <div>
                <Label htmlFor={`${baseId}-trans-out`} className="text-3xs font-normal text-muted-foreground block mb-1">Transition Out</Label>
                <Select
                  disabled={isLocked}
                  value={activeTransitionOut ?? 'none'}
                  onValueChange={(val) =>
                    setClipTransition(clipId, 'out', val === 'none' ? undefined : val, selectedClip.transitionDuration)
                  }
                >
                  <SelectTrigger id={`${baseId}-trans-out`} className="h-7 text-xs">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="none">None</SelectItem>
                    {TRANSITION_PRESETS.map((p) => (
                      <SelectItem key={p.id} value={p.id}>{p.label}</SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            </div>
            {activeTransition && (
              <div className="space-y-2">
                <div>
                  <Label id={`${baseId}-trans-dur`} className="text-3xs font-normal text-muted-foreground block mb-1">
                    Transition Duration: {currentTransDuration.toFixed(2)}s
                  </Label>
                  <Slider
                    disabled={isLocked}
                    aria-labelledby={`${baseId}-trans-dur`}
                    value={[currentTransDuration]}
                    min={Math.min(0.1, Math.max(0.05, selectedClip.duration / 2))}
                    max={Math.max(0.1, selectedClip.duration / 2)}
                    step={0.05}
                    onValueChange={([v]) =>
                      updateClip(clipId, { transitionDuration: v }, false)
                    }
                  />
                </div>
                <div
                  role="group"
                  aria-label="Transition duration presets"
                  className="flex flex-wrap gap-1"
                >
                  {TRANSITION_DURATION_PRESETS.map((presetSec) => {
                    const clampedPreset = clampTransitionDuration(selectedClip.duration, undefined, presetSec);
                    const isPressed = Math.abs(currentTransDuration - clampedPreset) < 0.01 && Math.abs(presetSec - clampedPreset) < 0.01;
                    return (
                      <button
                        key={presetSec}
                        type="button"
                        disabled={isLocked}
                        aria-pressed={isPressed}
                        onClick={() => updateClip(clipId, { transitionDuration: clampedPreset }, true)}
                        className={cn(
                          'min-h-[24px] min-w-[24px] px-2 py-0.5 rounded border text-3xs font-medium transition-colors disabled:opacity-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
                          isPressed
                            ? 'border-primary bg-primary text-primary-foreground'
                            : 'border-border bg-background text-muted-foreground hover:border-primary/50 hover:text-foreground',
                        )}
                      >
                        {presetSec.toFixed(1)}s
                      </button>
                    );
                  })}
                </div>
              </div>
            )}
          </div>
          );
        })()}

        {/* Quick Color Grading & Look Presets */}
        {selectedClip.type !== 'audio' && selectedClip.type !== 'text' && (() => {
          const activeColorPresetId = detectActiveColorPresetId(selectedClip.filters);
          const hasColorFilters = selectedClip.filters.some(isColorLookFilter);
          return (
            <div className="space-y-2 pt-2 border-t border-border/60" data-testid="color-presets-section">
              <div className="flex items-center justify-between">
                <span id={`${baseId}-color-looks`} className="text-3xs font-semibold uppercase text-muted-foreground">
                  Color Looks
                </span>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  disabled={isLocked || !hasColorFilters}
                  data-testid="reset-color-preset-btn"
                  aria-label="Reset Color"
                  title="Clear color grading look filters"
                  onClick={() => {
                    if (applyColorPresetToClip(clipId, null)) {
                      toast.success('Reset color grade');
                    }
                  }}
                  className="h-6 min-h-[24px] min-w-[24px] px-2 text-3xs gap-1"
                >
                  <RotateCcw className="w-3 h-3" aria-hidden="true" />
                  Reset Color
                </Button>
              </div>
              <div
                role="group"
                aria-labelledby={`${baseId}-color-looks`}
                className="flex flex-wrap gap-1"
              >
                {COLOR_PRESETS.map((preset) => {
                  const isActive = activeColorPresetId === preset.id;
                  return (
                    <button
                      key={preset.id}
                      type="button"
                      disabled={isLocked}
                      aria-pressed={isActive}
                      data-testid={`color-preset-${preset.id}`}
                      aria-label={`Apply ${preset.label} look`}
                      title={preset.description}
                      onClick={() => {
                        if (applyColorPresetToClip(clipId, preset.id)) {
                          toast.success(`Applied "${preset.label}" look`);
                        }
                      }}
                      className={cn(
                        'min-h-[24px] min-w-[24px] px-2 py-0.5 rounded border text-3xs font-medium transition-colors disabled:opacity-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
                        isActive
                          ? 'border-primary bg-primary/10 text-primary'
                          : 'border-border bg-background hover:border-primary/50 hover:text-foreground text-muted-foreground',
                      )}
                    >
                      {preset.label}
                    </button>
                  );
                })}
              </div>
            </div>
          );
        })()}

        {/* Filter stack */}
        <Collapsible
          open={showFilterPicker}
          onOpenChange={setShowFilterPicker}
          className="space-y-2 pt-2 border-t border-border/60"
        >
          <div className="flex items-center justify-between gap-1">
            <span className="text-3xs font-semibold uppercase text-muted-foreground">
              Effects ({selectedClip.filters.length})
            </span>
            <div className="flex items-center gap-1">
              {selectedClip.filters.length > 0 && (
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  disabled={isLocked}
                  data-testid="clear-all-filters-btn"
                  aria-label="Clear All Filters"
                  title="Remove all applied filters and effects from this clip"
                  onClick={() => {
                    if (clearClipFilters(clipId)) {
                      toast.success('Cleared all filters');
                    }
                  }}
                  className="h-6 min-h-[24px] min-w-[24px] px-2 text-3xs gap-1"
                >
                  <RotateCcw className="w-3 h-3" aria-hidden="true" />
                  Clear All Filters
                </Button>
              )}
              <CollapsibleTrigger asChild>
                <IconButton
                  variant="ghost"
                  className="h-6 w-6"
                  aria-label="Add filter"
                >
                  <Plus className="w-3 h-3" aria-hidden="true" />
                </IconButton>
              </CollapsibleTrigger>
            </div>
          </div>

          <CollapsibleContent className="border border-border rounded-md p-1 bg-muted/20 max-h-32 overflow-y-auto grid grid-cols-2 gap-1">
            {AVAILABLE_FILTERS.map((f) => (
              <button
                key={f.type}
                type="button"
                className="text-left px-2 py-1 text-3xs hover:bg-accent rounded transition-colors truncate"
                onClick={() => {
                  addFilterToClip(clipId, { id: crypto.randomUUID(), type: f.type, label: f.label, params: { ...f.defaults } });
                  setShowFilterPicker(false);
                }}
              >
                {f.label}
              </button>
            ))}
          </CollapsibleContent>

          {selectedClip.filters.length === 0 ? (
            <div className="text-muted-foreground text-3xs text-center py-1">No effects applied</div>
          ) : (
            <div className="space-y-1">
              {selectedClip.filters.map((f) => (
                <div key={f.id} className="flex items-center gap-1.5 bg-muted/40 rounded px-2 py-1">
                  <span className="flex-1 text-3xs font-medium truncate">{f.label || f.type}</span>
                  <button
                    type="button"
                    aria-label={`Remove ${f.label || f.type} filter`}
                    onClick={() => removeFilterFromClip(clipId, f.id)}
                    className="min-h-6 min-w-6 inline-flex items-center justify-center rounded text-destructive hover:opacity-80 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                  >
                    <Trash2 className="w-3 h-3" aria-hidden="true" />
                  </button>
                </div>
              ))}
            </div>
          )}
        </Collapsible>

        {/* Keyframes */}
        <div className="pt-2 border-t border-border/60">
          <KeyframePropertyEditor clipId={clipId} />
        </div>

        {/* Clip color label */}
        <div className="pt-2 border-t border-border/60">
          <div className="flex items-center justify-between gap-2 mb-1.5">
            <span id={`${baseId}-color-label`} className="text-3xs font-semibold uppercase text-muted-foreground">
              Color Label
            </span>
            {activeColorLabel !== 'default' && (
              <Button
                type="button"
                variant="ghost"
                size="sm"
                data-testid="select-same-color-btn"
                aria-label={`Select all unlocked clips with ${activeColorLabel} color label`}
                className="h-6 min-h-[24px] px-1.5 text-3xs text-muted-foreground hover:text-foreground"
                onClick={() => selectClipsByColorLabel(activeColorLabel)}
              >
                Select Same Color
              </Button>
            )}
          </div>
          <div
            role="group"
            aria-labelledby={`${baseId}-color-label`}
            className="flex flex-wrap items-center gap-1.5"
          >
            {CLIP_COLOR_LABEL_SWATCHES.map((swatch) => {
              const isActive = activeColorLabel === swatch.value;
              return (
                <button
                  key={swatch.value}
                  type="button"
                  disabled={isLocked}
                  aria-pressed={isActive}
                  aria-label={`Set clip color label to ${swatch.name}`}
                  data-testid={`color-label-${swatch.value}`}
                  onClick={() => setClipColorLabel(clipId, swatch.value)}
                  className={cn(
                    'min-w-6 min-h-6 w-6 h-6 rounded-full border-2 transition-transform focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-1 focus-visible:ring-offset-background',
                    swatch.swatchClass,
                    isActive ? 'border-foreground scale-110' : 'border-transparent hover:scale-105',
                  )}
                />
              );
            })}
          </div>
        </div>

        {/* Clip color */}
        <div className="pt-2 border-t border-border/60">
          <span id={`${baseId}-color`} className="text-3xs font-semibold uppercase text-muted-foreground block mb-1.5">Clip Color</span>
          <ToggleGroup
            type="single"
            variant="unstyled"
            size="none"
            disabled={isLocked}
            value={selectedClip.color}
            onValueChange={(v) => {
              if (v) updateClip(clipId, { color: v }, false);
            }}
            aria-labelledby={`${baseId}-color`}
            className="justify-start gap-1.5"
          >
            {CLIP_COLORS.map((c) => (
              <ToggleGroupItem
                key={c.value}
                value={c.value}
                aria-label={`Set clip color to ${c.name}`}
                className={cn('min-w-6 min-h-6 w-6 h-6 rounded-full border-2 transition-transform', selectedClip.color === c.value ? 'border-foreground scale-110' : 'border-transparent')}
                style={{ backgroundColor: c.value }}
              />
            ))}
          </ToggleGroup>
        </div>
        </fieldset>
      </div>
      {showSilenceModal && (
        <Suspense fallback={null}>
          <LazySilenceRemovalModal
            open={showSilenceModal}
            onOpenChange={setShowSilenceModal}
            clipId={clipId}
          />
        </Suspense>
      )}
    </div>
  );
}
