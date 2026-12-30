/**
 * Pure, zero-dependency, 100% client-side Aspect-Ratio Smart Reframe Engine.
 *
 * Computes subject-weighted crop boxes clamped strictly inside source frame
 * dimensions and generates smoothed pan/scan positionX, positionY, and scale
 * keyframe tracks compatible with ClipSafe's Pro-NLE editorStore.
 */

export type ReframeAspectRatio = '9:16' | '1:1' | '4:5' | '16:9';

export interface SmartReframeConfig {
  readonly id: ReframeAspectRatio;
  readonly label: string;
  readonly description: string;
  readonly targetWidth: number;
  readonly targetHeight: number;
  readonly aspectRatio: number;
  readonly defaultSmoothing: number;
}

export interface ReframeSubjectSample {
  readonly timeSeconds: number;
  readonly focusX: number;
  readonly focusY: number;
  readonly confidence: number;
}

export interface SmartReframeCrop {
  readonly cropX: number;
  readonly cropY: number;
  readonly cropWidth: number;
  readonly cropHeight: number;
  readonly normalizedOffsetX: number;
  readonly normalizedOffsetY: number;
  readonly scale: number;
}

export interface ReframeKeyframePoint {
  readonly time: number;
  readonly value: number;
}

export interface SmartReframeKeyframes {
  readonly targetAspect: ReframeAspectRatio;
  readonly positionX: ReframeKeyframePoint[];
  readonly positionY: ReframeKeyframePoint[];
  readonly scale: ReframeKeyframePoint[];
}

export const SMART_REFRAME_PRESETS: readonly SmartReframeConfig[] = Object.freeze([
  Object.freeze({
    id: '9:16' as const,
    label: '9:16 Vertical (TikTok / Reels / Shorts)',
    description: 'Tall 1080×1920 vertical reframe that tracks your subject across widescreen footage.',
    targetWidth: 1080,
    targetHeight: 1920,
    aspectRatio: 9 / 16,
    defaultSmoothing: 0.35,
  }),
  Object.freeze({
    id: '1:1' as const,
    label: '1:1 Square (Feed / LinkedIn / X)',
    description: 'Balanced 1080×1080 square reframe centered on the primary subject.',
    targetWidth: 1080,
    targetHeight: 1080,
    aspectRatio: 1,
    defaultSmoothing: 0.35,
  }),
  Object.freeze({
    id: '4:5' as const,
    label: '4:5 Portrait (Instagram Feed)',
    description: 'Max-height 1080×1350 Instagram feed portrait crop with gentle pan damping.',
    targetWidth: 1080,
    targetHeight: 1350,
    aspectRatio: 4 / 5,
    defaultSmoothing: 0.35,
  }),
  Object.freeze({
    id: '16:9' as const,
    label: '16:9 Widescreen (YouTube / Broadcast)',
    description: 'Standard 1920×1080 horizontal framing for vertical or tall source clips.',
    targetWidth: 1920,
    targetHeight: 1080,
    aspectRatio: 16 / 9,
    defaultSmoothing: 0.35,
  }),
]);

export const SMART_REFRAME_PRESET_MAP: ReadonlyMap<string, SmartReframeConfig> = new Map(
  SMART_REFRAME_PRESETS.map((preset) => [preset.id, preset]),
);

export function getSmartReframePreset(
  aspect: string | null | undefined,
): SmartReframeConfig | undefined {
  if (!aspect) return undefined;
  return SMART_REFRAME_PRESET_MAP.get(aspect);
}

function clamp(value: number, min: number, max: number): number {
  if (!Number.isFinite(value)) return min;
  return Math.max(min, Math.min(max, value));
}

function round4(value: number): number {
  return Math.round(value * 10000) / 10000;
}

const ZERO_CROP: SmartReframeCrop = Object.freeze({
  cropX: 0,
  cropY: 0,
  cropWidth: 0,
  cropHeight: 0,
  normalizedOffsetX: 0,
  normalizedOffsetY: 0,
  scale: 1,
});

/**
 * Computes a subject-weighted crop box clamped cleanly inside the source frame.
 *
 * `focusX` and `focusY` are normalized `[0, 1]` coordinates (default `0.5`).
 * `normalizedOffsetX` and `normalizedOffsetY` represent the centered pan offset
 * in `[-0.5, 0.5]` needed to keep the crop window centered in the target frame.
 */
export function computeSmartReframeCrop(
  sourceWidth: number,
  sourceHeight: number,
  targetAspect: ReframeAspectRatio,
  focusX = 0.5,
  focusY = 0.5,
): SmartReframeCrop {
  if (
    !Number.isFinite(sourceWidth) ||
    !Number.isFinite(sourceHeight) ||
    sourceWidth <= 0 ||
    sourceHeight <= 0
  ) {
    return ZERO_CROP;
  }

  const preset = SMART_REFRAME_PRESET_MAP.get(targetAspect);
  if (!preset) {
    return ZERO_CROP;
  }

  const safeFocusX = Number.isFinite(focusX) ? clamp(focusX, 0, 1) : 0.5;
  const safeFocusY = Number.isFinite(focusY) ? clamp(focusY, 0, 1) : 0.5;

  const sourceRatio = sourceWidth / sourceHeight;
  const targetRatio = preset.aspectRatio;

  let cropWidth: number;
  let cropHeight: number;
  if (sourceRatio > targetRatio) {
    cropHeight = sourceHeight;
    cropWidth = Math.min(sourceWidth, sourceHeight * targetRatio);
  } else {
    cropWidth = sourceWidth;
    cropHeight = Math.min(sourceHeight, sourceWidth / targetRatio);
  }

  const maxX = Math.max(0, sourceWidth - cropWidth);
  const maxY = Math.max(0, sourceHeight - cropHeight);

  const desiredCenterX = safeFocusX * sourceWidth;
  const desiredCenterY = safeFocusY * sourceHeight;

  const cropX = clamp(desiredCenterX - cropWidth / 2, 0, maxX);
  const cropY = clamp(desiredCenterY - cropHeight / 2, 0, maxY);

  const cropCenterX = cropX + cropWidth / 2;
  const cropCenterY = cropY + cropHeight / 2;

  const normalizedOffsetX = clamp(0.5 - cropCenterX / sourceWidth, -0.5, 0.5);
  const normalizedOffsetY = clamp(0.5 - cropCenterY / sourceHeight, -0.5, 0.5);

  const scaleX = cropWidth > 0 ? sourceWidth / cropWidth : 1;
  const scaleY = cropHeight > 0 ? sourceHeight / cropHeight : 1;
  const scale = Math.max(1, scaleX, scaleY);

  return {
    cropX: round4(cropX),
    cropY: round4(cropY),
    cropWidth: round4(cropWidth),
    cropHeight: round4(cropHeight),
    normalizedOffsetX: round4(normalizedOffsetX),
    normalizedOffsetY: round4(normalizedOffsetY),
    scale: round4(scale),
  };
}

/**
 * Smooths subject motion across time samples using confidence-weighted
 * exponential damping and outputs sorted `positionX`, `positionY`, and `scale`
 * keyframes compatible with `editorStore` keyframe tracks.
 */
export function generateReframePanKeyframes(
  samples: readonly ReframeSubjectSample[],
  sourceWidth: number,
  sourceHeight: number,
  targetAspect: ReframeAspectRatio,
  smoothing = 0.35,
): SmartReframeKeyframes {
  const empty: SmartReframeKeyframes = {
    targetAspect,
    positionX: [],
    positionY: [],
    scale: [],
  };

  if (
    !Array.isArray(samples) ||
    samples.length === 0 ||
    !Number.isFinite(sourceWidth) ||
    !Number.isFinite(sourceHeight) ||
    sourceWidth <= 0 ||
    sourceHeight <= 0 ||
    !SMART_REFRAME_PRESET_MAP.has(targetAspect)
  ) {
    return empty;
  }

  const validSamples = samples
    .filter(
      (s) =>
        s &&
        Number.isFinite(s.timeSeconds) &&
        s.timeSeconds >= 0 &&
        Number.isFinite(s.focusX) &&
        Number.isFinite(s.focusY),
    )
    .map((s) => ({
      timeSeconds: round4(s.timeSeconds),
      focusX: clamp(s.focusX, 0, 1),
      focusY: clamp(s.focusY, 0, 1),
      confidence: Number.isFinite(s.confidence) ? clamp(s.confidence, 0, 1) : 1,
    }))
    .sort((a, b) => a.timeSeconds - b.timeSeconds);

  if (validSamples.length === 0) {
    return empty;
  }

  // Deduplicate identical timestamps, keeping the higher-confidence sample
  const deduped: Array<{ timeSeconds: number; focusX: number; focusY: number; confidence: number }> = [];
  for (const sample of validSamples) {
    const prev = deduped[deduped.length - 1];
    if (prev && Math.abs(prev.timeSeconds - sample.timeSeconds) < 1e-4) {
      if (sample.confidence >= prev.confidence) {
        deduped[deduped.length - 1] = sample;
      }
    } else {
      deduped.push(sample);
    }
  }

  const safeSmoothing = Number.isFinite(smoothing) ? clamp(smoothing, 0, 0.95) : 0.35;
  const baseResponsiveness = 1 - safeSmoothing;

  const positionX: ReframeKeyframePoint[] = [];
  const positionY: ReframeKeyframePoint[] = [];
  const scale: ReframeKeyframePoint[] = [];

  let smoothedX = deduped[0].focusX;
  let smoothedY = deduped[0].focusY;

  for (let i = 0; i < deduped.length; i += 1) {
    const sample = deduped[i];
    if (i > 0) {
      const confidenceWeight = Math.max(0.1, sample.confidence);
      const alpha = clamp(baseResponsiveness * confidenceWeight, 0.05, 1);
      smoothedX = smoothedX + alpha * (sample.focusX - smoothedX);
      smoothedY = smoothedY + alpha * (sample.focusY - smoothedY);
    }

    const crop = computeSmartReframeCrop(
      sourceWidth,
      sourceHeight,
      targetAspect,
      smoothedX,
      smoothedY,
    );

    positionX.push({ time: sample.timeSeconds, value: crop.normalizedOffsetX });
    positionY.push({ time: sample.timeSeconds, value: crop.normalizedOffsetY });
    scale.push({ time: sample.timeSeconds, value: crop.scale });
  }

  return {
    targetAspect,
    positionX,
    positionY,
    scale,
  };
}
