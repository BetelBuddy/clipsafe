/**
 * Pure, zero-dependency, 100% browser-side Local Motion Tracking &
 * Planar Pinning Keyframe Generator.
 *
 * Uses fast SAD (Sum of Absolute Differences) luma block matching across
 * RGBA frame samples and converts tracked trajectories into centered
 * normalized positionX/positionY keyframes for pinning overlays, text,
 * and callouts onto moving subjects.
 */

export interface TrackBox {
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface TrackFrameSample {
  timeSeconds: number;
  width: number;
  height: number;
  rgba: Uint8ClampedArray;
}

export interface MotionTrackPoint {
  timeSeconds: number;
  x: number;
  y: number;
  confidence: number;
}

export interface MotionTrackOptions {
  searchRadius?: number;
}

export interface KeyframeSample {
  time: number;
  value: number;
}

export interface MotionTrackKeyframes {
  positionX: KeyframeSample[];
  positionY: KeyframeSample[];
}

function isValidFrame(frame: TrackFrameSample | null | undefined): frame is TrackFrameSample {
  if (!frame) return false;
  if (
    !Number.isFinite(frame.timeSeconds) ||
    !Number.isFinite(frame.width) ||
    !Number.isFinite(frame.height)
  ) {
    return false;
  }
  const w = Math.floor(frame.width);
  const h = Math.floor(frame.height);
  if (w < 1 || h < 1) return false;
  if (!(frame.rgba instanceof Uint8ClampedArray)) return false;
  return frame.rgba.length >= w * h * 4;
}

/** Fast integer Rec.601 luma approximation in [0, 255]. */
function sampleLuma(rgba: Uint8ClampedArray, offset: number): number {
  return (77 * rgba[offset] + 150 * rgba[offset + 1] + 29 * rgba[offset + 2]) >> 8;
}

function extractPatchLuma(
  rgba: Uint8ClampedArray,
  frameWidth: number,
  x: number,
  y: number,
  boxWidth: number,
  boxHeight: number,
): Uint8Array {
  const patch = new Uint8Array(boxWidth * boxHeight);
  let idx = 0;
  for (let row = 0; row < boxHeight; row += 1) {
    const rowStart = ((y + row) * frameWidth + x) * 4;
    for (let col = 0; col < boxWidth; col += 1) {
      patch[idx] = sampleLuma(rgba, rowStart + col * 4);
      idx += 1;
    }
  }
  return patch;
}

function computePatchSad(
  rgba: Uint8ClampedArray,
  frameWidth: number,
  candX: number,
  candY: number,
  boxWidth: number,
  boxHeight: number,
  template: Uint8Array,
): number {
  let sad = 0;
  let idx = 0;
  for (let row = 0; row < boxHeight; row += 1) {
    const rowStart = ((candY + row) * frameWidth + candX) * 4;
    for (let col = 0; col < boxWidth; col += 1) {
      const luma = sampleLuma(rgba, rowStart + col * 4);
      sad += Math.abs(luma - template[idx]);
      idx += 1;
    }
  }
  return sad;
}

function round4(n: number): number {
  return Math.round(n * 10000) / 10000;
}

/**
 * Tracks a rectangular image patch across a sequence of RGBA frame samples
 * using SAD (Sum of Absolute Differences) luma block matching within
 * `searchRadius` pixels per frame step.
 *
 * Returns pixel center `(x, y)` and `[0, 1]` confidence per valid frame.
 * Safely handles empty inputs, single frames, and out-of-bounds initial boxes.
 */
export function trackPatchAcrossFrames(
  frames: readonly TrackFrameSample[],
  initialBox: TrackBox,
  options?: MotionTrackOptions,
): MotionTrackPoint[] {
  if (!Array.isArray(frames) || frames.length === 0 || !initialBox) return [];

  const validFrames = frames.filter(isValidFrame);
  if (validFrames.length === 0) return [];

  const first = validFrames[0];
  const f0W = Math.floor(first.width);
  const f0H = Math.floor(first.height);

  if (
    !Number.isFinite(initialBox.x) ||
    !Number.isFinite(initialBox.y) ||
    !Number.isFinite(initialBox.width) ||
    !Number.isFinite(initialBox.height)
  ) {
    return [];
  }

  const boxW = Math.max(1, Math.min(f0W, Math.round(initialBox.width)));
  const boxH = Math.max(1, Math.min(f0H, Math.round(initialBox.height)));
  let curX = Math.max(0, Math.min(f0W - boxW, Math.round(initialBox.x)));
  let curY = Math.max(0, Math.min(f0H - boxH, Math.round(initialBox.y)));

  const rawRadius = options?.searchRadius;
  const searchRadius =
    typeof rawRadius === 'number' && Number.isFinite(rawRadius)
      ? Math.max(0, Math.min(128, Math.round(rawRadius)))
      : 16;

  const template = extractPatchLuma(first.rgba, f0W, curX, curY, boxW, boxH);
  const maxSad = boxW * boxH * 255;

  const results: MotionTrackPoint[] = [
    {
      timeSeconds: first.timeSeconds,
      x: round4(curX + boxW / 2),
      y: round4(curY + boxH / 2),
      confidence: 1,
    },
  ];

  for (let i = 1; i < validFrames.length; i += 1) {
    const frame = validFrames[i];
    const fw = Math.floor(frame.width);
    const fh = Math.floor(frame.height);

    // If frame is smaller than template patch, clamp safely and emit zero confidence
    if (fw < boxW || fh < boxH) {
      results.push({
        timeSeconds: frame.timeSeconds,
        x: round4(Math.min(fw / 2, curX + boxW / 2)),
        y: round4(Math.min(fh / 2, curY + boxH / 2)),
        confidence: 0,
      });
      continue;
    }

    const clampedCurX = Math.max(0, Math.min(fw - boxW, curX));
    const clampedCurY = Math.max(0, Math.min(fh - boxH, curY));

    const minX = Math.max(0, clampedCurX - searchRadius);
    const maxX = Math.min(fw - boxW, clampedCurX + searchRadius);
    const minY = Math.max(0, clampedCurY - searchRadius);
    const maxY = Math.min(fh - boxH, clampedCurY + searchRadius);

    let bestX = clampedCurX;
    let bestY = clampedCurY;
    let bestSad = Number.POSITIVE_INFINITY;

    for (let cy = minY; cy <= maxY; cy += 1) {
      for (let cx = minX; cx <= maxX; cx += 1) {
        const sad = computePatchSad(frame.rgba, fw, cx, cy, boxW, boxH, template);
        if (sad < bestSad) {
          bestSad = sad;
          bestX = cx;
          bestY = cy;
          if (bestSad === 0) break;
        }
      }
      if (bestSad === 0) break;
    }

    curX = bestX;
    curY = bestY;
    const confidence =
      maxSad > 0 && Number.isFinite(bestSad)
        ? Math.max(0, Math.min(1, 1 - bestSad / maxSad))
        : 0;

    results.push({
      timeSeconds: frame.timeSeconds,
      x: round4(bestX + boxW / 2),
      y: round4(bestY + boxH / 2),
      confidence: round4(confidence),
    });
  }

  return results;
}

/**
 * Converts tracked motion points in pixel coordinates into centered normalized
 * `positionX` / `positionY` keyframe arrays (where `(0, 0)` is frame center,
 * `[-1, 1]` spans frame edges) ready for pinning text, stickers, or callouts.
 */
export function convertMotionTrackToKeyframes(
  trackPoints: readonly MotionTrackPoint[],
  frameWidth: number,
  frameHeight: number,
): MotionTrackKeyframes {
  if (
    !Array.isArray(trackPoints) ||
    trackPoints.length === 0 ||
    !Number.isFinite(frameWidth) ||
    !Number.isFinite(frameHeight) ||
    frameWidth <= 0 ||
    frameHeight <= 0
  ) {
    return { positionX: [], positionY: [] };
  }

  const halfW = frameWidth / 2;
  const halfH = frameHeight / 2;

  const valid = trackPoints
    .filter(
      (pt) =>
        Boolean(pt) &&
        Number.isFinite(pt.timeSeconds) &&
        Number.isFinite(pt.x) &&
        Number.isFinite(pt.y),
    )
    .slice()
    .sort((a, b) => a.timeSeconds - b.timeSeconds);

  const positionX: KeyframeSample[] = [];
  const positionY: KeyframeSample[] = [];

  for (let i = 0; i < valid.length; i += 1) {
    const pt = valid[i];
    const time = Math.max(0, round4(pt.timeSeconds));
    positionX.push({
      time,
      value: round4((pt.x - halfW) / halfW),
    });
    positionY.push({
      time,
      value: round4((pt.y - halfH) / halfH),
    });
  }

  return { positionX, positionY };
}
