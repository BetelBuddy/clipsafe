/**
 * Pro-NLE Phase 118 — Video Anamorphic Streak Flare, Edge Chromatic Dispersion & Oval Bokeh Optical Engine Tests
 */
import { describe, expect, it } from 'vitest';
import {
  VIDEO_ANAMORPHIC_OPTICS_BOUNDS,
  VIDEO_ANAMORPHIC_OPTICS_MODES,
  VIDEO_ANAMORPHIC_OPTICS_PRESETS,
  VIDEO_ANAMORPHIC_OPTICS_PRESET_MAP,
  analyzeVideoAnamorphicOpticsTelemetry,
  buildVideoAnamorphicOpticsFiltergraph,
  createBypassVideoAnamorphicOpticsConfig,
  getVideoAnamorphicOpticsModeLabel,
  getVideoAnamorphicOpticsPresetById,
  isVideoAnamorphicOpticsBypassed,
  normalizeVideoAnamorphicOpticsMode,
  processVideoAnamorphicOpticsRgba,
  sanitizeVideoAnamorphicOpticsConfig,
  summarizeVideoAnamorphicOpticsConfig,
} from '@/lib/videoAnamorphicOpticsEngine';

/**
 * Builds a deterministic RGBA test frame with a bright specular center dot,
 * high-contrast peripheral bars (for oval bokeh & lateral chromatic edge dispersion),
 * and non-trivial alpha values.
 */
function createTestFrame(width: number, height: number): Uint8ClampedArray {
  const rgba = new Uint8ClampedArray(width * height * 4);
  const cx = Math.floor(width / 2);
  const cy = Math.floor(height / 2);

  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const idx = (y * width + x) * 4;
      // Dark background with sharp alternating edge stripes near left/right & top/bottom borders
      let r = 24;
      let g = 28;
      let b = 34;

      if (x < 6 || x >= width - 6) {
        const bar = y % 2 === 0 ? 220 : 20;
        r = bar;
        g = bar;
        b = bar;
      }

      // Bright white specular light source at center
      if (Math.abs(x - cx) <= 1 && Math.abs(y - cy) <= 1) {
        r = 255;
        g = 252;
        b = 248;
      }

      rgba[idx] = r;
      rgba[idx + 1] = g;
      rgba[idx + 2] = b;
      rgba[idx + 3] = ((x * 7 + y * 13) % 200) + 55;
    }
  }

  return rgba;
}

describe('Pro-NLE Phase 118 — videoAnamorphicOpticsEngine', () => {
  it('exposes 4 deeply frozen studio presets, ReadonlyMap backing, and prototype-safe lookup', () => {
    expect(VIDEO_ANAMORPHIC_OPTICS_MODES).toEqual([
      'blue-streak-flare',
      'amber-vintage-flare',
      'oval-bokeh-edge',
      'edge-chromatic-fringe',
    ]);
    expect(Object.isFrozen(VIDEO_ANAMORPHIC_OPTICS_MODES)).toBe(true);
    expect(Object.isFrozen(VIDEO_ANAMORPHIC_OPTICS_BOUNDS)).toBe(true);
    expect(Object.isFrozen(VIDEO_ANAMORPHIC_OPTICS_PRESETS)).toBe(true);
    expect(VIDEO_ANAMORPHIC_OPTICS_PRESETS).toHaveLength(4);
    expect(VIDEO_ANAMORPHIC_OPTICS_PRESET_MAP.size).toBe(4);

    for (const preset of VIDEO_ANAMORPHIC_OPTICS_PRESETS) {
      expect(Object.isFrozen(preset)).toBe(true);
      expect(Object.isFrozen(preset.config)).toBe(true);
      expect(preset.description.length).toBeGreaterThan(20);
      expect(getVideoAnamorphicOpticsPresetById(preset.id)).toBe(preset);
    }

    // Prototype-safe lookup rejects unknown and prototype-chain keys
    expect(getVideoAnamorphicOpticsPresetById('__proto__')).toBeNull();
    expect(getVideoAnamorphicOpticsPresetById('constructor')).toBeNull();
    expect(getVideoAnamorphicOpticsPresetById('toString')).toBeNull();
    expect(getVideoAnamorphicOpticsPresetById('hasOwnProperty')).toBeNull();
    expect(getVideoAnamorphicOpticsPresetById('nonexistent')).toBeNull();
    expect(getVideoAnamorphicOpticsPresetById('')).toBeNull();
    expect(getVideoAnamorphicOpticsPresetById(null)).toBeNull();
    expect(getVideoAnamorphicOpticsPresetById(undefined)).toBeNull();
  });

  it('strictly clamps finite bounds and normalizes unknown modes via switch', () => {
    expect(normalizeVideoAnamorphicOpticsMode('blue-streak-flare')).toBe('blue-streak-flare');
    expect(normalizeVideoAnamorphicOpticsMode('amber-vintage-flare')).toBe('amber-vintage-flare');
    expect(normalizeVideoAnamorphicOpticsMode('oval-bokeh-edge')).toBe('oval-bokeh-edge');
    expect(normalizeVideoAnamorphicOpticsMode('edge-chromatic-fringe')).toBe('edge-chromatic-fringe');
    expect(normalizeVideoAnamorphicOpticsMode('__proto__')).toBe('blue-streak-flare');
    expect(normalizeVideoAnamorphicOpticsMode('unknown')).toBe('blue-streak-flare');

    for (const mode of VIDEO_ANAMORPHIC_OPTICS_MODES) {
      expect(getVideoAnamorphicOpticsModeLabel(mode).length).toBeGreaterThan(3);
    }

    const clamped = sanitizeVideoAnamorphicOpticsConfig({
      enabled: true,
      mode: 'invalid' as unknown as 'blue-streak-flare',
      streakIntensity: 999,
      streakThreshold: 12,
      streakLength: -50,
      ovalBokehBlur: Number.NaN,
      edgeChromaticShift: 42,
      squeezeRatio: 9.5,
      mix: Number.POSITIVE_INFINITY,
    });

    expect(Object.isFrozen(clamped)).toBe(true);
    expect(clamped.enabled).toBe(true);
    expect(clamped.mode).toBe('blue-streak-flare');
    expect(clamped.streakIntensity).toBe(100);
    expect(clamped.streakThreshold).toBe(140);
    expect(clamped.streakLength).toBe(10);
    expect(clamped.ovalBokehBlur).toBe(0);
    expect(clamped.edgeChromaticShift).toBe(12);
    expect(clamped.squeezeRatio).toBe(2.0);
    expect(clamped.mix).toBe(0);

    const lowerClamped = sanitizeVideoAnamorphicOpticsConfig({
      enabled: true,
      streakIntensity: -10,
      streakThreshold: 400,
      streakLength: 200,
      ovalBokehBlur: 150,
      edgeChromaticShift: -4,
      squeezeRatio: 0.5,
      mix: -20,
    });
    expect(lowerClamped.streakIntensity).toBe(0);
    expect(lowerClamped.streakThreshold).toBe(250);
    expect(lowerClamped.streakLength).toBe(100);
    expect(lowerClamped.ovalBokehBlur).toBe(100);
    expect(lowerClamped.edgeChromaticShift).toBe(0);
    expect(lowerClamped.squeezeRatio).toBe(1.33);
    expect(lowerClamped.mix).toBe(0);
  });

  it('guarantees exact bit-identical non-mutating bypass when !enabled or mix <= 0 and preserves alpha verbatim', () => {
    const width = 32;
    const height = 24;
    const source = createTestFrame(width, height);
    const snapshot = new Uint8ClampedArray(source);

    const bypass = createBypassVideoAnamorphicOpticsConfig();
    expect(isVideoAnamorphicOpticsBypassed(bypass)).toBe(true);
    expect(buildVideoAnamorphicOpticsFiltergraph(bypass)).toBe('null');
    expect(summarizeVideoAnamorphicOpticsConfig(bypass)).toBe('Bypass (spherical lens)');

    const outDisabled = processVideoAnamorphicOpticsRgba(source, width, height, bypass);
    expect(outDisabled).not.toBe(source);
    expect(outDisabled).toEqual(snapshot);
    expect(source).toEqual(snapshot);

    const outZeroMix = processVideoAnamorphicOpticsRgba(source, width, height, {
      enabled: true,
      mode: 'blue-streak-flare',
      streakIntensity: 80,
      mix: 0,
    });
    expect(outZeroMix).toEqual(snapshot);

    // Active processing preserves alpha verbatim and never mutates input
    const panavision = getVideoAnamorphicOpticsPresetById('panavision-blue-streak')!;
    const processed = processVideoAnamorphicOpticsRgba(source, width, height, panavision.config);
    expect(source).toEqual(snapshot);
    for (let i = 3; i < source.length; i += 4) {
      expect(processed[i]).toBe(source[i]);
    }
  });

  it('produces blue vs amber horizontal specular streaks from bright sources deterministically', () => {
    const width = 40;
    const height = 24;
    const source = createTestFrame(width, height);
    const cy = Math.floor(height / 2);

    const bluePreset = getVideoAnamorphicOpticsPresetById('panavision-blue-streak')!;
    const amberPreset = getVideoAnamorphicOpticsPresetById('cooke-amber-anamorphic')!;

    const blueOut1 = processVideoAnamorphicOpticsRgba(source, width, height, bluePreset.config);
    const blueOut2 = processVideoAnamorphicOpticsRgba(source, width, height, bluePreset.config);
    expect(blueOut1).toEqual(blueOut2);

    const amberOut = processVideoAnamorphicOpticsRgba(source, width, height, amberPreset.config);

    // Sample a dark pixel horizontally aligned with the center specular dot (x = 12, y = cy)
    const sampleIdx = (cy * width + 12) * 4;
    // Blue streak boosts B > R on the horizontal flare axis
    expect(blueOut1[sampleIdx + 2]).toBeGreaterThan(source[sampleIdx + 2]);
    expect(blueOut1[sampleIdx + 2]).toBeGreaterThan(blueOut1[sampleIdx]);

    // Amber streak boosts R > B on the horizontal flare axis
    expect(amberOut[sampleIdx]).toBeGreaterThan(source[sampleIdx]);
    expect(amberOut[sampleIdx]).toBeGreaterThan(amberOut[sampleIdx + 2]);
  });

  it('applies elliptical oval bokeh softening and lateral R/B chromatic dispersion at frame edges', () => {
    const width = 40;
    const height = 24;
    const source = createTestFrame(width, height);

    const bokehPreset = getVideoAnamorphicOpticsPresetById('vintage-2x-oval-bokeh')!;
    const prismPreset = getVideoAnamorphicOpticsPresetById('cinema-edge-prism')!;

    const bokehOut = processVideoAnamorphicOpticsRgba(source, width, height, bokehPreset.config);
    const prismOut = processVideoAnamorphicOpticsRgba(source, width, height, prismPreset.config);

    const bokehTelemetry = analyzeVideoAnamorphicOpticsTelemetry(
      source,
      bokehOut,
      width,
      height,
      bokehPreset.config,
    );
    const prismTelemetry = analyzeVideoAnamorphicOpticsTelemetry(
      source,
      prismOut,
      width,
      height,
      prismPreset.config,
    );

    expect(Object.isFrozen(bokehTelemetry)).toBe(true);
    expect(bokehTelemetry.isBypassed).toBe(false);
    expect(bokehTelemetry.pixelCount).toBe(width * height);
    expect(bokehTelemetry.specularHighlightCoveragePct).toBeGreaterThan(0);
    expect(bokehTelemetry.ovalSoftnessDelta).toBeGreaterThan(0);
    expect(bokehTelemetry.squeezeRatio).toBe(2.0);

    expect(prismTelemetry.isBypassed).toBe(false);
    expect(prismTelemetry.edgeChromaticDelta).toBeGreaterThan(0);
    expect(prismTelemetry.effectiveMixPct).toBe(90);
  });

  it('builds deterministic safe FFmpeg filtergraphs and concise summaries for all 4 presets', () => {
    for (const preset of VIDEO_ANAMORPHIC_OPTICS_PRESETS) {
      const fg = buildVideoAnamorphicOpticsFiltergraph(preset.config);
      expect(fg).not.toBe('null');
      expect(fg).toContain('split=2[ao_base][ao_hi]');
      expect(fg).toContain('gblur=');
      expect(fg).toContain('blend=all_mode=screen');
      expect(fg).toContain('rgbashift=');

      const summary = summarizeVideoAnamorphicOpticsConfig(preset.config);
      expect(summary).toContain(getVideoAnamorphicOpticsModeLabel(preset.config.mode));
      expect(summary).toContain(`Mix ${Math.round(preset.config.mix)}%`);
    }

    // Empty / invalid dimensions handled gracefully
    const emptyTelemetry = analyzeVideoAnamorphicOpticsTelemetry(
      new Uint8ClampedArray(0),
      new Uint8ClampedArray(0),
      0,
      0,
    );
    expect(emptyTelemetry.pixelCount).toBe(0);
    expect(emptyTelemetry.isBypassed).toBe(true);
  });
});
