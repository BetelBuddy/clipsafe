import { useCallback, useMemo, useState } from 'react';
import {
  EASING_PRESET_OPTIONS,
  KEYFRAME_GRAPH_PROPERTIES,
  KEYFRAME_PROPERTY_META_MAP,
  evaluateKeyframeTrack,
  sampleKeyframeCurve,
  type EasingPreset,
  type KeyframeGraphProperty,
  type KeyframePoint,
} from '@/lib/keyframeCurves';
import {
  DEFAULT_MOTION_PATH_PRESET_ID,
  MOTION_PATH_PRESETS,
  generateMotionPathKeyframes,
  getMotionPathPreset,
  summarizeMotionPathPreset,
  type MotionPathPresetId,
} from '@/lib/motionPathPresets';
import {
  DEFAULT_STABILIZER_PRESET_ID,
  STABILIZER_PRESETS,
  buildPreviewMotionSamples,
  computeStabilizationPlan,
  generateStabilizationKeyframes,
  getStabilizerPreset,
  summarizeStabilizationPlan,
  type StabilizerPresetId,
} from '@/lib/videoStabilizerEngine';
import { DEFAULT_CLIP_TRANSFORM, useEditorStore } from '@/stores/editorStore';
import { useKeyframeStore, type EasingType } from '@/stores/keyframeStore';
import { VStack } from '@astryxdesign/core/VStack';
import { HStack } from '@astryxdesign/core/HStack';
import { Divider } from '@astryxdesign/core/Divider';
import { Button } from '@/components/ui/button';
import { cn } from '@/lib/utils';

export interface KeyframeGraphPanelProps {
  /** Optional explicit clip ID (defaults to active selection in editorStore). */
  clipId?: string | null;
  /** Initial animated property to inspect. */
  initialProperty?: KeyframeGraphProperty;
  /** Optional standalone initial keyframes (for controlled/preview use). */
  initialKeyframes?: readonly KeyframePoint[];
  /** Optional explicit playhead time in seconds (defaults to editorStore playhead). */
  playheadSec?: number;
  /** Optional explicit timeline/clip duration in seconds. */
  durationSec?: number;
  /** Optional close handler for docked views. */
  onClose?: () => void;
  className?: string;
}

const SVG_WIDTH = 320;
const SVG_HEIGHT = 112;
const SVG_PAD_X = 12;
const SVG_PAD_Y = 12;

function toStoreEasing(preset: EasingPreset): EasingType {
  switch (preset) {
    case 'ease-in':
      return 'ease-in';
    case 'ease-out':
      return 'ease-out';
    case 'ease-in-out':
      return 'ease-in-out';
    case 'cubic-bezier':
      return 'bezier';
    case 'linear':
    case 'hold':
    default:
      return 'linear';
  }
}

export function KeyframeGraphPanel({
  clipId: propClipId,
  initialProperty = 'opacity',
  initialKeyframes,
  playheadSec: propPlayheadSec,
  durationSec: propDurationSec,
  onClose,
  className,
}: KeyframeGraphPanelProps) {
  const [property, setProperty] = useState<KeyframeGraphProperty>(initialProperty);
  const [activeEasing, setActiveEasing] = useState<Exclude<EasingPreset, 'cubic-bezier'>>('ease-in-out');
  const [selectedPointId, setSelectedPointId] = useState<string | null>(null);
  const [selectedMotionPresetId, setSelectedMotionPresetId] = useState<MotionPathPresetId>(
    DEFAULT_MOTION_PATH_PRESET_ID,
  );
  const [motionPathFeedback, setMotionPathFeedback] = useState<string | null>(null);
  const [selectedStabilizerPresetId, setSelectedStabilizerPresetId] = useState<StabilizerPresetId>(
    DEFAULT_STABILIZER_PRESET_ID,
  );
  const [stabilizerFeedback, setStabilizerFeedback] = useState<string | null>(null);
  const [localPoints, setLocalPoints] = useState<KeyframePoint[]>(() =>
    initialKeyframes ? [...initialKeyframes] : [],
  );
  // Tracks explicit 'hold' overrides for store-backed keyframes (since keyframeStore EasingType omits 'hold')
  const [holdOverrideIds, setHoldOverrideIds] = useState<ReadonlySet<string>>(() => new Set());

  const storeSelectedClipId = useEditorStore((s) => s.selection[0] ?? null);
  const storeDuration = useEditorStore((s) => s.duration);
  const storePlayhead = useEditorStore((s) => s.playhead);
  const storeClipDuration = useEditorStore((s) => {
    const id = propClipId !== undefined ? propClipId : (s.selection[0] ?? null);
    if (!id) return null;
    return new Map(Object.entries(s.clips)).get(id)?.duration ?? null;
  });

  const storeKeyframes = useKeyframeStore((s) => s.keyframes);
  const addStoreKeyframe = useKeyframeStore((s) => s.addKeyframe);
  const updateStoreKeyframe = useKeyframeStore((s) => s.updateKeyframe);
  const removeStoreKeyframe = useKeyframeStore((s) => s.removeKeyframe);
  const removeClipKeyframes = useKeyframeStore((s) => s.removeClipKeyframes);

  const isStandalone = initialKeyframes !== undefined;
  const activeClipId = propClipId !== undefined ? propClipId : storeSelectedClipId;
  const playhead = propPlayheadSec !== undefined ? propPlayheadSec : storePlayhead;
  const propertyMeta = KEYFRAME_PROPERTY_META_MAP.get(property) ?? KEYFRAME_GRAPH_PROPERTIES[0];

  const keyframes = useMemo<KeyframePoint[]>(() => {
    if (isStandalone) {
      return [...localPoints].sort((a, b) => a.timeSec - b.timeSec || a.id.localeCompare(b.id));
    }
    if (!activeClipId) return [];
    return storeKeyframes
      .filter((k) => k.clipId === activeClipId && k.property === property)
      .map<KeyframePoint>((k) => ({
        id: k.id,
        timeSec: k.time,
        value: k.value,
        easing: holdOverrideIds.has(k.id)
          ? 'hold'
          : k.easing === 'bezier'
            ? 'cubic-bezier'
            : k.easing,
        handleOut: k.bezier ? [k.bezier.x1, k.bezier.y1] : undefined,
        handleIn: k.bezier ? [k.bezier.x2, k.bezier.y2] : undefined,
      }))
      .sort((a, b) => a.timeSec - b.timeSec || a.id.localeCompare(b.id));
  }, [activeClipId, holdOverrideIds, isStandalone, localPoints, property, storeKeyframes]);

  const timeRange = useMemo(() => {
    const minT = keyframes.length > 0 ? Math.min(0, keyframes[0].timeSec) : 0;
    const maxKfT = keyframes.length > 0 ? keyframes[keyframes.length - 1].timeSec : 0;
    const baseDur = propDurationSec !== undefined ? propDurationSec : storeDuration;
    const maxT = Math.max(1, baseDur, maxKfT, playhead);
    return { startSec: minT, endSec: maxT };
  }, [keyframes, playhead, propDurationSec, storeDuration]);

  const sampled = useMemo(
    () =>
      sampleKeyframeCurve(
        keyframes,
        timeRange.startSec,
        timeRange.endSec,
        64,
        propertyMeta.defaultValue,
      ),
    [keyframes, propertyMeta.defaultValue, timeRange.endSec, timeRange.startSec],
  );

  const currentValue = useMemo(
    () => evaluateKeyframeTrack(keyframes, playhead, propertyMeta.defaultValue),
    [keyframes, playhead, propertyMeta.defaultValue],
  );

  const valueBounds = useMemo(() => {
    let minVal = propertyMeta.min;
    let maxVal = propertyMeta.max;
    for (const pt of sampled) {
      if (pt.value < minVal) minVal = pt.value;
      if (pt.value > maxVal) maxVal = pt.value;
    }
    if (maxVal <= minVal) {
      maxVal = minVal + 1;
    }
    return { minVal, maxVal };
  }, [propertyMeta.max, propertyMeta.min, sampled]);

  const mapX = useCallback(
    (t: number): number => {
      const span = Math.max(0.001, timeRange.endSec - timeRange.startSec);
      const norm = (t - timeRange.startSec) / span;
      return SVG_PAD_X + norm * (SVG_WIDTH - SVG_PAD_X * 2);
    },
    [timeRange.endSec, timeRange.startSec],
  );

  const mapY = useCallback(
    (val: number): number => {
      const span = Math.max(0.0001, valueBounds.maxVal - valueBounds.minVal);
      const norm = (val - valueBounds.minVal) / span;
      return SVG_HEIGHT - SVG_PAD_Y - norm * (SVG_HEIGHT - SVG_PAD_Y * 2);
    },
    [valueBounds.maxVal, valueBounds.minVal],
  );

  const polylinePoints = useMemo(
    () => sampled.map((pt) => `${mapX(pt.t).toFixed(1)},${mapY(pt.value).toFixed(1)}`).join(' '),
    [mapX, mapY, sampled],
  );

  const effectiveSelectedId =
    selectedPointId && keyframes.some((k) => k.id === selectedPointId)
      ? selectedPointId
      : keyframes[keyframes.length - 1]?.id ?? null;

  const handleSelectEasing = (preset: Exclude<EasingPreset, 'cubic-bezier'>) => {
    setActiveEasing(preset);
    if (!effectiveSelectedId) return;

    if (isStandalone) {
      setLocalPoints((prev) =>
        prev.map((kf) => (kf.id === effectiveSelectedId ? { ...kf, easing: preset } : kf)),
      );
      return;
    }

    setHoldOverrideIds((prev) => {
      const next = new Set(prev);
      if (preset === 'hold') next.add(effectiveSelectedId);
      else next.delete(effectiveSelectedId);
      return next;
    });
    updateStoreKeyframe(effectiveSelectedId, { easing: toStoreEasing(preset) });
  };

  const handleAddKeyframe = () => {
    const roundedTime = Number(Math.max(0, playhead).toFixed(3));
    const roundedVal = Number(currentValue.toFixed(3));

    if (isStandalone) {
      const newId = `kf-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
      setLocalPoints((prev) => [
        ...prev,
        { id: newId, timeSec: roundedTime, value: roundedVal, easing: activeEasing },
      ]);
      setSelectedPointId(newId);
      return;
    }

    if (!activeClipId) return;
    const newId = addStoreKeyframe({
      clipId: activeClipId,
      property,
      time: roundedTime,
      value: roundedVal,
      easing: toStoreEasing(activeEasing),
    });
    if (activeEasing === 'hold') {
      setHoldOverrideIds((prev) => new Set(prev).add(newId));
    }
    setSelectedPointId(newId);
  };

  const handleDeleteKeyframe = () => {
    if (!effectiveSelectedId) return;

    if (isStandalone) {
      setLocalPoints((prev) => prev.filter((kf) => kf.id !== effectiveSelectedId));
      setSelectedPointId(null);
      return;
    }

    setHoldOverrideIds((prev) => {
      if (!prev.has(effectiveSelectedId)) return prev;
      const next = new Set(prev);
      next.delete(effectiveSelectedId);
      return next;
    });
    removeStoreKeyframe(effectiveSelectedId);
    setSelectedPointId(null);
  };

  const activePoint = keyframes.find((k) => k.id === effectiveSelectedId) ?? null;
  const displayedEasing = activePoint?.easing ?? activeEasing;
  const canEditKeyframes = isStandalone || Boolean(activeClipId);

  const effectivePresetDuration = useMemo(() => {
    if (storeClipDuration !== null && Number.isFinite(storeClipDuration) && storeClipDuration > 0) {
      return storeClipDuration;
    }
    if (propDurationSec !== undefined && Number.isFinite(propDurationSec) && propDurationSec > 0) {
      return propDurationSec;
    }
    return storeDuration > 0 ? storeDuration : 0;
  }, [propDurationSec, storeClipDuration, storeDuration]);

  const motionPresetSummary = useMemo(
    () => summarizeMotionPathPreset(selectedMotionPresetId, effectivePresetDuration),
    [effectivePresetDuration, selectedMotionPresetId],
  );

  const previewStabilizationPlan = useMemo(() => {
    const samples = buildPreviewMotionSamples(effectivePresetDuration);
    return computeStabilizationPlan(samples, selectedStabilizerPresetId, effectivePresetDuration);
  }, [effectivePresetDuration, selectedStabilizerPresetId]);

  const stabilizerSummary = useMemo(
    () => summarizeStabilizationPlan(previewStabilizationPlan),
    [previewStabilizationPlan],
  );

  const handleSelectStabilizerPreset = (presetId: StabilizerPresetId) => {
    setSelectedStabilizerPresetId(presetId);
    setStabilizerFeedback(null);
  };

  const handleApplyStabilization = () => {
    if (isStandalone || !activeClipId) {
      setStabilizerFeedback('Select an unlocked clip to apply stabilization keyframes.');
      return;
    }

    const state = useEditorStore.getState();
    const clipsMap = new Map(Object.entries(state.clips));
    const clip = clipsMap.get(activeClipId);
    if (!clip) {
      setStabilizerFeedback('Selected clip was not found.');
      return;
    }

    const track = state.tracks.find((t) => t.id === clip.trackId);
    if (track?.locked) {
      const lockedMsg = `Track "${track.label}" is locked — unlock track to apply stabilization.`;
      setStabilizerFeedback(lockedMsg);
      useEditorStore.setState({ liveAnnouncement: lockedMsg });
      return;
    }

    const preset = getStabilizerPreset(selectedStabilizerPresetId);
    const samples = buildPreviewMotionSamples(clip.duration);
    const plan = computeStabilizationPlan(samples, preset.id, clip.duration);
    const generated = generateStabilizationKeyframes(plan);

    if (generated.totalKeyframes === 0) {
      const emptyMsg = `Clip "${clip.label || clip.id}" duration must be greater than 0s.`;
      setStabilizerFeedback(emptyMsg);
      useEditorStore.setState({ liveAnnouncement: emptyMsg });
      return;
    }

    // Record a single undoable history snapshot before mutating the clip
    state.pushHistory(`Apply ${preset.label} stabilization`);

    const baseTransform = clip.transform ?? DEFAULT_CLIP_TRANSFORM;
    const updatedClip = {
      ...clip,
      stabilizationKeyframes: generated,
      transform: {
        ...baseTransform,
        x: generated.positionX[0]?.value ?? baseTransform.x,
        y: generated.positionY[0]?.value ?? baseTransform.y,
        rotation: generated.rotation[0]?.value ?? baseTransform.rotation,
        scale: generated.scale[0]?.value ?? baseTransform.scale,
      },
    };

    clipsMap.set(activeClipId, updatedClip);
    const nextClips = Object.fromEntries(clipsMap);

    // Sync generated stabilization keyframes into keyframeStore for immediate curve visualization
    removeClipKeyframes(activeClipId);
    const clipStart = Number.isFinite(clip.startOnTimeline) ? Math.max(0, clip.startOnTimeline) : 0;
    const trackEntries: ReadonlyArray<readonly [KeyframeGraphProperty, typeof generated.scale]> = [
      ['positionX', generated.positionX],
      ['positionY', generated.positionY],
      ['rotation', generated.rotation],
      ['scale', generated.scale],
    ];
    for (const [propName, kfs] of trackEntries) {
      for (let i = 0; i < kfs.length; i += 1) {
        const kf = kfs[i];
        addStoreKeyframe({
          clipId: activeClipId,
          property: propName,
          time: Number((clipStart + kf.time).toFixed(3)),
          value: kf.value,
          easing: toStoreEasing(kf.easing),
        });
      }
    }

    const appliedMsg = `Applied ${preset.label} (${generated.autoZoomScale.toFixed(2)}x zoom, ${generated.totalKeyframes} kfs) to ${clip.label || 'clip'}`;
    useEditorStore.setState({
      clips: nextClips,
      hasUnsavedChanges: true,
      liveAnnouncement: appliedMsg,
    });
    setStabilizerFeedback(appliedMsg);
  };

  const handleSelectMotionPreset = (presetId: MotionPathPresetId) => {
    setSelectedMotionPresetId(presetId);
    setMotionPathFeedback(null);
  };

  const handleApplyMotionPreset = () => {
    if (isStandalone || !activeClipId) {
      setMotionPathFeedback('Select an unlocked clip to apply a motion path preset.');
      return;
    }

    const state = useEditorStore.getState();
    const clipsMap = new Map(Object.entries(state.clips));
    const clip = clipsMap.get(activeClipId);
    if (!clip) {
      setMotionPathFeedback('Selected clip was not found.');
      return;
    }

    const track = state.tracks.find((t) => t.id === clip.trackId);
    if (track?.locked) {
      const lockedMsg = `Track "${track.label}" is locked — unlock track to apply motion preset.`;
      setMotionPathFeedback(lockedMsg);
      useEditorStore.setState({ liveAnnouncement: lockedMsg });
      return;
    }

    const preset = getMotionPathPreset(selectedMotionPresetId);
    const generated = generateMotionPathKeyframes(preset.id, clip.duration);
    if (generated.totalKeyframes === 0) {
      const emptyMsg = `Clip "${clip.label || clip.id}" duration must be greater than 0s.`;
      setMotionPathFeedback(emptyMsg);
      useEditorStore.setState({ liveAnnouncement: emptyMsg });
      return;
    }

    // Record a single undoable history snapshot before mutating the clip
    state.pushHistory(`Apply ${preset.label} motion preset`);

    const baseTransform = clip.transform ?? DEFAULT_CLIP_TRANSFORM;
    const updatedClip = {
      ...clip,
      motionPathKeyframes: generated,
      transform: {
        ...baseTransform,
        scale: generated.scale[0]?.value ?? baseTransform.scale,
        x: generated.positionX[0]?.value ?? baseTransform.x,
        y: generated.positionY[0]?.value ?? baseTransform.y,
      },
      opacity: generated.opacity[0]?.value ?? clip.opacity,
    };

    clipsMap.set(activeClipId, updatedClip);
    const nextClips = Object.fromEntries(clipsMap);

    // Sync generated keyframes into keyframeStore for immediate curve visualization
    removeClipKeyframes(activeClipId);
    const clipStart = Number.isFinite(clip.startOnTimeline) ? Math.max(0, clip.startOnTimeline) : 0;
    const trackEntries: ReadonlyArray<readonly [KeyframeGraphProperty, typeof generated.scale]> = [
      ['scale', generated.scale],
      ['positionX', generated.positionX],
      ['positionY', generated.positionY],
      ['opacity', generated.opacity],
    ];
    for (const [propName, kfs] of trackEntries) {
      for (let i = 0; i < kfs.length; i += 1) {
        const kf = kfs[i];
        addStoreKeyframe({
          clipId: activeClipId,
          property: propName,
          time: Number((clipStart + kf.time).toFixed(3)),
          value: kf.value,
          easing: toStoreEasing(kf.easing),
        });
      }
    }

    const appliedMsg = `Applied ${preset.label} (${generated.totalKeyframes} kfs) to ${clip.label || 'clip'}`;
    useEditorStore.setState({
      clips: nextClips,
      hasUnsavedChanges: true,
      liveAnnouncement: appliedMsg,
    });
    setMotionPathFeedback(appliedMsg);
  };

  return (
    <VStack
      as="section"
      gap={1.5}
      data-testid="keyframe-graph-panel"
      aria-label="Keyframe Bezier Curve Editor"
      className={cn(
        'rounded border border-border bg-card p-2 text-xs',
        className,
      )}
    >
      <HStack wrap="wrap" align="center" justify="between" gap={1.5}>
        <div
          role="group"
          aria-label="Animated clip property"
          className="flex flex-wrap items-center gap-1"
        >
          {KEYFRAME_GRAPH_PROPERTIES.map((item) => {
            const active = property === item.id;
            return (
              <button
                key={item.id}
                type="button"
                data-testid={`kf-prop-${item.id}`}
                aria-pressed={active}
                onClick={() => setProperty(item.id)}
                className={cn(
                  'h-6 px-2 rounded border text-3xs font-medium transition-colors focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring',
                  active
                    ? 'border-primary bg-primary text-primary-foreground'
                    : 'border-border bg-muted/20 text-muted-foreground hover:text-foreground hover:bg-muted/40',
                )}
              >
                {item.label}
              </button>
            );
          })}
        </div>

        <HStack align="center" gap={1}>
          <button
            type="button"
            data-testid="kf-add-button"
            disabled={!canEditKeyframes}
            onClick={handleAddKeyframe}
            className="h-6 px-2 rounded border border-border bg-muted/20 text-3xs font-medium text-foreground hover:bg-muted/40 disabled:opacity-40"
          >
            + Keyframe
          </button>
          <button
            type="button"
            data-testid="kf-delete-button"
            disabled={!effectiveSelectedId}
            onClick={handleDeleteKeyframe}
            className="h-6 px-2 rounded border border-border bg-muted/20 text-3xs font-medium text-muted-foreground hover:text-foreground hover:bg-muted/40 disabled:opacity-40"
          >
            Delete
          </button>
          {onClose && (
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={onClose}
              aria-label="Close Keyframe Graph"
              className="h-6 px-2 text-3xs text-muted-foreground hover:text-foreground"
            >
              Close
            </Button>
          )}
        </HStack>
      </HStack>

      <svg
        viewBox={`0 0 ${SVG_WIDTH} ${SVG_HEIGHT}`}
        data-testid="keyframe-curve-svg"
        role="img"
        aria-label={`${propertyMeta.label} keyframe curve graph`}
        className="w-full h-28 rounded border border-border bg-background"
      >
        {/* Horizontal graticule lines */}
        {[0.25, 0.5, 0.75].map((ratio) => {
          const y = SVG_PAD_Y + ratio * (SVG_HEIGHT - SVG_PAD_Y * 2);
          return (
            <line
              key={ratio}
              x1={SVG_PAD_X}
              y1={y}
              x2={SVG_WIDTH - SVG_PAD_X}
              y2={y}
              stroke="currentColor"
              strokeOpacity={0.12}
              strokeWidth={1}
            />
          );
        })}

        {/* Sampled bezier curve polyline */}
        <polyline
          data-testid="keyframe-curve-polyline"
          fill="none"
          stroke="hsl(var(--primary))"
          strokeWidth={2}
          strokeLinejoin="round"
          strokeLinecap="round"
          points={polylinePoints}
        />

        {/* Playhead vertical cursor */}
        <line
          x1={mapX(playhead)}
          y1={SVG_PAD_Y}
          x2={mapX(playhead)}
          y2={SVG_HEIGHT - SVG_PAD_Y}
          stroke="#f59e0b"
          strokeWidth={1}
          strokeDasharray="2 2"
        />

        {/* Keyframe control points */}
        {keyframes.map((kf) => {
          const cx = mapX(kf.timeSec);
          const cy = mapY(kf.value);
          const isSelected = kf.id === effectiveSelectedId;
          return (
            <circle
              key={kf.id}
              cx={cx}
              cy={cy}
              r={isSelected ? 4.5 : 3.5}
              fill={isSelected ? '#f59e0b' : 'hsl(var(--primary))'}
              stroke="hsl(var(--background))"
              strokeWidth={1.5}
              className="cursor-pointer"
              onClick={() => setSelectedPointId(kf.id)}
            />
          );
        })}
      </svg>

      <HStack wrap="wrap" align="center" justify="between" gap={1.5}>
        <div
          role="group"
          aria-label="Keyframe easing presets"
          className="flex flex-wrap items-center gap-1"
        >
          {EASING_PRESET_OPTIONS.map((opt) => {
            const pressed = displayedEasing === opt.id;
            return (
              <button
                key={opt.id}
                type="button"
                data-testid={`kf-easing-${opt.id}`}
                aria-pressed={pressed}
                title={opt.title}
                onClick={() => handleSelectEasing(opt.id)}
                className={cn(
                  'h-6 px-2 rounded border text-3xs font-medium transition-colors focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring',
                  pressed
                    ? 'border-primary bg-primary text-primary-foreground'
                    : 'border-border bg-muted/20 text-muted-foreground hover:text-foreground hover:bg-muted/40',
                )}
              >
                {opt.label}
              </button>
            );
          })}
        </div>

        <div
          role="status"
          aria-live="polite"
          data-testid="keyframe-graph-status"
          className="text-3xs font-mono text-muted-foreground"
        >
          {propertyMeta.label}: {currentValue.toFixed(2)}
          {propertyMeta.unit} · {keyframes.length} {keyframes.length === 1 ? 'kf' : 'kfs'} ·{' '}
          {displayedEasing} · t={playhead.toFixed(2)}s
        </div>
      </HStack>

      <Divider variant="subtle" />

      <VStack
        gap={1.5}
        data-testid="motion-path-presets-panel"
        aria-label="Motion Path Presets"
      >
        <HStack wrap="wrap" align="center" justify="between" gap={1.5}>
          <div
            role="group"
            aria-label="Motion path presets"
            className="flex flex-wrap items-center gap-1"
          >
            {MOTION_PATH_PRESETS.map((preset) => {
              const pressed = selectedMotionPresetId === preset.id;
              return (
                <button
                  key={preset.id}
                  type="button"
                  data-testid={`motion-preset-${preset.id}`}
                  aria-pressed={pressed}
                  title={preset.description}
                  onClick={() => handleSelectMotionPreset(preset.id)}
                  className={cn(
                    'h-6 px-2 rounded border text-3xs font-medium transition-colors focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring',
                    pressed
                      ? 'border-primary bg-primary text-primary-foreground'
                      : 'border-border bg-muted/20 text-muted-foreground hover:text-foreground hover:bg-muted/40',
                  )}
                >
                  {preset.shortLabel}
                </button>
              );
            })}
          </div>

          <button
            type="button"
            data-testid="apply-motion-preset-button"
            disabled={isStandalone || !activeClipId}
            onClick={handleApplyMotionPreset}
            className="h-6 px-2.5 rounded border border-primary/50 bg-primary/15 text-3xs font-medium text-primary hover:bg-primary/25 disabled:opacity-40 focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring"
          >
            Apply Motion Preset
          </button>
        </HStack>

        <div
          role={isStandalone ? undefined : 'status'}
          aria-live={isStandalone ? undefined : 'polite'}
          data-testid="motion-path-status"
          className="text-3xs font-mono text-muted-foreground"
        >
          {motionPathFeedback ?? motionPresetSummary}
        </div>
      </VStack>

      <Divider variant="subtle" />

      <VStack
        gap={1.5}
        data-testid="video-stabilizer-panel"
        aria-label="Video Stabilizer and Horizon Level"
      >
        <HStack wrap="wrap" align="center" justify="between" gap={1.5}>
          <div
            role="group"
            aria-label="Video stabilization presets"
            className="flex flex-wrap items-center gap-1"
          >
            {STABILIZER_PRESETS.map((preset) => {
              const pressed = selectedStabilizerPresetId === preset.id;
              return (
                <button
                  key={preset.id}
                  type="button"
                  data-testid={`stabilizer-preset-${preset.id}`}
                  aria-pressed={pressed}
                  title={preset.description}
                  onClick={() => handleSelectStabilizerPreset(preset.id)}
                  className={cn(
                    'h-6 px-2 rounded border text-3xs font-medium transition-colors focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring',
                    pressed
                      ? 'border-primary bg-primary text-primary-foreground'
                      : 'border-border bg-muted/20 text-muted-foreground hover:text-foreground hover:bg-muted/40',
                  )}
                >
                  {preset.shortLabel}
                </button>
              );
            })}
          </div>

          <button
            type="button"
            data-testid="apply-stabilization-button"
            disabled={isStandalone || !activeClipId}
            onClick={handleApplyStabilization}
            className="h-6 px-2.5 rounded border border-primary/50 bg-primary/15 text-3xs font-medium text-primary hover:bg-primary/25 disabled:opacity-40 focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring"
          >
            Apply Stabilization Keyframes
          </button>
        </HStack>

        <div
          role={isStandalone ? undefined : 'status'}
          aria-live={isStandalone ? undefined : 'polite'}
          data-testid="video-stabilizer-status"
          className="text-3xs font-mono text-muted-foreground"
        >
          {stabilizerFeedback ?? stabilizerSummary}
        </div>
      </VStack>
    </VStack>
  );
}
