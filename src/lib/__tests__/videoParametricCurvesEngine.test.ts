/**
 * Pro-NLE Phase 84 — Pure Zero-Dependency Video Parametric RGB & Luma Spline Curves,
 * Black/White Point & Film Toe/Shoulder Engine tests.
 */
import { describe, expect, it } from 'vitest';
import {
  VIDEO_PARAMETRIC_CURVES_PRESETS,
  VIDEO_PARAMETRIC_CURVES_PRESET_MAP,
  analyzeVideoParametricCurvesResponse,
  applyVideoParametricCurvesToRgba,
  buildVideoParametricCurvesFiltergraph,
  buildVideoParametricCurvesLut,
  createBypassVideoParametricCurvesConfig,
  getVideoParametricCurvesPresetById,
  normalizeVideoParametricCurvesConfig,
  normalizeVideoParametricCurvesMode,
  summarizeVideoParametricCurvesConfig,
} from '@/lib/videoParametricCurvesEngine';

function createGradientTestRgba(): Uint8ClampedArray {
  // 16x4 = 64 pixels spanning shadows (0..80), midtones (90..170), highlights (180..255)
  const buf = new Uint8ClampedArray(64 * 4);
  for (let i = 0; i < 64; i++) {
    const v = Math.round((i / 63) * 255);
    const idx = i * 4;
    buf[idx] = v;
    buf[idx + 1] = Math.min(255, Math.max(0, v - 4));
    buf[idx + 2] = Math.min(255, Math.max(0, v + 4));
    buf[idx + 3] = i % 2 === 0 ? 255 : 173;
  }
  return buf;
}

describe('videoParametricCurvesEngine (Pro-NLE Phase 84)', () => {
  it('validates modes via switch and clamps malformed numeric inputs safely', () => {
    expect(normalizeVideoParametricCurvesMode('master-luma-s-curve')).toBe('master-luma-s-curve');
    expect(normalizeVideoParametricCurvesMode('rgb-split-curves')).toBe('rgb-split-curves');
    expect(normalizeVideoParametricCurvesMode('faded-matte-film-toe')).toBe('faded-matte-film-toe');
    expect(normalizeVideoParametricCurvesMode('broadcast-contrast-linear')).toBe(
      'broadcast-contrast-linear',
    );
    expect(normalizeVideoParametricCurvesMode('invalid-mode')).toBe('master-luma-s-curve');
    expect(normalizeVideoParametricCurvesMode(null)).toBe('master-luma-s-curve');

    const clamped = normalizeVideoParametricCurvesConfig({
      enabled: true,
      mode: 'rgb-split-curves',
      shadows: 999,
      darks: -999,
      lights: Number.NaN,
      highlights: Number.POSITIVE_INFINITY,
      blackPoint: 0.9,
      whitePoint: 0.1,
      redCurve: 200,
      greenCurve: -200,
      blueCurve: Number.NaN,
      mix: 250,
    });

    expect(Object.isFrozen(clamped)).toBe(true);
    expect(clamped.shadows).toBe(100);
    expect(clamped.darks).toBe(-100);
    expect(clamped.lights).toBe(0);
    expect(clamped.highlights).toBe(0);
    expect(clamped.blackPoint).toBe(0.35);
    expect(clamped.whitePoint).toBe(0.65);
    expect(clamped.redCurve).toBe(50);
    expect(clamped.greenCurve).toBe(-50);
    expect(clamped.blueCurve).toBe(0);
    expect(clamped.mix).toBe(100);
  });

  it('exposes 4 deeply frozen studio presets with prototype-safe ReadonlyMap lookup', () => {
    expect(VIDEO_PARAMETRIC_CURVES_PRESETS).toHaveLength(4);
    expect(Object.isFrozen(VIDEO_PARAMETRIC_CURVES_PRESETS)).toBe(true);
    expect(VIDEO_PARAMETRIC_CURVES_PRESET_MAP.size).toBe(4);

    for (const preset of VIDEO_PARAMETRIC_CURVES_PRESETS) {
      expect(Object.isFrozen(preset)).toBe(true);
      expect(Object.isFrozen(preset.config)).toBe(true);
      expect(getVideoParametricCurvesPresetById(preset.id)).toBe(preset);
    }

    // Prototype pollution safety
    expect(getVideoParametricCurvesPresetById('__proto__')).toBeUndefined();
    expect(getVideoParametricCurvesPresetById('constructor')).toBeUndefined();
    expect(getVideoParametricCurvesPresetById('toString')).toBeUndefined();
    expect(getVideoParametricCurvesPresetById('unknown-preset')).toBeUndefined();
    expect(getVideoParametricCurvesPresetById(42)).toBeUndefined();
  });

  it('builds strictly monotonic 256-entry LUTs with black point lift and white point roll-off', () => {
    const mattePreset = getVideoParametricCurvesPresetById('faded-matte-editorial');
    expect(mattePreset).toBeDefined();

    const lut = buildVideoParametricCurvesLut(mattePreset?.config);
    expect(Object.isFrozen(lut)).toBe(true);
    expect(lut.r).toHaveLength(256);
    expect(lut.g).toHaveLength(256);
    expect(lut.b).toHaveLength(256);
    expect(lut.luma).toHaveLength(256);

    // Strictly non-decreasing across all 256 entries
    for (let i = 1; i < 256; i++) {
      expect(lut.r[i]).toBeGreaterThanOrEqual(lut.r[i - 1]);
      expect(lut.g[i]).toBeGreaterThanOrEqual(lut.g[i - 1]);
      expect(lut.b[i]).toBeGreaterThanOrEqual(lut.b[i - 1]);
      expect(lut.luma[i]).toBeGreaterThanOrEqual(lut.luma[i - 1]);
    }

    // Black point lift raises 0 above 0, white point roll-off lowers 255 below 255
    expect(lut.luma[0]).toBeGreaterThan(15);
    expect(lut.luma[255]).toBeLessThan(245);
  });

  it('shapes per-channel RGB split curves independently while preserving monotonicity', () => {
    const rgbPreset = getVideoParametricCurvesPresetById('cool-shadow-warm-highlight-rgb');
    expect(rgbPreset).toBeDefined();

    const lut = buildVideoParametricCurvesLut(rgbPreset?.config);
    // Warm red curve should exceed cool blue curve in midtones/highlights
    expect(lut.r[128]).toBeGreaterThan(lut.b[128]);
    expect(lut.r[192]).toBeGreaterThan(lut.b[192]);

    for (let i = 1; i < 256; i++) {
      expect(lut.r[i]).toBeGreaterThanOrEqual(lut.r[i - 1]);
      expect(lut.g[i]).toBeGreaterThanOrEqual(lut.g[i - 1]);
      expect(lut.b[i]).toBeGreaterThanOrEqual(lut.b[i - 1]);
    }
  });

  it('returns bit-identical non-mutating RGBA copy on bypass and preserves alpha verbatim when active', () => {
    const src = createGradientTestRgba();
    const snapshot = new Uint8ClampedArray(src);

    // Bypass when disabled
    const bypassDisabled = applyVideoParametricCurvesToRgba(
      src,
      16,
      4,
      createBypassVideoParametricCurvesConfig(),
    );
    expect(bypassDisabled).not.toBe(src);
    expect(Array.from(bypassDisabled)).toEqual(Array.from(snapshot));

    // Bypass when mix === 0 even if enabled
    const bypassZeroMix = applyVideoParametricCurvesToRgba(src, 16, 4, {
      enabled: true,
      mode: 'master-luma-s-curve',
      shadows: -30,
      highlights: 30,
      mix: 0,
    });
    expect(Array.from(bypassZeroMix)).toEqual(Array.from(snapshot));

    // Active grade does not mutate input and preserves alpha verbatim
    const preset = getVideoParametricCurvesPresetById('cinematic-film-toe-shoulder');
    const graded = applyVideoParametricCurvesToRgba(src, 16, 4, preset?.config);
    expect(Array.from(src)).toEqual(Array.from(snapshot));

    let changedRgb = 0;
    for (let i = 0; i < 64; i++) {
      const idx = i * 4;
      expect(graded[idx + 3]).toBe(src[idx + 3]);
      if (
        graded[idx] !== src[idx] ||
        graded[idx + 1] !== src[idx + 1] ||
        graded[idx + 2] !== src[idx + 2]
      ) {
        changedRgb++;
      }
    }
    expect(changedRgb).toBeGreaterThan(20);
  });

  it('computes deterministic telemetry, FFmpeg curves filtergraph, and concise config summaries', () => {
    const src = createGradientTestRgba();
    const bypass = createBypassVideoParametricCurvesConfig();

    const bypassMetrics = analyzeVideoParametricCurvesResponse(src, 16, 4, bypass);
    expect(Object.isFrozen(bypassMetrics)).toBe(true);
    expect(bypassMetrics.shadowDeltaIre).toBe(0);
    expect(bypassMetrics.midtoneDeltaIre).toBe(0);
    expect(bypassMetrics.highlightDeltaIre).toBe(0);
    expect(bypassMetrics.contrastRatioDelta).toBe(0);
    expect(buildVideoParametricCurvesFiltergraph(bypass)).toBe('null');
    expect(summarizeVideoParametricCurvesConfig(bypass)).toBe(
      'Bypass (no parametric curves grade)',
    );

    // Matte preset lifts shadows and reduces clipped blacks to 0%
    const matte = getVideoParametricCurvesPresetById('faded-matte-editorial');
    const matteMetrics = analyzeVideoParametricCurvesResponse(src, 16, 4, matte?.config);
    expect(matteMetrics.shadowDeltaIre).toBeGreaterThan(2);
    expect(matteMetrics.clippedBlackPct).toBe(0);
    expect(matteMetrics.clippedWhitePct).toBe(0);

    // Punchy commercial preset increases contrast ratio
    const punchy = getVideoParametricCurvesPresetById('punchy-commercial-s-curve');
    const punchyMetrics = analyzeVideoParametricCurvesResponse(src, 16, 4, punchy?.config);
    expect(punchyMetrics.contrastRatioDelta).toBeGreaterThan(0);

    // FFmpeg filtergraph: neutral RGB emits curves=all='...', split RGB emits curves=r=...:g=...:b=...
    const punchyFg = buildVideoParametricCurvesFiltergraph(punchy?.config);
    expect(punchyFg).toMatch(/^curves=all='/);

    const rgbPreset = getVideoParametricCurvesPresetById('cool-shadow-warm-highlight-rgb');
    const rgbFg = buildVideoParametricCurvesFiltergraph(rgbPreset?.config);
    expect(rgbFg).toContain("curves=r='");
    expect(rgbFg).toContain(":g='");
    expect(rgbFg).toContain(":b='");

    const summary = summarizeVideoParametricCurvesConfig(rgbPreset?.config);
    expect(summary).toContain('RGB Split Curves');
    expect(summary).toContain('Shadows -12');
    expect(summary).toContain('Highlights +8');
    expect(summary).toContain('BP 0.02 / WP 0.97');
    expect(summary).toContain('Mix 95%');
  });
});
