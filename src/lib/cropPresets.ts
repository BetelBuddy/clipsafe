/**
 * Pure aspect-ratio crop preset calculator and live status formatter.
 * Zero React/DOM dependencies — safe for unit testing and tree-shaking.
 */

export interface CropAspectPreset {
  id: string;
  label: string;
  ratioLabel: string;
  ratioW: number;
  ratioH: number;
  description: string;
}

export type ComputedCropRegion = {
  w: number;
  h: number;
  x: number;
  y: number;
  center: true;
};

export const CROP_ASPECT_PRESETS: readonly CropAspectPreset[] = [
  {
    id: '16-9',
    label: '16:9 YouTube',
    ratioLabel: '16:9',
    ratioW: 16,
    ratioH: 9,
    description: 'Centered widescreen 16:9 crop for YouTube & desktop',
  },
  {
    id: '9-16',
    label: '9:16 TikTok/Reels',
    ratioLabel: '9:16',
    ratioW: 9,
    ratioH: 16,
    description: 'Centered vertical 9:16 crop for TikTok, Reels & Shorts',
  },
  {
    id: '1-1',
    label: '1:1 Square',
    ratioLabel: '1:1',
    ratioW: 1,
    ratioH: 1,
    description: 'Centered 1:1 square crop for social feeds',
  },
  {
    id: '4-5',
    label: '4:5 Portrait',
    ratioLabel: '4:5',
    ratioW: 4,
    ratioH: 5,
    description: 'Centered 4:5 portrait crop for Instagram feed',
  },
  {
    id: '4-3',
    label: '4:3 Classic',
    ratioLabel: '4:3',
    ratioW: 4,
    ratioH: 3,
    description: 'Centered 4:3 classic broadcast crop',
  },
];

function toEvenDim(value: number, min = 32, max = 3840): number {
  const safe = Number.isFinite(value) ? value : min;
  const clamped = Math.max(min, Math.min(max, safe));
  const even = Math.floor(clamped / 2) * 2;
  return Math.max(min, even);
}

/**
 * Compute the largest centered even-pixel crop matching `ratioW:ratioH`
 * that fits inside `sourceWidth × sourceHeight`.
 */
export function computeCenteredAspectCrop(
  sourceWidth: number,
  sourceHeight: number,
  ratioW: number,
  ratioH: number,
): ComputedCropRegion {
  const srcW = toEvenDim(sourceWidth > 0 ? sourceWidth : 1280, 32, 3840);
  const srcH = toEvenDim(sourceHeight > 0 ? sourceHeight : 720, 32, 2160);
  const targetRatio = ratioW / ratioH;
  const srcRatio = srcW / srcH;

  let rawW: number;
  let rawH: number;

  if (srcRatio > targetRatio) {
    rawH = srcH;
    rawW = srcH * targetRatio;
  } else {
    rawW = srcW;
    rawH = srcW / targetRatio;
  }

  const w = Math.min(srcW, toEvenDim(rawW, 32, 3840));
  const h = Math.min(srcH, toEvenDim(rawH, 32, 2160));
  const x = Math.max(0, Math.floor((srcW - w) / 4) * 2);
  const y = Math.max(0, Math.floor((srcH - h) / 4) * 2);

  return { w, h, x, y, center: true };
}

function detectAspectLabel(w: number, h: number): string {
  if (w <= 0 || h <= 0) return 'Custom';
  const ratio = w / h;
  for (const preset of CROP_ASPECT_PRESETS) {
    const presetRatio = preset.ratioW / preset.ratioH;
    if (Math.abs(ratio - presetRatio) / presetRatio < 0.02) {
      return preset.ratioLabel;
    }
  }
  const gcd = (a: number, b: number): number => (b === 0 ? a : gcd(b, a % b));
  const divisor = gcd(Math.round(w), Math.round(h)) || 1;
  const rw = Math.round(w / divisor);
  const rh = Math.round(h / divisor);
  if (rw <= 32 && rh <= 32) {
    return `${rw}:${rh}`;
  }
  return `${ratio.toFixed(2)}:1`;
}

/**
 * Format a concise live status readout for the Crop tool, e.g.:
 * `Output: 1080×1920 (9:16)`
 */
export function formatCropLiveStatus(
  requestedW: number,
  requestedH: number,
  sourceWidth: number,
  sourceHeight: number,
): string | null {
  const safeReqW = Number(requestedW);
  const safeReqH = Number(requestedH);
  if (!Number.isFinite(safeReqW) || !Number.isFinite(safeReqH) || safeReqW < 32 || safeReqH < 32) {
    return null;
  }
  const srcW = sourceWidth > 0 ? toEvenDim(sourceWidth, 32, 3840) : 3840;
  const srcH = sourceHeight > 0 ? toEvenDim(sourceHeight, 32, 2160) : 2160;
  const outW = Math.min(srcW, toEvenDim(safeReqW, 32, 3840));
  const outH = Math.min(srcH, toEvenDim(safeReqH, 32, 2160));
  const ratioText = detectAspectLabel(outW, outH);
  return `Output: ${outW}×${outH} (${ratioText})`;
}
