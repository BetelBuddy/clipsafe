import { describe, expect, it } from 'vitest';
import {
  DEFAULT_VIDEO_HUE_LUMA_CURVES_CONFIG,
  VIDEO_HUE_LUMA_CURVES_LIMITS,
  VIDEO_HUE_LUMA_CURVES_PRESETS,
  VIDEO_HUE_LUMA_CURVES_PRESET_MAP,
  analyzeVideoHueLumaCurvesTelemetry,
  buildVideoHueLumaCurvesFiltergraph,
  computeCircularHueDistanceDeg,
  computeCircularHueWeight,
  createBypassVideoHueLumaCurvesConfig,
  getVideoHueLumaCurvesModeLabel,
  getVideoHueLumaCurvesPresetById,
  normalizeVideoHueLumaCurvesConfig,
  normalizeVideoHueLumaCurvesMode,
  processVideoHueLumaCurvesRgba,
  summarizeVideoHueLumaCurvesConfig,
} from '@/lib/videoHueLumaCurvesEngine';

function rec709LumaByte(r: number, g: number, b: number): number {
  return (0.2126 * r + 0.7152 * g + 0.0722 * b) / 255;
}

function rgbSatByte(r: number, g: number, b: number): number {
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  return max === 0 ? 0 : (max - min) / max;
}

describe('videoHueLumaCurvesEngine (Pro-NLE Phase 98)', () => {
  it('exposes 4 deeply frozen studio presets with prototype-safe ReadonlyMap lookup', () => {
    expect(Object.isFrozen(VIDEO_HUE_LUMA_CURVES_LIMITS)).toBe(true);
    expect(Object.isFrozen(DEFAULT_VIDEO_HUE_LUMA_CURVES_CONFIG)).toBe(true);
    expect(Object.isFrozen(VIDEO_HUE_LUMA_CURVES_PRESETS)).toBe(true);
    expect(VIDEO_HUE_LUMA_CURVES_PRESETS).toHaveLength(4);
    expect(VIDEO_HUE_LUMA_CURVES_PRESET_MAP.size).toBe(4);

    for (const preset of VIDEO_HUE_LUMA_CURVES_PRESETS) {
      expect(Object.isFrozen(preset)).toBe(true);
      expect(Object.isFrozen(preset.config)).toBe(true);
      expect(preset.label.length).toBeGreaterThan(0);
      expect(preset.description.length).toBeGreaterThan(10);
      expect(getVideoHueLumaCurvesPresetById(preset.id)).toBe(preset);
    }

    expect(getVideoHueLumaCurvesPresetById('__proto__')).toBeNull();
    expect(getVideoHueLumaCurvesPresetById('constructor')).toBeNull();
    expect(getVideoHueLumaCurvesPresetById('toString')).toBeNull();
    expect(getVideoHueLumaCurvesPresetById('nonexistent-preset')).toBeNull();
  });

  it('normalizes modes via switch and clamps NaN/Infinity/out-of-range values safely', () => {
    expect(normalizeVideoHueLumaCurvesMode('hue-vs-sat')).toBe('hue-vs-sat');
    expect(normalizeVideoHueLumaCurvesMode('hue-vs-luma')).toBe('hue-vs-luma');
    expect(normalizeVideoHueLumaCurvesMode('luma-vs-sat')).toBe('luma-vs-sat');
    expect(normalizeVideoHueLumaCurvesMode('full-secondary-curves')).toBe('full-secondary-curves');
    expect(normalizeVideoHueLumaCurvesMode('__proto__')).toBe('full-secondary-curves');

    expect(getVideoHueLumaCurvesModeLabel('hue-vs-sat')).toBe('Hue vs Sat');
    expect(getVideoHueLumaCurvesModeLabel('hue-vs-luma')).toBe('Hue vs Luma');
    expect(getVideoHueLumaCurvesModeLabel('luma-vs-sat')).toBe('Luma vs Sat');
    expect(getVideoHueLumaCurvesModeLabel('full-secondary-curves')).toBe('Full Secondary Curves');

    const clamped = normalizeVideoHueLumaCurvesConfig({
      enabled: true,
      mode: 'hue-vs-sat',
      targetHueDeg: 999,
      hueBandwidthDeg: 2,
      satBoostPct: -999,
      lumaShiftPct: 500,
      shadowDesatPct: Number.NaN,
      highlightDesatPct: Number.POSITIVE_INFINITY,
      mix: 150,
    });

    expect(Object.isFrozen(clamped)).toBe(true);
    expect(clamped.targetHueDeg).toBe(360);
    expect(clamped.hueBandwidthDeg).toBe(10);
    expect(clamped.satBoostPct).toBe(-100);
    expect(clamped.lumaShiftPct).toBe(50);
    expect(clamped.shadowDesatPct).toBe(DEFAULT_VIDEO_HUE_LUMA_CURVES_CONFIG.shadowDesatPct);
    expect(clamped.highlightDesatPct).toBe(DEFAULT_VIDEO_HUE_LUMA_CURVES_CONFIG.highlightDesatPct);
    expect(clamped.mix).toBe(100);
  });

  it('guarantees exact bit-identical non-mutating bypass and verbatim alpha preservation', () => {
    const src = new Uint8ClampedArray([
      40, 120, 230, 17,
      220, 80, 50, 99,
      30, 190, 60, 204,
      128, 128, 128, 255,
    ]);
    const snapshot = new Uint8ClampedArray(src);

    const bypassOut = processVideoHueLumaCurvesRgba(
      src,
      2,
      2,
      createBypassVideoHueLumaCurvesConfig(),
    );
    expect(bypassOut).not.toBe(src);
    expect(Array.from(bypassOut)).toEqual(Array.from(snapshot));
    expect(Array.from(src)).toEqual(Array.from(snapshot));

    const zeroMixOut = processVideoHueLumaCurvesRgba(src, 2, 2, {
      enabled: true,
      mode: 'full-secondary-curves',
      satBoostPct: 80,
      lumaShiftPct: -30,
      shadowDesatPct: 90,
      highlightDesatPct: 90,
      mix: 0,
    });
    expect(Array.from(zeroMixOut)).toEqual(Array.from(snapshot));

    const activeOut = processVideoHueLumaCurvesRgba(src, 2, 2, {
      enabled: true,
      mode: 'full-secondary-curves',
      targetHueDeg: 215,
      hueBandwidthDeg: 50,
      satBoostPct: 50,
      lumaShiftPct: -20,
      shadowDesatPct: 40,
      highlightDesatPct: 40,
      mix: 100,
    });

    // Source buffer untouched
    expect(Array.from(src)).toEqual(Array.from(snapshot));
    // Alpha channel preserved verbatim on every pixel
    for (let i = 3; i < src.length; i += 4) {
      expect(activeOut[i]).toBe(src[i]);
    }
  });

  it('computes smooth circular hue weighting across 0°/360° wraparound and isolates target hue in hue-vs-sat and hue-vs-luma', () => {
    expect(computeCircularHueDistanceDeg(355, 5)).toBe(10);
    expect(computeCircularHueDistanceDeg(10, 350)).toBe(20);
    expect(computeCircularHueWeight(355, 5, 30)).toBeGreaterThan(0.7);
    expect(computeCircularHueWeight(120, 5, 30)).toBe(0);

    // Pixel 0: Red (~0°), Pixel 1: Pure Green (120°), Pixel 2: Sky Blue (~210°), Pixel 3: Mid Gray
    const frame = new Uint8ClampedArray([
      210, 70, 70, 255,
      70, 190, 70, 255,
      70, 140, 210, 255,
      128, 128, 128, 255,
    ]);

    // Boost Red saturation around 358° (tests circular wraparound)
    const satOut = processVideoHueLumaCurvesRgba(frame, 2, 2, {
      enabled: true,
      mode: 'hue-vs-sat',
      targetHueDeg: 358,
      hueBandwidthDeg: 40,
      satBoostPct: 60,
      mix: 100,
    });
    expect(rgbSatByte(satOut[0], satOut[1], satOut[2])).toBeGreaterThan(
      rgbSatByte(frame[0], frame[1], frame[2]),
    );
    // Green, Blue, and neutral Gray untouched
    expect(Array.from(satOut.slice(4, 16))).toEqual(Array.from(frame.slice(4, 16)));

    // Darken Sky Blue in hue-vs-luma mode
    const lumaOut = processVideoHueLumaCurvesRgba(frame, 2, 2, {
      enabled: true,
      mode: 'hue-vs-luma',
      targetHueDeg: 210,
      hueBandwidthDeg: 45,
      lumaShiftPct: -40,
      mix: 100,
    });
    expect(rec709LumaByte(lumaOut[8], lumaOut[9], lumaOut[10])).toBeLessThan(
      rec709LumaByte(frame[8], frame[9], frame[10]),
    );
    // Red, Green, and neutral Gray untouched
    expect(Array.from(lumaOut.slice(0, 8))).toEqual(Array.from(frame.slice(0, 8)));
    expect(Array.from(lumaOut.slice(12, 16))).toEqual(Array.from(frame.slice(12, 16)));
  });

  it('attenuates deep-shadow and bright-highlight saturation in luma-vs-sat while preserving midtone chroma', () => {
    // Pixel 0: Deep saturated shadow blue (low luma < 0.35)
    // Pixel 1: Midtone saturated red-orange (~0.45 luma, between 0.35 and 0.65)
    // Pixel 2: Bright saturated pastel yellow highlight (high luma > 0.65)
    const frame = new Uint8ClampedArray([
      15, 25, 90, 255,
      200, 90, 50, 255,
      250, 240, 120, 255,
      128, 128, 128, 255,
    ]);

    const out = processVideoHueLumaCurvesRgba(frame, 2, 2, {
      enabled: true,
      mode: 'luma-vs-sat',
      shadowDesatPct: 90,
      highlightDesatPct: 90,
      mix: 100,
    });

    // Shadow pixel desaturated
    expect(rgbSatByte(out[0], out[1], out[2])).toBeLessThan(
      rgbSatByte(frame[0], frame[1], frame[2]),
    );
    // Midtone pixel untouched
    expect(Array.from(out.slice(4, 8))).toEqual(Array.from(frame.slice(4, 8)));
    // Highlight pixel desaturated
    expect(rgbSatByte(out[8], out[9], out[10])).toBeLessThan(
      rgbSatByte(frame[8], frame[9], frame[10]),
    );
  });

  it('produces deterministic telemetry, FFmpeg filtergraphs, and human-readable summaries', () => {
    const frame = new Uint8ClampedArray([
      40, 130, 230, 255,
      20, 35, 95, 255,
      250, 240, 130, 255,
      120, 120, 120, 255,
    ]);

    const bypassConfig = createBypassVideoHueLumaCurvesConfig();
    const bypassTelemetry = analyzeVideoHueLumaCurvesTelemetry(frame, 2, 2, bypassConfig);
    expect(bypassTelemetry.bypassed).toBe(true);
    expect(bypassTelemetry.affectedHuePixelPct).toBe(0);
    expect(buildVideoHueLumaCurvesFiltergraph(bypassConfig)).toBe('null');
    expect(summarizeVideoHueLumaCurvesConfig(bypassConfig)).toBe(
      'Bypass (no secondary color curves)',
    );

    const skyPreset = getVideoHueLumaCurvesPresetById('rich-sky-deep-blues');
    expect(skyPreset).not.toBeNull();
    const telemetry = analyzeVideoHueLumaCurvesTelemetry(frame, 2, 2, skyPreset?.config);
    expect(Object.isFrozen(telemetry)).toBe(true);
    expect(telemetry.bypassed).toBe(false);
    expect(telemetry.mode).toBe('full-secondary-curves');
    expect(telemetry.affectedHuePixelPct).toBeGreaterThan(0);
    expect(telemetry.shadowDesatPixelPct).toBeGreaterThan(0);
    expect(telemetry.highlightDesatPixelPct).toBeGreaterThan(0);

    const fgFull = buildVideoHueLumaCurvesFiltergraph(skyPreset?.config);
    expect(fgFull).toContain('hue=s=');
    expect(fgFull).toContain('eq=brightness=');
    expect(fgFull).toContain('curves=all=');

    expect(
      buildVideoHueLumaCurvesFiltergraph({
        enabled: true,
        mode: 'hue-vs-sat',
        satBoostPct: 40,
        mix: 100,
      }),
    ).toBe('hue=s=1.400');

    expect(
      buildVideoHueLumaCurvesFiltergraph({
        enabled: true,
        mode: 'hue-vs-luma',
        lumaShiftPct: -20,
        mix: 100,
      }),
    ).toBe('eq=brightness=-0.070');

    expect(
      buildVideoHueLumaCurvesFiltergraph({
        enabled: true,
        mode: 'luma-vs-sat',
        shadowDesatPct: 60,
        highlightDesatPct: 40,
        mix: 100,
      }),
    ).toContain('eq=saturation=');

    const summary = summarizeVideoHueLumaCurvesConfig(skyPreset?.config);
    expect(summary).toContain('Full Secondary Curves');
    expect(summary).toContain('215°');
    expect(summary).toContain('Mix 85%');
  });
});
