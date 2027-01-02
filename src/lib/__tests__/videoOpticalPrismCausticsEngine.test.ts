/**
 * Pro-NLE Phase 128 — Video Optical Prism Kaleidoscope, Diopter Split-Mirror
 * & Chromatic Caustics Engine Unit Tests
 */
import { describe, expect, it } from 'vitest';
import {
  VIDEO_OPTICAL_PRISM_CAUSTICS_BOUNDS,
  VIDEO_OPTICAL_PRISM_CAUSTICS_MODES,
  VIDEO_OPTICAL_PRISM_CAUSTICS_PRESETS,
  VIDEO_OPTICAL_PRISM_CAUSTICS_PRESET_MAP,
  analyzeVideoOpticalPrismCausticsTelemetry,
  buildVideoOpticalPrismCausticsFiltergraph,
  createBypassVideoOpticalPrismCausticsConfig,
  getVideoOpticalPrismCausticsModeLabel,
  getVideoOpticalPrismCausticsPresetById,
  isVideoOpticalPrismCausticsBypassed,
  normalizeVideoOpticalPrismCausticsMode,
  processVideoOpticalPrismCausticsRgba,
  sanitizeVideoOpticalPrismCausticsConfig,
  summarizeVideoOpticalPrismCausticsConfig,
} from '@/lib/videoOpticalPrismCausticsEngine';

function createSyntheticTestFrame(width: number, height: number): Uint8ClampedArray {
  const rgba = new Uint8ClampedArray(width * height * 4);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const idx = (y * width + x) * 4;
      const isLeft = x < width / 2;
      const isTop = y < height / 2;
      rgba[idx] = isLeft ? 230 : 35;
      rgba[idx + 1] = isTop ? 190 : 75;
      rgba[idx + 2] = !isLeft && !isTop ? 245 : 60;
      rgba[idx + 3] = ((x + y) % 2 === 0 ? 255 : 200);
    }
  }
  return rgba;
}

describe('Pro-NLE Phase 128 — Video Optical Prism Kaleidoscope & Caustics Engine', () => {
  it('exposes 4 deeply frozen studio presets with prototype-safe ReadonlyMap lookup', () => {
    expect(VIDEO_OPTICAL_PRISM_CAUSTICS_PRESETS).toHaveLength(4);
    expect(VIDEO_OPTICAL_PRISM_CAUSTICS_PRESET_MAP.size).toBe(4);
    expect(Object.isFrozen(VIDEO_OPTICAL_PRISM_CAUSTICS_BOUNDS)).toBe(true);
    expect(Object.isFrozen(VIDEO_OPTICAL_PRISM_CAUSTICS_MODES)).toBe(true);
    expect(Object.isFrozen(VIDEO_OPTICAL_PRISM_CAUSTICS_PRESETS)).toBe(true);

    for (const preset of VIDEO_OPTICAL_PRISM_CAUSTICS_PRESETS) {
      expect(Object.isFrozen(preset)).toBe(true);
      expect(Object.isFrozen(preset.config)).toBe(true);
      expect(getVideoOpticalPrismCausticsPresetById(preset.id)).toBe(preset);
    }

    expect(getVideoOpticalPrismCausticsPresetById('__proto__')).toBeNull();
    expect(getVideoOpticalPrismCausticsPresetById('constructor')).toBeNull();
    expect(getVideoOpticalPrismCausticsPresetById('prototype')).toBeNull();
    expect(getVideoOpticalPrismCausticsPresetById('toString')).toBeNull();
    expect(getVideoOpticalPrismCausticsPresetById('non-existent-preset')).toBeNull();
    expect(getVideoOpticalPrismCausticsPresetById('')).toBeNull();
  });

  it('sanitizes out-of-range and non-finite inputs cleanly and validates modes via switch', () => {
    const sanitized = sanitizeVideoOpticalPrismCausticsConfig({
      enabled: true,
      mode: 'unknown-mode' as never,
      facetCount: 999,
      rotationDeg: -500,
      refractionIndex: Number.NaN,
      chromaticDispersion: Number.POSITIVE_INFINITY,
      causticGlow: -40,
      centerRadius: 150,
      edgeFeather: 1,
      mix: 250,
    });

    expect(Object.isFrozen(sanitized)).toBe(true);
    expect(sanitized.enabled).toBe(true);
    expect(sanitized.mode).toBe('radial-kaleidoscope');
    expect(sanitized.facetCount).toBe(12);
    expect(sanitized.rotationDeg).toBe(-180);
    expect(sanitized.refractionIndex).toBe(0);
    expect(sanitized.chromaticDispersion).toBe(0);
    expect(sanitized.causticGlow).toBe(0);
    expect(sanitized.centerRadius).toBe(85);
    expect(sanitized.edgeFeather).toBe(5);
    expect(sanitized.mix).toBe(100);

    expect(normalizeVideoOpticalPrismCausticsMode('split-mirror-diopter')).toBe(
      'split-mirror-diopter',
    );
    expect(getVideoOpticalPrismCausticsModeLabel('chromatic-caustics-refract')).toBe(
      'Chromatic Caustics Refract',
    );
  });

  it('performs exact bit-identical non-mutating bypass when disabled, mix=0, or invalid dimensions', () => {
    const width = 24;
    const height = 24;
    const source = createSyntheticTestFrame(width, height);
    const snapshot = new Uint8ClampedArray(source);

    const bypassConfig = createBypassVideoOpticalPrismCausticsConfig();
    expect(isVideoOpticalPrismCausticsBypassed(bypassConfig)).toBe(true);

    const outBypass = processVideoOpticalPrismCausticsRgba(source, width, height, bypassConfig);
    expect(outBypass).not.toBe(source);
    expect(Array.from(outBypass)).toEqual(Array.from(snapshot));
    expect(Array.from(source)).toEqual(Array.from(snapshot));

    const outZeroMix = processVideoOpticalPrismCausticsRgba(source, width, height, {
      enabled: true,
      mode: 'radial-kaleidoscope',
      refractionIndex: 80,
      chromaticDispersion: 80,
      mix: 0,
    });
    expect(Array.from(outZeroMix)).toEqual(Array.from(snapshot));

    const outInvalid = processVideoOpticalPrismCausticsRgba(source, 0, height, {
      enabled: true,
      mix: 100,
    });
    expect(Array.from(outInvalid)).toEqual(Array.from(snapshot));
  });

  it('processes all 4 prism topologies deterministically while preserving alpha verbatim and never mutating source', () => {
    const width = 32;
    const height = 32;
    const source = createSyntheticTestFrame(width, height);
    const snapshot = new Uint8ClampedArray(source);

    for (const preset of VIDEO_OPTICAL_PRISM_CAUSTICS_PRESETS) {
      const outA = processVideoOpticalPrismCausticsRgba(source, width, height, preset.config);
      const outB = processVideoOpticalPrismCausticsRgba(source, width, height, preset.config);

      // Source untouched
      expect(Array.from(source)).toEqual(Array.from(snapshot));
      // Deterministic repeat
      expect(Array.from(outA)).toEqual(Array.from(outB));

      let changedRgb = 0;
      for (let i = 0; i < width * height; i++) {
        const idx = i * 4;
        // Alpha preserved verbatim
        expect(outA[idx + 3]).toBe(source[idx + 3]);
        if (
          outA[idx] !== source[idx] ||
          outA[idx + 1] !== source[idx + 1] ||
          outA[idx + 2] !== source[idx + 2]
        ) {
          changedRgb++;
        }
      }
      expect(changedRgb).toBeGreaterThan(0);
    }
  });

  it('protects optical center pixels when centerRadius is high', () => {
    const width = 32;
    const height = 32;
    const source = createSyntheticTestFrame(width, height);
    const out = processVideoOpticalPrismCausticsRgba(source, width, height, {
      enabled: true,
      mode: 'split-mirror-diopter',
      facetCount: 4,
      refractionIndex: 80,
      chromaticDispersion: 70,
      causticGlow: 60,
      centerRadius: 50,
      edgeFeather: 25,
      mix: 100,
    });

    // Exact center pixel should remain untouched
    const cx = Math.floor(width / 2);
    const cy = Math.floor(height / 2);
    const cIdx = (cy * width + cx) * 4;
    expect(out[cIdx]).toBe(source[cIdx]);
    expect(out[cIdx + 1]).toBe(source[cIdx + 1]);
    expect(out[cIdx + 2]).toBe(source[cIdx + 2]);
    expect(out[cIdx + 3]).toBe(source[cIdx + 3]);
  });

  it('computes deterministic telemetry, bounded FFmpeg filtergraphs, and concise summaries', () => {
    const width = 24;
    const height = 24;
    const source = createSyntheticTestFrame(width, height);

    const bypass = createBypassVideoOpticalPrismCausticsConfig();
    expect(buildVideoOpticalPrismCausticsFiltergraph(bypass)).toBe('null');
    expect(summarizeVideoOpticalPrismCausticsConfig(bypass)).toBe('Bypass (optical prism off)');

    const bypassTel = analyzeVideoOpticalPrismCausticsTelemetry(source, width, height, bypass);
    expect(Object.isFrozen(bypassTel)).toBe(true);
    expect(bypassTel.isBypassed).toBe(true);
    expect(bypassTel.effectiveMixPct).toBe(0);
    expect(bypassTel.refractedPixelPct).toBe(0);

    const rainbow = getVideoOpticalPrismCausticsPresetById('rainbow-caustic-halo')!;
    const activeTel = analyzeVideoOpticalPrismCausticsTelemetry(
      source,
      width,
      height,
      rainbow.config,
    );
    expect(Object.isFrozen(activeTel)).toBe(true);
    expect(activeTel.isBypassed).toBe(false);
    expect(activeTel.mode).toBe('chromatic-caustics-refract');
    expect(activeTel.pixelCount).toBe(width * height);
    expect(activeTel.chromaticSpreadPx).toBeGreaterThan(0);
    expect(activeTel.refractedPixelPct).toBeGreaterThan(0);
    expect(activeTel.opticalComplexityIndex).toBeGreaterThan(0);

    const fg = buildVideoOpticalPrismCausticsFiltergraph(rainbow.config);
    expect(fg).toContain('geq=');
    expect(fg).toContain('rgbashift=');
    expect(fg).toContain('gblur=');
    expect(fg).not.toContain(';');

    const summary = summarizeVideoOpticalPrismCausticsConfig(rainbow.config);
    expect(summary).toContain('Chromatic Caustics Refract');
    expect(summary).toContain('8 Facets');
    expect(summary).toContain('Refract 78%');
    expect(summary).toContain('Dispersion 86%');
    expect(summary).toContain('Mix 94%');
  });
});
