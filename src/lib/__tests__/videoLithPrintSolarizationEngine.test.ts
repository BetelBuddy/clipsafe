import { describe, expect, it } from 'vitest';
import {
  VIDEO_LITH_PRINT_SOLARIZATION_BOUNDS,
  VIDEO_LITH_PRINT_SOLARIZATION_MODES,
  VIDEO_LITH_PRINT_SOLARIZATION_PRESETS,
  analyzeVideoLithPrintSolarizationTelemetry,
  buildVideoLithPrintSolarizationCssFilter,
  buildVideoLithPrintSolarizationFiltergraph,
  createBypassVideoLithPrintSolarizationConfig,
  getVideoLithPrintSolarizationPresetById,
  isVideoLithPrintSolarizationBypassed,
  processVideoLithPrintSolarizationRgba,
  sanitizeVideoLithPrintSolarizationConfig,
  summarizeVideoLithPrintSolarizationConfig,
} from '@/lib/videoLithPrintSolarizationEngine';

describe('Pro-NLE Phase 148 — Video Lith-Print, Sabattier Solarization & Split-Grade Darkroom Engine', () => {
  it('deeply freezes modes, bounds, and all 5 studio presets with prototype-safe lookup', () => {
    expect(Object.isFrozen(VIDEO_LITH_PRINT_SOLARIZATION_MODES)).toBe(true);
    expect(Object.isFrozen(VIDEO_LITH_PRINT_SOLARIZATION_BOUNDS)).toBe(true);
    expect(Object.isFrozen(VIDEO_LITH_PRINT_SOLARIZATION_PRESETS)).toBe(true);
    expect(VIDEO_LITH_PRINT_SOLARIZATION_PRESETS).toHaveLength(5);

    for (const preset of VIDEO_LITH_PRINT_SOLARIZATION_PRESETS) {
      expect(Object.isFrozen(preset)).toBe(true);
      expect(Object.isFrozen(preset.config)).toBe(true);
      expect(preset.description.length).toBeGreaterThan(40);
      expect(getVideoLithPrintSolarizationPresetById(preset.id)).toBe(preset);
    }

    expect(getVideoLithPrintSolarizationPresetById('__proto__')).toBeNull();
    expect(getVideoLithPrintSolarizationPresetById('constructor')).toBeNull();
    expect(getVideoLithPrintSolarizationPresetById('toString')).toBeNull();
    expect(getVideoLithPrintSolarizationPresetById('prototype')).toBeNull();
    expect(getVideoLithPrintSolarizationPresetById('nonexistent')).toBeNull();
  });

  it('clamps out-of-range, NaN, and Infinity inputs safely and freezes sanitized configs', () => {
    const sanitized = sanitizeVideoLithPrintSolarizationConfig({
      enabled: true,
      mode: 'invalid-mode' as never,
      infectiousBloom: Number.POSITIVE_INFINITY,
      sabattierThreshold: Number.NaN,
      sabattierAmount: -999,
      snatchPoint: 500,
      splitGradeBalance: -999,
      warmthTint: 999,
      grainAmount: Number.NEGATIVE_INFINITY,
      mix: 180,
      showToneMap: false,
    });

    expect(Object.isFrozen(sanitized)).toBe(true);
    expect(sanitized.mode).toBe('infectious-lith');
    expect(sanitized.infectiousBloom).toBe(VIDEO_LITH_PRINT_SOLARIZATION_BOUNDS.infectiousBloom.default);
    expect(sanitized.sabattierThreshold).toBe(VIDEO_LITH_PRINT_SOLARIZATION_BOUNDS.sabattierThreshold.default);
    expect(sanitized.sabattierAmount).toBe(0);
    expect(sanitized.snatchPoint).toBe(85);
    expect(sanitized.splitGradeBalance).toBe(-50);
    expect(sanitized.warmthTint).toBe(50);
    expect(sanitized.grainAmount).toBe(0);
    expect(sanitized.mix).toBe(100);
  });

  it('preserves exact bit-identical RGBA and alpha on bypass and processes deterministically when active', () => {
    const width = 4;
    const height = 4;
    const rgba = new Uint8ClampedArray(width * height * 4);
    for (let i = 0; i < width * height; i++) {
      rgba[i * 4] = (i * 17) % 256;
      rgba[i * 4 + 1] = (i * 31 + 40) % 256;
      rgba[i * 4 + 2] = (i * 47 + 80) % 256;
      rgba[i * 4 + 3] = 200 + (i % 55);
    }
    const snapshot = new Uint8ClampedArray(rgba);

    const bypassCfg = createBypassVideoLithPrintSolarizationConfig();
    expect(isVideoLithPrintSolarizationBypassed(bypassCfg)).toBe(true);
    const bypassed = processVideoLithPrintSolarizationRgba(rgba, width, height, bypassCfg);
    expect(bypassed).toEqual(snapshot);
    expect(rgba).toEqual(snapshot);

    const preset = getVideoLithPrintSolarizationPresetById('sabattier_silver_reversal')!;
    const out1 = processVideoLithPrintSolarizationRgba(rgba, width, height, preset.config);
    const out2 = processVideoLithPrintSolarizationRgba(rgba, width, height, preset.config);
    expect(out1).toEqual(out2);
    expect(rgba).toEqual(snapshot);
    expect(out1).not.toEqual(snapshot);

    // Alpha preserved verbatim
    for (let i = 0; i < width * height; i++) {
      expect(out1[i * 4 + 3]).toBe(snapshot[i * 4 + 3]);
    }
  });

  it('generates bounded FFmpeg filtergraphs, CSS preview filters, telemetry, and summaries', () => {
    const bypassCfg = createBypassVideoLithPrintSolarizationConfig();
    expect(buildVideoLithPrintSolarizationFiltergraph(bypassCfg)).toBe('null');
    expect(buildVideoLithPrintSolarizationCssFilter(bypassCfg)).toBe('none');

    const bypassTel = analyzeVideoLithPrintSolarizationTelemetry(bypassCfg);
    expect(Object.isFrozen(bypassTel)).toBe(true);
    expect(bypassTel.bypassed).toBe(true);
    expect(bypassTel.shadowToeBloomIndex).toBe(0);
    expect(bypassTel.splitGradeContrastRatio).toBe(1);
    expect(bypassTel.warmthTintShiftK).toBe(0);

    for (const preset of VIDEO_LITH_PRINT_SOLARIZATION_PRESETS) {
      const fg = buildVideoLithPrintSolarizationFiltergraph(preset.config);
      expect(fg).not.toBe('null');
      expect(fg).toContain('eq=');
      expect(fg).toContain('curves=');
      expect(fg).toContain('colorbalance=');
      expect(fg).not.toContain('NaN');
      expect(fg).not.toContain('Infinity');

      const css = buildVideoLithPrintSolarizationCssFilter(preset.config);
      expect(css).toContain('grayscale(');
      expect(css).toContain('contrast(');
      expect(css).not.toContain('NaN');

      const tel = analyzeVideoLithPrintSolarizationTelemetry(preset.config);
      expect(Object.isFrozen(tel)).toBe(true);
      expect(tel.bypassed).toBe(false);
      expect(tel.shadowToeBloomIndex).toBeGreaterThan(0);
      expect(tel.sabattierReversalThresholdPct).toBeGreaterThanOrEqual(20);
      expect(tel.highlightSnatchPointPct).toBeGreaterThanOrEqual(15);
      expect(tel.splitGradeContrastRatio).toBeGreaterThanOrEqual(1);
      expect(tel.splitGradeContrastRatio).toBeLessThanOrEqual(6);

      const summary = summarizeVideoLithPrintSolarizationConfig(preset.config);
      expect(summary).toContain('Bloom');
      expect(summary).toContain('Snatch');
    }

    const sabPreset = getVideoLithPrintSolarizationPresetById('sabattier_silver_reversal')!;
    expect(buildVideoLithPrintSolarizationFiltergraph(sabPreset.config)).toContain('lutrgb=');
    expect(buildVideoLithPrintSolarizationFiltergraph(sabPreset.config)).toContain('noise=');
  });
});
