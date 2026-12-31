/**
 * Pro-NLE Phase 90 — Unit tests for pure zero-dependency Video Graduated ND Filter,
 * Radial Spot-Exposure & Horizon Sky-Darkener Engine (`src/lib/videoGraduatedNdEngine.ts`).
 */
import { describe, expect, it } from 'vitest';
import {
  DEFAULT_VIDEO_GRADUATED_ND_CONFIG,
  VIDEO_GRADUATED_ND_PRESETS,
  VIDEO_GRADUATED_ND_PRESET_MAP,
  analyzeVideoGraduatedNdTelemetry,
  applyVideoGraduatedNdToRgba,
  buildVideoGraduatedNdFiltergraph,
  createBypassVideoGraduatedNdConfig,
  getVideoGraduatedNdModeLabel,
  getVideoGraduatedNdPresetById,
  normalizeVideoGraduatedNdConfig,
  normalizeVideoGraduatedNdMode,
  summarizeVideoGraduatedNdConfig,
} from '@/lib/videoGraduatedNdEngine';

function createUniformRgba(width: number, height: number, r: number, g: number, b: number, a = 200) {
  const out = new Uint8ClampedArray(width * height * 4);
  for (let i = 0; i < out.length; i += 4) {
    out[i] = r;
    out[i + 1] = g;
    out[i + 2] = b;
    out[i + 3] = a;
  }
  return out;
}

describe('Pro-NLE Phase 90 — Video Graduated ND Filter, Radial Spot-Exposure & Sky-Darkener Engine', () => {
  it('validates all 4 modes, deeply freezes presets, and provides prototype-safe ReadonlyMap lookup', () => {
    expect(normalizeVideoGraduatedNdMode('linear-horizon-nd')).toBe('linear-horizon-nd');
    expect(normalizeVideoGraduatedNdMode('dual-split-nd')).toBe('dual-split-nd');
    expect(normalizeVideoGraduatedNdMode('radial-spot-exposure')).toBe('radial-spot-exposure');
    expect(normalizeVideoGraduatedNdMode('sky-tint-gradient')).toBe('sky-tint-gradient');
    expect(normalizeVideoGraduatedNdMode('unknown-mode')).toBe('linear-horizon-nd');
    expect(normalizeVideoGraduatedNdMode('__proto__')).toBe('linear-horizon-nd');

    expect(getVideoGraduatedNdModeLabel('linear-horizon-nd')).toBe('Linear Horizon ND');
    expect(getVideoGraduatedNdModeLabel('dual-split-nd')).toBe('Dual Split ND');
    expect(getVideoGraduatedNdModeLabel('radial-spot-exposure')).toBe('Radial Spot Exposure');
    expect(getVideoGraduatedNdModeLabel('sky-tint-gradient')).toBe('Sky Tint Gradient');

    expect(VIDEO_GRADUATED_ND_PRESETS).toHaveLength(4);
    expect(Object.isFrozen(VIDEO_GRADUATED_ND_PRESETS)).toBe(true);
    expect(Object.isFrozen(DEFAULT_VIDEO_GRADUATED_ND_CONFIG)).toBe(true);
    expect(VIDEO_GRADUATED_ND_PRESET_MAP.size).toBe(4);

    for (const preset of VIDEO_GRADUATED_ND_PRESETS) {
      expect(Object.isFrozen(preset)).toBe(true);
      expect(Object.isFrozen(preset.config)).toBe(true);
      expect(getVideoGraduatedNdPresetById(preset.id)).toBe(preset);
    }

    // Prototype-safe null returns for unknown / prototype keys
    expect(getVideoGraduatedNdPresetById('__proto__')).toBeNull();
    expect(getVideoGraduatedNdPresetById('constructor')).toBeNull();
    expect(getVideoGraduatedNdPresetById('toString')).toBeNull();
    expect(getVideoGraduatedNdPresetById('nonexistent')).toBeNull();
    expect(getVideoGraduatedNdPresetById(42)).toBeNull();
  });

  it('clamps out-of-range and non-finite config values safely', () => {
    const normalized = normalizeVideoGraduatedNdConfig({
      enabled: true,
      mode: 'radial-spot-exposure',
      exposureEv: -99,
      feather: 500,
      angleDeg: 720,
      offsetPct: -200,
      tintWarmth: Number.NaN,
      invertMask: true,
      showMask: false,
      mix: 250,
    });

    expect(Object.isFrozen(normalized)).toBe(true);
    expect(normalized.enabled).toBe(true);
    expect(normalized.mode).toBe('radial-spot-exposure');
    expect(normalized.exposureEv).toBe(-4);
    expect(normalized.feather).toBe(100);
    expect(normalized.angleDeg).toBe(180);
    expect(normalized.offsetPct).toBe(-50);
    expect(normalized.tintWarmth).toBe(0);
    expect(normalized.invertMask).toBe(true);
    expect(normalized.showMask).toBe(false);
    expect(normalized.mix).toBe(100);

    const upperClamped = normalizeVideoGraduatedNdConfig({
      enabled: true,
      exposureEv: 10,
      feather: 1,
      angleDeg: -999,
      offsetPct: 120,
      tintWarmth: -250,
      mix: -20,
    });
    expect(upperClamped.exposureEv).toBe(2);
    expect(upperClamped.feather).toBe(5);
    expect(upperClamped.angleDeg).toBe(-180);
    expect(upperClamped.offsetPct).toBe(50);
    expect(upperClamped.tintWarmth).toBe(-100);
    expect(upperClamped.mix).toBe(0);
  });

  it('performs exact bit-identical non-mutating bypass when disabled or mix === 0', () => {
    const src = createUniformRgba(8, 8, 180, 140, 100, 177);
    const snapshot = new Uint8ClampedArray(src);

    const bypass1 = applyVideoGraduatedNdToRgba(src, 8, 8, createBypassVideoGraduatedNdConfig());
    expect(bypass1).not.toBe(src);
    expect(Array.from(bypass1)).toEqual(Array.from(snapshot));
    expect(Array.from(src)).toEqual(Array.from(snapshot));

    const bypass2 = applyVideoGraduatedNdToRgba(src, 8, 8, {
      enabled: true,
      mode: 'linear-horizon-nd',
      exposureEv: -3.0,
      mix: 0,
    });
    expect(bypass2).not.toBe(src);
    expect(Array.from(bypass2)).toEqual(Array.from(snapshot));
  });

  it('darkens upper sky in linear-horizon-nd, lifts center in radial-spot-exposure, supports invertMask, showMask, and preserves alpha verbatim', () => {
    const width = 16;
    const height = 16;
    const src = createUniformRgba(width, height, 180, 180, 180, 137);
    const srcCopy = new Uint8ClampedArray(src);

    // 1. Linear Horizon ND: top row should be significantly darker than bottom row
    const skyPreset = getVideoGraduatedNdPresetById('soft-sky-nd-2stop');
    expect(skyPreset).not.toBeNull();
    const linearOut = applyVideoGraduatedNdToRgba(src, width, height, skyPreset?.config);
    expect(Array.from(src)).toEqual(Array.from(srcCopy)); // non-mutating

    const topPixelIdx = (0 * width + 8) * 4;
    const bottomPixelIdx = ((height - 1) * width + 8) * 4;
    expect(linearOut[topPixelIdx]).toBeLessThan(linearOut[bottomPixelIdx] - 40);
    // Alpha preserved verbatim across all pixels
    for (let i = 3; i < linearOut.length; i += 4) {
      expect(linearOut[i]).toBe(137);
    }

    // 2. Inverted mask flips darkening to bottom row
    const invertedOut = applyVideoGraduatedNdToRgba(src, width, height, {
      ...skyPreset?.config,
      invertMask: true,
    });
    expect(invertedOut[bottomPixelIdx]).toBeLessThan(invertedOut[topPixelIdx] - 40);

    // 3. Radial Spot Exposure: center brighter than corners
    const radialPreset = getVideoGraduatedNdPresetById('portrait-radial-key');
    const radialOut = applyVideoGraduatedNdToRgba(src, width, height, radialPreset?.config);
    const centerIdx = (8 * width + 8) * 4;
    const cornerIdx = 0;
    expect(radialOut[centerIdx]).toBeGreaterThan(radialOut[cornerIdx] + 20);

    // 4. Mask preview renders grayscale matte (R === G === B) with top white (~255) and bottom dark (~0)
    const matteOut = applyVideoGraduatedNdToRgba(src, width, height, {
      enabled: true,
      mode: 'linear-horizon-nd',
      feather: 30,
      showMask: true,
      mix: 100,
    });
    expect(matteOut[topPixelIdx]).toBe(matteOut[topPixelIdx + 1]);
    expect(matteOut[topPixelIdx + 1]).toBe(matteOut[topPixelIdx + 2]);
    expect(matteOut[topPixelIdx]).toBeGreaterThan(220);
    expect(matteOut[bottomPixelIdx]).toBeLessThan(35);
    expect(matteOut[topPixelIdx + 3]).toBe(137);
  });

  it('produces deterministic telemetry, FFmpeg geq/eq filtergraphs, and human-readable summaries', () => {
    const src = createUniformRgba(16, 16, 160, 160, 160, 255);
    const skyConfig = getVideoGraduatedNdPresetById('soft-sky-nd-2stop')?.config;

    const telemetry = analyzeVideoGraduatedNdTelemetry(src, 16, 16, skyConfig);
    expect(Object.isFrozen(telemetry)).toBe(true);
    expect(telemetry.maskedCoveragePct).toBeGreaterThan(40);
    expect(telemetry.maskedCoveragePct).toBeLessThan(60);
    expect(telemetry.averageEvShift).toBeLessThan(-0.5);
    expect(telemetry.lumaDelta).toBeLessThan(-10);
    expect(telemetry.clippingGuardStatus).toBe('safe');

    // Bypass filtergraph & summary
    expect(buildVideoGraduatedNdFiltergraph(createBypassVideoGraduatedNdConfig())).toBe('null');
    expect(summarizeVideoGraduatedNdConfig(createBypassVideoGraduatedNdConfig())).toBe(
      'Bypass (no graduated ND filter)',
    );

    // Active filtergraphs across modes
    const skyGraph = buildVideoGraduatedNdFiltergraph(skyConfig);
    expect(skyGraph).toContain('geq=r=');
    expect(skyGraph).toContain('eq=saturation=');

    const radialGraph = buildVideoGraduatedNdFiltergraph(
      getVideoGraduatedNdPresetById('portrait-radial-key')?.config,
    );
    expect(radialGraph).toContain('hypot(');

    const splitGraph = buildVideoGraduatedNdFiltergraph(
      getVideoGraduatedNdPresetById('dramatic-split-cinema')?.config,
    );
    expect(splitGraph).toContain('abs(');

    const matteGraph = buildVideoGraduatedNdFiltergraph({
      enabled: true,
      mode: 'linear-horizon-nd',
      showMask: true,
      mix: 100,
    });
    expect(matteGraph).toContain('geq=r=');
    expect(matteGraph).toContain('255*');

    const summary = summarizeVideoGraduatedNdConfig({
      ...skyConfig,
      invertMask: true,
      showMask: true,
    });
    expect(summary).toContain('Linear Horizon ND');
    expect(summary).toContain('-2.0 EV');
    expect(summary).toContain('Inverted');
    expect(summary).toContain('Mask Preview');
  });
});
