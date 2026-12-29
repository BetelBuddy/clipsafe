/**
 * Pure, zero-dependency, 100% browser-side Broadcast Safe-Area, Action/Title
 * Guides & Social Overlay Geometry Engine.
 *
 * All preset coordinates are defined in normalized [0, 1] frame space and
 * clamped cleanly to pixel coordinates when evaluated against any viewport.
 */

export type SafeAreaGuideId =
  | 'broadcast-16-9'
  | 'social-9-16'
  | 'instagram-4-5'
  | 'rule-of-thirds';

export type SafeAreaRectKind = 'action' | 'title' | 'ui-obstruction' | 'grid';

export interface SafeAreaRect {
  readonly id: string;
  readonly label: string;
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
  readonly kind: SafeAreaRectKind;
  readonly stroke: string;
}

export interface SafeAreaLine {
  readonly id: string;
  readonly x1: number;
  readonly y1: number;
  readonly x2: number;
  readonly y2: number;
  readonly stroke: string;
  readonly dashed?: boolean;
}

export interface SafeAreaGuidePreset {
  readonly id: SafeAreaGuideId;
  readonly label: string;
  readonly shortLabel: string;
  readonly description: string;
  readonly aspectHint: string;
  readonly rects: readonly SafeAreaRect[];
  readonly lines: readonly SafeAreaLine[];
}

export interface ComputedSafeAreaRect {
  readonly id: string;
  readonly label: string;
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
  readonly kind: SafeAreaRectKind;
  readonly stroke: string;
}

export interface ComputedSafeAreaLine {
  readonly id: string;
  readonly x1: number;
  readonly y1: number;
  readonly x2: number;
  readonly y2: number;
  readonly stroke: string;
  readonly dashed: boolean;
}

export interface SafeAreaOverlayGeometry {
  readonly presetId: SafeAreaGuideId | null;
  readonly rects: readonly ComputedSafeAreaRect[];
  readonly lines: readonly ComputedSafeAreaLine[];
}

const THIRD = 1 / 3;
const TWO_THIRDS = 2 / 3;
const GOLDEN_LOW = 0.382;
const GOLDEN_HIGH = 0.618;

export const SAFE_AREA_GUIDE_PRESETS: readonly SafeAreaGuidePreset[] = Object.freeze([
  Object.freeze({
    id: 'broadcast-16-9' as const,
    label: '16:9 Broadcast Action/Title Safe 90%/80%',
    shortLabel: '16:9 Safe',
    description: 'SMPTE broadcast 90% Action Safe and 80% Title Safe framing guides with center crosshair.',
    aspectHint: '16:9',
    rects: Object.freeze([
      Object.freeze({
        id: 'broadcast-action-90',
        label: 'Action Safe (90%)',
        x: 0.05,
        y: 0.05,
        width: 0.9,
        height: 0.9,
        kind: 'action' as const,
        stroke: '#38bdf8',
      }),
      Object.freeze({
        id: 'broadcast-title-80',
        label: 'Title Safe (80%)',
        x: 0.1,
        y: 0.1,
        width: 0.8,
        height: 0.8,
        kind: 'title' as const,
        stroke: '#facc15',
      }),
    ]),
    lines: Object.freeze([
      Object.freeze({
        id: 'broadcast-center-h',
        x1: 0.47,
        y1: 0.5,
        x2: 0.53,
        y2: 0.5,
        stroke: '#38bdf8',
      }),
      Object.freeze({
        id: 'broadcast-center-v',
        x1: 0.5,
        y1: 0.46,
        x2: 0.5,
        y2: 0.54,
        stroke: '#38bdf8',
      }),
    ]),
  }),
  Object.freeze({
    id: 'social-9-16' as const,
    label: '9:16 TikTok / Reels / Shorts UI Safe Zone',
    shortLabel: '9:16 Social',
    description: 'Avoids top status headers, right-side engagement buttons, and bottom caption overlays.',
    aspectHint: '9:16',
    rects: Object.freeze([
      Object.freeze({
        id: 'social-top-ui',
        label: 'Top UI Header',
        x: 0,
        y: 0,
        width: 1,
        height: 0.12,
        kind: 'ui-obstruction' as const,
        stroke: '#f43f5e',
      }),
      Object.freeze({
        id: 'social-right-ui',
        label: 'Right Engagement Rail',
        x: 0.84,
        y: 0.42,
        width: 0.16,
        height: 0.38,
        kind: 'ui-obstruction' as const,
        stroke: '#f43f5e',
      }),
      Object.freeze({
        id: 'social-bottom-ui',
        label: 'Bottom Caption & Nav',
        x: 0,
        y: 0.8,
        width: 1,
        height: 0.2,
        kind: 'ui-obstruction' as const,
        stroke: '#f43f5e',
      }),
      Object.freeze({
        id: 'social-title-safe',
        label: 'Social Title Safe',
        x: 0.05,
        y: 0.14,
        width: 0.77,
        height: 0.64,
        kind: 'title' as const,
        stroke: '#22c55e',
      }),
    ]),
    lines: Object.freeze([
      Object.freeze({
        id: 'social-center-v',
        x1: 0.5,
        y1: 0.14,
        x2: 0.5,
        y2: 0.78,
        stroke: '#22c55e',
        dashed: true,
      }),
    ]),
  }),
  Object.freeze({
    id: 'instagram-4-5' as const,
    label: '4:5 Instagram Feed Safe Zone',
    shortLabel: '4:5 IG Feed',
    description: 'Highlights 4:5 portrait feed action boundaries, 1:1 profile grid crop, and bottom UI bar.',
    aspectHint: '4:5',
    rects: Object.freeze([
      Object.freeze({
        id: 'ig-action-safe',
        label: 'Feed Action Safe',
        x: 0.04,
        y: 0.04,
        width: 0.92,
        height: 0.92,
        kind: 'action' as const,
        stroke: '#a855f7',
      }),
      Object.freeze({
        id: 'ig-square-crop',
        label: '1:1 Profile Grid Crop',
        x: 0,
        y: 0.1,
        width: 1,
        height: 0.8,
        kind: 'title' as const,
        stroke: '#facc15',
      }),
      Object.freeze({
        id: 'ig-bottom-ui',
        label: 'Bottom Tag & Carousel UI',
        x: 0,
        y: 0.88,
        width: 1,
        height: 0.12,
        kind: 'ui-obstruction' as const,
        stroke: '#f43f5e',
      }),
    ]),
    lines: Object.freeze([
      Object.freeze({
        id: 'ig-center-h',
        x1: 0.45,
        y1: 0.5,
        x2: 0.55,
        y2: 0.5,
        stroke: '#a855f7',
      }),
      Object.freeze({
        id: 'ig-center-v',
        x1: 0.5,
        y1: 0.45,
        x2: 0.5,
        y2: 0.55,
        stroke: '#a855f7',
      }),
    ]),
  }),
  Object.freeze({
    id: 'rule-of-thirds' as const,
    label: 'Rule of Thirds & Golden Ratio',
    shortLabel: 'Thirds / Phi',
    description: 'Classic 3×3 compositional grid paired with subtle golden-ratio (phi) power lines.',
    aspectHint: 'Any',
    rects: Object.freeze([
      Object.freeze({
        id: 'thirds-center-cell',
        label: 'Center Thirds Cell',
        x: THIRD,
        y: THIRD,
        width: THIRD,
        height: THIRD,
        kind: 'grid' as const,
        stroke: '#e2e8f0',
      }),
    ]),
    lines: Object.freeze([
      Object.freeze({ id: 'thirds-v1', x1: THIRD, y1: 0, x2: THIRD, y2: 1, stroke: '#e2e8f0' }),
      Object.freeze({ id: 'thirds-v2', x1: TWO_THIRDS, y1: 0, x2: TWO_THIRDS, y2: 1, stroke: '#e2e8f0' }),
      Object.freeze({ id: 'thirds-h1', x1: 0, y1: THIRD, x2: 1, y2: THIRD, stroke: '#e2e8f0' }),
      Object.freeze({ id: 'thirds-h2', x1: 0, y1: TWO_THIRDS, x2: 1, y2: TWO_THIRDS, stroke: '#e2e8f0' }),
      Object.freeze({
        id: 'golden-v1',
        x1: GOLDEN_LOW,
        y1: 0,
        x2: GOLDEN_LOW,
        y2: 1,
        stroke: '#fbbf24',
        dashed: true,
      }),
      Object.freeze({
        id: 'golden-v2',
        x1: GOLDEN_HIGH,
        y1: 0,
        x2: GOLDEN_HIGH,
        y2: 1,
        stroke: '#fbbf24',
        dashed: true,
      }),
      Object.freeze({
        id: 'golden-h1',
        x1: 0,
        y1: GOLDEN_LOW,
        x2: 1,
        y2: GOLDEN_LOW,
        stroke: '#fbbf24',
        dashed: true,
      }),
      Object.freeze({
        id: 'golden-h2',
        x1: 0,
        y1: GOLDEN_HIGH,
        x2: 1,
        y2: GOLDEN_HIGH,
        stroke: '#fbbf24',
        dashed: true,
      }),
    ]),
  }),
]);

export const SAFE_AREA_GUIDE_PRESET_MAP: ReadonlyMap<string, SafeAreaGuidePreset> = new Map(
  SAFE_AREA_GUIDE_PRESETS.map((preset) => [preset.id, preset]),
);

export function getSafeAreaGuidePreset(id: string | null | undefined): SafeAreaGuidePreset | undefined {
  if (!id) return undefined;
  return SAFE_AREA_GUIDE_PRESET_MAP.get(id);
}

function clamp(value: number, min: number, max: number): number {
  if (!Number.isFinite(value)) return min;
  return Math.max(min, Math.min(max, value));
}

function round2(value: number): number {
  return Math.round(value * 100) / 100;
}

/**
 * Computes pixel-clamped overlay rectangles and guide lines for a given
 * safe-area preset and target frame dimensions.
 *
 * Returns empty arrays safely when dimensions are `<= 0`, non-finite, or the
 * preset ID is unrecognized.
 */
export function computeSafeAreaOverlayGeometry(
  presetId: SafeAreaGuideId | string | null | undefined,
  frameWidth: number,
  frameHeight: number,
): SafeAreaOverlayGeometry {
  if (
    !presetId ||
    !Number.isFinite(frameWidth) ||
    !Number.isFinite(frameHeight) ||
    frameWidth <= 0 ||
    frameHeight <= 0
  ) {
    return { presetId: null, rects: [], lines: [] };
  }

  const preset = SAFE_AREA_GUIDE_PRESET_MAP.get(presetId);
  if (!preset) {
    return { presetId: null, rects: [], lines: [] };
  }

  const rects: ComputedSafeAreaRect[] = preset.rects.map((rect) => {
    const x = clamp(rect.x * frameWidth, 0, frameWidth);
    const y = clamp(rect.y * frameHeight, 0, frameHeight);
    const maxW = Math.max(0, frameWidth - x);
    const maxH = Math.max(0, frameHeight - y);
    const width = clamp(rect.width * frameWidth, 0, maxW);
    const height = clamp(rect.height * frameHeight, 0, maxH);
    return {
      id: rect.id,
      label: rect.label,
      x: round2(x),
      y: round2(y),
      width: round2(width),
      height: round2(height),
      kind: rect.kind,
      stroke: rect.stroke,
    };
  });

  const lines: ComputedSafeAreaLine[] = preset.lines.map((line) => ({
    id: line.id,
    x1: round2(clamp(line.x1 * frameWidth, 0, frameWidth)),
    y1: round2(clamp(line.y1 * frameHeight, 0, frameHeight)),
    x2: round2(clamp(line.x2 * frameWidth, 0, frameWidth)),
    y2: round2(clamp(line.y2 * frameHeight, 0, frameHeight)),
    stroke: line.stroke,
    dashed: Boolean(line.dashed),
  }));

  return {
    presetId: preset.id,
    rects,
    lines,
  };
}
