/**
 * Combined Wave 182 — Pro-NLE Phase 100 (Centennial Milestone)
 * Unit Tests for Pure Zero-Dep Video 3D Spherical Color Warp, Vector Hue-Angle Spider
 * & Gamut-Safe Secondary Color Remapper Engine (`src/lib/videoColorSpiderWarpEngine.ts`)
 */
import { describe, expect, it } from 'vitest';
import {
  DEFAULT_VIDEO_COLOR_SPIDER_WARP_CONFIG,
  VIDEO_COLOR_SPIDER_WARP_LIMITS,
  VIDEO_COLOR_SPIDER_WARP_PRESETS,
  VIDEO_COLOR_SPIDER_WARP_PRESET_MAP,
  analyzeVideoColorSpiderWarpTelemetry,
  buildVideoColorSpiderWarpFiltergraph,
  computeSpiderCircularHueDistanceDeg,
  computeSpiderRaisedCosineWeight,
  createBypassVideoColorSpiderWarpConfig,
  getVideoColorSpiderWarpModeLabel,
  getVideoColorSpiderWarpPresetById,
  normalizeVideoColorSpiderWarpConfig,
  normalizeVideoColorSpiderWarpMode,
  processVideoColorSpiderWarpRgba,
  summarizeVideoColorSpiderWarpConfig,
} from '@/lib/videoColorSpiderWarpEngine';

function rgbToHueDeg(r: number, g: number, b: number): number {
  const rn = r / 255;
  const gn = g / 255;
  const bn = b / 255;
  const max = Math.max(rn, gn, bn);
  const min = Math.min(rn, gn, bn);
  const chroma = max - min;
  if (chroma <= 1e-6) return 0;
  let seg: number;
  if (max === rn) seg = ((gn - bn) / chroma) % 6;
  else if (max === gn) seg = (bn - rn) / chroma + 2;
  else seg = (rn - gn) / chroma + 4;
  const deg = seg * 60;
  return deg < 0 ? deg + 360 : deg;
}

function rgbToSat(r: number, g: number, b: number): number {
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  return max <= 0 ? 0 : (max - min) / max;
}

describe('Pro-NLE Phase 100 — Video 3D Spherical Color Spider Warp Engine', () => {
  it('validates modes via switch and enforces deeply frozen prototype-safe ReadonlyMap preset lookup', () => {
    expect(normalizeVideoColorSpiderWarpMode('six-vector-spider')).toBe('six-vector-spider');
    expect(normalizeVideoColorSpiderWarpMode('teal-orange-cinema')).toBe('teal-orange-cinema');
    expect(normalizeVideoColorSpiderWarpMode('skin-safe-pastel-warp')).toBe(
      'skin-safe-pastel-warp',
    );
    expect(normalizeVideoColorSpiderWarpMode('gamut-compressed-vivid')).toBe(
      'gamut-compressed-vivid',
    );
    expect(normalizeVideoColorSpiderWarpMode('invalid-mode')).toBe('six-vector-spider');
    expect(normalizeVideoColorSpiderWarpMode('__proto__')).toBe('six-vector-spider');

    expect(getVideoColorSpiderWarpModeLabel('six-vector-spider')).toBe('6-Vector Spider');
    expect(getVideoColorSpiderWarpModeLabel('teal-orange-cinema')).toBe('Teal-Orange Cinema');
    expect(getVideoColorSpiderWarpModeLabel('skin-safe-pastel-warp')).toBe(
      'Skin-Safe Pastel Warp',
    );
    expect(getVideoColorSpiderWarpModeLabel('gamut-compressed-vivid')).toBe(
      'Gamut-Compressed Vivid',
    );

    expect(VIDEO_COLOR_SPIDER_WARP_PRESETS).toHaveLength(4);
    expect(Object.isFrozen(VIDEO_COLOR_SPIDER_WARP_PRESETS)).toBe(true);
    expect(Object.isFrozen(VIDEO_COLOR_SPIDER_WARP_LIMITS)).toBe(true);
    expect(Object.isFrozen(DEFAULT_VIDEO_COLOR_SPIDER_WARP_CONFIG)).toBe(true);
    expect(VIDEO_COLOR_SPIDER_WARP_PRESET_MAP.size).toBe(4);

    for (const preset of VIDEO_COLOR_SPIDER_WARP_PRESETS) {
      expect(Object.isFrozen(preset)).toBe(true);
      expect(Object.isFrozen(preset.config)).toBe(true);
      expect(getVideoColorSpiderWarpPresetById(preset.id)).toBe(preset);
    }

    expect(getVideoColorSpiderWarpPresetById('hollywood-teal-orange-warp')?.config.mode).toBe(
      'teal-orange-cinema',
    );
    expect(getVideoColorSpiderWarpPresetById('editorial-skin-guard-spider')?.config.mode).toBe(
      'skin-safe-pastel-warp',
    );
    expect(getVideoColorSpiderWarpPresetById('six-axis-broadcast-vector')?.config.mode).toBe(
      'six-vector-spider',
    );
    expect(getVideoColorSpiderWarpPresetById('gamut-safe-vivid-cinema')?.config.mode).toBe(
      'gamut-compressed-vivid',
    );

    // Prototype-safe lookup rejects inherited Object.prototype keys
    expect(getVideoColorSpiderWarpPresetById('__proto__')).toBeNull();
    expect(getVideoColorSpiderWarpPresetById('constructor')).toBeNull();
    expect(getVideoColorSpiderWarpPresetById('prototype')).toBeNull();
    expect(getVideoColorSpiderWarpPresetById('toString')).toBeNull();
    expect(getVideoColorSpiderWarpPresetById('non-existent')).toBeNull();
  });

  it('clamps out-of-range and non-finite config values deterministically', () => {
    const clamped = normalizeVideoColorSpiderWarpConfig({
      enabled: true,
      mode: 'teal-orange-cinema',
      redShiftDeg: 999,
      greenShiftDeg: -999,
      blueShiftDeg: Number.NaN,
      cyanSatScale: 5.5,
      warmSatScale: -2,
      skinProtect: Number.POSITIVE_INFINITY,
      gamutCompression: -40,
      mix: 150,
    });

    expect(Object.isFrozen(clamped)).toBe(true);
    expect(clamped.redShiftDeg).toBe(30);
    expect(clamped.greenShiftDeg).toBe(-30);
    expect(clamped.blueShiftDeg).toBe(0);
    expect(clamped.cyanSatScale).toBe(1.8);
    expect(clamped.warmSatScale).toBe(0.2);
    expect(clamped.skinProtect).toBe(50);
    expect(clamped.gamutCompression).toBe(0);
    expect(clamped.mix).toBe(100);

    expect(normalizeVideoColorSpiderWarpConfig(null)).toBe(DEFAULT_VIDEO_COLOR_SPIDER_WARP_CONFIG);
  });

  it('returns an exact bit-identical non-mutating copy when bypassed', () => {
    const src = new Uint8ClampedArray([
      220, 60, 40, 255,
      40, 190, 210, 180,
      215, 165, 130, 95,
      128, 128, 128, 0,
    ]);
    const snapshot = new Uint8ClampedArray(src);

    const outDisabled = processVideoColorSpiderWarpRgba(
      src,
      2,
      2,
      createBypassVideoColorSpiderWarpConfig(),
    );
    expect(outDisabled).not.toBe(src);
    expect(Array.from(outDisabled)).toEqual(Array.from(snapshot));
    expect(Array.from(src)).toEqual(Array.from(snapshot));

    const outZeroMix = processVideoColorSpiderWarpRgba(src, 2, 2, {
      enabled: true,
      mode: 'teal-orange-cinema',
      redShiftDeg: 25,
      mix: 0,
    });
    expect(outZeroMix).not.toBe(src);
    expect(Array.from(outZeroMix)).toEqual(Array.from(snapshot));
  });

  it('applies smooth 6-vector circular hue warp across 0°/360°, protects Rec.709 skin tones, compresses gamut, and preserves alpha verbatim', () => {
    // Verify circular wrap-around symmetry across 0°/360°
    expect(computeSpiderCircularHueDistanceDeg(355, 5)).toBe(10);
    expect(computeSpiderRaisedCosineWeight(355, 0, 60)).toBeCloseTo(
      computeSpiderRaisedCosineWeight(5, 0, 60),
      6,
    );

    // 4 test pixels:
    // 0: Pure Red (~0°, alpha 241)
    // 1: Pure Blue (~240°, alpha 173)
    // 2: Rec.709 Skin Tone (~25°, alpha 205)
    // 3: Hyper-saturated Neon Cyan (180°, alpha 77)
    const rgba = new Uint8ClampedArray([
      235, 30, 35, 241,
      30, 60, 235, 173,
      218, 152, 118, 205,
      0, 255, 255, 77,
    ]);
    const originalCopy = new Uint8ClampedArray(rgba);

    // 1. Hue warp with NO skin protection vs HIGH skin protection
    const noSkinProtect = processVideoColorSpiderWarpRgba(rgba, 4, 1, {
      enabled: true,
      mode: 'six-vector-spider',
      redShiftDeg: 24,
      greenShiftDeg: 18,
      blueShiftDeg: -22,
      cyanSatScale: 1.2,
      warmSatScale: 1.25,
      skinProtect: 0,
      gamutCompression: 0,
      mix: 100,
    });

    const highSkinProtect = processVideoColorSpiderWarpRgba(rgba, 4, 1, {
      enabled: true,
      mode: 'six-vector-spider',
      redShiftDeg: 24,
      greenShiftDeg: 18,
      blueShiftDeg: -22,
      cyanSatScale: 1.2,
      warmSatScale: 1.25,
      skinProtect: 100,
      gamutCompression: 0,
      mix: 100,
    });

    // Input never mutated
    expect(Array.from(rgba)).toEqual(Array.from(originalCopy));

    // Alpha preserved verbatim on every pixel
    for (let i = 0; i < 4; i += 1) {
      expect(noSkinProtect[i * 4 + 3]).toBe(rgba[i * 4 + 3]);
      expect(highSkinProtect[i * 4 + 3]).toBe(rgba[i * 4 + 3]);
    }

    // Blue pixel (idx 1) shifted toward cyan (hue decreased from ~232°)
    const blueOrigHue = rgbToHueDeg(rgba[4], rgba[5], rgba[6]);
    const blueWarpedHue = rgbToHueDeg(noSkinProtect[4], noSkinProtect[5], noSkinProtect[6]);
    expect(blueWarpedHue).toBeLessThan(blueOrigHue - 8);

    // Skin pixel (idx 2) shifts significantly less under high skinProtect
    const skinOrigHue = rgbToHueDeg(rgba[8], rgba[9], rgba[10]);
    const skinShiftUnprotected = computeSpiderCircularHueDistanceDeg(
      rgbToHueDeg(noSkinProtect[8], noSkinProtect[9], noSkinProtect[10]),
      skinOrigHue,
    );
    const skinShiftProtected = computeSpiderCircularHueDistanceDeg(
      rgbToHueDeg(highSkinProtect[8], highSkinProtect[9], highSkinProtect[10]),
      skinOrigHue,
    );
    expect(skinShiftProtected).toBeLessThan(skinShiftUnprotected);

    // 2. Soft gamut compression reduces extreme neon cyan saturation (idx 3)
    const gamutCompressed = processVideoColorSpiderWarpRgba(rgba, 4, 1, {
      enabled: true,
      mode: 'gamut-compressed-vivid',
      redShiftDeg: 0,
      greenShiftDeg: 0,
      blueShiftDeg: 0,
      cyanSatScale: 1.4,
      warmSatScale: 1.0,
      skinProtect: 50,
      gamutCompression: 90,
      mix: 100,
    });
    const neonOrigSat = rgbToSat(rgba[12], rgba[13], rgba[14]);
    const neonCompSat = rgbToSat(gamutCompressed[12], gamutCompressed[13], gamutCompressed[14]);
    expect(neonCompSat).toBeLessThan(neonOrigSat);
    expect(gamutCompressed[15]).toBe(77);
  });

  it('produces deterministic telemetry, FFmpeg filtergraphs, and human-readable summaries', () => {
    const bypass = createBypassVideoColorSpiderWarpConfig();
    const bypassTelemetry = analyzeVideoColorSpiderWarpTelemetry(bypass);
    expect(bypassTelemetry.bypassed).toBe(true);
    expect(bypassTelemetry.activeVectorCount).toBe(0);
    expect(buildVideoColorSpiderWarpFiltergraph(bypass)).toBe('null');
    expect(summarizeVideoColorSpiderWarpConfig(bypass)).toBe('Bypass (no 3D color spider warp)');

    const preset = getVideoColorSpiderWarpPresetById('hollywood-teal-orange-warp')!;
    const analyticTelemetry = analyzeVideoColorSpiderWarpTelemetry(preset.config);
    expect(analyticTelemetry.bypassed).toBe(false);
    expect(analyticTelemetry.mode).toBe('teal-orange-cinema');
    expect(analyticTelemetry.meanHueWarpDeg).toBeGreaterThan(0);
    expect(analyticTelemetry.gamutCompressionPct).toBeGreaterThan(0);
    expect(analyticTelemetry.skinProtectionPct).toBeGreaterThan(0);
    expect(analyticTelemetry.activeVectorCount).toBeGreaterThanOrEqual(4);

    const sampleRgba = new Uint8ClampedArray([
      230, 50, 40, 255,
      40, 120, 230, 255,
    ]);
    const pixelTelemetry = analyzeVideoColorSpiderWarpTelemetry(preset.config, sampleRgba);
    expect(pixelTelemetry.bypassed).toBe(false);
    expect(pixelTelemetry.meanHueWarpDeg).toBeGreaterThan(0);

    const fg = buildVideoColorSpiderWarpFiltergraph(preset.config);
    expect(fg).toContain('hue=h=');
    expect(fg).toContain('eq=saturation=');
    expect(fg).toContain('colorbalance=rm=');
    expect(fg).not.toContain('NaN');
    expect(fg).not.toContain('Infinity');

    const summary = summarizeVideoColorSpiderWarpConfig(preset.config);
    expect(summary).toContain('Teal-Orange Cinema');
    expect(summary).toContain('Skin 72%');
    expect(summary).toContain('Gamut 45%');
    expect(summary).toContain('Mix 86%');
  });
});
