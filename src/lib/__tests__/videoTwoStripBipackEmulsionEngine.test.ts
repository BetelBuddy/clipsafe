import { describe, expect, it } from 'vitest';
import {
  VIDEO_TWO_STRIP_BIPACK_BOUNDS,
  VIDEO_TWO_STRIP_BIPACK_MODES,
  VIDEO_TWO_STRIP_BIPACK_PRESETS,
  analyzeVideoTwoStripBipackTelemetry,
  buildVideoTwoStripBipackCssFilter,
  buildVideoTwoStripBipackFiltergraph,
  createBypassVideoTwoStripBipackConfig,
  getVideoTwoStripBipackPresetById,
  isVideoTwoStripBipackBypassed,
  processVideoTwoStripBipackRgba,
  sanitizeVideoTwoStripBipackConfig,
  summarizeVideoTwoStripBipackConfig,
} from '@/lib/videoTwoStripBipackEmulsionEngine';

describe('Pro-NLE Phase 150 — Video Optical Cinema Two-Strip Bi-Pack Red-Cyan Emulsion & Silver-Halide Density Engine', () => {
  it('deeply freezes modes, bounds, and all 4 studio presets with prototype-safe lookup', () => {
    expect(Object.isFrozen(VIDEO_TWO_STRIP_BIPACK_MODES)).toBe(true);
    expect(Object.isFrozen(VIDEO_TWO_STRIP_BIPACK_BOUNDS)).toBe(true);
    expect(Object.isFrozen(VIDEO_TWO_STRIP_BIPACK_PRESETS)).toBe(true);
    expect(VIDEO_TWO_STRIP_BIPACK_MODES).toHaveLength(4);
    expect(VIDEO_TWO_STRIP_BIPACK_PRESETS).toHaveLength(4);

    for (const preset of VIDEO_TWO_STRIP_BIPACK_PRESETS) {
      expect(Object.isFrozen(preset)).toBe(true);
      expect(Object.isFrozen(preset.config)).toBe(true);
      expect(preset.description.length).toBeGreaterThan(40);
      expect(getVideoTwoStripBipackPresetById(preset.id)).toBe(preset);
    }

    expect(getVideoTwoStripBipackPresetById('__proto__')).toBeNull();
    expect(getVideoTwoStripBipackPresetById('constructor')).toBeNull();
    expect(getVideoTwoStripBipackPresetById('toString')).toBeNull();
    expect(getVideoTwoStripBipackPresetById('prototype')).toBeNull();
    expect(getVideoTwoStripBipackPresetById('nonexistent')).toBeNull();
  });

  it('clamps out-of-range, NaN, and Infinity inputs safely and freezes sanitized configs', () => {
    const sanitized = sanitizeVideoTwoStripBipackConfig({
      enabled: true,
      mode: 'invalid-mode' as never,
      dyeDensity: Number.POSITIVE_INFINITY,
      silverHalideDensity: Number.NaN,
      warmCoolBalance: -999,
      dyeBleedSoftness: 500,
      gateVignette: -42,
      emulsionGrain: Number.NEGATIVE_INFINITY,
      mix: 250,
      showRecordSplit: true,
    });

    expect(Object.isFrozen(sanitized)).toBe(true);
    expect(sanitized.mode).toBe('technicolor-2strip');
    expect(sanitized.dyeDensity).toBe(VIDEO_TWO_STRIP_BIPACK_BOUNDS.dyeDensity.default);
    expect(sanitized.silverHalideDensity).toBe(
      VIDEO_TWO_STRIP_BIPACK_BOUNDS.silverHalideDensity.default,
    );
    expect(sanitized.warmCoolBalance).toBe(-50);
    expect(sanitized.dyeBleedSoftness).toBe(100);
    expect(sanitized.gateVignette).toBe(0);
    expect(sanitized.emulsionGrain).toBe(VIDEO_TWO_STRIP_BIPACK_BOUNDS.emulsionGrain.default);
    expect(sanitized.mix).toBe(100);
    expect(sanitized.showRecordSplit).toBe(true);
  });

  it('preserves exact bit-identical RGBA and alpha on bypass and renders deterministically with record split', () => {
    const width = 6;
    const height = 4;
    const rgba = new Uint8ClampedArray(width * height * 4);
    for (let i = 0; i < width * height; i++) {
      rgba[i * 4] = (i * 23 + 30) % 256;
      rgba[i * 4 + 1] = (i * 37 + 60) % 256;
      rgba[i * 4 + 2] = (i * 53 + 90) % 256;
      rgba[i * 4 + 3] = 180 + (i % 75);
    }
    const snapshot = new Uint8ClampedArray(rgba);

    const bypassCfg = createBypassVideoTwoStripBipackConfig();
    expect(isVideoTwoStripBipackBypassed(bypassCfg)).toBe(true);
    const bypassed = processVideoTwoStripBipackRgba(rgba, width, height, bypassCfg);
    expect(bypassed).toEqual(snapshot);
    expect(rgba).toEqual(snapshot);

    const preset = getVideoTwoStripBipackPresetById('two_strip_vermilion_teal')!;
    const out1 = processVideoTwoStripBipackRgba(rgba, width, height, preset.config);
    const out2 = processVideoTwoStripBipackRgba(rgba, width, height, preset.config);
    expect(out1).toEqual(out2);
    expect(rgba).toEqual(snapshot);
    expect(out1).not.toEqual(snapshot);

    // Alpha preserved verbatim
    for (let i = 0; i < width * height; i++) {
      expect(out1[i * 4 + 3]).toBe(snapshot[i * 4 + 3]);
    }

    // Diagnostic showRecordSplit: left = red record (R > B), right = green-cyan record (G & B > R)
    const uniformGray = new Uint8ClampedArray(width * height * 4);
    for (let i = 0; i < width * height; i++) {
      uniformGray[i * 4] = 180;
      uniformGray[i * 4 + 1] = 180;
      uniformGray[i * 4 + 2] = 180;
      uniformGray[i * 4 + 3] = 255;
    }
    const splitOut = processVideoTwoStripBipackRgba(uniformGray, width, height, {
      ...preset.config,
      showRecordSplit: true,
    });
    const leftIdx = (1 * width + 1) * 4;
    const rightIdx = (1 * width + 4) * 4;
    expect(splitOut[leftIdx]).toBeGreaterThan(splitOut[leftIdx + 2]);
    expect(splitOut[rightIdx + 2]).toBeGreaterThan(splitOut[rightIdx]);
    expect(splitOut[leftIdx + 3]).toBe(255);
    expect(splitOut[rightIdx + 3]).toBe(255);
  });

  it('generates bounded FFmpeg filtergraphs, CSS preview filters, frozen telemetry, and summaries', () => {
    const bypassCfg = createBypassVideoTwoStripBipackConfig();
    expect(buildVideoTwoStripBipackFiltergraph(bypassCfg)).toBe('null');
    expect(buildVideoTwoStripBipackCssFilter(bypassCfg)).toBe('none');
    expect(summarizeVideoTwoStripBipackConfig(bypassCfg)).toContain('Bypass');

    const bypassTel = analyzeVideoTwoStripBipackTelemetry(bypassCfg);
    expect(Object.isFrozen(bypassTel)).toBe(true);
    expect(bypassTel.bypassed).toBe(true);
    expect(bypassTel.dyeSeparationIndex).toBe(0);
    expect(bypassTel.silverHalideDMax).toBe(1);
    expect(bypassTel.warmCoolShiftK).toBe(0);

    for (const preset of VIDEO_TWO_STRIP_BIPACK_PRESETS) {
      const fg = buildVideoTwoStripBipackFiltergraph(preset.config);
      expect(fg).not.toBe('null');
      expect(fg).toContain('colorchannelmixer=');
      expect(fg).toContain('eq=');
      expect(fg).toContain('colorbalance=');
      expect(fg).not.toContain('NaN');
      expect(fg).not.toContain('Infinity');

      const css = buildVideoTwoStripBipackCssFilter(preset.config);
      expect(css).toContain('contrast(');
      expect(css).toContain('saturate(');
      expect(css).not.toContain('NaN');

      const tel = analyzeVideoTwoStripBipackTelemetry(preset.config);
      expect(Object.isFrozen(tel)).toBe(true);
      expect(tel.bypassed).toBe(false);
      expect(tel.dyeSeparationIndex).toBeGreaterThan(0);
      expect(tel.silverHalideDMax).toBeGreaterThan(1);

      const summary = summarizeVideoTwoStripBipackConfig(preset.config);
      expect(summary).toContain('Two-Strip Bi-Pack');
      expect(summary).toContain('Dye');
      expect(summary).toContain('Silver');
    }
  });
});
