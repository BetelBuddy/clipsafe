/**
 * Pro-NLE Phase 154 — Pure Zero-Dep Video Optical Cinema
 * Petzval Swirl Field-Curvature & Brass-Lens Radial Astigmatism Engine
 *
 * Pure TypeScript, zero external dependencies, deterministic (zero Math.random()),
 * deeply frozen constants/modes/presets/configs/telemetry/outputs, prototype-safe
 * ReadonlyMap preset lookups, strict Number.isFinite clamping, switch-validated
 * operating modes, verbatim alpha preservation, radial tangential-vs-sagittal
 * astigmatic swirl kernel outside the sharp central sweet-spot radius, curved
 * Petzval field-curvature falloff, subtle brass-lens lateral chromatic edge
 * fringing & optical barrel vignette, warm uncoated-brass flare tint, diagnostic
 * sweet-spot & radial astigmatism zone overlay, optional ROI processing, CSS
 * preview helper, bounded numeric FFmpeg filtergraph builder, and exact
 * bit-identical non-mutating bypass.
 */

export const VIDEO_PETZVAL_SWIRL_ASTIGMATISM_MODES = Object.freeze([
  'petzval-85mm-swirl',
  'brass-lens-astigmatism',
  'vintage-portrait-tunnel',
  'anamorphic-edge-curv',
] as const);

export type VideoPetzvalSwirlAstigmatismMode =
  (typeof VIDEO_PETZVAL_SWIRL_ASTIGMATISM_MODES)[number];

export type VideoPetzvalSwirlAstigmatismPresetId =
  | 'petzval_85mm_brass_portrait'
  | 'uncoated_brass_astigmatism'
  | 'dreamy_portrait_tunnel'
  | 'anamorphic_curved_edge';

export interface VideoPetzvalSwirlAstigmatismConfig {
  readonly enabled: boolean;
  readonly mode: VideoPetzvalSwirlAstigmatismMode;
  /** Tangential-vs-sagittal peripheral astigmatic swirl strength (0–100%). */
  readonly swirlStrength: number;
  /** Petzval curved focal plane radial defocus falloff (0–100%). */
  readonly fieldCurvature: number;
  /** Sharp central optical sweet-spot radius as percentage of half-diagonal (15–75%). */
  readonly sweetSpotRadius: number;
  /** Brass-lens lateral R/B edge chromatic fringing (0–100%). */
  readonly chromaticFringing: number;
  /** Warm uncoated-brass optical flare veil & amber tint (0–100%). */
  readonly brassFlareTint: number;
  /** Mechanical brass-barrel corner optical falloff vignette (0–100%). */
  readonly opticalVignette: number;
  /** Parallel dry/wet mix (0–100%). */
  readonly mix: number;
  /** Diagnostic overlay highlighting the sharp central sweet spot & peripheral astigmatic zone. */
  readonly showSweetSpotMask: boolean;
}

export interface VideoPetzvalSwirlAstigmatismPreset {
  readonly id: VideoPetzvalSwirlAstigmatismPresetId;
  readonly label: string;
  readonly description: string;
  readonly config: VideoPetzvalSwirlAstigmatismConfig;
}

export interface VideoPetzvalSwirlAstigmatismRoi {
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
}

export interface VideoPetzvalSwirlAstigmatismTelemetry {
  readonly bypassed: boolean;
  /** Effective peripheral tangential swirl index (0–100). */
  readonly tangentialSwirlIndex: number;
  /** Effective Petzval field-curvature equivalent in diopters (0.00–4.50 D). */
  readonly fieldCurvatureDiopters: number;
  /** Tack-sharp central sweet-spot frame area coverage (0–100%). */
  readonly sweetSpotCoveragePct: number;
  /** Peripheral lateral chromatic dispersion shift in pixels (0.00–6.00 px). */
  readonly chromaticDispersionPx: number;
  /** Optical brass-barrel corner vignette falloff in stops (0.00–2.80 EV). */
  readonly opticalVignetteStops: number;
}

export const VIDEO_PETZVAL_SWIRL_ASTIGMATISM_BOUNDS = Object.freeze({
  swirlStrength: Object.freeze({ min: 0, max: 100, default: 0 }),
  fieldCurvature: Object.freeze({ min: 0, max: 100, default: 0 }),
  sweetSpotRadius: Object.freeze({ min: 15, max: 75, default: 42 }),
  chromaticFringing: Object.freeze({ min: 0, max: 100, default: 0 }),
  brassFlareTint: Object.freeze({ min: 0, max: 100, default: 0 }),
  opticalVignette: Object.freeze({ min: 0, max: 100, default: 0 }),
  mix: Object.freeze({ min: 0, max: 100, default: 0 }),
});

function clampFinite(value: unknown, min: number, max: number, fallback: number): number {
  const num = typeof value === 'number' ? value : Number(value);
  if (!Number.isFinite(num)) return fallback;
  if (num < min) return min;
  if (num > max) return max;
  return num;
}

function clampUnit(value: number): number {
  if (!Number.isFinite(value) || value <= 0) return 0;
  if (value >= 1) return 1;
  return value;
}

function clampByte(value: number): number {
  if (!Number.isFinite(value) || value <= 0) return 0;
  if (value >= 255) return 255;
  return Math.round(value);
}

function roundTo(value: number, decimals: number): number {
  const factor = Math.pow(10, decimals);
  return Math.round(value * factor) / factor;
}

function smoothstep(edge0: number, edge1: number, x: number): number {
  if (edge1 <= edge0) return x >= edge1 ? 1 : 0;
  const t = clampUnit((x - edge0) / (edge1 - edge0));
  return t * t * (3 - 2 * t);
}

export function sanitizeVideoPetzvalSwirlAstigmatismMode(
  mode: unknown,
): VideoPetzvalSwirlAstigmatismMode {
  switch (mode) {
    case 'petzval-85mm-swirl':
    case 'brass-lens-astigmatism':
    case 'vintage-portrait-tunnel':
    case 'anamorphic-edge-curv':
      return mode;
    default:
      return 'petzval-85mm-swirl';
  }
}

export function getVideoPetzvalSwirlAstigmatismModeLabel(
  mode: VideoPetzvalSwirlAstigmatismMode,
): string {
  switch (mode) {
    case 'petzval-85mm-swirl':
      return '85mm Petzval Swirl';
    case 'brass-lens-astigmatism':
      return 'Brass Astigmatism';
    case 'vintage-portrait-tunnel':
      return 'Portrait Tunnel';
    case 'anamorphic-edge-curv':
      return 'Anamorphic Edge Curv';
  }
}

export function createBypassVideoPetzvalSwirlAstigmatismConfig(): VideoPetzvalSwirlAstigmatismConfig {
  return Object.freeze({
    enabled: false,
    mode: 'petzval-85mm-swirl',
    swirlStrength: VIDEO_PETZVAL_SWIRL_ASTIGMATISM_BOUNDS.swirlStrength.default,
    fieldCurvature: VIDEO_PETZVAL_SWIRL_ASTIGMATISM_BOUNDS.fieldCurvature.default,
    sweetSpotRadius: VIDEO_PETZVAL_SWIRL_ASTIGMATISM_BOUNDS.sweetSpotRadius.default,
    chromaticFringing: VIDEO_PETZVAL_SWIRL_ASTIGMATISM_BOUNDS.chromaticFringing.default,
    brassFlareTint: VIDEO_PETZVAL_SWIRL_ASTIGMATISM_BOUNDS.brassFlareTint.default,
    opticalVignette: VIDEO_PETZVAL_SWIRL_ASTIGMATISM_BOUNDS.opticalVignette.default,
    mix: VIDEO_PETZVAL_SWIRL_ASTIGMATISM_BOUNDS.mix.default,
    showSweetSpotMask: false,
  });
}

export function sanitizeVideoPetzvalSwirlAstigmatismConfig(
  input?: Partial<VideoPetzvalSwirlAstigmatismConfig> | null,
): VideoPetzvalSwirlAstigmatismConfig {
  const src = input ?? {};
  return Object.freeze({
    enabled: Boolean(src.enabled),
    mode: sanitizeVideoPetzvalSwirlAstigmatismMode(src.mode),
    swirlStrength: roundTo(
      clampFinite(
        src.swirlStrength,
        VIDEO_PETZVAL_SWIRL_ASTIGMATISM_BOUNDS.swirlStrength.min,
        VIDEO_PETZVAL_SWIRL_ASTIGMATISM_BOUNDS.swirlStrength.max,
        VIDEO_PETZVAL_SWIRL_ASTIGMATISM_BOUNDS.swirlStrength.default,
      ),
      1,
    ),
    fieldCurvature: roundTo(
      clampFinite(
        src.fieldCurvature,
        VIDEO_PETZVAL_SWIRL_ASTIGMATISM_BOUNDS.fieldCurvature.min,
        VIDEO_PETZVAL_SWIRL_ASTIGMATISM_BOUNDS.fieldCurvature.max,
        VIDEO_PETZVAL_SWIRL_ASTIGMATISM_BOUNDS.fieldCurvature.default,
      ),
      1,
    ),
    sweetSpotRadius: roundTo(
      clampFinite(
        src.sweetSpotRadius,
        VIDEO_PETZVAL_SWIRL_ASTIGMATISM_BOUNDS.sweetSpotRadius.min,
        VIDEO_PETZVAL_SWIRL_ASTIGMATISM_BOUNDS.sweetSpotRadius.max,
        VIDEO_PETZVAL_SWIRL_ASTIGMATISM_BOUNDS.sweetSpotRadius.default,
      ),
      1,
    ),
    chromaticFringing: roundTo(
      clampFinite(
        src.chromaticFringing,
        VIDEO_PETZVAL_SWIRL_ASTIGMATISM_BOUNDS.chromaticFringing.min,
        VIDEO_PETZVAL_SWIRL_ASTIGMATISM_BOUNDS.chromaticFringing.max,
        VIDEO_PETZVAL_SWIRL_ASTIGMATISM_BOUNDS.chromaticFringing.default,
      ),
      1,
    ),
    brassFlareTint: roundTo(
      clampFinite(
        src.brassFlareTint,
        VIDEO_PETZVAL_SWIRL_ASTIGMATISM_BOUNDS.brassFlareTint.min,
        VIDEO_PETZVAL_SWIRL_ASTIGMATISM_BOUNDS.brassFlareTint.max,
        VIDEO_PETZVAL_SWIRL_ASTIGMATISM_BOUNDS.brassFlareTint.default,
      ),
      1,
    ),
    opticalVignette: roundTo(
      clampFinite(
        src.opticalVignette,
        VIDEO_PETZVAL_SWIRL_ASTIGMATISM_BOUNDS.opticalVignette.min,
        VIDEO_PETZVAL_SWIRL_ASTIGMATISM_BOUNDS.opticalVignette.max,
        VIDEO_PETZVAL_SWIRL_ASTIGMATISM_BOUNDS.opticalVignette.default,
      ),
      1,
    ),
    mix: roundTo(
      clampFinite(
        src.mix,
        VIDEO_PETZVAL_SWIRL_ASTIGMATISM_BOUNDS.mix.min,
        VIDEO_PETZVAL_SWIRL_ASTIGMATISM_BOUNDS.mix.max,
        VIDEO_PETZVAL_SWIRL_ASTIGMATISM_BOUNDS.mix.default,
      ),
      1,
    ),
    showSweetSpotMask: Boolean(src.showSweetSpotMask),
  });
}

export function isVideoPetzvalSwirlAstigmatismBypassed(
  config: VideoPetzvalSwirlAstigmatismConfig,
): boolean {
  const safe = sanitizeVideoPetzvalSwirlAstigmatismConfig(config);
  if (!safe.enabled || safe.mix <= 0) return true;
  if (safe.showSweetSpotMask) return false;
  return (
    safe.swirlStrength <= 0 &&
    safe.fieldCurvature <= 0 &&
    safe.chromaticFringing <= 0 &&
    safe.brassFlareTint <= 0 &&
    safe.opticalVignette <= 0
  );
}

export const VIDEO_PETZVAL_SWIRL_ASTIGMATISM_PRESETS: readonly VideoPetzvalSwirlAstigmatismPreset[] =
  Object.freeze([
    Object.freeze({
      id: 'petzval_85mm_brass_portrait',
      label: '85mm Brass Portrait',
      description:
        'Classic 1840 Joseph Petzval 85mm f/2.2 portrait rendering with tack-sharp center sweet spot, tangential swirl bokeh, and warm brass barrel falloff.',
      config: Object.freeze({
        enabled: true,
        mode: 'petzval-85mm-swirl',
        swirlStrength: 72,
        fieldCurvature: 58,
        sweetSpotRadius: 40,
        chromaticFringing: 28,
        brassFlareTint: 24,
        opticalVignette: 44,
        mix: 100,
        showSweetSpotMask: false,
      }),
    }),
    Object.freeze({
      id: 'uncoated_brass_astigmatism',
      label: 'Uncoated Brass Astigmatism',
      description:
        'Expressive uncoated antique brass optics featuring strong tangential-vs-sagittal radial astigmatism, pronounced lateral edge fringing, and golden flare.',
      config: Object.freeze({
        enabled: true,
        mode: 'brass-lens-astigmatism',
        swirlStrength: 84,
        fieldCurvature: 68,
        sweetSpotRadius: 34,
        chromaticFringing: 48,
        brassFlareTint: 38,
        opticalVignette: 52,
        mix: 100,
        showSweetSpotMask: false,
      }),
    }),
    Object.freeze({
      id: 'dreamy_portrait_tunnel',
      label: 'Dreamy Portrait Tunnel',
      description:
        'Intimate tight central focus tunnel with rapid Petzval field-curvature rolloff, heavy mechanical vignette, and soft sunlit uncoated-glass veil.',
      config: Object.freeze({
        enabled: true,
        mode: 'vintage-portrait-tunnel',
        swirlStrength: 66,
        fieldCurvature: 74,
        sweetSpotRadius: 28,
        chromaticFringing: 22,
        brassFlareTint: 42,
        opticalVignette: 64,
        mix: 100,
        showSweetSpotMask: false,
      }),
    }),
    Object.freeze({
      id: 'anamorphic_curved_edge',
      label: 'Anamorphic Curved Edge',
      description:
        'Widescreen-biased Petzval field curvature with oval horizontal edge stretch, crisp wide sweet spot, and subtle cinema dispersion along frame borders.',
      config: Object.freeze({
        enabled: true,
        mode: 'anamorphic-edge-curv',
        swirlStrength: 62,
        fieldCurvature: 64,
        sweetSpotRadius: 46,
        chromaticFringing: 36,
        brassFlareTint: 18,
        opticalVignette: 38,
        mix: 100,
        showSweetSpotMask: false,
      }),
    }),
  ]);

export const VIDEO_PETZVAL_SWIRL_ASTIGMATISM_PRESET_MAP: ReadonlyMap<
  VideoPetzvalSwirlAstigmatismPresetId,
  VideoPetzvalSwirlAstigmatismPreset
> = new Map(
  VIDEO_PETZVAL_SWIRL_ASTIGMATISM_PRESETS.map((preset) => [preset.id, preset] as const),
);

export function getVideoPetzvalSwirlAstigmatismPresetById(
  presetId: unknown,
): VideoPetzvalSwirlAstigmatismPreset | undefined {
  if (typeof presetId !== 'string') return undefined;
  return VIDEO_PETZVAL_SWIRL_ASTIGMATISM_PRESET_MAP.get(
    presetId as VideoPetzvalSwirlAstigmatismPresetId,
  );
}

interface ModeOpticsProfile {
  readonly tangentialGain: number;
  readonly sagittalGain: number;
  readonly aspectX: number;
  readonly aspectY: number;
  readonly flareR: number;
  readonly flareG: number;
  readonly flareB: number;
  readonly vignettePower: number;
}

function getModeOpticsProfile(mode: VideoPetzvalSwirlAstigmatismMode): ModeOpticsProfile {
  switch (mode) {
    case 'petzval-85mm-swirl':
      return {
        tangentialGain: 1.15,
        sagittalGain: 0.48,
        aspectX: 1.0,
        aspectY: 1.0,
        flareR: 1.0,
        flareG: 0.82,
        flareB: 0.56,
        vignettePower: 1.0,
      };
    case 'brass-lens-astigmatism':
      return {
        tangentialGain: 1.38,
        sagittalGain: 0.34,
        aspectX: 1.0,
        aspectY: 1.0,
        flareR: 1.05,
        flareG: 0.78,
        flareB: 0.46,
        vignettePower: 1.1,
      };
    case 'vintage-portrait-tunnel':
      return {
        tangentialGain: 0.96,
        sagittalGain: 0.76,
        aspectX: 1.0,
        aspectY: 1.0,
        flareR: 1.02,
        flareG: 0.86,
        flareB: 0.62,
        vignettePower: 1.28,
      };
    case 'anamorphic-edge-curv':
      return {
        tangentialGain: 1.08,
        sagittalGain: 0.58,
        aspectX: 1.28,
        aspectY: 0.86,
        flareR: 0.96,
        flareG: 0.84,
        flareB: 0.74,
        vignettePower: 0.92,
      };
  }
}

function sampleBilinearChannel(
  src: Uint8ClampedArray,
  width: number,
  height: number,
  fx: number,
  fy: number,
  channel: number,
): number {
  const maxX = width - 1;
  const maxY = height - 1;
  const cx = fx < 0 ? 0 : fx > maxX ? maxX : fx;
  const cy = fy < 0 ? 0 : fy > maxY ? maxY : fy;
  const x0 = Math.floor(cx);
  const y0 = Math.floor(cy);
  const x1 = x0 < maxX ? x0 + 1 : maxX;
  const y1 = y0 < maxY ? y0 + 1 : maxY;
  const tx = cx - x0;
  const ty = cy - y0;

  const idx00 = (y0 * width + x0) * 4 + channel;
  const idx10 = (y0 * width + x1) * 4 + channel;
  const idx01 = (y1 * width + x0) * 4 + channel;
  const idx11 = (y1 * width + x1) * 4 + channel;

  const top = src[idx00] + (src[idx10] - src[idx00]) * tx;
  const bot = src[idx01] + (src[idx11] - src[idx01]) * tx;
  return top + (bot - top) * ty;
}

/**
 * Deterministic RGBA optical processor for Pro-NLE Phase 154.
 * Preserves input buffer immutability, preserves alpha verbatim, and guarantees
 * exact bit-identical bypass when disabled or mix <= 0.
 */
export function processVideoPetzvalSwirlAstigmatismRgba(
  rgba: Uint8ClampedArray,
  width: number,
  height: number,
  config: VideoPetzvalSwirlAstigmatismConfig,
  roi?: VideoPetzvalSwirlAstigmatismRoi | null,
): Uint8ClampedArray {
  const safe = sanitizeVideoPetzvalSwirlAstigmatismConfig(config);
  const out = new Uint8ClampedArray(rgba);

  if (
    width <= 0 ||
    height <= 0 ||
    rgba.length < width * height * 4 ||
    isVideoPetzvalSwirlAstigmatismBypassed(safe)
  ) {
    return out;
  }

  const profile = getModeOpticsProfile(safe.mode);
  const mixFactor = safe.mix / 100;
  const swirlNorm = safe.swirlStrength / 100;
  const curvNorm = safe.fieldCurvature / 100;
  const chromaNorm = safe.chromaticFringing / 100;
  const flareNorm = safe.brassFlareTint / 100;
  const vigNorm = safe.opticalVignette / 100;
  const sweetSpotNorm = safe.sweetSpotRadius / 100;

  const startX = roi ? Math.max(0, Math.min(width, Math.floor(roi.x))) : 0;
  const startY = roi ? Math.max(0, Math.min(height, Math.floor(roi.y))) : 0;
  const endX = roi
    ? Math.max(startX, Math.min(width, Math.floor(roi.x + roi.width)))
    : width;
  const endY = roi
    ? Math.max(startY, Math.min(height, Math.floor(roi.y + roi.height)))
    : height;

  const centerX = (width - 1) * 0.5;
  const centerY = (height - 1) * 0.5;
  const halfDiag = Math.max(1, Math.hypot(centerX, centerY));
  const maxKernelPx = Math.max(1.2, Math.min(10, Math.min(width, height) * 0.045));

  for (let y = startY; y < endY; y += 1) {
    const dy = y - centerY;
    for (let x = startX; x < endX; x += 1) {
      const dx = x - centerX;
      const idx = (y * width + x) * 4;

      const dryR = rgba[idx];
      const dryG = rgba[idx + 1];
      const dryB = rgba[idx + 2];
      const dryA = rgba[idx + 3];

      const scaledDx = dx * profile.aspectX;
      const scaledDy = dy * profile.aspectY;
      const dist = Math.hypot(scaledDx, scaledDy);
      const rNorm = clampUnit(dist / halfDiag);

      // Smooth Petzval field-curvature transition outside the central sweet spot
      const edgeWeight = smoothstep(sweetSpotNorm, 1.0, rNorm);
      const curvWeight = Math.pow(edgeWeight, 1.25);

      let procR = dryR;
      let procG = dryG;
      let procB = dryB;

      if (edgeWeight > 0.0001 && (swirlNorm > 0 || curvNorm > 0 || chromaNorm > 0)) {
        const invDist = dist > 0.0001 ? 1 / dist : 0;
        const radX = dx * invDist;
        const radY = dy * invDist;
        // Tangential unit vector orthogonal to radial direction (classic Petzval swirl arc)
        const tanX = -radY;
        const tanY = radX;

        const tanRadius =
          curvWeight * maxKernelPx * (0.25 + 0.75 * swirlNorm) * profile.tangentialGain;
        const sagRadius =
          curvWeight * maxKernelPx * (0.15 + 0.85 * curvNorm) * profile.sagittalGain;
        const chromaShift = curvWeight * chromaNorm * Math.min(4.5, maxKernelPx * 0.55);

        // 5-tap deterministic astigmatic kernel: center + ±tangential + ±sagittal
        const wCenter = 0.28;
        const wTan = 0.24;
        const wSag = 0.12;

        const rSample =
          sampleBilinearChannel(rgba, width, height, x + radX * chromaShift, y + radY * chromaShift, 0) *
            wCenter +
          sampleBilinearChannel(
            rgba,
            width,
            height,
            x + tanX * tanRadius + radX * chromaShift,
            y + tanY * tanRadius + radY * chromaShift,
            0,
          ) *
            wTan +
          sampleBilinearChannel(
            rgba,
            width,
            height,
            x - tanX * tanRadius + radX * chromaShift,
            y - tanY * tanRadius + radY * chromaShift,
            0,
          ) *
            wTan +
          sampleBilinearChannel(
            rgba,
            width,
            height,
            x + radX * (sagRadius + chromaShift),
            y + radY * (sagRadius + chromaShift),
            0,
          ) *
            wSag +
          sampleBilinearChannel(
            rgba,
            width,
            height,
            x - radX * sagRadius + radX * chromaShift,
            y - radY * sagRadius + radY * chromaShift,
            0,
          ) *
            wSag;

        const gSample =
          dryG * wCenter +
          sampleBilinearChannel(rgba, width, height, x + tanX * tanRadius, y + tanY * tanRadius, 1) *
            wTan +
          sampleBilinearChannel(rgba, width, height, x - tanX * tanRadius, y - tanY * tanRadius, 1) *
            wTan +
          sampleBilinearChannel(rgba, width, height, x + radX * sagRadius, y + radY * sagRadius, 1) *
            wSag +
          sampleBilinearChannel(rgba, width, height, x - radX * sagRadius, y - radY * sagRadius, 1) *
            wSag;

        const bSample =
          sampleBilinearChannel(rgba, width, height, x - radX * chromaShift, y - radY * chromaShift, 2) *
            wCenter +
          sampleBilinearChannel(
            rgba,
            width,
            height,
            x + tanX * tanRadius - radX * chromaShift,
            y + tanY * tanRadius - radY * chromaShift,
            2,
          ) *
            wTan +
          sampleBilinearChannel(
            rgba,
            width,
            height,
            x - tanX * tanRadius - radX * chromaShift,
            y - tanY * tanRadius - radY * chromaShift,
            2,
          ) *
            wTan +
          sampleBilinearChannel(
            rgba,
            width,
            height,
            x + radX * sagRadius - radX * chromaShift,
            y + radY * sagRadius - radY * chromaShift,
            2,
          ) *
            wSag +
          sampleBilinearChannel(
            rgba,
            width,
            height,
            x - radX * (sagRadius + chromaShift),
            y - radY * (sagRadius + chromaShift),
            2,
          ) *
            wSag;

        const blendOptics = clampUnit(Math.max(swirlNorm, curvNorm, chromaNorm * 0.85));
        procR = dryR + (rSample - dryR) * blendOptics;
        procG = dryG + (gSample - dryG) * blendOptics;
        procB = dryB + (bSample - dryB) * blendOptics;
      }

      // Warm uncoated-brass flare tint & subtle highlight veil
      if (flareNorm > 0) {
        const luma = (0.2126 * procR + 0.7152 * procG + 0.0722 * procB) / 255;
        const flareVeil = flareNorm * (0.06 + 0.14 * luma + 0.08 * (1 - rNorm));
        procR += flareVeil * 255 * 0.42 * profile.flareR;
        procG += flareVeil * 255 * 0.34 * profile.flareG;
        procB += flareVeil * 255 * 0.22 * profile.flareB;
      }

      // Mechanical brass-barrel corner optical falloff vignette
      if (vigNorm > 0) {
        const vigRadial = Math.pow(rNorm, 1.85);
        const vigGain = Math.max(0.18, 1 - vigNorm * 0.68 * profile.vignettePower * vigRadial);
        procR *= vigGain;
        procG *= vigGain;
        procB *= vigGain;
      }

      // Diagnostic sweet-spot & radial astigmatism zone overlay
      if (safe.showSweetSpotMask) {
        const ringDist = Math.abs(rNorm - sweetSpotNorm);
        if (ringDist < 0.025) {
          // Crisp golden-amber sweet-spot boundary ring
          procR = procR * 0.25 + 245 * 0.75;
          procG = procG * 0.25 + 196 * 0.75;
          procB = procB * 0.25 + 66 * 0.75;
        } else if (rNorm < sweetSpotNorm) {
          // Sharp central sweet-spot zone (subtle emerald diagnostic tint)
          procR = procR * 0.84 + 28 * 0.16;
          procG = procG * 0.84 + 196 * 0.16;
          procB = procB * 0.84 + 132 * 0.16;
        } else {
          // Peripheral astigmatic swirl zone (amber-magenta diagnostic heat)
          const heat = clampUnit(0.2 + 0.55 * edgeWeight);
          procR = procR * (1 - heat) + 228 * heat;
          procG = procG * (1 - heat) + 92 * heat;
          procB = procB * (1 - heat) + 148 * heat;
        }
      }

      out[idx] = clampByte(dryR + (procR - dryR) * mixFactor);
      out[idx + 1] = clampByte(dryG + (procG - dryG) * mixFactor);
      out[idx + 2] = clampByte(dryB + (procB - dryB) * mixFactor);
      out[idx + 3] = dryA;
    }
  }

  return out;
}

export function analyzeVideoPetzvalSwirlAstigmatismTelemetry(
  config: VideoPetzvalSwirlAstigmatismConfig,
): VideoPetzvalSwirlAstigmatismTelemetry {
  const safe = sanitizeVideoPetzvalSwirlAstigmatismConfig(config);
  const bypassed = isVideoPetzvalSwirlAstigmatismBypassed(safe);
  if (bypassed) {
    return Object.freeze({
      bypassed: true,
      tangentialSwirlIndex: 0,
      fieldCurvatureDiopters: 0,
      sweetSpotCoveragePct: 100,
      chromaticDispersionPx: 0,
      opticalVignetteStops: 0,
    });
  }

  const profile = getModeOpticsProfile(safe.mode);
  const mixFactor = safe.mix / 100;
  const sweetFraction = safe.sweetSpotRadius / 100;

  const tangentialSwirlIndex = roundTo(
    clampFinite(
      (safe.swirlStrength * 0.72 * profile.tangentialGain + safe.fieldCurvature * 0.24) * mixFactor,
      0,
      100,
      0,
    ),
    1,
  );
  const fieldCurvatureDiopters = roundTo(
    clampFinite(
      (safe.fieldCurvature / 100) * 3.4 * (1.25 - sweetFraction * 0.55) * mixFactor,
      0,
      4.5,
      0,
    ),
    2,
  );
  const sweetSpotCoveragePct = roundTo(
    clampFinite(sweetFraction * sweetFraction * 100, 0, 100, 100),
    1,
  );
  const chromaticDispersionPx = roundTo(
    clampFinite((safe.chromaticFringing / 100) * 4.8 * mixFactor, 0, 6, 0),
    2,
  );
  const opticalVignetteStops = roundTo(
    clampFinite((safe.opticalVignette / 100) * 2.15 * profile.vignettePower * mixFactor, 0, 2.8, 0),
    2,
  );

  return Object.freeze({
    bypassed: false,
    tangentialSwirlIndex,
    fieldCurvatureDiopters,
    sweetSpotCoveragePct,
    chromaticDispersionPx,
    opticalVignetteStops,
  });
}

export function buildVideoPetzvalSwirlAstigmatismCssFilter(
  config: VideoPetzvalSwirlAstigmatismConfig,
): string {
  const safe = sanitizeVideoPetzvalSwirlAstigmatismConfig(config);
  if (isVideoPetzvalSwirlAstigmatismBypassed(safe)) return 'none';
  const mixFactor = safe.mix / 100;
  const sepia = roundTo((safe.brassFlareTint / 100) * 0.24 * mixFactor, 3);
  const contrast = roundTo(1 + (safe.fieldCurvature / 100) * 0.08 * mixFactor, 3);
  const saturate = roundTo(1 + (safe.chromaticFringing / 100) * 0.06 * mixFactor, 3);
  return `sepia(${sepia}) contrast(${contrast}) saturate(${saturate})`;
}

export function buildVideoPetzvalSwirlAstigmatismFiltergraph(
  config: VideoPetzvalSwirlAstigmatismConfig,
): string {
  const safe = sanitizeVideoPetzvalSwirlAstigmatismConfig(config);
  if (isVideoPetzvalSwirlAstigmatismBypassed(safe)) return 'null';

  const mixFactor = safe.mix / 100;
  const stages: string[] = [];

  if (safe.swirlStrength > 0 || safe.fieldCurvature > 0) {
    const sigma = roundTo(
      clampFinite(
        ((safe.swirlStrength * 0.55 + safe.fieldCurvature * 0.45) / 100) * 2.4 * mixFactor,
        0.2,
        4.0,
        0.5,
      ),
      2,
    );
    stages.push(`gblur=sigma=${sigma}:steps=2`);
  }

  if (safe.chromaticFringing > 0) {
    const shift = Math.max(
      1,
      Math.round(clampFinite((safe.chromaticFringing / 100) * 4 * mixFactor, 1, 6, 1)),
    );
    stages.push(`rgbashift=rh=${shift}:bh=${-shift}`);
  }

  if (safe.brassFlareTint > 0) {
    const warmR = roundTo(clampFinite((safe.brassFlareTint / 100) * 0.14 * mixFactor, 0, 0.2, 0), 3);
    const warmG = roundTo(clampFinite((safe.brassFlareTint / 100) * 0.06 * mixFactor, 0, 0.1, 0), 3);
    const coolB = roundTo(clampFinite(-(safe.brassFlareTint / 100) * 0.1 * mixFactor, -0.2, 0, 0), 3);
    stages.push(`colorbalance=rh=${warmR}:gh=${warmG}:bh=${coolB}`);
  }

  if (safe.opticalVignette > 0) {
    const angle = roundTo(
      clampFinite((safe.opticalVignette / 100) * 0.78 * mixFactor, 0.05, 1.1, 0.35),
      3,
    );
    stages.push(`vignette=angle=${angle}`);
  }

  return stages.length > 0 ? stages.join(',') : 'null';
}

export function summarizeVideoPetzvalSwirlAstigmatismConfig(
  config: VideoPetzvalSwirlAstigmatismConfig,
): string {
  const safe = sanitizeVideoPetzvalSwirlAstigmatismConfig(config);
  if (isVideoPetzvalSwirlAstigmatismBypassed(safe)) {
    return 'Petzval Swirl & Brass Astigmatism · Bypass';
  }
  const modeLabel = getVideoPetzvalSwirlAstigmatismModeLabel(safe.mode);
  const maskPart = safe.showSweetSpotMask ? ' · Sweet-Spot Mask' : '';
  return `Petzval Swirl · ${modeLabel} · Swirl ${Math.round(safe.swirlStrength)}% · Curv ${Math.round(safe.fieldCurvature)}% · Sweet ${Math.round(safe.sweetSpotRadius)}% · Mix ${Math.round(safe.mix)}%${maskPart}`;
}

export function getVideoPetzvalSwirlAstigmatismLiveStatus(
  config: VideoPetzvalSwirlAstigmatismConfig,
): string {
  return summarizeVideoPetzvalSwirlAstigmatismConfig(config);
}
