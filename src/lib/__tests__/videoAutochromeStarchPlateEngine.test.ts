import { describe, expect, it } from 'vitest';
import {
  VIDEO_AUTOCHROME_STARCH_PLATE_BOUNDS,
  VIDEO_AUTOCHROME_STARCH_PLATE_MODES,
  VIDEO_AUTOCHROME_STARCH_PLATE_PRESETS,
  analyzeVideoAutochromeStarchPlateTelemetry,
  applyVideoAutochromeStarchPlateToRgba,
  buildVideoAutochromeStarchPlateCssFilter,
  buildVideoAutochromeStarchPlateFiltergraph,
  createBypassVideoAutochromeStarchPlateConfig,
  getVideoAutochromeStarchPlateLiveStatus,
  getVideoAutochromeStarchPlateModeLabel,
  getVideoAutochromeStarchPlatePresetById,
  isVideoAutochromeStarchPlateBypassed,
  sanitizeVideoAutochromeStarchPlateConfig,
  sanitizeVideoAutochromeStarchPlateMode,
  summarizeVideoAutochromeStarchPlateConfig,
} from '@/lib/videoAutochromeStarchPlateEngine';

function createSyntheticFrame(width: number, height: number): Uint8ClampedArray {
  const buf = new Uint8ClampedArray(width * height * 4);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const idx = (y * width + x) * 4;
      buf[idx] = Math.min(255, Math.round((x / Math.max(1, width - 1)) * 220 + 25));
      buf[idx + 1] = Math.min(255, Math.round((y / Math.max(1, height - 1)) * 180 + 40));
      buf[idx + 2] = Math.min(255, Math.round(((width - 1 - x) / Math.max(1, width - 1)) * 200 + 30));
      buf[idx + 3] = (x + y) % 2 === 0 ? 255 : 197;
    }
  }
  return buf;
}

describe('Pro-NLE Phase 152 — videoAutochromeStarchPlateEngine', () => {
  it('exposes deeply frozen modes, bounds, presets, and prototype-safe ReadonlyMap preset lookup', () => {
    expect(Object.isFrozen(VIDEO_AUTOCHROME_STARCH_PLATE_MODES)).toBe(true);
    expect(VIDEO_AUTOCHROME_STARCH_PLATE_MODES).toHaveLength(4);
    expect(Object.isFrozen(VIDEO_AUTOCHROME_STARCH_PLATE_BOUNDS)).toBe(true);
    expect(Object.isFrozen(VIDEO_AUTOCHROME_STARCH_PLATE_PRESETS)).toBe(true);
    expect(VIDEO_AUTOCHROME_STARCH_PLATE_PRESETS).toHaveLength(4);

    for (const mode of VIDEO_AUTOCHROME_STARCH_PLATE_MODES) {
      expect(sanitizeVideoAutochromeStarchPlateMode(mode)).toBe(mode);
      expect(getVideoAutochromeStarchPlateModeLabel(mode).length).toBeGreaterThan(5);
    }
    expect(sanitizeVideoAutochromeStarchPlateMode('invalid-mode')).toBe('lumiere-1907-plate');

    for (const preset of VIDEO_AUTOCHROME_STARCH_PLATE_PRESETS) {
      expect(Object.isFrozen(preset)).toBe(true);
      expect(Object.isFrozen(preset.config)).toBe(true);
      expect(preset.description.length).toBeGreaterThan(40);
      expect(getVideoAutochromeStarchPlatePresetById(preset.id)).toBe(preset);
    }

    expect(getVideoAutochromeStarchPlatePresetById('constructor')).toBeUndefined();
    expect(getVideoAutochromeStarchPlatePresetById('__proto__')).toBeUndefined();
    expect(getVideoAutochromeStarchPlatePresetById('nonexistent')).toBeUndefined();
  });

  it('clamps non-finite and out-of-range inputs and guarantees bit-identical non-mutating bypass', () => {
    const clamped = sanitizeVideoAutochromeStarchPlateConfig({
      enabled: true,
      mode: 'unknown' as never,
      starchMosaicDensity: Number.POSITIVE_INFINITY,
      grainClumpScale: 99,
      orthoRedRolloff: -25,
      plateHalationVignette: Number.NaN,
      silverDensityCurve: 180,
      highlightBloom: -5,
      mix: 250,
    });

    expect(Object.isFrozen(clamped)).toBe(true);
    expect(clamped.mode).toBe('lumiere-1907-plate');
    expect(clamped.starchMosaicDensity).toBe(0);
    expect(clamped.grainClumpScale).toBe(4);
    expect(clamped.orthoRedRolloff).toBe(0);
    expect(clamped.plateHalationVignette).toBe(0);
    expect(clamped.silverDensityCurve).toBe(100);
    expect(clamped.highlightBloom).toBe(0);
    expect(clamped.mix).toBe(100);

    const bypass = createBypassVideoAutochromeStarchPlateConfig();
    expect(isVideoAutochromeStarchPlateBypassed(bypass)).toBe(true);
    expect(buildVideoAutochromeStarchPlateCssFilter(bypass)).toBe('none');
    expect(buildVideoAutochromeStarchPlateFiltergraph(bypass)).toBe('null');
    expect(summarizeVideoAutochromeStarchPlateConfig(bypass)).toBe('Autochrome Lumière Plate · Bypass');
    expect(getVideoAutochromeStarchPlateLiveStatus(bypass)).toBe('Autochrome Lumière Plate · Bypass');

    const telemetry = analyzeVideoAutochromeStarchPlateTelemetry(bypass);
    expect(Object.isFrozen(telemetry)).toBe(true);
    expect(telemetry.bypassed).toBe(true);
    expect(telemetry.starchMosaicContrastIndex).toBe(0);

    const src = createSyntheticFrame(8, 6);
    const snapshot = new Uint8ClampedArray(src);
    const out = applyVideoAutochromeStarchPlateToRgba(src, 8, 6, bypass);
    expect(out).not.toBe(src);
    expect(Array.from(out)).toEqual(Array.from(snapshot));
    expect(Array.from(src)).toEqual(Array.from(snapshot));
  });

  it('produces deterministic starch-grain mosaic output, supports ROI, preserves alpha, and responds to presets', () => {
    const src = createSyntheticFrame(12, 8);
    const snapshot = new Uint8ClampedArray(src);
    const lumiere = getVideoAutochromeStarchPlatePresetById('lumiere_1907_glass_plate')!;
    const ortho = getVideoAutochromeStarchPlatePresetById('orthochromatic_silver_gelatin_tint')!;

    const outA = applyVideoAutochromeStarchPlateToRgba(src, 12, 8, lumiere.config);
    const outB = applyVideoAutochromeStarchPlateToRgba(src, 12, 8, lumiere.config);
    expect(Array.from(outA)).toEqual(Array.from(outB));
    expect(Array.from(src)).toEqual(Array.from(snapshot));

    let rgbDiffCount = 0;
    for (let i = 0; i < src.length; i += 4) {
      if (outA[i] !== src[i] || outA[i + 1] !== src[i + 1] || outA[i + 2] !== src[i + 2]) {
        rgbDiffCount++;
      }
      expect(outA[i + 3]).toBe(src[i + 3]);
    }
    expect(rgbDiffCount).toBeGreaterThan(0);

    // ROI processing leaves pixels outside ROI bit-identical
    const roiOut = applyVideoAutochromeStarchPlateToRgba(src, 12, 8, lumiere.config, {
      x: 4,
      y: 2,
      width: 4,
      height: 4,
    });
    expect(roiOut[0]).toBe(src[0]);
    expect(roiOut[1]).toBe(src[1]);
    expect(roiOut[2]).toBe(src[2]);
    expect(roiOut[3]).toBe(src[3]);

    // Orthochromatic preset darkens pure red more than default Lumière preset
    const redPixel = new Uint8ClampedArray([230, 30, 30, 255]);
    const lumiereRed = applyVideoAutochromeStarchPlateToRgba(redPixel, 1, 1, lumiere.config);
    const orthoRed = applyVideoAutochromeStarchPlateToRgba(redPixel, 1, 1, ortho.config);
    expect(orthoRed[0]).toBeLessThan(lumiereRed[0]);
    expect(orthoRed[3]).toBe(255);
  });

  it('computes bounded telemetry, mosaic split diagnostics, CSS preview, and FFmpeg filtergraphs', () => {
    const pointillist = getVideoAutochromeStarchPlatePresetById('high_density_pointillist_screen')!;
    const telemetry = analyzeVideoAutochromeStarchPlateTelemetry(pointillist.config);
    expect(telemetry.bypassed).toBe(false);
    expect(telemetry.starchMosaicContrastIndex).toBeGreaterThan(50);
    expect(telemetry.chromaticPurity).toBeGreaterThanOrEqual(20);
    expect(telemetry.chromaticPurity).toBeLessThanOrEqual(100);
    expect(telemetry.orthochromaticLumaBalance).toBeGreaterThanOrEqual(0.5);
    expect(telemetry.orthochromaticLumaBalance).toBeLessThanOrEqual(1.5);
    expect(telemetry.effectiveOpticalDensity).toBeGreaterThan(1.2);
    expect(telemetry.plateVignetteStops).toBeGreaterThan(0);

    const splitConfig = sanitizeVideoAutochromeStarchPlateConfig({
      ...pointillist.config,
      showMosaicSplit: true,
    });
    const status = summarizeVideoAutochromeStarchPlateConfig(splitConfig);
    expect(status).toContain('Pointillist Micro-Screen');
    expect(status).toContain('Starch 90%');
    expect(status).toContain('Mosaic Split');

    const css = buildVideoAutochromeStarchPlateCssFilter(pointillist.config);
    expect(css).toContain('sepia(');
    expect(css).toContain('contrast(');

    const fg = buildVideoAutochromeStarchPlateFiltergraph(pointillist.config);
    expect(fg).toContain('colorchannelmixer=');
    expect(fg).toContain('eq=');
    expect(fg).toContain('noise=');
    expect(fg).toContain('vignette=');
  });
});
