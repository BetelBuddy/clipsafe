/**
 * Pro-NLE Phase 126 — Pure Zero-Dep Video Cinema Day-for-Night, Moonlight Spectral Shift
 * & Practical Highlight Engine Unit Tests
 */
import { describe, expect, it } from 'vitest';
import {
  VIDEO_DAY_FOR_NIGHT_BOUNDS,
  VIDEO_DAY_FOR_NIGHT_MODES,
  VIDEO_DAY_FOR_NIGHT_PRESETS,
  VIDEO_DAY_FOR_NIGHT_PRESET_MAP,
  analyzeVideoDayForNightTelemetry,
  buildVideoDayForNightFiltergraph,
  createBypassVideoDayForNightConfig,
  getVideoDayForNightModeLabel,
  getVideoDayForNightPresetById,
  isVideoDayForNightBypassed,
  normalizeVideoDayForNightMode,
  processVideoDayForNightRgba,
  sanitizeVideoDayForNightConfig,
  summarizeVideoDayForNightConfig,
} from '@/lib/videoDayForNightMoonlightEngine';

function createDaylightSceneRgba(width: number, height: number): Uint8ClampedArray {
  const buf = new Uint8ClampedArray(width * height * 4);
  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      const idx = (y * width + x) * 4;
      if (y < height / 2) {
        // Upper frame: bright blue daytime sky
        buf[idx] = 95;
        buf[idx + 1] = 158;
        buf[idx + 2] = 238;
        buf[idx + 3] = 255;
      } else if (x >= Math.floor(width * 0.7)) {
        // Lower-right: bright warm practical streetlamp / window highlight
        buf[idx] = 248;
        buf[idx + 1] = 196;
        buf[idx + 2] = 72;
        buf[idx + 3] = 220;
      } else {
        // Lower-left: neutral sunlit concrete / foliage midtone
        buf[idx] = 140;
        buf[idx + 1] = 136;
        buf[idx + 2] = 128;
        buf[idx + 3] = 180;
      }
    }
  }
  return buf;
}

describe('Pro-NLE Phase 126 — videoDayForNightMoonlightEngine', () => {
  it('exports deeply frozen bounds, 4 switch-validated modes, and 4 ReadonlyMap-backed presets with prototype-safe lookup', () => {
    expect(Object.isFrozen(VIDEO_DAY_FOR_NIGHT_BOUNDS)).toBe(true);
    expect(Object.isFrozen(VIDEO_DAY_FOR_NIGHT_MODES)).toBe(true);
    expect(VIDEO_DAY_FOR_NIGHT_MODES).toEqual([
      'moonlight-cinema',
      'noir-sodium-street',
      'arctic-twilight-blue',
      'horror-desat-night',
    ]);
    expect(Object.isFrozen(VIDEO_DAY_FOR_NIGHT_PRESETS)).toBe(true);
    expect(VIDEO_DAY_FOR_NIGHT_PRESETS).toHaveLength(4);
    expect(VIDEO_DAY_FOR_NIGHT_PRESET_MAP.size).toBe(4);

    for (const preset of VIDEO_DAY_FOR_NIGHT_PRESETS) {
      expect(Object.isFrozen(preset)).toBe(true);
      expect(Object.isFrozen(preset.config)).toBe(true);
      expect(getVideoDayForNightPresetById(preset.id)).toBe(preset);
      expect(getVideoDayForNightModeLabel(preset.config.mode)).toBe(preset.label);
    }

    // Prototype-safe lookup
    expect(getVideoDayForNightPresetById('__proto__')).toBeNull();
    expect(getVideoDayForNightPresetById('constructor')).toBeNull();
    expect(getVideoDayForNightPresetById('prototype')).toBeNull();
    expect(getVideoDayForNightPresetById('unknown-night-preset')).toBeNull();

    // Switch-validated mode normalization
    expect(normalizeVideoDayForNightMode('noir-sodium-street')).toBe('noir-sodium-street');
    expect(normalizeVideoDayForNightMode('invalid-mode')).toBe('moonlight-cinema');
    expect(normalizeVideoDayForNightMode(undefined)).toBe('moonlight-cinema');
  });

  it('clamps non-finite and out-of-bounds values via sanitizeVideoDayForNightConfig and freezes output', () => {
    const bypass = createBypassVideoDayForNightConfig();
    expect(Object.isFrozen(bypass)).toBe(true);
    expect(bypass.enabled).toBe(false);
    expect(bypass.dryWetMix).toBe(0);
    expect(isVideoDayForNightBypassed(bypass)).toBe(true);
    expect(summarizeVideoDayForNightConfig(bypass)).toBe('Bypass (daylight untouched)');

    const sanitized = sanitizeVideoDayForNightConfig({
      enabled: true,
      mode: 'horror-desat-night',
      exposureEv: -99,
      moonlightTintStrength: 250,
      skyDarkenPct: -20,
      shadowCrushPct: Number.NaN,
      practicalWarmthPct: Number.POSITIVE_INFINITY,
      desaturationPct: 145,
      contrastBoostPct: -10,
      dryWetMix: 120,
    });
    expect(Object.isFrozen(sanitized)).toBe(true);
    expect(sanitized.mode).toBe('horror-desat-night');
    expect(sanitized.exposureEv).toBe(-4.0);
    expect(sanitized.moonlightTintStrength).toBe(100);
    expect(sanitized.skyDarkenPct).toBe(0);
    expect(sanitized.shadowCrushPct).toBe(0);
    expect(sanitized.practicalWarmthPct).toBe(0);
    expect(sanitized.desaturationPct).toBe(100);
    expect(sanitized.contrastBoostPct).toBe(0);
    expect(sanitized.dryWetMix).toBe(100);
  });

  it('returns an exact bit-identical non-mutating copy on bypass or invalid/empty buffers and preserves alpha verbatim', () => {
    const width = 12;
    const height = 8;
    const src = createDaylightSceneRgba(width, height);
    const snapshot = new Uint8ClampedArray(src);

    // Bypass copy
    const bypassed = processVideoDayForNightRgba(
      src,
      width,
      height,
      createBypassVideoDayForNightConfig(),
    );
    expect(bypassed).not.toBe(src);
    expect(Array.from(bypassed)).toEqual(Array.from(snapshot));
    expect(Array.from(src)).toEqual(Array.from(snapshot));

    // Empty / mismatched / zero-dim guards
    const empty = new Uint8ClampedArray(0);
    expect(Array.from(processVideoDayForNightRgba(empty, 0, 0, { enabled: true, dryWetMix: 100 }))).toEqual([]);
    const mismatched = processVideoDayForNightRgba(src, width + 1, height, {
      enabled: true,
      exposureEv: -2.0,
      dryWetMix: 100,
    });
    expect(Array.from(mismatched)).toEqual(Array.from(snapshot));

    // Active pass preserves alpha verbatim and never mutates input
    const noirPreset = getVideoDayForNightPresetById('noir-sodium-street');
    expect(noirPreset).not.toBeNull();
    const out = processVideoDayForNightRgba(src, width, height, noirPreset!.config);
    expect(Array.from(src)).toEqual(Array.from(snapshot));
    for (let i = 3; i < out.length; i += 4) {
      expect(out[i]).toBe(src[i]);
    }
  });

  it('darkens upper-frame blue sky, shifts neutral midtones toward cool moonlight, and preserves warm practical highlights', () => {
    const width = 16;
    const height = 12;
    const src = createDaylightSceneRgba(width, height);

    const noirPreset = getVideoDayForNightPresetById('noir-sodium-street')!;
    const out = processVideoDayForNightRgba(src, width, height, noirPreset.config);

    // Upper-frame blue sky pixel (row 1, col 2) is strongly darkened
    const skyIdx = (1 * width + 2) * 4;
    const skyLumaBefore = 0.2126 * src[skyIdx] + 0.7152 * src[skyIdx + 1] + 0.0722 * src[skyIdx + 2];
    const skyLumaAfter = 0.2126 * out[skyIdx] + 0.7152 * out[skyIdx + 1] + 0.0722 * out[skyIdx + 2];
    expect(skyLumaAfter).toBeLessThan(skyLumaBefore * 0.35);

    // Neutral midtone pixel (row 9, col 2) shifts cooler (B > R) and darker
    const midIdx = (9 * width + 2) * 4;
    expect(out[midIdx + 2]).toBeGreaterThan(out[midIdx]);
    expect(out[midIdx]).toBeLessThan(src[midIdx]);

    // Warm practical lamp pixel (row 9, col 14) stays warm (R > B) and brighter than neutral midtone
    const lampIdx = (9 * width + 14) * 4;
    expect(out[lampIdx]).toBeGreaterThan(out[lampIdx + 2]);
    expect(out[lampIdx]).toBeGreaterThan(out[midIdx] * 2);

    // Deterministic output across repeated invocations
    const outRepeat = processVideoDayForNightRgba(src, width, height, noirPreset.config);
    expect(Array.from(outRepeat)).toEqual(Array.from(out));
  });

  it('produces deterministic deeply frozen telemetry and accurate stop reduction / sky / practical percentages', () => {
    const width = 16;
    const height = 12;
    const src = createDaylightSceneRgba(width, height);

    const bypassTel = analyzeVideoDayForNightTelemetry(
      src,
      width,
      height,
      createBypassVideoDayForNightConfig(),
    );
    expect(Object.isFrozen(bypassTel)).toBe(true);
    expect(bypassTel.isBypassed).toBe(true);
    expect(bypassTel.estimatedStopReduction).toBe(0);
    expect(bypassTel.nightDepthIndex).toBe(0);

    const moonlightPreset = getVideoDayForNightPresetById('moonlight-cinema')!;
    const activeTel = analyzeVideoDayForNightTelemetry(src, width, height, moonlightPreset.config);
    expect(Object.isFrozen(activeTel)).toBe(true);
    expect(activeTel.isBypassed).toBe(false);
    expect(activeTel.mode).toBe('moonlight-cinema');
    expect(activeTel.modeLabel).toBe('Moonlight Cinema');
    expect(activeTel.pixelCount).toBe(width * height);
    expect(activeTel.avgLumaAfter).toBeLessThan(activeTel.avgLumaBefore);
    expect(activeTel.estimatedStopReduction).toBeGreaterThan(1.0);
    expect(activeTel.skyDarkenedPixelPct).toBeGreaterThan(30);
    expect(activeTel.practicalPreservedPixelPct).toBeGreaterThan(5);
    expect(activeTel.nightDepthIndex).toBeGreaterThan(40);
    expect(activeTel.effectiveMixPct).toBe(moonlightPreset.config.dryWetMix);
  });

  it('builds deterministic injection-safe FFmpeg filtergraphs and concise summaries across all 4 modes', () => {
    expect(buildVideoDayForNightFiltergraph(createBypassVideoDayForNightConfig())).toBe('null');

    for (const preset of VIDEO_DAY_FOR_NIGHT_PRESETS) {
      const fg = buildVideoDayForNightFiltergraph(preset.config);
      expect(fg).toContain('eq=');
      expect(fg).toContain('colorbalance=');
      expect(fg).toContain('hue=');
      expect(fg).toContain('curves=');
      expect(fg).not.toMatch(/[;`$|\n\r]/);

      const summary = summarizeVideoDayForNightConfig(preset.config);
      expect(summary).toContain(preset.label);
      expect(summary).toContain('EV');
      expect(summary).toContain('Tint');
      expect(summary).toContain('Mix');
    }
  });
});
