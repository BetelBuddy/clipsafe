/**
 * Pure, zero-dependency, deeply frozen Video Glow / Halation, Film Bloom
 * & Soft-Diffusion Optical Engine.
 *
 * Security & CodeQL guarantees:
 * - Zero runtime dependencies, zero regexes, zero dynamic `obj[key]` indexing/writes.
 * - Preset lookups use `ReadonlyMap` (`HALATION_BLOOM_PRESET_MAP`).
 * - Every numeric input is checked with `Number.isFinite` and clamped to safe bounds.
 * - All exported preset objects, returned configs, and summaries are deeply frozen via `Object.freeze`.
 */

export type HalationBloomPresetId =
  | 'kodak-2383-halation'
  | 'black-promist-quarter'
  | 'dreamy-anamorphic-bloom'
  | 'clean-neutral-off';

export interface HalationBloomConfig {
  /** Master optical engine toggle. When `false`, processing is an exact identity bypass. */
  readonly enabled: boolean;
  /** Rec.709 normalized luma threshold `[0.5, 0.98]` above which 35mm red-orange halation triggers. */
  readonly halationThreshold: number;
  /** 35mm emulsion red-orange halation intensity `[0, 100]`%. */
  readonly halationStrength: number;
  /** Radial spread of the halation halo `[0, 24]` px. */
  readonly halationSpreadPx: number;
  /** Rec.709 normalized luma threshold `[0.5, 0.98]` above which highlight bloom triggers. */
  readonly bloomThreshold: number;
  /** Highlight bloom glow intensity `[0, 100]`%. */
  readonly bloomIntensity: number;
  /** Highlight bloom optical radius `[0, 32]` px. */
  readonly bloomRadiusPx: number;
  /** Pro-Mist soft highlight diffusion / micro-contrast softening `[0, 100]`%. */
  readonly diffusionStrength: number;
  /** Warm/cool optical glow tint shift `[-50, 50]` (positive = warm amber, negative = cool cyan). */
  readonly diffusionWarmth: number;
}

export interface HalationBloomPreset {
  readonly id: HalationBloomPresetId;
  readonly label: string;
  readonly shortLabel: string;
  readonly description: string;
  readonly config: HalationBloomConfig;
}

export interface HalationBloomImpactSummary {
  readonly activePresetLabel: string;
  readonly halationLabel: string;
  readonly bloomLabel: string;
  readonly diffusionLabel: string;
  readonly isNeutral: boolean;
  readonly estimatedGpuCostLabel: string;
}

export const DEFAULT_HALATION_BLOOM_PRESET_ID: HalationBloomPresetId = 'clean-neutral-off';

function clampFinite(value: unknown, min: number, max: number, fallback: number): number {
  if (typeof value !== 'number' || !Number.isFinite(value)) {
    return fallback;
  }
  const clamped = Math.max(min, Math.min(max, value));
  return Object.is(clamped, -0) ? 0 : clamped;
}

function roundTo(value: number, decimals: number): number {
  const factor = Math.pow(10, decimals);
  const rounded = Math.round(value * factor) / factor;
  return Object.is(rounded, -0) ? 0 : rounded;
}

function clampByte(value: number): number {
  if (!Number.isFinite(value)) return 0;
  if (value <= 0) return 0;
  if (value >= 255) return 255;
  return Math.round(value);
}

/**
 * Normalizes, clamps, and deeply freezes any partial or untrusted `HalationBloomConfig`.
 * Safely handles `NaN`, `Infinity`, and out-of-range numeric values.
 */
export function normalizeHalationBloomConfig(
  input?: Partial<HalationBloomConfig> | null,
): HalationBloomConfig {
  const src = input && typeof input === 'object' ? input : undefined;
  return Object.freeze({
    enabled: src?.enabled === undefined ? false : Boolean(src.enabled),
    halationThreshold: roundTo(clampFinite(src?.halationThreshold, 0.5, 0.98, 0.8), 3),
    halationStrength: roundTo(clampFinite(src?.halationStrength, 0, 100, 0), 1),
    halationSpreadPx: roundTo(clampFinite(src?.halationSpreadPx, 0, 24, 0), 1),
    bloomThreshold: roundTo(clampFinite(src?.bloomThreshold, 0.5, 0.98, 0.76), 3),
    bloomIntensity: roundTo(clampFinite(src?.bloomIntensity, 0, 100, 0), 1),
    bloomRadiusPx: roundTo(clampFinite(src?.bloomRadiusPx, 0, 32, 0), 1),
    diffusionStrength: roundTo(clampFinite(src?.diffusionStrength, 0, 100, 0), 1),
    diffusionWarmth: roundTo(clampFinite(src?.diffusionWarmth, -50, 50, 0), 1),
  });
}

const CLEAN_NEUTRAL_OFF_CONFIG: HalationBloomConfig = normalizeHalationBloomConfig({
  enabled: false,
  halationThreshold: 0.8,
  halationStrength: 0,
  halationSpreadPx: 0,
  bloomThreshold: 0.76,
  bloomIntensity: 0,
  bloomRadiusPx: 0,
  diffusionStrength: 0,
  diffusionWarmth: 0,
});

/** Returns a deeply frozen neutral bypass `HalationBloomConfig`. */
export function createNeutralHalationBloomConfig(): HalationBloomConfig {
  return CLEAN_NEUTRAL_OFF_CONFIG;
}

const KODAK_2383_HALATION_PRESET: HalationBloomPreset = Object.freeze({
  id: 'kodak-2383-halation',
  label: '35mm Film Halation',
  shortLabel: '35mm Halation',
  description:
    'Classic 35mm film-base red-orange emulsion bounce on high-contrast specular highlights with moderate spread.',
  config: normalizeHalationBloomConfig({
    enabled: true,
    halationThreshold: 0.78,
    halationStrength: 58,
    halationSpreadPx: 8,
    bloomThreshold: 0.84,
    bloomIntensity: 18,
    bloomRadiusPx: 10,
    diffusionStrength: 12,
    diffusionWarmth: 10,
  }),
});

const BLACK_PROMIST_QUARTER_PRESET: HalationBloomPreset = Object.freeze({
  id: 'black-promist-quarter',
  label: 'Black Pro-Mist 1/4',
  shortLabel: 'Pro-Mist 1/4',
  description:
    'Subtle highlight bloom and soft optical micro-contrast diffusion that preserves crisp shadow blacks.',
  config: normalizeHalationBloomConfig({
    enabled: true,
    halationThreshold: 0.88,
    halationStrength: 12,
    halationSpreadPx: 4,
    bloomThreshold: 0.74,
    bloomIntensity: 34,
    bloomRadiusPx: 14,
    diffusionStrength: 38,
    diffusionWarmth: 4,
  }),
});

const DREAMY_ANAMORPHIC_BLOOM_PRESET: HalationBloomPreset = Object.freeze({
  id: 'dreamy-anamorphic-bloom',
  label: 'Dreamy Anamorphic Bloom',
  shortLabel: 'Anamorphic Bloom',
  description:
    'Wide golden highlight glow and lush optical diffusion tailored for music videos and backlit portraits.',
  config: normalizeHalationBloomConfig({
    enabled: true,
    halationThreshold: 0.74,
    halationStrength: 32,
    halationSpreadPx: 12,
    bloomThreshold: 0.66,
    bloomIntensity: 68,
    bloomRadiusPx: 24,
    diffusionStrength: 54,
    diffusionWarmth: 22,
  }),
});

const CLEAN_NEUTRAL_OFF_PRESET: HalationBloomPreset = Object.freeze({
  id: 'clean-neutral-off',
  label: 'Clean / Bypass',
  shortLabel: 'Clean / Bypass',
  description: 'Exact identity pass-through with all halation, bloom, and optical diffusion zeroed.',
  config: CLEAN_NEUTRAL_OFF_CONFIG,
});

/** Deeply frozen list of 4 curated cinema presets for Halation, Film Bloom & Soft-Diffusion. */
export const HALATION_BLOOM_PRESETS: readonly HalationBloomPreset[] = Object.freeze([
  KODAK_2383_HALATION_PRESET,
  BLACK_PROMIST_QUARTER_PRESET,
  DREAMY_ANAMORPHIC_BLOOM_PRESET,
  CLEAN_NEUTRAL_OFF_PRESET,
]);

/** CodeQL-clean ReadonlyMap lookup by preset ID (zero dynamic plain-object bracket indexing). */
export const HALATION_BLOOM_PRESET_MAP: ReadonlyMap<HalationBloomPresetId, HalationBloomPreset> =
  new Map(HALATION_BLOOM_PRESETS.map((preset) => [preset.id, preset]));

/**
 * Resolves a Halation & Optical Bloom preset by ID using `HALATION_BLOOM_PRESET_MAP`,
 * safely falling back to `'clean-neutral-off'` for unknown, empty, or prototype keys.
 */
export function getHalationBloomPreset(id: string | null | undefined): HalationBloomPreset {
  if (typeof id !== 'string') {
    return CLEAN_NEUTRAL_OFF_PRESET;
  }
  return HALATION_BLOOM_PRESET_MAP.get(id as HalationBloomPresetId) ?? CLEAN_NEUTRAL_OFF_PRESET;
}

function isNeutralConfig(cfg: HalationBloomConfig): boolean {
  return (
    !cfg.enabled ||
    (cfg.halationStrength <= 0 && cfg.bloomIntensity <= 0 && cfg.diffusionStrength <= 0)
  );
}

function configsMatch(a: HalationBloomConfig, b: HalationBloomConfig): boolean {
  return (
    a.enabled === b.enabled &&
    a.halationThreshold === b.halationThreshold &&
    a.halationStrength === b.halationStrength &&
    a.halationSpreadPx === b.halationSpreadPx &&
    a.bloomThreshold === b.bloomThreshold &&
    a.bloomIntensity === b.bloomIntensity &&
    a.bloomRadiusPx === b.bloomRadiusPx &&
    a.diffusionStrength === b.diffusionStrength &&
    a.diffusionWarmth === b.diffusionWarmth
  );
}

function isValidFrame(
  rgba: Uint8ClampedArray | null | undefined,
  width: number,
  height: number,
): boolean {
  if (!(rgba instanceof Uint8ClampedArray) || rgba.length === 0) {
    return false;
  }
  if (!Number.isFinite(width) || !Number.isFinite(height)) {
    return false;
  }
  const w = Math.floor(width);
  const h = Math.floor(height);
  if (w <= 0 || h <= 0) {
    return false;
  }
  return rgba.length >= w * h * 4;
}

/**
 * Fast O(W*H) separable box blur on a single-channel Float32Array using bounded sliding windows.
 * Uses caller-provided scratch buffer `tmp` to avoid repeated allocations.
 */
function boxBlurSingleChannel(
  src: Float32Array,
  dst: Float32Array,
  tmp: Float32Array,
  w: number,
  h: number,
  radius: number,
): void {
  const r = Math.max(0, Math.min(32, Math.round(radius)));
  if (r === 0) {
    dst.set(src);
    return;
  }

  // Horizontal pass: src -> tmp
  for (let y = 0; y < h; y += 1) {
    const row = y * w;
    let sum = 0;
    const initEnd = Math.min(w - 1, r);
    for (let x = 0; x <= initEnd; x += 1) {
      sum += src[row + x];
    }
    for (let x = 0; x < w; x += 1) {
      const left = Math.max(0, x - r);
      const right = Math.min(w - 1, x + r);
      const count = right - left + 1;
      tmp[row + x] = sum / count;

      const nextRight = x + r + 1;
      if (nextRight < w) {
        sum += src[row + nextRight];
      }
      const prevLeft = x - r;
      if (prevLeft >= 0) {
        sum -= src[row + prevLeft];
      }
    }
  }

  // Vertical pass: tmp -> dst
  for (let x = 0; x < w; x += 1) {
    let sum = 0;
    const initEnd = Math.min(h - 1, r);
    for (let y = 0; y <= initEnd; y += 1) {
      sum += tmp[y * w + x];
    }
    for (let y = 0; y < h; y += 1) {
      const top = Math.max(0, y - r);
      const bottom = Math.min(h - 1, y + r);
      const count = bottom - top + 1;
      dst[y * w + x] = sum / count;

      const nextBottom = y + r + 1;
      if (nextBottom < h) {
        sum += tmp[nextBottom * w + x];
      }
      const prevTop = y - r;
      if (prevTop >= 0) {
        sum -= tmp[prevTop * w + x];
      }
    }
  }
}

/**
 * Pure, deterministic RGBA frame processor computing:
 * 1. Highlight-thresholded 35mm film-base red-orange halation halo,
 * 2. Warm/cool highlight bloom glow,
 * 3. Pro-Mist soft optical diffusion (highlight veil + micro-contrast softening while preserving shadows).
 *
 * Guarantees:
 * - Never mutates the caller's input `rgba` buffer.
 * - Returns an exact identity copy when disabled or neutral.
 * - Preserves alpha channel values in `[0, 255]`.
 * - Safely handles empty, 0-dim, NaN-dim, and mismatched buffers.
 */
export function applyHalationBloomToRgbaFrame(
  rgba: Uint8ClampedArray,
  width: number,
  height: number,
  config: Partial<HalationBloomConfig> | null | undefined,
): Uint8ClampedArray {
  if (!(rgba instanceof Uint8ClampedArray) || rgba.length === 0) {
    return new Uint8ClampedArray(0);
  }

  const out = new Uint8ClampedArray(rgba);
  if (!isValidFrame(rgba, width, height)) {
    return out;
  }

  const cfg = normalizeHalationBloomConfig(config);
  if (isNeutralConfig(cfg)) {
    return out;
  }

  const w = Math.floor(width);
  const h = Math.floor(height);
  const pixelCount = w * h;

  const halationAmt = cfg.halationStrength / 100;
  const bloomAmt = cfg.bloomIntensity / 100;
  const diffusionAmt = cfg.diffusionStrength / 100;
  const warmthNorm = cfg.diffusionWarmth / 50; // [-1, 1]

  const hasHalation = halationAmt > 0;
  const hasBloom = bloomAmt > 0;
  const hasDiffusion = diffusionAmt > 0;

  // Bounded scratch buffers (reused across separable passes)
  const scratchTmp = new Float32Array(pixelCount);

  // 1. Halation highlight mask (red-orange emulsion scatter from specular highlights)
  let halationField: Float32Array | null = null;
  if (hasHalation) {
    const halMask = new Float32Array(pixelCount);
    const invSpan = 1 / Math.max(0.02, 1 - cfg.halationThreshold);
    for (let i = 0; i < pixelCount; i += 1) {
      const idx = i * 4;
      const luma = (0.2126 * rgba[idx] + 0.7152 * rgba[idx + 1] + 0.0722 * rgba[idx + 2]) / 255;
      if (luma > cfg.halationThreshold) {
        const excess = Math.min(1, (luma - cfg.halationThreshold) * invSpan);
        halMask[i] = excess * excess;
      }
    }
    halationField = new Float32Array(pixelCount);
    const spreadRadius = Math.max(1, Math.round(cfg.halationSpreadPx));
    boxBlurSingleChannel(halMask, halationField, scratchTmp, w, h, spreadRadius);
  }

  // 2. Bloom highlight field (neutral/warm isotropic highlight glow)
  let bloomField: Float32Array | null = null;
  if (hasBloom) {
    const bloomMask = new Float32Array(pixelCount);
    const invSpan = 1 / Math.max(0.02, 1 - cfg.bloomThreshold);
    for (let i = 0; i < pixelCount; i += 1) {
      const idx = i * 4;
      const luma = (0.2126 * rgba[idx] + 0.7152 * rgba[idx + 1] + 0.0722 * rgba[idx + 2]) / 255;
      if (luma > cfg.bloomThreshold) {
        bloomMask[i] = Math.min(1, (luma - cfg.bloomThreshold) * invSpan);
      }
    }
    bloomField = new Float32Array(pixelCount);
    const bloomRadius = Math.max(1, Math.round(cfg.bloomRadiusPx));
    boxBlurSingleChannel(bloomMask, bloomField, scratchTmp, w, h, bloomRadius);
  }

  // 3. Pro-Mist optical diffusion (soft local luma field preserving deep shadow contrast)
  let diffusionField: Float32Array | null = null;
  if (hasDiffusion) {
    const lumaBuf = new Float32Array(pixelCount);
    for (let i = 0; i < pixelCount; i += 1) {
      const idx = i * 4;
      lumaBuf[i] = (0.2126 * rgba[idx] + 0.7152 * rgba[idx + 1] + 0.0722 * rgba[idx + 2]) / 255;
    }
    diffusionField = new Float32Array(pixelCount);
    const diffRadius = Math.max(1, Math.min(16, Math.round(2 + diffusionAmt * 8)));
    boxBlurSingleChannel(lumaBuf, diffusionField, scratchTmp, w, h, diffRadius);
  }

  // Warm/cool tint weights for bloom & diffusion
  const tintR = 1 + Math.max(0, warmthNorm) * 0.24 - Math.max(0, -warmthNorm) * 0.12;
  const tintG = 1 + warmthNorm * 0.04;
  const tintB = 1 - Math.max(0, warmthNorm) * 0.2 + Math.max(0, -warmthNorm) * 0.22;

  for (let i = 0; i < pixelCount; i += 1) {
    const idx = i * 4;
    let r = rgba[idx];
    let g = rgba[idx + 1];
    let b = rgba[idx + 2];

    // 35mm red-orange halation (strongest in R, subtle in G, near-zero in B)
    if (halationField) {
      const hVal = halationField[i] * halationAmt * 210;
      r += hVal * 1.0;
      g += hVal * 0.34;
      b += hVal * 0.06;
    }

    // Highlight bloom (screen-like soft additive lift)
    if (bloomField) {
      const bVal = bloomField[i] * bloomAmt * 165;
      r += bVal * tintR * (1 - r / 510);
      g += bVal * tintG * (1 - g / 510);
      b += bVal * tintB * (1 - b / 510);
    }

    // Pro-Mist optical diffusion (lifts mid-highlights softly while protecting deep blacks)
    if (diffusionField) {
      const softLuma = diffusionField[i];
      const shadowGuard = Math.min(1, softLuma * 1.6);
      const veil = softLuma * shadowGuard * diffusionAmt * 62;
      r += veil * tintR;
      g += veil * tintG;
      b += veil * tintB;
    }

    out[idx] = clampByte(r);
    out[idx + 1] = clampByte(g);
    out[idx + 2] = clampByte(b);
    out[idx + 3] = rgba[idx + 3];
  }

  return out;
}

/**
 * Returns a crisp, deeply frozen diagnostic summary for the active Halation & Optical Bloom config.
 */
export function summarizeHalationBloomImpact(
  config?: Partial<HalationBloomConfig> | null,
): HalationBloomImpactSummary {
  const cfg = normalizeHalationBloomConfig(config);
  const neutral = isNeutralConfig(cfg);

  let activePresetLabel = 'Custom Optical Grade';
  if (neutral) {
    activePresetLabel = CLEAN_NEUTRAL_OFF_PRESET.label;
  } else {
    for (const preset of HALATION_BLOOM_PRESETS) {
      if (configsMatch(cfg, preset.config)) {
        activePresetLabel = preset.label;
        break;
      }
    }
  }

  const halationLabel =
    !cfg.enabled || cfg.halationStrength <= 0
      ? 'Off'
      : `${Math.round(cfg.halationStrength)}% (${Math.round(cfg.halationSpreadPx)}px)`;

  const bloomLabel =
    !cfg.enabled || cfg.bloomIntensity <= 0
      ? 'Off'
      : `${Math.round(cfg.bloomIntensity)}% (${Math.round(cfg.bloomRadiusPx)}px)`;

  const warmthStr =
    cfg.diffusionWarmth === 0
      ? 'Neutral'
      : cfg.diffusionWarmth > 0
        ? `+${Math.round(cfg.diffusionWarmth)} Warm`
        : `${Math.round(cfg.diffusionWarmth)} Cool`;

  const diffusionLabel =
    !cfg.enabled || cfg.diffusionStrength <= 0
      ? 'Off'
      : `${Math.round(cfg.diffusionStrength)}% (${warmthStr})`;

  let estimatedGpuCostLabel = '0.0 ms (Bypass)';
  if (!neutral) {
    const activePasses =
      (cfg.halationStrength > 0 ? 1 : 0) +
      (cfg.bloomIntensity > 0 ? 1 : 0) +
      (cfg.diffusionStrength > 0 ? 1 : 0);
    const radiusLoad =
      (cfg.halationStrength > 0 ? cfg.halationSpreadPx : 0) +
      (cfg.bloomIntensity > 0 ? cfg.bloomRadiusPx : 0) +
      (cfg.diffusionStrength > 0 ? cfg.diffusionStrength * 0.12 : 0);

    if (activePasses === 1 && radiusLoad <= 12) {
      estimatedGpuCostLabel = 'Low (~0.6 ms / 1080p)';
    } else if (radiusLoad <= 28) {
      estimatedGpuCostLabel = 'Medium (~1.4 ms / 1080p)';
    } else {
      estimatedGpuCostLabel = 'High (~2.4 ms / 1080p)';
    }
  }

  return Object.freeze({
    activePresetLabel,
    halationLabel,
    bloomLabel,
    diffusionLabel,
    isNeutral: neutral,
    estimatedGpuCostLabel,
  });
}

/**
 * Returns a safe, deterministic CSS preview approximation string (or `'none'` when neutral)
 * for instant lightweight optical preview feedback.
 */
export function buildHalationBloomFilterCss(
  config?: Partial<HalationBloomConfig> | null,
): string {
  const cfg = normalizeHalationBloomConfig(config);
  if (isNeutralConfig(cfg)) {
    return 'none';
  }

  const halNorm = cfg.halationStrength / 100;
  const bloomNorm = cfg.bloomIntensity / 100;
  const diffNorm = cfg.diffusionStrength / 100;
  const warmthNorm = cfg.diffusionWarmth / 50;

  const brightness = roundTo(1 + bloomNorm * 0.08 + diffNorm * 0.04, 3);
  const contrast = roundTo(1 - diffNorm * 0.08 + halNorm * 0.03, 3);
  const saturate = roundTo(1 + halNorm * 0.12 + bloomNorm * 0.05, 3);

  const parts: string[] = [
    `brightness(${brightness.toFixed(2)})`,
    `contrast(${contrast.toFixed(2)})`,
    `saturate(${saturate.toFixed(2)})`,
  ];

  if (cfg.halationStrength > 0) {
    const spread = Math.max(1, Math.round(cfg.halationSpreadPx * 0.5));
    const alpha = roundTo(Math.min(0.85, 0.15 + halNorm * 0.55), 2);
    parts.push(`drop-shadow(0 0 ${spread}px rgba(255, 92, 40, ${alpha.toFixed(2)}))`);
  }

  if (cfg.bloomIntensity > 0) {
    const radius = Math.max(1, Math.round(cfg.bloomRadiusPx * 0.5));
    const alpha = roundTo(Math.min(0.8, 0.12 + bloomNorm * 0.45), 2);
    const r = warmthNorm >= 0 ? 255 : Math.round(235 + warmthNorm * 30);
    const g = Math.round(244 - Math.abs(warmthNorm) * 10);
    const b = warmthNorm <= 0 ? 255 : Math.round(240 - warmthNorm * 45);
    parts.push(`drop-shadow(0 0 ${radius}px rgba(${r}, ${g}, ${b}, ${alpha.toFixed(2)}))`);
  }

  return parts.join(' ');
}
