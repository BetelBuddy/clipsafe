/**
 * Pro-NLE Phase 134 — Video Optical Cinema Halation Streak, Anamorphic Bokeh Cat-Eye
 * & Edge Swirl Vignette Engine Unit Tests
 */
import { describe, expect, it } from 'vitest';
import {
  VIDEO_HALATION_BOKEH_SWIRL_BOUNDS,
  VIDEO_HALATION_BOKEH_SWIRL_MODES,
  VIDEO_HALATION_BOKEH_SWIRL_PRESETS,
  VIDEO_HALATION_BOKEH_SWIRL_PRESET_MAP,
  analyzeVideoHalationBokehSwirlTelemetry,
  buildVideoHalationBokehSwirlFiltergraph,
  createBypassVideoHalationBokehSwirlConfig,
  getVideoHalationBokehSwirlModeLabel,
  getVideoHalationBokehSwirlPresetById,
  isVideoHalationBokehSwirlBypassed,
  processVideoHalationBokehSwirlRgba,
  sanitizeVideoHalationBokehSwirlConfig,
  sanitizeVideoHalationBokehSwirlMode,
  summarizeVideoHalationBokehSwirlConfig,
} from '@/lib/videoHalationBokehSwirlEngine';

function createSpecularCheckerRgba(width: number, height: number): Uint8ClampedArray {
  const rgba = new Uint8ClampedArray(width * height * 4);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const idx = (y * width + x) * 4;
      const isHotSpot =
        Math.hypot(x - width * 0.5, y - height * 0.5) < 3.5 ||
        (x >= 4 && x <= 7 && y >= 4 && y <= 7);
      const checker = ((x >> 2) + (y >> 2)) % 2 === 0;
      if (isHotSpot) {
        rgba[idx] = 252;
        rgba[idx + 1] = 248;
        rgba[idx + 2] = 242;
      } else {
        rgba[idx] = checker ? 140 : 48;
        rgba[idx + 1] = checker ? 120 : 62;
        rgba[idx + 2] = checker ? 96 : 118;
      }
      rgba[idx + 3] = (x + y) % 3 === 0 ? 190 : 255;
    }
  }
  return rgba;
}

describe('Pro-NLE Phase 134 — Video Optical Cinema Halation Streak, Anamorphic Bokeh Cat-Eye & Edge Swirl Vignette Engine', () => {
  it('deeply freezes exported constants, modes, presets, and enforces prototype-safe ReadonlyMap lookup', () => {
    expect(Object.isFrozen(VIDEO_HALATION_BOKEH_SWIRL_BOUNDS)).toBe(true);
    expect(Object.isFrozen(VIDEO_HALATION_BOKEH_SWIRL_BOUNDS.halationStrength)).toBe(true);
    expect(Object.isFrozen(VIDEO_HALATION_BOKEH_SWIRL_BOUNDS.swirlIntensity)).toBe(true);
    expect(Object.isFrozen(VIDEO_HALATION_BOKEH_SWIRL_MODES)).toBe(true);
    expect(VIDEO_HALATION_BOKEH_SWIRL_MODES).toEqual([
      'petzval-swirl-bokeh',
      'anamorphic-cat-eye',
      'cinema-red-halation',
      'vintage-helios-vignette',
    ]);

    expect(Object.isFrozen(VIDEO_HALATION_BOKEH_SWIRL_PRESETS)).toBe(true);
    expect(VIDEO_HALATION_BOKEH_SWIRL_PRESETS).toHaveLength(4);
    expect(VIDEO_HALATION_BOKEH_SWIRL_PRESET_MAP.size).toBe(4);

    for (const preset of VIDEO_HALATION_BOKEH_SWIRL_PRESETS) {
      expect(Object.isFrozen(preset)).toBe(true);
      expect(Object.isFrozen(preset.config)).toBe(true);
      expect(preset.description.length).toBeGreaterThan(30);
      expect(getVideoHalationBokehSwirlPresetById(preset.id)).toBe(preset);
    }

    // Prototype-safe lookup rejects unknown and prototype keys
    expect(getVideoHalationBokehSwirlPresetById('')).toBeNull();
    expect(getVideoHalationBokehSwirlPresetById('non-existent')).toBeNull();
    expect(getVideoHalationBokehSwirlPresetById('__proto__')).toBeNull();
    expect(getVideoHalationBokehSwirlPresetById('constructor')).toBeNull();
    expect(getVideoHalationBokehSwirlPresetById('toString')).toBeNull();
    expect(getVideoHalationBokehSwirlPresetById('prototype')).toBeNull();
  });

  it('sanitizes out-of-range, NaN, Infinity, and invalid mode values deterministically', () => {
    expect(sanitizeVideoHalationBokehSwirlMode('anamorphic-cat-eye')).toBe('anamorphic-cat-eye');
    expect(sanitizeVideoHalationBokehSwirlMode('__proto__')).toBe('petzval-swirl-bokeh');
    expect(sanitizeVideoHalationBokehSwirlMode(null)).toBe('petzval-swirl-bokeh');

    const clampedHigh = sanitizeVideoHalationBokehSwirlConfig({
      enabled: true,
      mode: 'cinema-red-halation',
      halationStrength: 999,
      highlightThreshold: 999,
      streakRadiusPx: 500,
      catEyeSqueeze: 250,
      swirlIntensity: 300,
      edgeVignette: 180,
      warmthShift: 400,
      mix: 400,
    });
    expect(Object.isFrozen(clampedHigh)).toBe(true);
    expect(clampedHigh.halationStrength).toBe(100);
    expect(clampedHigh.highlightThreshold).toBe(98);
    expect(clampedHigh.streakRadiusPx).toBe(16);
    expect(clampedHigh.catEyeSqueeze).toBe(100);
    expect(clampedHigh.swirlIntensity).toBe(100);
    expect(clampedHigh.edgeVignette).toBe(100);
    expect(clampedHigh.warmthShift).toBe(100);
    expect(clampedHigh.mix).toBe(100);

    const sanitizedNaN = sanitizeVideoHalationBokehSwirlConfig({
      enabled: true,
      mode: 'invalid' as never,
      halationStrength: Number.NaN,
      highlightThreshold: Number.POSITIVE_INFINITY,
      streakRadiusPx: Number.NEGATIVE_INFINITY,
      catEyeSqueeze: -50,
      swirlIntensity: -10,
      edgeVignette: Number.NaN,
      warmthShift: -25,
      mix: -5,
    });
    expect(sanitizedNaN.mode).toBe('petzval-swirl-bokeh');
    expect(sanitizedNaN.halationStrength).toBe(0);
    expect(sanitizedNaN.highlightThreshold).toBe(74);
    expect(sanitizedNaN.streakRadiusPx).toBe(6);
    expect(sanitizedNaN.catEyeSqueeze).toBe(0);
    expect(sanitizedNaN.swirlIntensity).toBe(0);
    expect(sanitizedNaN.edgeVignette).toBe(28);
    expect(sanitizedNaN.warmthShift).toBe(0);
    expect(sanitizedNaN.mix).toBe(0);
  });

  it('guarantees bit-identical non-mutating bypass, safe bounds on invalid dimensions, and verbatim alpha preservation', () => {
    const width = 32;
    const height = 24;
    const src = createSpecularCheckerRgba(width, height);
    const snapshot = new Uint8ClampedArray(src);

    // Default bypass config
    const bypassCfg = createBypassVideoHalationBokehSwirlConfig();
    expect(isVideoHalationBokehSwirlBypassed(bypassCfg)).toBe(true);
    const bypassedOut = processVideoHalationBokehSwirlRgba(src, width, height, bypassCfg);
    expect(bypassedOut).not.toBe(src);
    expect(bypassedOut).toEqual(snapshot);
    expect(src).toEqual(snapshot);

    // Invalid dimensions return a safe copy without throwing
    expect(processVideoHalationBokehSwirlRgba(src, 0, height, bypassCfg)).toEqual(snapshot);
    expect(processVideoHalationBokehSwirlRgba(src, width, -4, bypassCfg)).toEqual(snapshot);

    // Enabled but mix=0 or all strengths=0 -> bit-identical bypass
    expect(
      processVideoHalationBokehSwirlRgba(src, width, height, {
        enabled: true,
        halationStrength: 80,
        mix: 0,
      }),
    ).toEqual(snapshot);
    expect(
      processVideoHalationBokehSwirlRgba(src, width, height, {
        enabled: true,
        halationStrength: 0,
        catEyeSqueeze: 0,
        swirlIntensity: 0,
        edgeVignette: 0,
        mix: 100,
      }),
    ).toEqual(snapshot);

    // Active preset processes deterministically without mutating input and preserves alpha verbatim
    const petzval = getVideoHalationBokehSwirlPresetById('petzval-85mm-swirl');
    expect(petzval).not.toBeNull();
    const out1 = processVideoHalationBokehSwirlRgba(src, width, height, petzval!.config);
    const out2 = processVideoHalationBokehSwirlRgba(src, width, height, petzval!.config);
    expect(src).toEqual(snapshot);
    expect(out1).toEqual(out2);

    let changedRgbCount = 0;
    for (let i = 0; i < src.length; i += 4) {
      if (out1[i] !== src[i] || out1[i + 1] !== src[i + 1] || out1[i + 2] !== src[i + 2]) {
        changedRgbCount++;
      }
      expect(out1[i + 3]).toBe(src[i + 3]);
    }
    expect(changedRgbCount).toBeGreaterThan((width * height) / 4);

    // Cinema Red Halation adds stronger red-channel glow near specular highlights than blue
    const vision3 = getVideoHalationBokehSwirlPresetById('vision3-red-halation');
    expect(vision3).not.toBeNull();
    const outRed = processVideoHalationBokehSwirlRgba(src, width, height, vision3!.config);
    const nearHotIdx = (Math.floor(height * 0.5) * width + Math.floor(width * 0.5) + 4) * 4;
    const redDelta = outRed[nearHotIdx] - src[nearHotIdx];
    const blueDelta = outRed[nearHotIdx + 2] - src[nearHotIdx + 2];
    expect(redDelta).toBeGreaterThan(blueDelta);
  });

  it('produces frozen telemetry, bounded FFmpeg filtergraph, and readable summaries across all presets', () => {
    const bypass = createBypassVideoHalationBokehSwirlConfig();
    const bypassTelemetry = analyzeVideoHalationBokehSwirlTelemetry(bypass);
    expect(Object.isFrozen(bypassTelemetry)).toBe(true);
    expect(bypassTelemetry.bypassed).toBe(true);
    expect(bypassTelemetry.halationGlowEnergyPct).toBe(0);
    expect(bypassTelemetry.catEyeSqueezeFactor).toBe(1);
    expect(bypassTelemetry.petzvalSwirlEccentricity).toBe(0);
    expect(buildVideoHalationBokehSwirlFiltergraph(bypass)).toBe('null');
    expect(summarizeVideoHalationBokehSwirlConfig(bypass)).toBe(
      'Bypass (halation & swirl bokeh off)',
    );

    for (const preset of VIDEO_HALATION_BOKEH_SWIRL_PRESETS) {
      const telemetry = analyzeVideoHalationBokehSwirlTelemetry(preset.config);
      expect(Object.isFrozen(telemetry)).toBe(true);
      expect(telemetry.bypassed).toBe(false);
      expect(telemetry.halationGlowEnergyPct).toBeGreaterThan(0);
      expect(telemetry.catEyeSqueezeFactor).toBeGreaterThan(1);
      expect(telemetry.petzvalSwirlEccentricity).toBeGreaterThan(0);
      expect(telemetry.highlightBloomCoveragePct).toBeGreaterThan(0);
      expect(telemetry.highlightBloomCoveragePct).toBeLessThanOrEqual(100);
      expect(telemetry.vignetteAttenuationDb).toBeGreaterThan(0);

      const fg = buildVideoHalationBokehSwirlFiltergraph(preset.config);
      expect(fg).toContain('gblur=sigma=');
      expect(fg).toContain('colorbalance=rh=');
      expect(fg).toContain('vignette=angle=');
      expect(fg).not.toContain('NaN');
      expect(fg).not.toContain('Infinity');

      const summary = summarizeVideoHalationBokehSwirlConfig(preset.config);
      expect(summary).toContain(getVideoHalationBokehSwirlModeLabel(preset.config.mode));
      expect(summary).toContain('Halation');
      expect(summary).toContain('Swirl');
      expect(summary).toContain('Cat-Eye');
      expect(summary).toContain('Mix');
    }
  });
});
