/**
 * Pro-NLE Phase 108 — Video Anamorphic Lens Breathing, Focus Rack Blur & Iris Bokeh Engine Tests
 */
import { describe, expect, it } from 'vitest';
import {
  DEFAULT_VIDEO_LENS_BREATHING_BOKEH_CONFIG,
  VIDEO_LENS_BREATHING_BOKEH_LIMITS,
  VIDEO_LENS_BREATHING_BOKEH_PRESETS,
  VIDEO_LENS_BREATHING_BOKEH_PRESET_MAP,
  analyzeVideoLensBreathingBokehTelemetry,
  buildVideoLensBreathingBokehFiltergraph,
  createBypassVideoLensBreathingBokehConfig,
  getVideoLensBreathingBokehModeLabel,
  getVideoLensBreathingBokehPresetById,
  normalizeVideoLensBreathingBokehMode,
  processVideoLensBreathingBokehRgba,
  sanitizeVideoLensBreathingBokehConfig,
  summarizeVideoLensBreathingBokehConfig,
} from '@/lib/videoLensBreathingBokehEngine';

function createTestFrame(width: number, height: number): Uint8ClampedArray {
  const rgba = new Uint8ClampedArray(width * height * 4);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const idx = (y * width + x) * 4;
      const isHighlight =
        (x === 4 && y === 4) ||
        (x === width - 5 && y === height - 5) ||
        (x === Math.floor(width / 2) && y === 2);
      const checker = ((x >> 1) + (y >> 1)) % 2 === 0 ? 150 : 60;
      rgba[idx] = isHighlight ? 255 : checker;
      rgba[idx + 1] = isHighlight ? 245 : Math.min(255, checker + 20);
      rgba[idx + 2] = isHighlight ? 230 : Math.max(0, checker - 20);
      rgba[idx + 3] = (x + y) % 2 === 0 ? 255 : 187;
    }
  }
  return rgba;
}

describe('Pro-NLE Phase 108 — Video Anamorphic Lens Breathing, Focus Rack Blur & Iris Bokeh Engine', () => {
  it('exposes 4 deeply frozen studio presets, ReadonlyMap lookup, and prototype-safe getter', () => {
    expect(VIDEO_LENS_BREATHING_BOKEH_PRESETS).toHaveLength(4);
    expect(Object.isFrozen(VIDEO_LENS_BREATHING_BOKEH_PRESETS)).toBe(true);
    expect(VIDEO_LENS_BREATHING_BOKEH_PRESET_MAP.size).toBe(4);
    expect(Object.isFrozen(DEFAULT_VIDEO_LENS_BREATHING_BOKEH_CONFIG)).toBe(true);
    expect(Object.isFrozen(VIDEO_LENS_BREATHING_BOKEH_LIMITS)).toBe(true);

    const expectedIds = [
      'cinema-focus-rack',
      'anamorphic-oval-iris',
      'shallow-portrait-f14',
      'subtle-lens-breathe',
    ] as const;

    for (const id of expectedIds) {
      const preset = getVideoLensBreathingBokehPresetById(id);
      expect(preset).not.toBeNull();
      expect(Object.isFrozen(preset)).toBe(true);
      expect(Object.isFrozen(preset?.config)).toBe(true);
      expect(preset?.description.length).toBeGreaterThan(20);
      expect(VIDEO_LENS_BREATHING_BOKEH_PRESET_MAP.get(id)).toBe(preset);
    }

    // Prototype pollution / invalid keys safely return null
    expect(getVideoLensBreathingBokehPresetById('__proto__')).toBeNull();
    expect(getVideoLensBreathingBokehPresetById('constructor')).toBeNull();
    expect(getVideoLensBreathingBokehPresetById('toString')).toBeNull();
    expect(getVideoLensBreathingBokehPresetById('unknown-preset')).toBeNull();
    expect(getVideoLensBreathingBokehPresetById(null)).toBeNull();
    expect(getVideoLensBreathingBokehPresetById(123)).toBeNull();
  });

  it('sanitizes and clamps all config fields with switch-validated modes', () => {
    const sanitized = sanitizeVideoLensBreathingBokehConfig({
      enabled: true,
      mode: 'invalid-mode' as never,
      focusPull: 999,
      blurRadiusPx: 50,
      breathingZoomPct: -10,
      anamorphicRatio: 5,
      bokehHighlightBoost: Number.NaN,
      focusCenterY: 2,
      mix: Number.POSITIVE_INFINITY,
    });

    expect(Object.isFrozen(sanitized)).toBe(true);
    expect(sanitized.enabled).toBe(true);
    expect(sanitized.mode).toBe('focus-rack-pull');
    expect(sanitized.focusPull).toBe(100);
    expect(sanitized.blurRadiusPx).toBe(12);
    expect(sanitized.breathingZoomPct).toBe(0);
    expect(sanitized.anamorphicRatio).toBe(2);
    expect(sanitized.bokehHighlightBoost).toBe(0);
    expect(sanitized.focusCenterY).toBe(10);
    expect(sanitized.mix).toBe(0);

    expect(normalizeVideoLensBreathingBokehMode('anamorphic-oval-bokeh')).toBe(
      'anamorphic-oval-bokeh',
    );
    expect(normalizeVideoLensBreathingBokehMode('portrait-iris-falloff')).toBe(
      'portrait-iris-falloff',
    );
    expect(normalizeVideoLensBreathingBokehMode('cinematic-breathing-zoom')).toBe(
      'cinematic-breathing-zoom',
    );
    expect(normalizeVideoLensBreathingBokehMode('__proto__')).toBe('focus-rack-pull');

    expect(getVideoLensBreathingBokehModeLabel('focus-rack-pull')).toBe('Focus Rack Pull');
    expect(getVideoLensBreathingBokehModeLabel('anamorphic-oval-bokeh')).toBe(
      'Anamorphic Oval Bokeh',
    );
    expect(getVideoLensBreathingBokehModeLabel('portrait-iris-falloff')).toBe(
      'Portrait Iris Falloff',
    );
    expect(getVideoLensBreathingBokehModeLabel('cinematic-breathing-zoom')).toBe(
      'Cinematic Breathing Zoom',
    );
  });

  it('performs exact bit-identical non-mutating bypass when disabled or mix === 0', () => {
    const width = 16;
    const height = 16;
    const input = createTestFrame(width, height);
    const snapshot = new Uint8ClampedArray(input);

    const bypassDefault = processVideoLensBreathingBokehRgba(
      input,
      width,
      height,
      createBypassVideoLensBreathingBokehConfig(),
    );
    expect(bypassDefault).not.toBe(input);
    expect(Array.from(bypassDefault)).toEqual(Array.from(snapshot));

    const bypassMixZero = processVideoLensBreathingBokehRgba(input, width, height, {
      enabled: true,
      mode: 'anamorphic-oval-bokeh',
      focusPull: 80,
      blurRadiusPx: 9,
      breathingZoomPct: 8,
      anamorphicRatio: 1.9,
      bokehHighlightBoost: 90,
      focusCenterY: 50,
      mix: 0,
    });
    expect(Array.from(bypassMixZero)).toEqual(Array.from(snapshot));
    expect(Array.from(input)).toEqual(Array.from(snapshot));
  });

  it('preserves alpha verbatim, never mutates input, and applies deterministic breathing zoom + oval bokeh bloom', () => {
    const width = 24;
    const height = 24;
    const input = createTestFrame(width, height);
    const snapshot = new Uint8ClampedArray(input);
    const preset = getVideoLensBreathingBokehPresetById('anamorphic-oval-iris');
    expect(preset).not.toBeNull();

    const outA = processVideoLensBreathingBokehRgba(input, width, height, preset?.config);
    const outB = processVideoLensBreathingBokehRgba(input, width, height, preset?.config);

    // Non-mutating & deterministic
    expect(Array.from(input)).toEqual(Array.from(snapshot));
    expect(Array.from(outA)).toEqual(Array.from(outB));

    // Verbatim alpha preservation & valid finite RGB bytes
    let rgbDiffCount = 0;
    for (let i = 0; i < input.length; i += 4) {
      expect(outA[i + 3]).toBe(input[i + 3]);
      if (outA[i] !== input[i] || outA[i + 1] !== input[i + 1] || outA[i + 2] !== input[i + 2]) {
        rgbDiffCount += 1;
      }
    }
    expect(rgbDiffCount).toBeGreaterThan(20);

    // Specular bokeh highlight boost increases brightness around bright out-of-focus highlights
    const noBoost = processVideoLensBreathingBokehRgba(input, width, height, {
      ...preset?.config,
      bokehHighlightBoost: 0,
    });
    const highBoost = processVideoLensBreathingBokehRgba(input, width, height, {
      ...preset?.config,
      bokehHighlightBoost: 100,
    });
    let sumNoBoost = 0;
    let sumHighBoost = 0;
    for (let i = 0; i < input.length; i += 4) {
      sumNoBoost += noBoost[i] + noBoost[i + 1] + noBoost[i + 2];
      sumHighBoost += highBoost[i] + highBoost[i + 1] + highBoost[i + 2];
    }
    expect(sumHighBoost).toBeGreaterThan(sumNoBoost);
  });

  it('produces deterministic telemetry, FFmpeg filtergraph, and human-readable summary', () => {
    const width = 20;
    const height = 20;
    const input = createTestFrame(width, height);

    const bypassTel = analyzeVideoLensBreathingBokehTelemetry(
      input,
      width,
      height,
      createBypassVideoLensBreathingBokehConfig(),
    );
    expect(bypassTel.bypassed).toBe(true);
    expect(bypassTel.effectiveZoomFactor).toBe(1);
    expect(bypassTel.effectiveBlurPx).toBe(0);
    expect(bypassTel.meanLumaDelta).toBe(0);
    expect(buildVideoLensBreathingBokehFiltergraph(createBypassVideoLensBreathingBokehConfig())).toBe(
      'null',
    );
    expect(summarizeVideoLensBreathingBokehConfig(createBypassVideoLensBreathingBokehConfig())).toBe(
      'Bypass (locked prime lens)',
    );

    const focusRack = getVideoLensBreathingBokehPresetById('cinema-focus-rack');
    expect(focusRack).not.toBeNull();
    const activeTel = analyzeVideoLensBreathingBokehTelemetry(
      input,
      width,
      height,
      focusRack?.config,
    );
    expect(activeTel.bypassed).toBe(false);
    expect(activeTel.mode).toBe('focus-rack-pull');
    expect(activeTel.effectiveZoomFactor).toBeGreaterThan(1);
    expect(activeTel.effectiveBlurPx).toBeGreaterThan(0);
    expect(activeTel.anamorphicRatio).toBe(1.35);
    expect(activeTel.peakBokehHighlightGain).toBeGreaterThan(1);
    expect(activeTel.meanLumaDelta).toBeGreaterThan(0);

    const fg = buildVideoLensBreathingBokehFiltergraph(focusRack?.config);
    expect(fg).toContain('scale=iw*');
    expect(fg).toContain('crop=iw/');
    expect(fg).toContain('gblur=sigma=');
    expect(fg).toContain('sigmaV=');
    expect(fg).toContain('eq=contrast=');

    const summary = summarizeVideoLensBreathingBokehConfig(focusRack?.config);
    expect(summary).toContain('Focus Rack Pull');
    expect(summary).toContain('Pull 68%');
    expect(summary).toContain('Blur 6.5px');
    expect(summary).toContain('Breathe +5.5%');
    expect(summary).toContain('1.35× Oval');
    expect(summary).toContain('Bokeh 45%');
    expect(summary).toContain('Mix 95%');
  });
});
