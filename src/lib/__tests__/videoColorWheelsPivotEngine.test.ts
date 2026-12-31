import { describe, expect, it } from 'vitest';
import {
  VIDEO_COLOR_WHEELS_PIVOT_PRESETS,
  VIDEO_COLOR_WHEELS_PIVOT_PRESET_MAP,
  analyzeVideoColorWheelsBalance,
  applyVideoColorWheelsPivotToRgba,
  buildVideoColorWheelsPivotFiltergraph,
  createBypassVideoColorWheelsPivotConfig,
  getVideoColorWheelsPivotPresetById,
  normalizeVideoColorWheelsPivotConfig,
  normalizeVideoColorWheelsPivotMode,
  summarizeVideoColorWheelsPivotConfig,
} from '@/lib/videoColorWheelsPivotEngine';

function createGradientFrame(width: number, height: number): Uint8ClampedArray {
  const rgba = new Uint8ClampedArray(width * height * 4);
  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      const idx = (y * width + x) * 4;
      const v = Math.round((x / Math.max(1, width - 1)) * 255);
      rgba[idx] = v;
      rgba[idx + 1] = v;
      rgba[idx + 2] = v;
      rgba[idx + 3] = 200 + ((x + y) % 56); // non-trivial alpha values
    }
  }
  return rgba;
}

describe('Pro-NLE Phase 82 — Video 3-Way Lift/Gamma/Gain Color Wheels & Contrast Pivot Engine', () => {
  it('exposes 4 deeply frozen studio presets with prototype-safe ReadonlyMap lookup', () => {
    expect(VIDEO_COLOR_WHEELS_PIVOT_PRESETS).toHaveLength(4);
    expect(Object.isFrozen(VIDEO_COLOR_WHEELS_PIVOT_PRESETS)).toBe(true);
    expect(VIDEO_COLOR_WHEELS_PIVOT_PRESET_MAP.size).toBe(4);

    for (const preset of VIDEO_COLOR_WHEELS_PIVOT_PRESETS) {
      expect(Object.isFrozen(preset)).toBe(true);
      expect(Object.isFrozen(preset.config)).toBe(true);
      expect(getVideoColorWheelsPivotPresetById(preset.id)).toBe(preset);
    }

    // Prototype-pollution safety
    expect(getVideoColorWheelsPivotPresetById('__proto__')).toBe(
      VIDEO_COLOR_WHEELS_PIVOT_PRESETS[0],
    );
    expect(getVideoColorWheelsPivotPresetById('constructor')).toBe(
      VIDEO_COLOR_WHEELS_PIVOT_PRESETS[0],
    );
    expect(getVideoColorWheelsPivotPresetById('toString')).toBe(
      VIDEO_COLOR_WHEELS_PIVOT_PRESETS[0],
    );
    expect(getVideoColorWheelsPivotPresetById(null)).toBe(
      VIDEO_COLOR_WHEELS_PIVOT_PRESETS[0],
    );
  });

  it('strictly validates all 4 operating modes and clamps non-finite/out-of-range numeric inputs', () => {
    expect(normalizeVideoColorWheelsPivotMode('primary-wheels')).toBe('primary-wheels');
    expect(normalizeVideoColorWheelsPivotMode('log-wheels')).toBe('log-wheels');
    expect(normalizeVideoColorWheelsPivotMode('cinematic-pivot')).toBe('cinematic-pivot');
    expect(normalizeVideoColorWheelsPivotMode('broadcast-neutral')).toBe('broadcast-neutral');
    expect(normalizeVideoColorWheelsPivotMode('__proto__')).toBe('primary-wheels');
    expect(normalizeVideoColorWheelsPivotMode(undefined)).toBe('primary-wheels');

    const normalized = normalizeVideoColorWheelsPivotConfig({
      enabled: true,
      mode: 'cinematic-pivot',
      liftR: Number.NaN,
      liftG: -99,
      liftB: 99,
      gammaR: -5,
      gammaG: Number.POSITIVE_INFINITY,
      gammaB: 99,
      gainR: 0,
      gainG: 99,
      gainB: Number.NEGATIVE_INFINITY,
      contrast: 10,
      pivot: 0.01,
      saturation: 99,
      mix: 500,
    });

    expect(Object.isFrozen(normalized)).toBe(true);
    expect(normalized.liftR).toBe(0);
    expect(normalized.liftG).toBe(-0.5);
    expect(normalized.liftB).toBe(0.5);
    expect(normalized.gammaR).toBe(0.25);
    expect(normalized.gammaG).toBe(1);
    expect(normalized.gammaB).toBe(2.5);
    expect(normalized.gainR).toBe(0.25);
    expect(normalized.gainG).toBe(2.5);
    expect(normalized.gainB).toBe(1);
    expect(normalized.contrast).toBe(2);
    expect(normalized.pivot).toBe(0.15);
    expect(normalized.saturation).toBe(2);
    expect(normalized.mix).toBe(100);
  });

  it('returns bit-identical non-mutated RGBA output on bypass or mix === 0 and preserves alpha verbatim', () => {
    const src = createGradientFrame(16, 4);
    const snapshot = new Uint8ClampedArray(src);

    const bypassed = applyVideoColorWheelsPivotToRgba(
      src,
      16,
      4,
      createBypassVideoColorWheelsPivotConfig(),
    );
    expect(bypassed).not.toBe(src);
    expect(Array.from(bypassed)).toEqual(Array.from(snapshot));

    const zeroMix = applyVideoColorWheelsPivotToRgba(src, 16, 4, {
      ...getVideoColorWheelsPivotPresetById('hollywood-teal-orange-wheels').config,
      mix: 0,
    });
    expect(Array.from(zeroMix)).toEqual(Array.from(snapshot));

    const graded = applyVideoColorWheelsPivotToRgba(
      src,
      16,
      4,
      getVideoColorWheelsPivotPresetById('hollywood-teal-orange-wheels').config,
    );
    // Input must never be mutated
    expect(Array.from(src)).toEqual(Array.from(snapshot));
    // Output must differ on RGB channels
    expect(Array.from(graded)).not.toEqual(Array.from(snapshot));
    // Alpha must remain verbatim on every single pixel
    for (let i = 3; i < src.length; i += 4) {
      expect(graded[i]).toBe(src[i]);
    }
  });

  it('applies distinct tonal behavior across Lift/Gamma/Gain, Contrast Pivot, and Log vs Primary modes', () => {
    const src = createGradientFrame(32, 2);

    // Warm Golden Midtones increases warmthBias
    const neutralMetrics = analyzeVideoColorWheelsBalance(src, 32, 2);
    const warmMetrics = analyzeVideoColorWheelsBalance(
      src,
      32,
      2,
      getVideoColorWheelsPivotPresetById('warm-golden-midtones').config,
    );
    const coolMetrics = analyzeVideoColorWheelsBalance(
      src,
      32,
      2,
      getVideoColorWheelsPivotPresetById('moody-cool-shadows').config,
    );

    expect(Object.isFrozen(neutralMetrics)).toBe(true);
    expect(Object.isFrozen(warmMetrics)).toBe(true);
    expect(neutralMetrics.warmthBias).toBe(0);
    expect(warmMetrics.warmthBias).toBeGreaterThan(2);
    expect(coolMetrics.warmthBias).toBeLessThan(-1);

    // Higher pivot darkens mid-gray when contrast > 1, lower pivot brightens mid-gray
    const midGray = new Uint8ClampedArray([128, 128, 128, 255]);
    const lowPivot = applyVideoColorWheelsPivotToRgba(midGray, 1, 1, {
      enabled: true,
      mode: 'cinematic-pivot',
      contrast: 1.5,
      pivot: 0.25,
      mix: 100,
    });
    const highPivot = applyVideoColorWheelsPivotToRgba(midGray, 1, 1, {
      enabled: true,
      mode: 'cinematic-pivot',
      contrast: 1.5,
      pivot: 0.75,
      mix: 100,
    });
    expect(lowPivot[0]).toBeGreaterThan(highPivot[0]);

    // Log wheels vs Primary wheels produce distinct shadow/midtone separation
    const primaryOut = applyVideoColorWheelsPivotToRgba(src, 32, 2, {
      enabled: true,
      mode: 'primary-wheels',
      liftB: 0.25,
      gammaR: 1.2,
      mix: 100,
    });
    const logOut = applyVideoColorWheelsPivotToRgba(src, 32, 2, {
      enabled: true,
      mode: 'log-wheels',
      liftB: 0.25,
      gammaR: 1.2,
      mix: 100,
    });
    expect(Array.from(primaryOut)).not.toEqual(Array.from(logOut));
  });

  it('builds deterministic FFmpeg colorbalance/eq filtergraphs and concise status summaries', () => {
    const bypass = createBypassVideoColorWheelsPivotConfig();
    expect(buildVideoColorWheelsPivotFiltergraph(bypass)).toBe('null');
    expect(summarizeVideoColorWheelsPivotConfig(bypass)).toBe(
      'Bypass (no 3-way color wheels grade)',
    );

    const hollywood = getVideoColorWheelsPivotPresetById('hollywood-teal-orange-wheels').config;
    const fg = buildVideoColorWheelsPivotFiltergraph(hollywood);
    expect(fg).toContain('colorbalance=rs=');
    expect(fg).toContain(':rm=');
    expect(fg).toContain(':rh=');
    expect(fg).toContain(',eq=contrast=');
    expect(fg).toContain(':brightness=');
    expect(fg).toContain(':saturation=');

    const summary = summarizeVideoColorWheelsPivotConfig(hollywood);
    expect(summary).toContain('Cinematic Pivot S-Curve');
    expect(summary).toContain('Contrast 1.18×');
    expect(summary).toContain('Pivot 0.44');
    expect(summary).toContain('Sat 112%');
    expect(summary).toContain('Mix 85%');
  });

  it('handles empty or zero-dimension buffers safely in telemetry and processing', () => {
    const empty = new Uint8ClampedArray(0);
    const out = applyVideoColorWheelsPivotToRgba(
      empty,
      0,
      0,
      getVideoColorWheelsPivotPresetById('crisp-commercial-pivot').config,
    );
    expect(out.length).toBe(0);

    const metrics = analyzeVideoColorWheelsBalance(empty, 0, 0);
    expect(Object.isFrozen(metrics)).toBe(true);
    expect(metrics.meanLumaIre).toBe(0);
    expect(metrics.contrastRatio).toBe(1);
  });
});
