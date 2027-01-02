/**
 * Combined Wave 184 — Pro-NLE Phase 102
 * Unit tests for Pure Zero-Dep Video Chromatic Prism Dispersion, Spectral Edge Caustics
 * & Anamorphic Lens Flare Engine (src/lib/videoPrismDispersionFlareEngine.ts).
 */
import { describe, expect, it } from 'vitest';
import {
  DEFAULT_VIDEO_PRISM_DISPERSION_FLARE_CONFIG,
  VIDEO_PRISM_DISPERSION_FLARE_LIMITS,
  VIDEO_PRISM_DISPERSION_FLARE_PRESET_MAP,
  VIDEO_PRISM_DISPERSION_FLARE_PRESETS,
  analyzeVideoPrismDispersionFlareTelemetry,
  buildVideoPrismDispersionFlareFiltergraph,
  createBypassVideoPrismDispersionFlareConfig,
  getVideoPrismDispersionFlareModeLabel,
  getVideoPrismDispersionFlarePresetById,
  normalizeVideoPrismDispersionFlareMode,
  processVideoPrismDispersionFlareRgba,
  sanitizeVideoPrismDispersionFlareConfig,
  summarizeVideoPrismDispersionFlareConfig,
  type VideoPrismDispersionFlareMode,
} from '@/lib/videoPrismDispersionFlareEngine';

function buildSpecularTestFrame(width = 16, height = 12): Uint8ClampedArray {
  const buf = new Uint8ClampedArray(width * height * 4);
  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      const idx = (y * width + x) * 4;
      // Dark blue-gray background with a bright specular lamp near (4, 5) and high-contrast vertical bar
      const isLamp = Math.abs(x - 4) <= 1 && Math.abs(y - 5) <= 1;
      const isEdgeBar = x >= 11 && x <= 12 && y >= 2 && y <= 9;
      if (isLamp) {
        buf[idx] = 252;
        buf[idx + 1] = 248;
        buf[idx + 2] = 240;
      } else if (isEdgeBar) {
        buf[idx] = 235;
        buf[idx + 1] = 190;
        buf[idx + 2] = 90;
      } else {
        buf[idx] = 28 + ((x * 5) % 40);
        buf[idx + 1] = 34 + ((y * 6) % 36);
        buf[idx + 2] = 48 + (((x + y) * 4) % 42);
      }
      // Varying alpha values to verify verbatim alpha preservation
      buf[idx + 3] = (x * 19 + y * 23) % 256;
    }
  }
  return buf;
}

describe('Pro-NLE Phase 102 — Video Chromatic Prism Dispersion & Anamorphic Lens Flare Engine', () => {
  it('exposes 4 deeply frozen studio presets backed by ReadonlyMap with prototype-safe lookup', () => {
    expect(Object.isFrozen(VIDEO_PRISM_DISPERSION_FLARE_LIMITS)).toBe(true);
    expect(Object.isFrozen(DEFAULT_VIDEO_PRISM_DISPERSION_FLARE_CONFIG)).toBe(true);
    expect(Object.isFrozen(VIDEO_PRISM_DISPERSION_FLARE_PRESETS)).toBe(true);
    expect(VIDEO_PRISM_DISPERSION_FLARE_PRESETS).toHaveLength(4);
    expect(VIDEO_PRISM_DISPERSION_FLARE_PRESET_MAP.size).toBe(4);

    const expectedIds = [
      'cinema-anamorphic-cyan',
      'prism-crystal-edge',
      'golden-hour-caustics',
      'dream-spectral-halo',
    ] as const;

    for (const id of expectedIds) {
      const preset = getVideoPrismDispersionFlarePresetById(id);
      expect(preset).not.toBeNull();
      expect(preset?.id).toBe(id);
      expect(Object.isFrozen(preset)).toBe(true);
      expect(Object.isFrozen(preset?.config)).toBe(true);
      expect(preset?.description.length).toBeGreaterThan(20);
      expect(VIDEO_PRISM_DISPERSION_FLARE_PRESET_MAP.get(id)).toBe(preset);
    }

    // Prototype-safe lookup rejects unknown & Object.prototype keys
    expect(getVideoPrismDispersionFlarePresetById('__proto__')).toBeNull();
    expect(getVideoPrismDispersionFlarePresetById('constructor')).toBeNull();
    expect(getVideoPrismDispersionFlarePresetById('toString')).toBeNull();
    expect(getVideoPrismDispersionFlarePresetById('hasOwnProperty')).toBeNull();
    expect(getVideoPrismDispersionFlarePresetById('non-existent-preset')).toBeNull();
    expect(getVideoPrismDispersionFlarePresetById(null)).toBeNull();
    expect(getVideoPrismDispersionFlarePresetById(42)).toBeNull();
  });

  it('sanitizes and clamps all finite and non-finite config values strictly', () => {
    expect(sanitizeVideoPrismDispersionFlareConfig(null)).toBe(
      DEFAULT_VIDEO_PRISM_DISPERSION_FLARE_CONFIG,
    );
    expect(createBypassVideoPrismDispersionFlareConfig()).toBe(
      DEFAULT_VIDEO_PRISM_DISPERSION_FLARE_CONFIG,
    );

    const clampedHigh = sanitizeVideoPrismDispersionFlareConfig({
      enabled: true,
      mode: 'prism-spectral-edge',
      dispersionPx: 999,
      flareThreshold: 150,
      streakIntensity: 500,
      causticGlow: 250,
      flareAngleDeg: 180,
      mix: 300,
    });
    expect(clampedHigh).toEqual({
      enabled: true,
      mode: 'prism-spectral-edge',
      dispersionPx: 16,
      flareThreshold: 98,
      streakIntensity: 100,
      causticGlow: 100,
      flareAngleDeg: 45,
      mix: 100,
    });
    expect(Object.isFrozen(clampedHigh)).toBe(true);

    const clampedLow = sanitizeVideoPrismDispersionFlareConfig({
      enabled: true,
      mode: 'unknown-mode' as VideoPrismDispersionFlareMode,
      dispersionPx: -10,
      flareThreshold: 5,
      streakIntensity: -50,
      causticGlow: -20,
      flareAngleDeg: -120,
      mix: -5,
    });
    expect(clampedLow).toEqual({
      enabled: true,
      mode: 'anamorphic-cyan-streak',
      dispersionPx: 0,
      flareThreshold: 40,
      streakIntensity: 0,
      causticGlow: 0,
      flareAngleDeg: -45,
      mix: 0,
    });

    const nonFinite = sanitizeVideoPrismDispersionFlareConfig({
      enabled: true,
      dispersionPx: Number.NaN,
      flareThreshold: Number.POSITIVE_INFINITY,
      streakIntensity: Number.NEGATIVE_INFINITY,
      causticGlow: Number.NaN,
      flareAngleDeg: Number.POSITIVE_INFINITY,
      mix: Number.NaN,
    });
    expect(nonFinite.dispersionPx).toBe(DEFAULT_VIDEO_PRISM_DISPERSION_FLARE_CONFIG.dispersionPx);
    expect(nonFinite.flareThreshold).toBe(
      DEFAULT_VIDEO_PRISM_DISPERSION_FLARE_CONFIG.flareThreshold,
    );
    expect(nonFinite.streakIntensity).toBe(
      DEFAULT_VIDEO_PRISM_DISPERSION_FLARE_CONFIG.streakIntensity,
    );
    expect(nonFinite.causticGlow).toBe(DEFAULT_VIDEO_PRISM_DISPERSION_FLARE_CONFIG.causticGlow);
    expect(nonFinite.flareAngleDeg).toBe(DEFAULT_VIDEO_PRISM_DISPERSION_FLARE_CONFIG.flareAngleDeg);
    expect(nonFinite.mix).toBe(DEFAULT_VIDEO_PRISM_DISPERSION_FLARE_CONFIG.mix);

    expect(normalizeVideoPrismDispersionFlareMode('__proto__')).toBe('anamorphic-cyan-streak');
    expect(getVideoPrismDispersionFlareModeLabel('prism-spectral-edge')).toBe(
      'Prism Spectral Edge',
    );
    expect(getVideoPrismDispersionFlareModeLabel('anamorphic-cyan-streak')).toBe(
      'Anamorphic Cyan Streak',
    );
    expect(getVideoPrismDispersionFlareModeLabel('golden-caustic-bloom')).toBe(
      'Golden Caustic Bloom',
    );
    expect(getVideoPrismDispersionFlareModeLabel('rainbow-halo-ghost')).toBe(
      'Rainbow Halo Ghost',
    );
  });

  it('performs exact bit-identical non-mutating bypass when disabled or mix === 0', () => {
    const src = buildSpecularTestFrame(16, 12);
    const snapshot = new Uint8ClampedArray(src);

    const bypassDisabled = processVideoPrismDispersionFlareRgba(src, 16, 12, {
      enabled: false,
      mode: 'anamorphic-cyan-streak',
      dispersionPx: 12,
      streakIntensity: 90,
      causticGlow: 80,
      mix: 100,
    });
    expect(bypassDisabled).not.toBe(src);
    expect(Array.from(bypassDisabled)).toEqual(Array.from(snapshot));
    expect(Array.from(src)).toEqual(Array.from(snapshot));

    const bypassZeroMix = processVideoPrismDispersionFlareRgba(src, 16, 12, {
      enabled: true,
      mode: 'prism-spectral-edge',
      dispersionPx: 12,
      streakIntensity: 90,
      causticGlow: 80,
      mix: 0,
    });
    expect(bypassZeroMix).not.toBe(src);
    expect(Array.from(bypassZeroMix)).toEqual(Array.from(snapshot));
    expect(Array.from(src)).toEqual(Array.from(snapshot));
  });

  it('processes all 4 modes deterministically without mutating input and preserves alpha verbatim', () => {
    const src = buildSpecularTestFrame(16, 12);
    const snapshot = new Uint8ClampedArray(src);
    const modes: ReadonlyArray<VideoPrismDispersionFlareMode> = [
      'prism-spectral-edge',
      'anamorphic-cyan-streak',
      'golden-caustic-bloom',
      'rainbow-halo-ghost',
    ];

    const outputs = new Map<VideoPrismDispersionFlareMode, Uint8ClampedArray>();

    for (const mode of modes) {
      const cfg = {
        enabled: true,
        mode,
        dispersionPx: 6,
        flareThreshold: 65,
        streakIntensity: 75,
        causticGlow: 70,
        flareAngleDeg: 10,
        mix: 85,
      };
      const outA = processVideoPrismDispersionFlareRgba(src, 16, 12, cfg);
      const outB = processVideoPrismDispersionFlareRgba(src, 16, 12, cfg);

      // Deterministic and non-mutating
      expect(Array.from(outA)).toEqual(Array.from(outB));
      expect(Array.from(src)).toEqual(Array.from(snapshot));

      // Must visibly modify RGB pixels while preserving alpha verbatim
      let rgbDiffCount = 0;
      for (let p = 0; p < 16 * 12; p += 1) {
        const idx = p * 4;
        expect(outA[idx + 3]).toBe(src[idx + 3]);
        if (
          outA[idx] !== src[idx] ||
          outA[idx + 1] !== src[idx + 1] ||
          outA[idx + 2] !== src[idx + 2]
        ) {
          rgbDiffCount += 1;
        }
      }
      expect(rgbDiffCount).toBeGreaterThan(20);
      outputs.set(mode, outA);
    }

    // Distinct optical modes yield distinct visual outputs
    const cyanOut = outputs.get('anamorphic-cyan-streak')!;
    const goldenOut = outputs.get('golden-caustic-bloom')!;
    const rainbowOut = outputs.get('rainbow-halo-ghost')!;
    expect(Array.from(cyanOut)).not.toEqual(Array.from(goldenOut));
    expect(Array.from(goldenOut)).not.toEqual(Array.from(rainbowOut));
  });

  it('produces deterministic telemetry, FFmpeg filtergraphs, and summaries', () => {
    const src = buildSpecularTestFrame(16, 12);

    // Bypass telemetry, filtergraph, and summary
    const bypassTelemetry = analyzeVideoPrismDispersionFlareTelemetry(src, 16, 12, {
      enabled: false,
      mix: 0,
    });
    expect(bypassTelemetry.bypassed).toBe(true);
    expect(bypassTelemetry.peakDispersionPx).toBe(0);
    expect(bypassTelemetry.meanSpectralDelta).toBe(0);
    expect(Object.isFrozen(bypassTelemetry)).toBe(true);
    expect(buildVideoPrismDispersionFlareFiltergraph({ enabled: false, mix: 100 })).toBe('null');
    expect(buildVideoPrismDispersionFlareFiltergraph({ enabled: true, mix: 0 })).toBe('null');
    expect(summarizeVideoPrismDispersionFlareConfig({ enabled: false, mix: 0 })).toBe(
      'Bypass (no prism dispersion or lens flare)',
    );

    // Active preset telemetry, filtergraph, and summary
    const cyanPreset = getVideoPrismDispersionFlarePresetById('cinema-anamorphic-cyan')!;
    const activeTelemetry = analyzeVideoPrismDispersionFlareTelemetry(
      src,
      16,
      12,
      cyanPreset.config,
    );
    expect(activeTelemetry.bypassed).toBe(false);
    expect(activeTelemetry.mode).toBe('anamorphic-cyan-streak');
    expect(activeTelemetry.peakDispersionPx).toBeGreaterThan(0);
    expect(activeTelemetry.highlightCoveragePct).toBeGreaterThan(0);
    expect(activeTelemetry.streakEnergyPct).toBeGreaterThan(0);
    expect(activeTelemetry.causticGlowPct).toBeGreaterThan(0);
    expect(activeTelemetry.meanSpectralDelta).toBeGreaterThan(0);

    const filtergraph = buildVideoPrismDispersionFlareFiltergraph(cyanPreset.config);
    expect(filtergraph).toContain('rgbashift=');
    expect(filtergraph).toContain('gblur=');
    expect(filtergraph).toContain('eq=');
    expect(filtergraph).toBe(buildVideoPrismDispersionFlareFiltergraph(cyanPreset.config));

    const summary = summarizeVideoPrismDispersionFlareConfig(cyanPreset.config);
    expect(summary).toContain('Anamorphic Cyan Streak');
    expect(summary).toContain('Disp 3.5px');
    expect(summary).toContain('Thr 74%');
    expect(summary).toContain('Streak 78%');
    expect(summary).toContain('Caustic 34%');
    expect(summary).toContain('Mix 76%');
  });
});
