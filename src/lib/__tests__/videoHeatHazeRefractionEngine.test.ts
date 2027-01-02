/**
 * Pro-NLE Phase 132 — Video Optical Heat-Haze Shimmer, Atmospheric Refraction
 * & Thermal Mirage Distortion Engine Unit Tests
 */
import { describe, expect, it } from 'vitest';
import {
  VIDEO_HEAT_HAZE_REFRACTION_BOUNDS,
  VIDEO_HEAT_HAZE_REFRACTION_MODES,
  VIDEO_HEAT_HAZE_REFRACTION_PRESETS,
  VIDEO_HEAT_HAZE_REFRACTION_PRESET_MAP,
  analyzeVideoHeatHazeRefractionTelemetry,
  buildVideoHeatHazeRefractionFiltergraph,
  createBypassVideoHeatHazeRefractionConfig,
  getVideoHeatHazeRefractionModeLabel,
  getVideoHeatHazeRefractionPresetById,
  isVideoHeatHazeRefractionBypassed,
  processVideoHeatHazeRefractionRgba,
  sanitizeVideoHeatHazeRefractionConfig,
  sanitizeVideoHeatHazeRefractionMode,
  summarizeVideoHeatHazeRefractionConfig,
} from '@/lib/videoHeatHazeRefractionEngine';

function createGradientCheckerRgba(width: number, height: number): Uint8ClampedArray {
  const rgba = new Uint8ClampedArray(width * height * 4);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const idx = (y * width + x) * 4;
      const checker = ((x >> 2) + (y >> 2)) % 2 === 0;
      rgba[idx] = checker ? 220 : 40;
      rgba[idx + 1] = Math.round((x / Math.max(1, width - 1)) * 240);
      rgba[idx + 2] = Math.round((y / Math.max(1, height - 1)) * 240);
      rgba[idx + 3] = (x + y) % 3 === 0 ? 180 : 255;
    }
  }
  return rgba;
}

describe('Pro-NLE Phase 132 — Video Optical Heat-Haze Shimmer & Atmospheric Mirage Refraction Engine', () => {
  it('deeply freezes exported constants, modes, presets, and enforces prototype-safe ReadonlyMap lookup', () => {
    expect(Object.isFrozen(VIDEO_HEAT_HAZE_REFRACTION_BOUNDS)).toBe(true);
    expect(Object.isFrozen(VIDEO_HEAT_HAZE_REFRACTION_BOUNDS.displacementPx)).toBe(true);
    expect(Object.isFrozen(VIDEO_HEAT_HAZE_REFRACTION_BOUNDS.waveFrequency)).toBe(true);
    expect(Object.isFrozen(VIDEO_HEAT_HAZE_REFRACTION_MODES)).toBe(true);
    expect(VIDEO_HEAT_HAZE_REFRACTION_MODES).toEqual([
      'desert-horizon-mirage',
      'jet-exhaust-plume',
      'tarmac-convection-shimmer',
      'volcanic-thermal-ripple',
    ]);

    expect(Object.isFrozen(VIDEO_HEAT_HAZE_REFRACTION_PRESETS)).toBe(true);
    expect(VIDEO_HEAT_HAZE_REFRACTION_PRESETS).toHaveLength(4);
    expect(VIDEO_HEAT_HAZE_REFRACTION_PRESET_MAP.size).toBe(4);

    for (const preset of VIDEO_HEAT_HAZE_REFRACTION_PRESETS) {
      expect(Object.isFrozen(preset)).toBe(true);
      expect(Object.isFrozen(preset.config)).toBe(true);
      expect(preset.description.length).toBeGreaterThan(30);
      expect(getVideoHeatHazeRefractionPresetById(preset.id)).toBe(preset);
    }

    // Prototype-safe lookup rejects unknown and prototype keys
    expect(getVideoHeatHazeRefractionPresetById('')).toBeNull();
    expect(getVideoHeatHazeRefractionPresetById('non-existent')).toBeNull();
    expect(getVideoHeatHazeRefractionPresetById('__proto__')).toBeNull();
    expect(getVideoHeatHazeRefractionPresetById('constructor')).toBeNull();
    expect(getVideoHeatHazeRefractionPresetById('toString')).toBeNull();
    expect(getVideoHeatHazeRefractionPresetById('prototype')).toBeNull();
  });

  it('sanitizes out-of-range, NaN, Infinity, and invalid mode values deterministically', () => {
    expect(sanitizeVideoHeatHazeRefractionMode('jet-exhaust-plume')).toBe('jet-exhaust-plume');
    expect(sanitizeVideoHeatHazeRefractionMode('__proto__')).toBe('desert-horizon-mirage');
    expect(sanitizeVideoHeatHazeRefractionMode(null)).toBe('desert-horizon-mirage');

    const clampedHigh = sanitizeVideoHeatHazeRefractionConfig({
      enabled: true,
      mode: 'volcanic-thermal-ripple',
      displacementPx: 999,
      waveFrequency: 999,
      turbulence: 250,
      horizonBand: 500,
      chromaticSplit: 300,
      softBlur: 180,
      framePhase: 99999,
      mix: 400,
    });
    expect(Object.isFrozen(clampedHigh)).toBe(true);
    expect(clampedHigh.displacementPx).toBe(24);
    expect(clampedHigh.waveFrequency).toBe(12);
    expect(clampedHigh.turbulence).toBe(100);
    expect(clampedHigh.horizonBand).toBe(100);
    expect(clampedHigh.chromaticSplit).toBe(100);
    expect(clampedHigh.softBlur).toBe(100);
    expect(clampedHigh.framePhase).toBe(1000);
    expect(clampedHigh.mix).toBe(100);

    const sanitizedNaN = sanitizeVideoHeatHazeRefractionConfig({
      enabled: true,
      mode: 'invalid' as never,
      displacementPx: Number.NaN,
      waveFrequency: Number.POSITIVE_INFINITY,
      turbulence: Number.NEGATIVE_INFINITY,
      horizonBand: -50,
      chromaticSplit: -10,
      softBlur: Number.NaN,
      framePhase: -25,
      mix: -5,
    });
    expect(sanitizedNaN.mode).toBe('desert-horizon-mirage');
    expect(sanitizedNaN.displacementPx).toBe(0);
    expect(sanitizedNaN.waveFrequency).toBe(3.2);
    expect(sanitizedNaN.turbulence).toBe(45);
    expect(sanitizedNaN.horizonBand).toBe(0);
    expect(sanitizedNaN.chromaticSplit).toBe(0);
    expect(sanitizedNaN.softBlur).toBe(15);
    expect(sanitizedNaN.framePhase).toBe(0);
    expect(sanitizedNaN.mix).toBe(0);
  });

  it('guarantees bit-identical non-mutating bypass and verbatim alpha preservation during refraction', () => {
    const width = 32;
    const height = 24;
    const src = createGradientCheckerRgba(width, height);
    const snapshot = new Uint8ClampedArray(src);

    // Default bypass config
    const bypassCfg = createBypassVideoHeatHazeRefractionConfig();
    expect(isVideoHeatHazeRefractionBypassed(bypassCfg)).toBe(true);
    const bypassedOut = processVideoHeatHazeRefractionRgba(src, width, height, bypassCfg);
    expect(bypassedOut).not.toBe(src);
    expect(bypassedOut).toEqual(snapshot);
    expect(src).toEqual(snapshot);

    // Enabled but mix=0 or displacementPx=0 -> bit-identical bypass
    expect(
      processVideoHeatHazeRefractionRgba(src, width, height, {
        enabled: true,
        displacementPx: 12,
        mix: 0,
      }),
    ).toEqual(snapshot);
    expect(
      processVideoHeatHazeRefractionRgba(src, width, height, {
        enabled: true,
        displacementPx: 0,
        mix: 100,
      }),
    ).toEqual(snapshot);

    // Active preset refracts pixels deterministically without mutating input and preserves alpha verbatim
    const sahara = getVideoHeatHazeRefractionPresetById('sahara-horizon-mirage');
    expect(sahara).not.toBeNull();
    const out1 = processVideoHeatHazeRefractionRgba(src, width, height, sahara!.config);
    const out2 = processVideoHeatHazeRefractionRgba(src, width, height, sahara!.config);
    expect(src).toEqual(snapshot);
    expect(out1).toEqual(out2);

    let changedRgbCount = 0;
    for (let i = 0; i < src.length; i += 4) {
      if (out1[i] !== src[i] || out1[i + 1] !== src[i + 1] || out1[i + 2] !== src[i + 2]) {
        changedRgbCount++;
      }
      expect(out1[i + 3]).toBe(src[i + 3]);
    }
    expect(changedRgbCount).toBeGreaterThan((width * height) / 4);

    // Changing framePhase produces distinct deterministic output
    const outPhaseShifted = processVideoHeatHazeRefractionRgba(src, width, height, {
      ...sahara!.config,
      framePhase: sahara!.config.framePhase + 5,
    });
    expect(outPhaseShifted).not.toEqual(out1);
  });

  it('produces frozen telemetry, bounded FFmpeg filtergraph, and readable summaries across all modes', () => {
    const bypass = createBypassVideoHeatHazeRefractionConfig();
    const bypassTelemetry = analyzeVideoHeatHazeRefractionTelemetry(bypass);
    expect(Object.isFrozen(bypassTelemetry)).toBe(true);
    expect(bypassTelemetry.bypassed).toBe(true);
    expect(bypassTelemetry.effectiveDisplacementPx).toBe(0);
    expect(buildVideoHeatHazeRefractionFiltergraph(bypass)).toBe('null');
    expect(summarizeVideoHeatHazeRefractionConfig(bypass)).toBe(
      'Bypass (heat-haze refraction off)',
    );

    for (const preset of VIDEO_HEAT_HAZE_REFRACTION_PRESETS) {
      const telemetry = analyzeVideoHeatHazeRefractionTelemetry(preset.config);
      expect(Object.isFrozen(telemetry)).toBe(true);
      expect(telemetry.bypassed).toBe(false);
      expect(telemetry.effectiveDisplacementPx).toBeGreaterThan(0);
      expect(telemetry.horizonCoveragePct).toBeGreaterThan(0);
      expect(telemetry.horizonCoveragePct).toBeLessThanOrEqual(100);

      const fg = buildVideoHeatHazeRefractionFiltergraph(preset.config);
      expect(fg).toContain('geq=');
      expect(fg).toContain('rgbashift=');
      expect(fg).toContain('gblur=sigma=');
      expect(fg).not.toContain('NaN');
      expect(fg).not.toContain('Infinity');

      const summary = summarizeVideoHeatHazeRefractionConfig(preset.config);
      expect(summary).toContain(getVideoHeatHazeRefractionModeLabel(preset.config.mode));
      expect(summary).toContain('Disp');
      expect(summary).toContain('Mix');
    }
  });
});
