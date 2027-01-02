import { describe, expect, it } from 'vitest';
import {
  VIDEO_PETZVAL_SWIRL_ASTIGMATISM_BOUNDS,
  VIDEO_PETZVAL_SWIRL_ASTIGMATISM_MODES,
  VIDEO_PETZVAL_SWIRL_ASTIGMATISM_PRESETS,
  VIDEO_PETZVAL_SWIRL_ASTIGMATISM_PRESET_MAP,
  analyzeVideoPetzvalSwirlAstigmatismTelemetry,
  buildVideoPetzvalSwirlAstigmatismCssFilter,
  buildVideoPetzvalSwirlAstigmatismFiltergraph,
  createBypassVideoPetzvalSwirlAstigmatismConfig,
  getVideoPetzvalSwirlAstigmatismLiveStatus,
  getVideoPetzvalSwirlAstigmatismModeLabel,
  getVideoPetzvalSwirlAstigmatismPresetById,
  isVideoPetzvalSwirlAstigmatismBypassed,
  processVideoPetzvalSwirlAstigmatismRgba,
  sanitizeVideoPetzvalSwirlAstigmatismConfig,
  summarizeVideoPetzvalSwirlAstigmatismConfig,
} from '@/lib/videoPetzvalSwirlAstigmatismEngine';

function createTestFrame(width: number, height: number): Uint8ClampedArray {
  const rgba = new Uint8ClampedArray(width * height * 4);
  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      const idx = (y * width + x) * 4;
      const checker = ((x >> 1) + (y >> 1)) % 2 === 0 ? 220 : 40;
      rgba[idx] = Math.min(255, Math.round((x / Math.max(1, width - 1)) * 180 + checker * 0.3));
      rgba[idx + 1] = Math.min(255, Math.round((y / Math.max(1, height - 1)) * 160 + checker * 0.35));
      rgba[idx + 2] = checker;
      rgba[idx + 3] = ((x + y * 3) % 200) + 55;
    }
  }
  return rgba;
}

describe('Pro-NLE Phase 154 — videoPetzvalSwirlAstigmatismEngine', () => {
  it('deeply freezes constants, presets, configs, telemetry, and uses prototype-safe ReadonlyMap preset lookup', () => {
    expect(Object.isFrozen(VIDEO_PETZVAL_SWIRL_ASTIGMATISM_MODES)).toBe(true);
    expect(VIDEO_PETZVAL_SWIRL_ASTIGMATISM_MODES).toHaveLength(4);
    expect(Object.isFrozen(VIDEO_PETZVAL_SWIRL_ASTIGMATISM_BOUNDS)).toBe(true);
    expect(Object.isFrozen(VIDEO_PETZVAL_SWIRL_ASTIGMATISM_PRESETS)).toBe(true);
    expect(VIDEO_PETZVAL_SWIRL_ASTIGMATISM_PRESETS).toHaveLength(4);
    expect(VIDEO_PETZVAL_SWIRL_ASTIGMATISM_PRESET_MAP.size).toBe(4);

    for (const preset of VIDEO_PETZVAL_SWIRL_ASTIGMATISM_PRESETS) {
      expect(Object.isFrozen(preset)).toBe(true);
      expect(Object.isFrozen(preset.config)).toBe(true);
      expect(getVideoPetzvalSwirlAstigmatismPresetById(preset.id)).toBe(preset);
    }

    // Prototype-pollution safety
    expect(getVideoPetzvalSwirlAstigmatismPresetById('__proto__')).toBeUndefined();
    expect(getVideoPetzvalSwirlAstigmatismPresetById('constructor')).toBeUndefined();
    expect(getVideoPetzvalSwirlAstigmatismPresetById('toString')).toBeUndefined();

    // Non-finite sanitization & mode switch validation
    const sanitized = sanitizeVideoPetzvalSwirlAstigmatismConfig({
      enabled: true,
      mode: 'invalid-mode' as never,
      swirlStrength: Number.NaN,
      fieldCurvature: Number.POSITIVE_INFINITY,
      sweetSpotRadius: 999,
      chromaticFringing: -40,
      brassFlareTint: 150,
      opticalVignette: 50,
      mix: 120,
      showSweetSpotMask: false,
    });
    expect(Object.isFrozen(sanitized)).toBe(true);
    expect(sanitized.mode).toBe('petzval-85mm-swirl');
    expect(sanitized.swirlStrength).toBe(0);
    expect(sanitized.fieldCurvature).toBe(0);
    expect(sanitized.sweetSpotRadius).toBe(75);
    expect(sanitized.chromaticFringing).toBe(0);
    expect(sanitized.brassFlareTint).toBe(100);
    expect(sanitized.opticalVignette).toBe(50);
    expect(sanitized.mix).toBe(100);

    for (const mode of VIDEO_PETZVAL_SWIRL_ASTIGMATISM_MODES) {
      expect(getVideoPetzvalSwirlAstigmatismModeLabel(mode).length).toBeGreaterThan(4);
    }
  });

  it('guarantees exact bit-identical non-mutating bypass when disabled or mix <= 0', () => {
    const src = createTestFrame(16, 12);
    const snapshot = new Uint8ClampedArray(src);
    const bypass = createBypassVideoPetzvalSwirlAstigmatismConfig();

    expect(isVideoPetzvalSwirlAstigmatismBypassed(bypass)).toBe(true);
    expect(buildVideoPetzvalSwirlAstigmatismFiltergraph(bypass)).toBe('null');
    expect(buildVideoPetzvalSwirlAstigmatismCssFilter(bypass)).toBe('none');
    expect(summarizeVideoPetzvalSwirlAstigmatismConfig(bypass)).toContain('Bypass');
    expect(getVideoPetzvalSwirlAstigmatismLiveStatus(bypass)).toContain('Bypass');

    const out = processVideoPetzvalSwirlAstigmatismRgba(src, 16, 12, bypass);
    expect(out).not.toBe(src);
    expect(out).toEqual(snapshot);
    expect(src).toEqual(snapshot);

    const mixZero = sanitizeVideoPetzvalSwirlAstigmatismConfig({
      ...VIDEO_PETZVAL_SWIRL_ASTIGMATISM_PRESETS[0].config,
      mix: 0,
    });
    expect(isVideoPetzvalSwirlAstigmatismBypassed(mixZero)).toBe(true);
    expect(processVideoPetzvalSwirlAstigmatismRgba(src, 16, 12, mixZero)).toEqual(snapshot);
  });

  it('processes peripheral Petzval swirl, keeps center sweet spot sharper, preserves alpha verbatim, and is 100% deterministic', () => {
    const width = 24;
    const height = 18;
    const src = createTestFrame(width, height);
    const snapshot = new Uint8ClampedArray(src);
    const preset = getVideoPetzvalSwirlAstigmatismPresetById('petzval_85mm_brass_portrait')!;

    const outA = processVideoPetzvalSwirlAstigmatismRgba(src, width, height, preset.config);
    const outB = processVideoPetzvalSwirlAstigmatismRgba(src, width, height, preset.config);

    // Input immutability + exact determinism
    expect(src).toEqual(snapshot);
    expect(outA).toEqual(outB);

    // Alpha preserved verbatim on every pixel
    for (let i = 3; i < outA.length; i += 4) {
      expect(outA[i]).toBe(src[i]);
    }

    // Corner pixels should diverge noticeably more than the sharp center sweet spot
    const centerIdx = (Math.floor(height / 2) * width + Math.floor(width / 2)) * 4;
    const cornerIdx = 0;
    const centerDelta =
      Math.abs(outA[centerIdx] - src[centerIdx]) +
      Math.abs(outA[centerIdx + 1] - src[centerIdx + 1]) +
      Math.abs(outA[centerIdx + 2] - src[centerIdx + 2]);
    const cornerDelta =
      Math.abs(outA[cornerIdx] - src[cornerIdx]) +
      Math.abs(outA[cornerIdx + 1] - src[cornerIdx + 1]) +
      Math.abs(outA[cornerIdx + 2] - src[cornerIdx + 2]);
    expect(cornerDelta).toBeGreaterThan(centerDelta);

    // ROI support: pixels outside ROI stay untouched
    const roiOut = processVideoPetzvalSwirlAstigmatismRgba(src, width, height, preset.config, {
      x: 10,
      y: 6,
      width: 8,
      height: 6,
    });
    expect(roiOut[0]).toBe(src[0]);
    expect(roiOut[1]).toBe(src[1]);
    expect(roiOut[2]).toBe(src[2]);

    // Diagnostic Sweet-Spot Mask alters output distinctly
    const maskOut = processVideoPetzvalSwirlAstigmatismRgba(src, width, height, {
      ...preset.config,
      showSweetSpotMask: true,
    });
    expect(maskOut).not.toEqual(outA);
  });

  it('produces bounded telemetry, CSS preview filter, and safe FFmpeg filtergraph across all presets', () => {
    for (const preset of VIDEO_PETZVAL_SWIRL_ASTIGMATISM_PRESETS) {
      const telemetry = analyzeVideoPetzvalSwirlAstigmatismTelemetry(preset.config);
      expect(Object.isFrozen(telemetry)).toBe(true);
      expect(telemetry.bypassed).toBe(false);
      expect(telemetry.tangentialSwirlIndex).toBeGreaterThan(0);
      expect(telemetry.tangentialSwirlIndex).toBeLessThanOrEqual(100);
      expect(telemetry.fieldCurvatureDiopters).toBeGreaterThan(0);
      expect(telemetry.fieldCurvatureDiopters).toBeLessThanOrEqual(4.5);
      expect(telemetry.sweetSpotCoveragePct).toBeGreaterThan(0);
      expect(telemetry.sweetSpotCoveragePct).toBeLessThanOrEqual(100);
      expect(telemetry.chromaticDispersionPx).toBeGreaterThan(0);
      expect(telemetry.opticalVignetteStops).toBeGreaterThan(0);

      const fg = buildVideoPetzvalSwirlAstigmatismFiltergraph(preset.config);
      expect(fg).toContain('gblur=');
      expect(fg).toContain('rgbashift=');
      expect(fg).toContain('colorbalance=');
      expect(fg).toContain('vignette=');

      const css = buildVideoPetzvalSwirlAstigmatismCssFilter(preset.config);
      expect(css).toContain('sepia(');
      expect(css).toContain('contrast(');

      const summary = summarizeVideoPetzvalSwirlAstigmatismConfig(preset.config);
      expect(summary).toContain('Petzval Swirl');
      expect(summary).toContain('Swirl');
    }
  });
});
