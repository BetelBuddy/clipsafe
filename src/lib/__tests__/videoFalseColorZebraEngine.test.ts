/**
 * Pro-NLE Phase 80: Pure Zero-Dep Video False-Color IRE Exposure,
 * Focus Peaking & Zebra Clipping Overlay Engine unit tests.
 */
import { describe, expect, it } from 'vitest';
import {
  VIDEO_FALSE_COLOR_ZEBRA_PRESETS,
  VIDEO_FALSE_COLOR_ZEBRA_PRESET_MAP,
  analyzeVideoExposureZones,
  applyVideoFalseColorZebraToRgba,
  createBypassVideoFalseColorZebraConfig,
  getVideoFalseColorZebraPresetById,
  mapIreToFalseColorRgb,
  normalizeFocusPeakingColor,
  normalizeVideoFalseColorZebraConfig,
  normalizeVideoFalseColorZebraMode,
  summarizeVideoFalseColorZebraConfig,
} from '@/lib/videoFalseColorZebraEngine';

describe('videoFalseColorZebraEngine (Pro-NLE Phase 80)', () => {
  it('exposes 4 deeply frozen presets with prototype-safe ReadonlyMap lookup', () => {
    expect(VIDEO_FALSE_COLOR_ZEBRA_PRESETS).toHaveLength(4);
    expect(Object.isFrozen(VIDEO_FALSE_COLOR_ZEBRA_PRESETS)).toBe(true);
    expect(VIDEO_FALSE_COLOR_ZEBRA_PRESET_MAP.size).toBe(4);

    for (const preset of VIDEO_FALSE_COLOR_ZEBRA_PRESETS) {
      expect(Object.isFrozen(preset)).toBe(true);
      expect(Object.isFrozen(preset.config)).toBe(true);
      expect(getVideoFalseColorZebraPresetById(preset.id)).toBe(preset);
    }

    // Prototype-safe fallback
    expect(getVideoFalseColorZebraPresetById('__proto__').id).toBe('atomos-ire-false-color');
    expect(getVideoFalseColorZebraPresetById('constructor').id).toBe('atomos-ire-false-color');
    expect(getVideoFalseColorZebraPresetById('unknown-preset').id).toBe('atomos-ire-false-color');
    expect(getVideoFalseColorZebraPresetById(null).id).toBe('atomos-ire-false-color');
  });

  it('normalizes modes, peaking colors, and non-finite numeric bounds safely', () => {
    expect(normalizeVideoFalseColorZebraMode('ire-false-color')).toBe('ire-false-color');
    expect(normalizeVideoFalseColorZebraMode('zebra-highlight-clip')).toBe('zebra-highlight-clip');
    expect(normalizeVideoFalseColorZebraMode('focus-peaking-edge')).toBe('focus-peaking-edge');
    expect(normalizeVideoFalseColorZebraMode('skin-tone-ire-band')).toBe('skin-tone-ire-band');
    expect(normalizeVideoFalseColorZebraMode('__proto__')).toBe('ire-false-color');

    expect(normalizeFocusPeakingColor('red')).toBe('red');
    expect(normalizeFocusPeakingColor('green')).toBe('green');
    expect(normalizeFocusPeakingColor('cyan')).toBe('cyan');
    expect(normalizeFocusPeakingColor('yellow')).toBe('yellow');
    expect(normalizeFocusPeakingColor('invalid')).toBe('red');

    const normalized = normalizeVideoFalseColorZebraConfig({
      enabled: true,
      mode: 'zebra-highlight-clip',
      zebraIre: Number.NaN,
      shadowClipIre: Number.POSITIVE_INFINITY,
      peakingThreshold: -50,
      peakingColor: 'cyan',
      overlayOpacity: 250,
    });
    expect(Object.isFrozen(normalized)).toBe(true);
    expect(normalized.zebraIre).toBe(95);
    expect(normalized.shadowClipIre).toBe(5);
    expect(normalized.peakingThreshold).toBe(5);
    expect(normalized.peakingColor).toBe('cyan');
    expect(normalized.overlayOpacity).toBe(100);
  });

  it('preserves bit-identical bypass and alpha verbatim without mutating input buffer', () => {
    const src = new Uint8ClampedArray([
      12, 34, 56, 77,
      128, 128, 128, 199,
      250, 250, 250, 255,
      5, 5, 5, 0,
    ]);
    const snapshot = new Uint8ClampedArray(src);

    const bypassOut = applyVideoFalseColorZebraToRgba(
      src,
      2,
      2,
      createBypassVideoFalseColorZebraConfig(),
    );
    expect(bypassOut).toEqual(snapshot);
    expect(bypassOut).not.toBe(src);
    expect(src).toEqual(snapshot);

    // Zero opacity also yields exact bypass
    const zeroOpacityOut = applyVideoFalseColorZebraToRgba(src, 2, 2, {
      enabled: true,
      mode: 'ire-false-color',
      overlayOpacity: 0,
    });
    expect(zeroOpacityOut).toEqual(snapshot);

    // Every active mode preserves alpha verbatim and leaves src untouched
    for (const preset of VIDEO_FALSE_COLOR_ZEBRA_PRESETS) {
      const processed = applyVideoFalseColorZebraToRgba(src, 2, 2, preset.config);
      expect(processed[3]).toBe(77);
      expect(processed[7]).toBe(199);
      expect(processed[11]).toBe(255);
      expect(processed[15]).toBe(0);
      expect(src).toEqual(snapshot);
    }
  });

  it('maps 10-zone IRE false-color palette and skin-tone IRE band accurately', () => {
    // Crushed black (~1 IRE) -> deep violet, middle gray (~43 IRE) -> green, skin (~65 IRE) -> pink, clip (>= 95 IRE) -> crimson
    expect(mapIreToFalseColorRgb(1)).toEqual([92, 0, 148]);
    expect(mapIreToFalseColorRgb(4)).toEqual([138, 28, 212]);
    expect(mapIreToFalseColorRgb(43)).toEqual([32, 196, 72]);
    expect(mapIreToFalseColorRgb(65)).toEqual([244, 130, 186]);
    expect(mapIreToFalseColorRgb(98)).toEqual([224, 20, 36]);

    // 2x1 frame: pixel 0 at ~65 IRE (skin band), pixel 1 at ~20 IRE (out-of-band)
    const frame = new Uint8ClampedArray([
      166, 166, 166, 255,
      80, 40, 20, 200,
    ]);
    const skinOut = applyVideoFalseColorZebraToRgba(frame, 2, 1, {
      enabled: true,
      mode: 'skin-tone-ire-band',
      overlayOpacity: 100,
    });
    // Pixel 0 highlighted in warm pink/amber
    expect(skinOut[0]).toBe(244);
    expect(skinOut[1]).toBe(136);
    expect(skinOut[2]).toBe(172);
    expect(skinOut[3]).toBe(255);
    // Pixel 1 rendered as Rec.709 monochrome (R === G === B)
    expect(skinOut[4]).toBe(skinOut[5]);
    expect(skinOut[5]).toBe(skinOut[6]);
    expect(skinOut[7]).toBe(200);
  });

  it('renders deterministic diagonal zebra stripes and Sobel focus peaking edges', () => {
    // 8x1 clipped white strip for zebra mode
    const whiteStrip = new Uint8ClampedArray(8 * 4);
    for (let x = 0; x < 8; x += 1) {
      whiteStrip[x * 4] = 250;
      whiteStrip[x * 4 + 1] = 250;
      whiteStrip[x * 4 + 2] = 250;
      whiteStrip[x * 4 + 3] = 255;
    }
    const zebraOut = applyVideoFalseColorZebraToRgba(whiteStrip, 8, 1, {
      enabled: true,
      mode: 'zebra-highlight-clip',
      zebraIre: 95,
      shadowClipIre: 5,
      overlayOpacity: 100,
    });
    // (x + 0) % 8 < 4 -> 255, >= 4 -> 20
    expect(zebraOut[0]).toBe(255);
    expect(zebraOut[4 * 4]).toBe(20);

    // 4x4 frame with sharp vertical black-to-white edge in the middle
    const edgeFrame = new Uint8ClampedArray(4 * 4 * 4);
    for (let y = 0; y < 4; y += 1) {
      for (let x = 0; x < 4; x += 1) {
        const idx = (y * 4 + x) * 4;
        const v = x < 2 ? 0 : 255;
        edgeFrame[idx] = v;
        edgeFrame[idx + 1] = v;
        edgeFrame[idx + 2] = v;
        edgeFrame[idx + 3] = 255;
      }
    }
    const peakOut = applyVideoFalseColorZebraToRgba(edgeFrame, 4, 4, {
      enabled: true,
      mode: 'focus-peaking-edge',
      peakingThreshold: 25,
      peakingColor: 'green',
      monochromeBackground: true,
      overlayOpacity: 100,
    });
    // Center edge pixel (x=1, y=1) should be tinted green [34, 238, 102]
    const edgeIdx = (1 * 4 + 1) * 4;
    expect(peakOut[edgeIdx]).toBe(34);
    expect(peakOut[edgeIdx + 1]).toBe(238);
    expect(peakOut[edgeIdx + 2]).toBe(102);
  });

  it('analyzes Rec.709 exposure zones and builds concise status summaries', () => {
    // 4 pixels: 0 IRE (crush), 40 IRE (midtone), 60 IRE (skin + midtone), 100 IRE (clip)
    const frame = new Uint8ClampedArray([
      0, 0, 0, 255,
      102, 102, 102, 255,
      153, 153, 153, 255,
      255, 255, 255, 255,
    ]);
    const zones = analyzeVideoExposureZones(frame, 4, 1, {
      enabled: true,
      zebraIre: 95,
      shadowClipIre: 5,
    });
    expect(Object.isFrozen(zones)).toBe(true);
    expect(zones.meanIre).toBe(50);
    expect(zones.shadowCrushPct).toBe(25);
    expect(zones.midtonePct).toBe(50);
    expect(zones.skinZonePct).toBe(25);
    expect(zones.highlightClipPct).toBe(25);
    expect(zones.peakIre).toBe(100);

    // Empty buffer safely returns zeroed frozen metrics
    const emptyZones = analyzeVideoExposureZones(new Uint8ClampedArray(0), 0, 0);
    expect(emptyZones.meanIre).toBe(0);
    expect(emptyZones.peakIre).toBe(0);

    expect(summarizeVideoFalseColorZebraConfig(createBypassVideoFalseColorZebraConfig())).toBe(
      'Bypass (no exposure overlay)',
    );
    const summary = summarizeVideoFalseColorZebraConfig(
      getVideoFalseColorZebraPresetById('broadcast-zebra-95').config,
      zones,
    );
    expect(summary).toContain('Zebra Clipping');
    expect(summary).toContain('Zebra 95 IRE');
    expect(summary).toContain('Mean 50.0 IRE');
    expect(summary).toContain('Clip 25.0%');
  });
});
