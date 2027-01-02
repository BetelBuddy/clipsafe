/**
 * Combined Wave 212 — Pro-NLE Phase 130
 * Pure Zero-Dependency Video Cinema Starburst Diffraction, Optical Cross-Screen Flare
 * & Specular Aperture Glare Engine Unit Tests.
 */
import { describe, expect, it } from 'vitest';
import {
  VIDEO_STARBURST_APERTURE_GLARE_BOUNDS,
  VIDEO_STARBURST_APERTURE_GLARE_MODES,
  VIDEO_STARBURST_APERTURE_GLARE_PRESET_MAP,
  VIDEO_STARBURST_APERTURE_GLARE_PRESETS,
  analyzeVideoStarburstApertureGlareTelemetry,
  buildVideoStarburstApertureGlareFiltergraph,
  createBypassVideoStarburstApertureGlareConfig,
  getVideoStarburstApertureGlareModeLabel,
  getVideoStarburstApertureGlarePresetById,
  isVideoStarburstApertureGlareBypassed,
  processVideoStarburstApertureGlareRgba,
  sanitizeVideoStarburstApertureGlareConfig,
  summarizeVideoStarburstApertureGlareConfig,
  type VideoStarburstApertureGlareConfig,
} from '@/lib/videoStarburstApertureGlareEngine';

function createStarburstTestFrame(width = 48, height = 48): Uint8ClampedArray {
  const rgba = new Uint8ClampedArray(width * height * 4);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const idx = (y * width + x) * 4;
      // Dark moody backdrop with varying alpha
      rgba[idx] = 20;
      rgba[idx + 1] = 24;
      rgba[idx + 2] = 32;
      rgba[idx + 3] = (x + y) % 2 === 0 ? 255 : 196;
    }
  }
  // Place a crisp specular highlight cluster in the center
  const cx = Math.floor(width / 2);
  const cy = Math.floor(height / 2);
  for (let dy = -1; dy <= 1; dy++) {
    for (let dx = -1; dx <= 1; dx++) {
      const idx = ((cy + dy) * width + (cx + dx)) * 4;
      rgba[idx] = 252;
      rgba[idx + 1] = 250;
      rgba[idx + 2] = 244;
    }
  }
  return rgba;
}

describe('Pro-NLE Phase 130 — Video Cinema Starburst Diffraction & Specular Aperture Glare Engine', () => {
  it('exposes deeply frozen bounds, modes, and 4 studio presets with prototype-safe ReadonlyMap lookup', () => {
    expect(Object.isFrozen(VIDEO_STARBURST_APERTURE_GLARE_BOUNDS)).toBe(true);
    expect(Object.isFrozen(VIDEO_STARBURST_APERTURE_GLARE_MODES)).toBe(true);
    expect(VIDEO_STARBURST_APERTURE_GLARE_MODES).toEqual([
      'cinema-6-point-star',
      'anamorphic-cross-4',
      'vintage-8-blade-glare',
      'prism-rainbow-diffraction',
    ]);
    expect(VIDEO_STARBURST_APERTURE_GLARE_PRESETS).toHaveLength(4);
    expect(Object.isFrozen(VIDEO_STARBURST_APERTURE_GLARE_PRESETS)).toBe(true);
    expect(VIDEO_STARBURST_APERTURE_GLARE_PRESET_MAP.size).toBe(4);

    for (const preset of VIDEO_STARBURST_APERTURE_GLARE_PRESETS) {
      expect(Object.isFrozen(preset)).toBe(true);
      expect(Object.isFrozen(preset.config)).toBe(true);
      expect(preset.description.length).toBeGreaterThan(30);
      expect(getVideoStarburstApertureGlarePresetById(preset.id)).toBe(preset);
    }

    // Prototype-safe lookup rejects unknown & prototype keys
    expect(getVideoStarburstApertureGlarePresetById('__proto__')).toBeNull();
    expect(getVideoStarburstApertureGlarePresetById('constructor')).toBeNull();
    expect(getVideoStarburstApertureGlarePresetById('toString')).toBeNull();
    expect(getVideoStarburstApertureGlarePresetById('prototype')).toBeNull();
    expect(getVideoStarburstApertureGlarePresetById('nonexistent-preset')).toBeNull();
    expect(getVideoStarburstApertureGlarePresetById('')).toBeNull();
  });

  it('sanitizes and clamps non-finite and out-of-range inputs strictly', () => {
    const bypass = createBypassVideoStarburstApertureGlareConfig();
    expect(Object.isFrozen(bypass)).toBe(true);
    expect(isVideoStarburstApertureGlareBypassed(bypass)).toBe(true);
    expect(summarizeVideoStarburstApertureGlareConfig(bypass)).toBe('Bypass (starburst glare off)');

    const clamped = sanitizeVideoStarburstApertureGlareConfig({
      enabled: true,
      mode: 'unknown-mode' as unknown as VideoStarburstApertureGlareConfig['mode'],
      threshold: 99,
      intensity: -40,
      rayLength: 999,
      bladeCount: 10 as unknown as VideoStarburstApertureGlareConfig['bladeCount'],
      rotationDeg: 180,
      chromaticSpread: Number.NaN,
      warmth: -999,
      mix: Number.POSITIVE_INFINITY,
    });
    expect(Object.isFrozen(clamped)).toBe(true);
    expect(clamped.mode).toBe('cinema-6-point-star');
    expect(clamped.threshold).toBe(0.98);
    expect(clamped.intensity).toBe(0);
    expect(clamped.rayLength).toBe(48);
    expect(clamped.bladeCount).toBe(8);
    expect(clamped.rotationDeg).toBe(90);
    expect(clamped.chromaticSpread).toBe(0);
    expect(clamped.warmth).toBe(-50);
    expect(clamped.mix).toBe(0);
    expect(isVideoStarburstApertureGlareBypassed(clamped)).toBe(true);

    expect(getVideoStarburstApertureGlareModeLabel('anamorphic-cross-4')).toBe('Anamorphic Cross 4');
    expect(getVideoStarburstApertureGlareModeLabel('prism-rainbow-diffraction')).toBe(
      'Prism Rainbow Diffraction',
    );
  });

  it('performs exact bit-identical non-mutating bypass and preserves alpha verbatim across all 4 modes', () => {
    const width = 48;
    const height = 48;
    const source = createStarburstTestFrame(width, height);
    const snapshot = new Uint8ClampedArray(source);

    // Bypass when disabled, mix=0, or intensity=0
    const bypassed1 = processVideoStarburstApertureGlareRgba(
      source,
      width,
      height,
      createBypassVideoStarburstApertureGlareConfig(),
    );
    expect(bypassed1).toEqual(source);
    expect(bypassed1).not.toBe(source);

    const bypassed2 = processVideoStarburstApertureGlareRgba(source, width, height, {
      enabled: true,
      intensity: 75,
      mix: 0,
    });
    expect(bypassed2).toEqual(source);

    const bypassed3 = processVideoStarburstApertureGlareRgba(source, width, height, {
      enabled: true,
      intensity: 0,
      mix: 100,
    });
    expect(bypassed3).toEqual(source);

    // Active processing across all 4 presets: non-mutating, deterministic, alpha verbatim, <= 255
    for (const preset of VIDEO_STARBURST_APERTURE_GLARE_PRESETS) {
      const outA = processVideoStarburstApertureGlareRgba(source, width, height, preset.config);
      const outB = processVideoStarburstApertureGlareRgba(source, width, height, preset.config);
      expect(outA).toEqual(outB);
      expect(source).toEqual(snapshot);

      let brightenedNonHighlightPixels = 0;
      for (let i = 0; i < width * height; i++) {
        const idx = i * 4;
        // Alpha preserved verbatim
        expect(outA[idx + 3]).toBe(source[idx + 3]);
        // Channels bounded <= 255
        expect(outA[idx]).toBeLessThanOrEqual(255);
        expect(outA[idx + 1]).toBeLessThanOrEqual(255);
        expect(outA[idx + 2]).toBeLessThanOrEqual(255);
        if (
          source[idx] < 100 &&
          (outA[idx] > source[idx] + 3 ||
            outA[idx + 1] > source[idx + 1] + 3 ||
            outA[idx + 2] > source[idx + 2] + 3)
        ) {
          brightenedNonHighlightPixels++;
        }
      }
      // Diffraction rays must radiate out into surrounding dark pixels
      expect(brightenedNonHighlightPixels).toBeGreaterThan(15);
    }
  });

  it('produces frozen deterministic telemetry and reflects chromatic dispersion & bypass accurately', () => {
    const width = 48;
    const height = 48;
    const source = createStarburstTestFrame(width, height);

    const bypassTel = analyzeVideoStarburstApertureGlareTelemetry(
      source,
      width,
      height,
      createBypassVideoStarburstApertureGlareConfig(),
    );
    expect(Object.isFrozen(bypassTel)).toBe(true);
    expect(bypassTel.bypassed).toBe(true);
    expect(bypassTel.peakStarBoost).toBe(0);
    expect(bypassTel.highlightCoveragePct).toBeGreaterThan(0);

    const prismPreset = getVideoStarburstApertureGlarePresetById('prism-rainbow-sparkle');
    expect(prismPreset).not.toBeNull();
    const activeTel = analyzeVideoStarburstApertureGlareTelemetry(
      source,
      width,
      height,
      prismPreset?.config,
    );
    expect(Object.isFrozen(activeTel)).toBe(true);
    expect(activeTel.bypassed).toBe(false);
    expect(activeTel.rayCount).toBe(6);
    expect(activeTel.peakStarBoost).toBeGreaterThan(10);
    expect(activeTel.spectralSpreadIndex).toBeGreaterThan(50);
  });

  it('builds safe bounded numeric FFmpeg filtergraphs and concise summaries', () => {
    expect(
      buildVideoStarburstApertureGlareFiltergraph(createBypassVideoStarburstApertureGlareConfig()),
    ).toBe('null');

    const goldPreset = getVideoStarburstApertureGlarePresetById('cinema-6-point-gold');
    expect(goldPreset).not.toBeNull();
    const fg = buildVideoStarburstApertureGlareFiltergraph(goldPreset?.config);
    expect(fg).toContain('split[star_base][star_hi]');
    expect(fg).toContain('lutrgb=');
    expect(fg).toContain('gblur=');
    expect(fg).toContain('eq=');
    expect(fg).toContain('blend=all_mode=screen:all_opacity=');
    expect(fg).not.toMatch(/NaN|Infinity|undefined/);

    const summary = summarizeVideoStarburstApertureGlareConfig(goldPreset?.config);
    expect(summary).toBe('Cinema 6-Point Star · 6-Blade · Int 68% · Ray 26px · Mix 86%');
  });
});
