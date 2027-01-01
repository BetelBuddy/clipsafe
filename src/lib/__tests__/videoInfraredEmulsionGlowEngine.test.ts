import { describe, expect, it } from 'vitest';
import {
  DEFAULT_VIDEO_INFRARED_EMULSION_GLOW_CONFIG,
  VIDEO_INFRARED_EMULSION_GLOW_LIMITS,
  VIDEO_INFRARED_EMULSION_GLOW_PRESETS,
  VIDEO_INFRARED_EMULSION_GLOW_PRESET_MAP,
  analyzeVideoInfraredEmulsionGlowTelemetry,
  buildVideoInfraredEmulsionGlowFiltergraph,
  createBypassVideoInfraredEmulsionGlowConfig,
  getVideoInfraredEmulsionGlowModeLabel,
  getVideoInfraredEmulsionGlowPresetById,
  isVideoInfraredEmulsionGlowBypassed,
  normalizeVideoInfraredEmulsionGlowMode,
  processVideoInfraredEmulsionGlowRgba,
  sanitizeVideoInfraredEmulsionGlowConfig,
  summarizeVideoInfraredEmulsionGlowConfig,
} from '@/lib/videoInfraredEmulsionGlowEngine';

function createSyntheticLandscapeFrame(width: number, height: number): Uint8ClampedArray {
  const buf = new Uint8ClampedArray(width * height * 4);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const idx = (y * width + x) * 4;
      if (y < Math.floor(height / 3)) {
        // Blue sky with a bright specular sun disc in the center
        const cx = Math.floor(width / 2);
        const cy = Math.floor(height / 6);
        const distSq = (x - cx) * (x - cx) + (y - cy) * (y - cy);
        if (distSq <= 4) {
          buf[idx] = 252;
          buf[idx + 1] = 250;
          buf[idx + 2] = 245;
          buf[idx + 3] = 255;
        } else {
          buf[idx] = 42;
          buf[idx + 1] = 112;
          buf[idx + 2] = 224;
          buf[idx + 3] = 240;
        }
      } else if (y < Math.floor((height * 2) / 3)) {
        // Lush green foliage band (G > R && G > B)
        buf[idx] = 48;
        buf[idx + 1] = 168;
        buf[idx + 2] = 56;
        buf[idx + 3] = 215;
      } else {
        // Neutral warm ground
        buf[idx] = 128;
        buf[idx + 1] = 118;
        buf[idx + 2] = 104;
        buf[idx + 3] = 180;
      }
    }
  }
  return buf;
}

describe('Pro-NLE Phase 110 — Video Film Halation, Infrared Wood Effect & Emulsion Glow Engine', () => {
  it('deeply freezes limits, defaults, and all 4 studio presets with prototype-safe ReadonlyMap lookup', () => {
    expect(Object.isFrozen(VIDEO_INFRARED_EMULSION_GLOW_LIMITS)).toBe(true);
    expect(Object.isFrozen(DEFAULT_VIDEO_INFRARED_EMULSION_GLOW_CONFIG)).toBe(true);
    expect(Object.isFrozen(VIDEO_INFRARED_EMULSION_GLOW_PRESETS)).toBe(true);
    expect(VIDEO_INFRARED_EMULSION_GLOW_PRESETS).toHaveLength(4);
    expect(VIDEO_INFRARED_EMULSION_GLOW_PRESET_MAP.size).toBe(4);

    for (const preset of VIDEO_INFRARED_EMULSION_GLOW_PRESETS) {
      expect(Object.isFrozen(preset)).toBe(true);
      expect(Object.isFrozen(preset.config)).toBe(true);
      expect(getVideoInfraredEmulsionGlowPresetById(preset.id)).toBe(preset);
    }

    // Prototype-safe lookup rejects prototype keys and unknown IDs
    expect(getVideoInfraredEmulsionGlowPresetById('__proto__')).toBeNull();
    expect(getVideoInfraredEmulsionGlowPresetById('constructor')).toBeNull();
    expect(getVideoInfraredEmulsionGlowPresetById('toString')).toBeNull();
    expect(getVideoInfraredEmulsionGlowPresetById('hasOwnProperty')).toBeNull();
    expect(getVideoInfraredEmulsionGlowPresetById('nonexistent-preset')).toBeNull();
    expect(getVideoInfraredEmulsionGlowPresetById(null)).toBeNull();
    expect(getVideoInfraredEmulsionGlowPresetById(123)).toBeNull();
  });

  it('sanitizes and clamps finite config values and switch-validates operating modes', () => {
    const sanitized = sanitizeVideoInfraredEmulsionGlowConfig({
      enabled: true,
      mode: 'unknown-mode' as never,
      foliageIrBoost: 999,
      skyDarken: -42,
      halationIntensity: Number.NaN,
      halationRadiusPx: 99,
      highlightThreshold: 12,
      warmthShift: -200,
      mix: Number.POSITIVE_INFINITY,
    });

    expect(Object.isFrozen(sanitized)).toBe(true);
    expect(sanitized.enabled).toBe(true);
    expect(sanitized.mode).toBe('aerochrome-infrared');
    expect(sanitized.foliageIrBoost).toBe(100);
    expect(sanitized.skyDarken).toBe(0);
    expect(sanitized.halationIntensity).toBe(0);
    expect(sanitized.halationRadiusPx).toBe(16);
    expect(sanitized.highlightThreshold).toBe(50);
    expect(sanitized.warmthShift).toBe(-50);
    expect(sanitized.mix).toBe(0);

    expect(normalizeVideoInfraredEmulsionGlowMode('bw-ir-720nm-wood')).toBe('bw-ir-720nm-wood');
    expect(normalizeVideoInfraredEmulsionGlowMode('__proto__')).toBe('aerochrome-infrared');
    expect(getVideoInfraredEmulsionGlowModeLabel('red-emulsion-halation')).toBe(
      'Red Emulsion Halation',
    );
  });

  it('performs exact bit-identical non-mutating bypass when disabled or mix <= 0 and preserves alpha verbatim', () => {
    const width = 16;
    const height = 12;
    const src = createSyntheticLandscapeFrame(width, height);
    const snapshot = new Uint8ClampedArray(src);

    const bypass = createBypassVideoInfraredEmulsionGlowConfig();
    expect(isVideoInfraredEmulsionGlowBypassed(bypass)).toBe(true);

    const outBypass = processVideoInfraredEmulsionGlowRgba(src, width, height, bypass);
    expect(outBypass).not.toBe(src);
    expect(Array.from(outBypass)).toEqual(Array.from(snapshot));
    expect(Array.from(src)).toEqual(Array.from(snapshot));

    const outZeroMix = processVideoInfraredEmulsionGlowRgba(src, width, height, {
      enabled: true,
      mode: 'red-emulsion-halation',
      halationIntensity: 90,
      mix: 0,
    });
    expect(Array.from(outZeroMix)).toEqual(Array.from(snapshot));
  });

  it('remaps green foliage toward crimson-magenta and darkens blue sky in aerochrome-infrared mode', () => {
    const width = 16;
    const height = 12;
    const src = createSyntheticLandscapeFrame(width, height);
    const srcCopy = new Uint8ClampedArray(src);
    const preset = getVideoInfraredEmulsionGlowPresetById('kodak-aerochrome-ir')!;

    const out = processVideoInfraredEmulsionGlowRgba(src, width, height, preset.config);
    expect(Array.from(src)).toEqual(Array.from(srcCopy));

    // Check foliage pixel (row 6, col 8): originally green (48, 168, 56, 215)
    const foliageIdx = (6 * width + 8) * 4;
    expect(out[foliageIdx]).toBeGreaterThan(src[foliageIdx] + 80); // Strong crimson R boost
    expect(out[foliageIdx]).toBeGreaterThan(out[foliageIdx + 1]); // R > G
    expect(out[foliageIdx + 3]).toBe(215); // Alpha preserved verbatim

    // Check blue sky pixel (row 0, col 0): originally (42, 112, 224, 240)
    const skyIdx = 0;
    expect(out[skyIdx + 2]).toBeLessThan(src[skyIdx + 2] - 40); // Sky darkened
    expect(out[skyIdx + 3]).toBe(240);
  });

  it('produces snow-white foliage and near-black skies in bw-ir-720nm-wood mode', () => {
    const width = 16;
    const height = 12;
    const src = createSyntheticLandscapeFrame(width, height);
    const preset = getVideoInfraredEmulsionGlowPresetById('ir-720nm-silver-foliage')!;

    const out = processVideoInfraredEmulsionGlowRgba(src, width, height, preset.config);

    const foliageIdx = (6 * width + 8) * 4;
    const skyIdx = 0;

    // Foliage should become very bright snow-white
    expect(out[foliageIdx]).toBeGreaterThan(190);
    expect(out[foliageIdx + 1]).toBeGreaterThan(190);
    expect(out[foliageIdx + 2]).toBeGreaterThan(175);
    expect(out[foliageIdx + 3]).toBe(215);

    // Blue sky should become deep dark
    expect(out[skyIdx]).toBeLessThan(70);
    expect(out[skyIdx + 1]).toBeLessThan(70);
    expect(out[skyIdx + 2]).toBeLessThan(70);
    expect(out[skyIdx + 3]).toBe(240);
  });

  it('diffuses warm red-orange halation around bright highlights in red-emulsion-halation mode', () => {
    const width = 20;
    const height = 12;
    const src = new Uint8ClampedArray(width * height * 4);
    for (let p = 0; p < width * height; p++) {
      src[p * 4] = 20;
      src[p * 4 + 1] = 20;
      src[p * 4 + 2] = 24;
      src[p * 4 + 3] = 255;
    }
    // Bright specular bulb in center
    for (let y = 5; y <= 6; y++) {
      for (let x = 9; x <= 10; x++) {
        const idx = (y * width + x) * 4;
        src[idx] = 255;
        src[idx + 1] = 255;
        src[idx + 2] = 255;
      }
    }

    const preset = getVideoInfraredEmulsionGlowPresetById('cinema-red-halation')!;
    const out = processVideoInfraredEmulsionGlowRgba(src, width, height, preset.config);

    // Adjacent dark pixel (x=12, y=5) should receive warm red-orange halation (R > G > B)
    const haloIdx = (5 * width + 12) * 4;
    expect(out[haloIdx]).toBeGreaterThan(src[haloIdx] + 5);
    expect(out[haloIdx]).toBeGreaterThan(out[haloIdx + 1]);
    expect(out[haloIdx + 1]).toBeGreaterThanOrEqual(out[haloIdx + 2]);
    expect(out[haloIdx + 3]).toBe(255);
  });

  it('applies soft golden bloom with highlight roll-off in golden-dream-bloom mode', () => {
    const width = 16;
    const height = 12;
    const src = createSyntheticLandscapeFrame(width, height);
    const preset = getVideoInfraredEmulsionGlowPresetById('ethereal-emulsion-glow')!;

    const out = processVideoInfraredEmulsionGlowRgba(src, width, height, preset.config);

    // All channels stay strictly clamped in 0..255 and alpha preserved
    for (let p = 0; p < width * height; p++) {
      const idx = p * 4;
      expect(out[idx]).toBeGreaterThanOrEqual(0);
      expect(out[idx]).toBeLessThanOrEqual(255);
      expect(out[idx + 1]).toBeGreaterThanOrEqual(0);
      expect(out[idx + 1]).toBeLessThanOrEqual(255);
      expect(out[idx + 2]).toBeGreaterThanOrEqual(0);
      expect(out[idx + 2]).toBeLessThanOrEqual(255);
      expect(out[idx + 3]).toBe(src[idx + 3]);
    }

    // Warm golden lift on midtone ground
    const groundIdx = (10 * width + 8) * 4;
    expect(out[groundIdx]).toBeGreaterThan(src[groundIdx]);
  });

  it('produces deterministic frozen telemetry, FFmpeg filtergraphs, and concise summaries', () => {
    const width = 16;
    const height = 12;
    const src = createSyntheticLandscapeFrame(width, height);

    const bypass = createBypassVideoInfraredEmulsionGlowConfig();
    expect(buildVideoInfraredEmulsionGlowFiltergraph(bypass)).toBe('null');
    expect(summarizeVideoInfraredEmulsionGlowConfig(bypass)).toBe('Bypass (natural emulsion)');

    const bypassTelemetry = analyzeVideoInfraredEmulsionGlowTelemetry(src, width, height, bypass);
    expect(Object.isFrozen(bypassTelemetry)).toBe(true);
    expect(bypassTelemetry.bypassed).toBe(true);
    expect(bypassTelemetry.averageLumaDelta).toBe(0);
    expect(bypassTelemetry.foliageIrCoveragePct).toBeGreaterThan(20);

    for (const preset of VIDEO_INFRARED_EMULSION_GLOW_PRESETS) {
      const telemetryA = analyzeVideoInfraredEmulsionGlowTelemetry(
        src,
        width,
        height,
        preset.config,
      );
      const telemetryB = analyzeVideoInfraredEmulsionGlowTelemetry(
        src,
        width,
        height,
        preset.config,
      );
      expect(Object.isFrozen(telemetryA)).toBe(true);
      expect(telemetryA).toEqual(telemetryB);
      expect(telemetryA.bypassed).toBe(false);
      expect(telemetryA.averageLumaDelta).toBeGreaterThan(0);

      const fg = buildVideoInfraredEmulsionGlowFiltergraph(preset.config);
      expect(fg).not.toBe('null');
      expect(fg).toContain('colorchannelmixer=');

      const summary = summarizeVideoInfraredEmulsionGlowConfig(preset.config);
      expect(summary).not.toBe('Bypass (natural emulsion)');
      expect(summary).toContain(getVideoInfraredEmulsionGlowModeLabel(preset.config.mode));
    }
  });
});
