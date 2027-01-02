import { describe, expect, it } from 'vitest';
import {
  VIDEO_DAGUERREOTYPE_SILVER_PLATE_BOUNDS,
  VIDEO_DAGUERREOTYPE_SILVER_PLATE_MODES,
  VIDEO_DAGUERREOTYPE_SILVER_PLATE_PRESETS,
  VIDEO_DAGUERREOTYPE_SILVER_PLATE_PRESET_MAP,
  analyzeVideoDaguerreotypeSilverPlateTelemetry,
  buildVideoDaguerreotypeSilverPlateCssFilter,
  buildVideoDaguerreotypeSilverPlateFiltergraph,
  createBypassVideoDaguerreotypeSilverPlateConfig,
  getVideoDaguerreotypeSilverPlateLiveStatus,
  getVideoDaguerreotypeSilverPlateModeLabel,
  getVideoDaguerreotypeSilverPlatePresetById,
  isVideoDaguerreotypeSilverPlateBypassed,
  processVideoDaguerreotypeSilverPlateRgba,
  sanitizeVideoDaguerreotypeSilverPlateConfig,
  summarizeVideoDaguerreotypeSilverPlateConfig,
} from '@/lib/videoDaguerreotypeSilverPlateEngine';

function createTestFrame(width: number, height: number): Uint8ClampedArray {
  const rgba = new Uint8ClampedArray(width * height * 4);
  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      const idx = (y * width + x) * 4;
      const checker = ((x >> 1) + (y >> 1)) % 2 === 0 ? 225 : 35;
      rgba[idx] = Math.min(255, Math.round((x / Math.max(1, width - 1)) * 200 + checker * 0.25));
      rgba[idx + 1] = Math.min(255, Math.round((y / Math.max(1, height - 1)) * 170 + checker * 0.3));
      rgba[idx + 2] = checker;
      rgba[idx + 3] = ((x * 5 + y * 3) % 200) + 55;
    }
  }
  return rgba;
}

describe('Pro-NLE Phase 156 — videoDaguerreotypeSilverPlateEngine', () => {
  it('deeply freezes constants, presets, configs, telemetry, and uses prototype-safe ReadonlyMap preset lookup', () => {
    expect(Object.isFrozen(VIDEO_DAGUERREOTYPE_SILVER_PLATE_MODES)).toBe(true);
    expect(VIDEO_DAGUERREOTYPE_SILVER_PLATE_MODES).toHaveLength(4);
    expect(Object.isFrozen(VIDEO_DAGUERREOTYPE_SILVER_PLATE_BOUNDS)).toBe(true);
    expect(Object.isFrozen(VIDEO_DAGUERREOTYPE_SILVER_PLATE_PRESETS)).toBe(true);
    expect(VIDEO_DAGUERREOTYPE_SILVER_PLATE_PRESETS).toHaveLength(4);
    expect(VIDEO_DAGUERREOTYPE_SILVER_PLATE_PRESET_MAP.size).toBe(4);

    for (const preset of VIDEO_DAGUERREOTYPE_SILVER_PLATE_PRESETS) {
      expect(Object.isFrozen(preset)).toBe(true);
      expect(Object.isFrozen(preset.config)).toBe(true);
      expect(getVideoDaguerreotypeSilverPlatePresetById(preset.id)).toBe(preset);
    }

    // Prototype-pollution safety
    expect(getVideoDaguerreotypeSilverPlatePresetById('__proto__')).toBeUndefined();
    expect(getVideoDaguerreotypeSilverPlatePresetById('constructor')).toBeUndefined();
    expect(getVideoDaguerreotypeSilverPlatePresetById('toString')).toBeUndefined();

    // Non-finite sanitization & mode switch validation
    const sanitized = sanitizeVideoDaguerreotypeSilverPlateConfig({
      enabled: true,
      mode: 'invalid-mode' as never,
      silverReflectivity: Number.NaN,
      specularAngleShift: -999,
      orthoBlueWeight: Number.POSITIVE_INFINITY,
      buffingStriations: -30,
      copperEdgeTarnish: 180,
      highlightHalation: 45,
      mix: 120,
      showSpecularMap: false,
    });
    expect(Object.isFrozen(sanitized)).toBe(true);
    expect(sanitized.mode).toBe('mercury-vapor-mirror');
    expect(sanitized.silverReflectivity).toBe(0);
    expect(sanitized.specularAngleShift).toBe(-100);
    expect(sanitized.orthoBlueWeight).toBe(0);
    expect(sanitized.buffingStriations).toBe(0);
    expect(sanitized.copperEdgeTarnish).toBe(100);
    expect(sanitized.highlightHalation).toBe(45);
    expect(sanitized.mix).toBe(100);

    for (const mode of VIDEO_DAGUERREOTYPE_SILVER_PLATE_MODES) {
      expect(getVideoDaguerreotypeSilverPlateModeLabel(mode).length).toBeGreaterThan(4);
    }
  });

  it('guarantees exact bit-identical non-mutating bypass when disabled or mix <= 0', () => {
    const src = createTestFrame(16, 12);
    const snapshot = new Uint8ClampedArray(src);
    const bypass = createBypassVideoDaguerreotypeSilverPlateConfig();

    expect(isVideoDaguerreotypeSilverPlateBypassed(bypass)).toBe(true);
    expect(buildVideoDaguerreotypeSilverPlateFiltergraph(bypass)).toBe('null');
    expect(buildVideoDaguerreotypeSilverPlateCssFilter(bypass)).toBe('none');
    expect(summarizeVideoDaguerreotypeSilverPlateConfig(bypass)).toContain('Bypass');
    expect(getVideoDaguerreotypeSilverPlateLiveStatus(bypass)).toContain('Bypass');

    const out = processVideoDaguerreotypeSilverPlateRgba(src, 16, 12, bypass);
    expect(out).not.toBe(src);
    expect(out).toEqual(snapshot);
    expect(src).toEqual(snapshot);

    const mixZero = sanitizeVideoDaguerreotypeSilverPlateConfig({
      ...VIDEO_DAGUERREOTYPE_SILVER_PLATE_PRESETS[0].config,
      mix: 0,
    });
    expect(isVideoDaguerreotypeSilverPlateBypassed(mixZero)).toBe(true);
    expect(processVideoDaguerreotypeSilverPlateRgba(src, 16, 12, mixZero)).toEqual(snapshot);
  });

  it('processes silver-plate orthochromatic toning, specular angle-shift, ROI, diagnostic map, preserves alpha verbatim, and is 100% deterministic', () => {
    const width = 24;
    const height = 18;
    const src = createTestFrame(width, height);
    const snapshot = new Uint8ClampedArray(src);
    const preset = getVideoDaguerreotypeSilverPlatePresetById('paris_1839_mercury_mirror')!;

    const outA = processVideoDaguerreotypeSilverPlateRgba(src, width, height, preset.config);
    const outB = processVideoDaguerreotypeSilverPlateRgba(src, width, height, preset.config);

    // Input immutability + exact determinism
    expect(src).toEqual(snapshot);
    expect(outA).toEqual(outB);
    expect(outA).not.toEqual(src);

    // Alpha preserved verbatim on every pixel
    for (let i = 3; i < outA.length; i += 4) {
      expect(outA[i]).toBe(src[i]);
    }

    // Reversing specular viewing angle alters output distinctly
    const reversedAngleOut = processVideoDaguerreotypeSilverPlateRgba(src, width, height, {
      ...preset.config,
      specularAngleShift: -65,
    });
    expect(reversedAngleOut).not.toEqual(outA);

    // ROI support: pixels outside ROI stay untouched
    const roiOut = processVideoDaguerreotypeSilverPlateRgba(src, width, height, preset.config, {
      x: 10,
      y: 6,
      width: 8,
      height: 6,
    });
    expect(roiOut[0]).toBe(src[0]);
    expect(roiOut[1]).toBe(src[1]);
    expect(roiOut[2]).toBe(src[2]);

    // Diagnostic Specular Map alters output distinctly
    const mapOut = processVideoDaguerreotypeSilverPlateRgba(src, width, height, {
      ...preset.config,
      showSpecularMap: true,
    });
    expect(mapOut).not.toEqual(outA);
  });

  it('produces frozen bounded telemetry, CSS preview filter, and safe FFmpeg filtergraph across all presets', () => {
    for (const preset of VIDEO_DAGUERREOTYPE_SILVER_PLATE_PRESETS) {
      const telemetry = analyzeVideoDaguerreotypeSilverPlateTelemetry(preset.config);
      expect(Object.isFrozen(telemetry)).toBe(true);
      expect(telemetry.bypassed).toBe(false);
      expect(telemetry.silverReflectivityIndex).toBeGreaterThan(0);
      expect(telemetry.silverReflectivityIndex).toBeLessThanOrEqual(100);
      expect(telemetry.specularInversionPct).toBeGreaterThan(0);
      expect(telemetry.specularInversionPct).toBeLessThanOrEqual(100);
      expect(telemetry.orthoBlueShiftNm).toBeGreaterThan(0);
      expect(telemetry.orthoBlueShiftNm).toBeLessThanOrEqual(120);
      expect(telemetry.buffingDensityLpm).toBeGreaterThan(0);
      expect(telemetry.buffingDensityLpm).toBeLessThanOrEqual(120);
      expect(telemetry.copperTarnishStops).toBeGreaterThan(0);
      expect(telemetry.copperTarnishStops).toBeLessThanOrEqual(2.6);

      const css = buildVideoDaguerreotypeSilverPlateCssFilter(preset.config);
      expect(css).toContain('grayscale(');
      expect(css).toContain('contrast(');

      const fg = buildVideoDaguerreotypeSilverPlateFiltergraph(preset.config);
      expect(fg).toContain('colorchannelmixer=');
      expect(fg).toContain('eq=');
      expect(fg).toContain('vignette=');
      expect(fg).not.toMatch(/NaN|Infinity|undefined/);

      const status = getVideoDaguerreotypeSilverPlateLiveStatus(preset.config);
      expect(status).toContain('Daguerreotype');
      expect(status).toContain(getVideoDaguerreotypeSilverPlateModeLabel(preset.config.mode));
    }
  });
});
