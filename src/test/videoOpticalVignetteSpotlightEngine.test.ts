/**
 * Pro-NLE Phase 104 — Pure Zero-Dep Video Optical Vignette Falloff,
 * Anamorphic Edge Softness & Center Spotlight Engine Tests
 */
import { describe, expect, it } from 'vitest';
import {
  DEFAULT_VIDEO_OPTICAL_VIGNETTE_SPOTLIGHT_CONFIG,
  VIDEO_OPTICAL_VIGNETTE_SPOTLIGHT_LIMITS,
  VIDEO_OPTICAL_VIGNETTE_SPOTLIGHT_PRESETS,
  VIDEO_OPTICAL_VIGNETTE_SPOTLIGHT_PRESET_MAP,
  analyzeVideoOpticalVignetteSpotlightTelemetry,
  buildVideoOpticalVignetteSpotlightFiltergraph,
  createBypassVideoOpticalVignetteSpotlightConfig,
  getVideoOpticalVignetteSpotlightModeLabel,
  getVideoOpticalVignetteSpotlightPresetById,
  normalizeVideoOpticalVignetteSpotlightMode,
  processVideoOpticalVignetteSpotlightRgba,
  sanitizeVideoOpticalVignetteSpotlightConfig,
  summarizeVideoOpticalVignetteSpotlightConfig,
  type VideoOpticalVignetteSpotlightMode,
} from '@/lib/videoOpticalVignetteSpotlightEngine';

function createUniformFrame(
  width: number,
  height: number,
  r = 160,
  g = 150,
  b = 140,
  a = 213,
): Uint8ClampedArray {
  const buf = new Uint8ClampedArray(width * height * 4);
  for (let i = 0; i < width * height; i += 1) {
    const idx = i * 4;
    buf[idx] = r;
    buf[idx + 1] = g;
    buf[idx + 2] = b;
    buf[idx + 3] = a;
  }
  return buf;
}

function createCheckerFrame(width: number, height: number): Uint8ClampedArray {
  const buf = new Uint8ClampedArray(width * height * 4);
  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      const idx = (y * width + x) * 4;
      const bright = (x + y) % 2 === 0;
      buf[idx] = bright ? 220 : 40;
      buf[idx + 1] = bright ? 210 : 50;
      buf[idx + 2] = bright ? 200 : 60;
      buf[idx + 3] = ((x * 13 + y * 29) & 0xff) | 0;
    }
  }
  return buf;
}

function lumaAt(rgba: Uint8ClampedArray, width: number, x: number, y: number): number {
  const idx = (y * width + x) * 4;
  return 0.2126 * rgba[idx] + 0.7152 * rgba[idx + 1] + 0.0722 * rgba[idx + 2];
}

describe('Pro-NLE Phase 104 — Video Optical Vignette, Anamorphic Edge Softness & Center Spotlight Engine', () => {
  it('exports deeply frozen limits, defaults, 4 studio presets, ReadonlyMap, and prototype-safe lookup', () => {
    expect(Object.isFrozen(VIDEO_OPTICAL_VIGNETTE_SPOTLIGHT_LIMITS)).toBe(true);
    expect(Object.isFrozen(DEFAULT_VIDEO_OPTICAL_VIGNETTE_SPOTLIGHT_CONFIG)).toBe(true);
    expect(Object.isFrozen(VIDEO_OPTICAL_VIGNETTE_SPOTLIGHT_PRESETS)).toBe(true);
    expect(VIDEO_OPTICAL_VIGNETTE_SPOTLIGHT_PRESETS).toHaveLength(4);
    expect(VIDEO_OPTICAL_VIGNETTE_SPOTLIGHT_PRESET_MAP.size).toBe(4);

    for (const preset of VIDEO_OPTICAL_VIGNETTE_SPOTLIGHT_PRESETS) {
      expect(Object.isFrozen(preset)).toBe(true);
      expect(Object.isFrozen(preset.config)).toBe(true);
      expect(preset.description.length).toBeGreaterThan(20);
      expect(getVideoOpticalVignetteSpotlightPresetById(preset.id)).toBe(preset);
      expect(VIDEO_OPTICAL_VIGNETTE_SPOTLIGHT_PRESET_MAP.get(preset.id)).toBe(preset);
    }

    // Prototype-safe lookup rejects unknown and Object.prototype keys
    expect(getVideoOpticalVignetteSpotlightPresetById('__proto__')).toBeNull();
    expect(getVideoOpticalVignetteSpotlightPresetById('constructor')).toBeNull();
    expect(getVideoOpticalVignetteSpotlightPresetById('toString')).toBeNull();
    expect(getVideoOpticalVignetteSpotlightPresetById('nonexistent')).toBeNull();
    expect(getVideoOpticalVignetteSpotlightPresetById(null)).toBeNull();
    expect(getVideoOpticalVignetteSpotlightPresetById(undefined)).toBeNull();
  });

  it('validates all 4 modes via switch and clamps finite config values safely', () => {
    const modes: VideoOpticalVignetteSpotlightMode[] = [
      'cinema-cosine-vignette',
      'anamorphic-oval-falloff',
      'center-key-spotlight',
      'edge-soft-feather',
    ];
    for (const m of modes) {
      expect(normalizeVideoOpticalVignetteSpotlightMode(m)).toBe(m);
      expect(getVideoOpticalVignetteSpotlightModeLabel(m).length).toBeGreaterThan(5);
    }
    expect(normalizeVideoOpticalVignetteSpotlightMode('unknown-mode')).toBe(
      'cinema-cosine-vignette',
    );
    expect(normalizeVideoOpticalVignetteSpotlightMode('__proto__')).toBe('cinema-cosine-vignette');

    const clampedHigh = sanitizeVideoOpticalVignetteSpotlightConfig({
      enabled: true,
      mode: 'anamorphic-oval-falloff',
      vignetteStrength: 999,
      midpoint: 200,
      roundness: 500,
      feather: 500,
      edgeSoftness: 500,
      centerX: 200,
      centerY: 200,
      mix: 250,
    });
    expect(Object.isFrozen(clampedHigh)).toBe(true);
    expect(clampedHigh.vignetteStrength).toBe(100);
    expect(clampedHigh.midpoint).toBe(90);
    expect(clampedHigh.roundness).toBe(100);
    expect(clampedHigh.feather).toBe(100);
    expect(clampedHigh.edgeSoftness).toBe(100);
    expect(clampedHigh.centerX).toBe(90);
    expect(clampedHigh.centerY).toBe(90);
    expect(clampedHigh.mix).toBe(100);

    const clampedLow = sanitizeVideoOpticalVignetteSpotlightConfig({
      enabled: true,
      mode: 'edge-soft-feather',
      vignetteStrength: -999,
      midpoint: -50,
      roundness: -10,
      feather: -20,
      edgeSoftness: -30,
      centerX: -5,
      centerY: -5,
      mix: -10,
    });
    expect(clampedLow.vignetteStrength).toBe(-100);
    expect(clampedLow.midpoint).toBe(10);
    expect(clampedLow.roundness).toBe(20);
    expect(clampedLow.feather).toBe(10);
    expect(clampedLow.edgeSoftness).toBe(0);
    expect(clampedLow.centerX).toBe(10);
    expect(clampedLow.centerY).toBe(10);
    expect(clampedLow.mix).toBe(0);

    // NaN / Infinity fallback to safe defaults
    const nonFinite = sanitizeVideoOpticalVignetteSpotlightConfig({
      enabled: true,
      vignetteStrength: Number.NaN,
      midpoint: Number.POSITIVE_INFINITY,
      roundness: Number.NEGATIVE_INFINITY,
      feather: Number.NaN,
      edgeSoftness: Number.NaN,
      centerX: Number.POSITIVE_INFINITY,
      centerY: Number.NaN,
      mix: Number.NaN,
    });
    expect(nonFinite.vignetteStrength).toBe(
      DEFAULT_VIDEO_OPTICAL_VIGNETTE_SPOTLIGHT_CONFIG.vignetteStrength,
    );
    expect(nonFinite.midpoint).toBe(DEFAULT_VIDEO_OPTICAL_VIGNETTE_SPOTLIGHT_CONFIG.midpoint);
    expect(nonFinite.roundness).toBe(DEFAULT_VIDEO_OPTICAL_VIGNETTE_SPOTLIGHT_CONFIG.roundness);
    expect(nonFinite.centerX).toBe(DEFAULT_VIDEO_OPTICAL_VIGNETTE_SPOTLIGHT_CONFIG.centerX);
  });

  it('performs exact bit-identical non-mutating bypass when disabled or mix === 0', () => {
    const src = createCheckerFrame(16, 12);
    const snapshot = new Uint8ClampedArray(src);

    const bypass1 = processVideoOpticalVignetteSpotlightRgba(
      src,
      16,
      12,
      createBypassVideoOpticalVignetteSpotlightConfig(),
    );
    expect(bypass1).not.toBe(src);
    expect(Array.from(bypass1)).toEqual(Array.from(snapshot));
    expect(Array.from(src)).toEqual(Array.from(snapshot));

    const bypass2 = processVideoOpticalVignetteSpotlightRgba(src, 16, 12, {
      enabled: true,
      mode: 'cinema-cosine-vignette',
      vignetteStrength: 80,
      edgeSoftness: 60,
      mix: 0,
    });
    expect(Array.from(bypass2)).toEqual(Array.from(snapshot));
  });

  it('applies cosine-4th corner darkening, negative corner lift, center spotlight lift, and preserves alpha verbatim', () => {
    const w = 24;
    const h = 16;
    const src = createUniformFrame(w, h, 150, 145, 140, 177);
    const snapshot = new Uint8ClampedArray(src);

    // Positive vignette darkens corners more than center
    const darkened = processVideoOpticalVignetteSpotlightRgba(src, w, h, {
      enabled: true,
      mode: 'cinema-cosine-vignette',
      vignetteStrength: 75,
      midpoint: 42,
      roundness: 88,
      feather: 55,
      edgeSoftness: 0,
      centerX: 50,
      centerY: 50,
      mix: 100,
    });
    // Non-mutating & verbatim alpha
    expect(Array.from(src)).toEqual(Array.from(snapshot));
    for (let i = 0; i < w * h; i += 1) {
      expect(darkened[i * 4 + 3]).toBe(177);
    }
    const centerLumaDark = lumaAt(darkened, w, 12, 8);
    const cornerLumaDark = lumaAt(darkened, w, 0, 0);
    expect(cornerLumaDark).toBeLessThan(centerLumaDark - 25);

    // Negative vignette lifts corners above original luminance
    const lifted = processVideoOpticalVignetteSpotlightRgba(src, w, h, {
      enabled: true,
      mode: 'cinema-cosine-vignette',
      vignetteStrength: -75,
      midpoint: 42,
      roundness: 88,
      feather: 55,
      edgeSoftness: 0,
      centerX: 50,
      centerY: 50,
      mix: 100,
    });
    const origCornerLuma = lumaAt(src, w, 0, 0);
    expect(lumaAt(lifted, w, 0, 0)).toBeGreaterThan(origCornerLuma + 10);

    // Center Key Spotlight lifts luminance at off-center anchor (centerX=25%, centerY=25%)
    const spotlight = processVideoOpticalVignetteSpotlightRgba(src, w, h, {
      enabled: true,
      mode: 'center-key-spotlight',
      vignetteStrength: 45,
      midpoint: 44,
      roundness: 84,
      feather: 64,
      edgeSoftness: 0,
      centerX: 25,
      centerY: 25,
      mix: 100,
    });
    const anchorLuma = lumaAt(spotlight, w, 6, 4);
    const oppositeCornerLuma = lumaAt(spotlight, w, w - 1, h - 1);
    expect(anchorLuma).toBeGreaterThan(origCornerLuma + 8);
    expect(anchorLuma).toBeGreaterThan(oppositeCornerLuma + 25);
  });

  it('applies separable edge-softness blur weighted by radial falloff while keeping center sharper', () => {
    const w = 24;
    const h = 16;
    const checker = createCheckerFrame(w, h);
    const soft = processVideoOpticalVignetteSpotlightRgba(checker, w, h, {
      enabled: true,
      mode: 'edge-soft-feather',
      vignetteStrength: 0,
      midpoint: 48,
      roundness: 80,
      feather: 65,
      edgeSoftness: 90,
      centerX: 50,
      centerY: 50,
      mix: 100,
    });

    // Alpha preserved verbatim on heterogeneous checker alpha channel
    for (let i = 0; i < w * h; i += 1) {
      expect(soft[i * 4 + 3]).toBe(checker[i * 4 + 3]);
    }

    // Contrast between adjacent checker pixels drops significantly at outer edge vs center
    const edgeContrast = Math.abs(lumaAt(soft, w, 0, 0) - lumaAt(soft, w, 1, 0));
    const centerContrast = Math.abs(lumaAt(soft, w, 12, 8) - lumaAt(soft, w, 13, 8));
    expect(edgeContrast).toBeLessThan(centerContrast * 0.7);
  });

  it('produces deterministic frozen telemetry, FFmpeg filtergraph, and summary strings', () => {
    const w = 16;
    const h = 12;
    const src = createUniformFrame(w, h, 140, 140, 140, 255);

    const bypassTel = analyzeVideoOpticalVignetteSpotlightTelemetry(
      src,
      w,
      h,
      createBypassVideoOpticalVignetteSpotlightConfig(),
    );
    expect(Object.isFrozen(bypassTel)).toBe(true);
    expect(bypassTel.bypassed).toBe(true);
    expect(bypassTel.cornerAttenuationDb).toBe(0);
    expect(bypassTel.meanLumaDelta).toBe(0);
    expect(
      buildVideoOpticalVignetteSpotlightFiltergraph(
        createBypassVideoOpticalVignetteSpotlightConfig(),
      ),
    ).toBe('null');
    expect(
      summarizeVideoOpticalVignetteSpotlightConfig(
        createBypassVideoOpticalVignetteSpotlightConfig(),
      ),
    ).toBe('Bypass (no optical vignette or spotlight)');

    const anamorphicPreset = getVideoOpticalVignetteSpotlightPresetById('anamorphic-cinema-frame');
    expect(anamorphicPreset).not.toBeNull();
    const activeTel = analyzeVideoOpticalVignetteSpotlightTelemetry(
      src,
      w,
      h,
      anamorphicPreset?.config,
    );
    expect(Object.isFrozen(activeTel)).toBe(true);
    expect(activeTel.bypassed).toBe(false);
    expect(activeTel.mode).toBe('anamorphic-oval-falloff');
    expect(activeTel.cornerAttenuationDb).toBeLessThan(0);
    expect(activeTel.edgeSoftnessPx).toBeGreaterThan(0);
    expect(activeTel.radialCoveragePct).toBeGreaterThan(20);
    expect(activeTel.meanLumaDelta).toBeGreaterThan(1);

    const fg = buildVideoOpticalVignetteSpotlightFiltergraph(anamorphicPreset?.config);
    expect(fg).toContain('vignette=');
    expect(fg).toContain('mode=forward');
    expect(fg).toContain('gblur=sigma=');
    expect(fg).toContain('eq=brightness=');

    const summary = summarizeVideoOpticalVignetteSpotlightConfig(anamorphicPreset?.config);
    expect(summary).toContain('Anamorphic Oval Falloff');
    expect(summary).toContain('Vignette +58%');
    expect(summary).toContain('Mix 82%');
  });
});
