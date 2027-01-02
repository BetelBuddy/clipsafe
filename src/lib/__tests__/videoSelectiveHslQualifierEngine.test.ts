/**
 * Pro-NLE Phase 78: Unit tests for Pure Zero-Dep Video Selective HSL Color Qualifier,
 * Secondary Mask & Hue-vs-Hue Recolor Engine.
 */
import { describe, expect, it } from 'vitest';
import {
  VIDEO_SELECTIVE_HSL_PRESETS,
  VIDEO_SELECTIVE_HSL_PRESET_MAP,
  analyzeVideoSelectiveHslCoverage,
  applyVideoSelectiveHslToRgba,
  computeHslQualifierWeight,
  createBypassVideoSelectiveHslConfig,
  getVideoSelectiveHslPresetById,
  normalizeVideoSelectiveHslConfig,
  summarizeVideoSelectiveHslConfig,
  type VideoSelectiveHslConfig,
} from '@/lib/videoSelectiveHslQualifierEngine';

function buildColorPatchFrame(): { rgba: Uint8ClampedArray; width: number; height: number } {
  const width = 4;
  const height = 2;
  const rgba = new Uint8ClampedArray([
    // Pixel 0: Pure vivid red (H=0°, S=100%, L=50%), alpha=255
    255, 0, 0, 255,
    // Pixel 1: Sky blue (H≈210°, S≈80%, L≈55%), alpha=200
    46, 140, 234, 200,
    // Pixel 2: Foliage green (H=120°, S=70%, L=42%), alpha=150
    32, 182, 32, 150,
    // Pixel 3: Neutral mid-gray (S=0%, L=50%), alpha=77
    128, 128, 128, 77,
    // Pixel 4: Warm skin-like orange-peach (H≈28°, S≈60%, L≈65%), alpha=255
    220, 160, 110, 255,
    // Pixel 5: Crimson near 355° wrap boundary, alpha=128
    230, 18, 36, 128,
    // Pixel 6: Deep shadow near black (L≈3%), alpha=64
    8, 6, 10, 64,
    // Pixel 7: Pure white highlight (L=100%), alpha=0
    255, 255, 255, 0,
  ]);
  return { rgba, width, height };
}

describe('Pro-NLE Phase 78 — Video Selective HSL Color Qualifier Engine', () => {
  it('exports 4 deeply frozen studio presets with prototype-safe ReadonlyMap lookup', () => {
    expect(VIDEO_SELECTIVE_HSL_PRESETS).toHaveLength(4);
    expect(Object.isFrozen(VIDEO_SELECTIVE_HSL_PRESETS)).toBe(true);
    expect(VIDEO_SELECTIVE_HSL_PRESET_MAP.size).toBe(4);

    const expectedIds = [
      'cinematic-sky-teal',
      'autumn-foliage-gold',
      'selective-red-pop',
      'product-brand-recolor',
    ];
    expect(VIDEO_SELECTIVE_HSL_PRESETS.map((p) => p.id)).toEqual(expectedIds);

    for (const preset of VIDEO_SELECTIVE_HSL_PRESETS) {
      expect(Object.isFrozen(preset)).toBe(true);
      expect(Object.isFrozen(preset.config)).toBe(true);
      expect(getVideoSelectiveHslPresetById(preset.id)).toBe(preset);
    }

    // Prototype-safe fallback for hostile / unknown keys
    expect(getVideoSelectiveHslPresetById('__proto__').id).toBe('cinematic-sky-teal');
    expect(getVideoSelectiveHslPresetById('constructor').id).toBe('cinematic-sky-teal');
    expect(getVideoSelectiveHslPresetById('toString').id).toBe('cinematic-sky-teal');
    expect(getVideoSelectiveHslPresetById('nonexistent-preset').id).toBe('cinematic-sky-teal');
    expect(getVideoSelectiveHslPresetById(null).id).toBe('cinematic-sky-teal');
    expect(getVideoSelectiveHslPresetById(undefined).id).toBe('cinematic-sky-teal');
  });

  it('sanitizes hostile numeric inputs (NaN, Infinity, wrap-around hue, inverted luma) and deeply freezes configs', () => {
    const bypass = createBypassVideoSelectiveHslConfig();
    expect(Object.isFrozen(bypass)).toBe(true);
    expect(bypass.enabled).toBe(false);
    expect(bypass.mix).toBe(0);
    expect(bypass.showMatte).toBe(false);
    expect(summarizeVideoSelectiveHslConfig(bypass)).toBe('Bypass (no selective HSL)');

    const hostile = normalizeVideoSelectiveHslConfig({
      enabled: true,
      mode: 'evil-mode' as VideoSelectiveHslConfig['mode'],
      targetHue: -30,
      hueWidth: Number.NaN,
      hueShift: Number.POSITIVE_INFINITY,
      satShift: -999,
      lumaShift: 999,
      minSat: -50,
      minLuma: 80,
      maxLuma: 20, // inverted: clamped >= minLuma
      feather: Number.NEGATIVE_INFINITY,
      desaturateOutside: 500,
      showMatte: true,
      mix: 150,
    });

    expect(Object.isFrozen(hostile)).toBe(true);
    expect(hostile.mode).toBe('selective-recolor');
    expect(hostile.targetHue).toBe(330);
    expect(hostile.hueWidth).toBe(35);
    expect(hostile.hueShift).toBe(0);
    expect(hostile.satShift).toBe(-100);
    expect(hostile.lumaShift).toBe(50);
    expect(hostile.minSat).toBe(0);
    expect(hostile.minLuma).toBe(80);
    expect(hostile.maxLuma).toBe(80);
    expect(hostile.feather).toBe(30);
    expect(hostile.desaturateOutside).toBe(100);
    expect(hostile.showMatte).toBe(true);
    expect(hostile.mix).toBe(100);
  });

  it('computes circular hue distance across 0°/360° boundary with saturation/luminance gating and feathering', () => {
    const redPop = getVideoSelectiveHslPresetById('selective-red-pop').config;

    // 355° and 5° are equidistant (5°) from targetHue=0°
    const w355 = computeHslQualifierWeight(355, 85, 50, redPop);
    const w5 = computeHslQualifierWeight(5, 85, 50, redPop);
    expect(w355).toBeGreaterThan(0.95);
    expect(w355).toBeCloseTo(w5, 5);

    // Opposite cyan hue (180°) is completely rejected
    expect(computeHslQualifierWeight(180, 90, 50, redPop)).toBe(0);

    // Neutral gray (low saturation) is rejected by minSat gate
    expect(computeHslQualifierWeight(0, 2, 50, redPop)).toBe(0);

    // Pure black / white rejected by minLuma / maxLuma gates
    expect(computeHslQualifierWeight(0, 90, 1, redPop)).toBe(0);
    expect(computeHslQualifierWeight(0, 90, 99, redPop)).toBe(0);

    // Soft feathering produces intermediate weight near the edge vs hard cutoff at feather=0
    const hardRed = normalizeVideoSelectiveHslConfig({ ...redPop, feather: 0, hueWidth: 30 });
    expect(computeHslQualifierWeight(29, 85, 50, hardRed)).toBe(1);
    expect(computeHslQualifierWeight(31, 85, 50, hardRed)).toBe(0);

    const softRed = normalizeVideoSelectiveHslConfig({ ...redPop, feather: 60, hueWidth: 30 });
    const edgeWeight = computeHslQualifierWeight(30, 85, 50, softRed);
    expect(edgeWeight).toBeGreaterThan(0.1);
    expect(edgeWeight).toBeLessThan(0.9);

    // Non-finite inputs return 0 safely
    expect(computeHslQualifierWeight(Number.NaN, 50, 50, redPop)).toBe(0);
    expect(computeHslQualifierWeight(0, Number.POSITIVE_INFINITY, 50, redPop)).toBe(0);
  });

  it('guarantees exact bit-identical bypass identity, non-mutation, and verbatim alpha preservation', () => {
    const { rgba, width, height } = buildColorPatchFrame();
    const snapshot = new Uint8ClampedArray(rgba);
    const bypass = createBypassVideoSelectiveHslConfig();

    const bypassedOut = applyVideoSelectiveHslToRgba(rgba, width, height, bypass);
    expect(bypassedOut).not.toBe(rgba);
    expect(Array.from(bypassedOut)).toEqual(Array.from(snapshot));
    expect(Array.from(rgba)).toEqual(Array.from(snapshot));

    // Mix 0 with enabled: true also produces bit-identical bypass
    const zeroMixOut = applyVideoSelectiveHslToRgba(rgba, width, height, {
      ...VIDEO_SELECTIVE_HSL_PRESETS[0].config,
      mix: 0,
    });
    expect(Array.from(zeroMixOut)).toEqual(Array.from(snapshot));

    // Mismatched / zero dimensions return exact copy safely
    const mismatchOut = applyVideoSelectiveHslToRgba(rgba, 99, 99, VIDEO_SELECTIVE_HSL_PRESETS[0].config);
    expect(Array.from(mismatchOut)).toEqual(Array.from(snapshot));

    // Active presets preserve alpha verbatim and never mutate source
    for (const preset of VIDEO_SELECTIVE_HSL_PRESETS) {
      const processed = applyVideoSelectiveHslToRgba(rgba, width, height, preset.config);
      expect(processed).not.toBe(rgba);
      expect(Array.from(rgba)).toEqual(Array.from(snapshot));
      for (let i = 3; i < rgba.length; i += 4) {
        expect(processed[i]).toBe(rgba[i]);
      }
    }
  });

  it('supports showMatte grayscale preview, color-pop background desaturation, and targeted hue-vs-hue recolor', () => {
    const { rgba, width, height } = buildColorPatchFrame();

    // 1. Matte preview mode: qualified red pixel (0) -> bright white; unqualified green pixel (2) -> black
    const redMatteCfg = normalizeVideoSelectiveHslConfig({
      ...getVideoSelectiveHslPresetById('selective-red-pop').config,
      showMatte: true,
    });
    const matteOut = applyVideoSelectiveHslToRgba(rgba, width, height, redMatteCfg);
    // Pixel 0 (red) should be bright grayscale matte
    expect(matteOut[0]).toBeGreaterThan(240);
    expect(matteOut[0]).toBe(matteOut[1]);
    expect(matteOut[1]).toBe(matteOut[2]);
    // Pixel 2 (green) should be black matte (0)
    expect(matteOut[8]).toBe(0);
    expect(matteOut[9]).toBe(0);
    expect(matteOut[10]).toBe(0);
    // Alpha still preserved verbatim
    expect(matteOut[11]).toBe(150);

    // 2. Color-pop isolation: red pixel stays vividly red while sky-blue pixel (1) is desaturated to gray
    const redPopCfg = getVideoSelectiveHslPresetById('selective-red-pop').config;
    const popOut = applyVideoSelectiveHslToRgba(rgba, width, height, redPopCfg);
    expect(popOut[0]).toBeGreaterThan(220);
    expect(popOut[1]).toBeLessThan(30);
    // Pixel 1 (originally sky blue R=46, G=140, B=234) should now be grayscale (R ≈ G ≈ B)
    expect(Math.abs(popOut[4] - popOut[5])).toBeLessThanOrEqual(2);
    expect(Math.abs(popOut[5] - popOut[6])).toBeLessThanOrEqual(2);

    // 3. Autumn Foliage Gold: shifts green pixel (2: R=32, G=182, B=32) toward golden-amber (R > G/2, R > B)
    const autumnCfg = getVideoSelectiveHslPresetById('autumn-foliage-gold').config;
    const autumnOut = applyVideoSelectiveHslToRgba(rgba, width, height, autumnCfg);
    expect(autumnOut[8]).toBeGreaterThan(150); // strong red/gold channel
    expect(autumnOut[9]).toBeGreaterThan(150); // strong green channel -> yellow/gold
    expect(autumnOut[10]).toBeLessThan(60); // low blue
    // Meanwhile pure red pixel (0) stays untouched
    expect(autumnOut[0]).toBe(rgba[0]);
    expect(autumnOut[1]).toBe(rgba[1]);
    expect(autumnOut[2]).toBe(rgba[2]);
  });

  it('computes deeply frozen coverage telemetry and formats human-readable summaries', () => {
    const { rgba } = buildColorPatchFrame();
    const skyCfg = getVideoSelectiveHslPresetById('cinematic-sky-teal').config;
    const redPopCfg = getVideoSelectiveHslPresetById('selective-red-pop').config;

    const coverage = analyzeVideoSelectiveHslCoverage(rgba, skyCfg);
    expect(Object.isFrozen(coverage)).toBe(true);
    expect(coverage.qualifiedPixelRatio).toBeGreaterThan(0);
    expect(coverage.qualifiedPixelRatio).toBeLessThan(0.5);
    expect(coverage.qualifiedPixelPct).toBeGreaterThan(0);
    expect(coverage.peakWeight).toBeGreaterThan(0.9);
    expect(coverage.meanWeight).toBeGreaterThan(0);
    expect(coverage.meanHueShiftDeg).toBeLessThan(0); // negative shift (-22°)

    const emptyCoverage = analyzeVideoSelectiveHslCoverage(new Uint8ClampedArray(0), skyCfg);
    expect(Object.isFrozen(emptyCoverage)).toBe(true);
    expect(emptyCoverage.qualifiedPixelRatio).toBe(0);
    expect(emptyCoverage.peakWeight).toBe(0);

    expect(summarizeVideoSelectiveHslConfig(skyCfg)).toBe(
      'Teal Sky Enhance · Target 210° · Hue -22° · Sat +28% · Feather 35% · 100% mix',
    );
    expect(summarizeVideoSelectiveHslConfig(redPopCfg)).toContain('Color-Pop Isolate');
    expect(summarizeVideoSelectiveHslConfig(redPopCfg)).toContain('BG Desat 100%');
    expect(
      summarizeVideoSelectiveHslConfig(normalizeVideoSelectiveHslConfig({ ...skyCfg, showMatte: true })),
    ).toContain('Matte Preview');
  });
});
