/**
 * Pro-NLE Phase 120 — Video 10-Bit Gradient Debanding, Blue-Noise Dither & 4:2:0 Chroma Edge Repair Engine Tests
 */
import { describe, expect, it } from 'vitest';
import {
  VIDEO_DEBANDING_DITHER_BOUNDS,
  VIDEO_DEBANDING_DITHER_MODES,
  VIDEO_DEBANDING_DITHER_PRESETS,
  VIDEO_DEBANDING_DITHER_PRESET_MAP,
  analyzeVideoDebandingDitherTelemetry,
  buildVideoDebandingDitherFiltergraph,
  createBypassVideoDebandingDitherConfig,
  getVideoDebandingDitherModeLabel,
  getVideoDebandingDitherPresetById,
  isVideoDebandingDitherBypassed,
  normalizeVideoDebandingDitherMode,
  processVideoDebandingDitherRgba,
  sanitizeVideoDebandingDitherConfig,
  summarizeVideoDebandingDitherConfig,
} from '@/lib/videoDebandingDitherEngine';

/**
 * Generates a synthetic 8-bit banded sky gradient frame with a sharp high-contrast vertical edge
 * and 4:2:0-style blocky red/blue chroma stair-stepping along the edge, plus varied alpha values.
 */
function createBandedGradientWithChromaEdgeFrame(
  width: number,
  height: number,
): Uint8ClampedArray {
  const rgba = new Uint8ClampedArray(width * height * 4);
  for (let y = 0; y < height; y += 1) {
    // 8-bit quantized horizontal sky gradient in 8-level steps
    const bandStep = Math.floor((y / height) * 8) * 10;
    for (let x = 0; x < width; x += 1) {
      const idx = (y * width + x) * 4;
      if (x < Math.floor(width * 0.65)) {
        // Quantized blue sky banding region
        rgba[idx] = 60 + bandStep;
        rgba[idx + 1] = 100 + bandStep;
        rgba[idx + 2] = 160 + bandStep;
      } else if (x < Math.floor(width * 0.72)) {
        // Simulated 4:2:0 blocky red/blue chroma stair-step border (alternating 2x2 chroma)
        const blockParity = ((x >> 1) + (y >> 1)) % 2;
        rgba[idx] = blockParity === 0 ? 225 : 145;
        rgba[idx + 1] = 75;
        rgba[idx + 2] = blockParity === 0 ? 70 : 210;
      } else {
        // High-contrast crisp foreground subject block
        rgba[idx] = 240;
        rgba[idx + 1] = 240;
        rgba[idx + 2] = 240;
      }
      rgba[idx + 3] = (x + y) % 2 === 0 ? 255 : 217;
    }
  }
  return rgba;
}

describe('Pro-NLE Phase 120 — Video 10-Bit Gradient Debanding, Blue-Noise Dither & 4:2:0 Chroma Edge Repair Engine', () => {
  it('deeply freezes bounds, modes, and all 4 studio presets with prototype-safe ReadonlyMap lookup', () => {
    expect(Object.isFrozen(VIDEO_DEBANDING_DITHER_BOUNDS)).toBe(true);
    expect(Object.isFrozen(VIDEO_DEBANDING_DITHER_BOUNDS.debandThreshold)).toBe(true);
    expect(Object.isFrozen(VIDEO_DEBANDING_DITHER_MODES)).toBe(true);
    expect(VIDEO_DEBANDING_DITHER_MODES).toHaveLength(4);
    expect(Object.isFrozen(VIDEO_DEBANDING_DITHER_PRESETS)).toBe(true);
    expect(VIDEO_DEBANDING_DITHER_PRESETS).toHaveLength(4);
    expect(VIDEO_DEBANDING_DITHER_PRESET_MAP.size).toBe(4);

    for (const preset of VIDEO_DEBANDING_DITHER_PRESETS) {
      expect(Object.isFrozen(preset)).toBe(true);
      expect(Object.isFrozen(preset.config)).toBe(true);
      expect(preset.description.length).toBeGreaterThan(30);
      expect(getVideoDebandingDitherPresetById(preset.id)).toBe(preset);
    }

    // Prototype pollution / unknown key safety
    expect(getVideoDebandingDitherPresetById('__proto__')).toBeNull();
    expect(getVideoDebandingDitherPresetById('constructor')).toBeNull();
    expect(getVideoDebandingDitherPresetById('toString')).toBeNull();
    expect(getVideoDebandingDitherPresetById('unknown-preset')).toBeNull();
    expect(getVideoDebandingDitherPresetById(null)).toBeNull();
    expect(getVideoDebandingDitherPresetById(undefined)).toBeNull();
  });

  it('sanitizes and clamps finite config values safely and validates modes via switch', () => {
    expect(normalizeVideoDebandingDitherMode('sky-gradient-deband')).toBe('sky-gradient-deband');
    expect(normalizeVideoDebandingDitherMode('shadow-8bit-rescue')).toBe('shadow-8bit-rescue');
    expect(normalizeVideoDebandingDitherMode('chroma-420-upsample')).toBe('chroma-420-upsample');
    expect(normalizeVideoDebandingDitherMode('master-10bit-dither')).toBe('master-10bit-dither');
    expect(normalizeVideoDebandingDitherMode('__proto__')).toBe('sky-gradient-deband');
    expect(getVideoDebandingDitherModeLabel('chroma-420-upsample')).toBe('4:2:0 Chroma Upsample');

    const sanitized = sanitizeVideoDebandingDitherConfig({
      enabled: true,
      mode: 'invalid' as never,
      debandThreshold: 999,
      sampleRadiusPx: -5,
      detailProtectPct: Number.NaN,
      ditherStrengthPct: Number.POSITIVE_INFINITY,
      chromaEdgeRepairPct: -42,
      mixPct: 250,
    });

    expect(Object.isFrozen(sanitized)).toBe(true);
    expect(sanitized.mode).toBe('sky-gradient-deband');
    expect(sanitized.debandThreshold).toBe(64);
    expect(sanitized.sampleRadiusPx).toBe(4);
    expect(sanitized.detailProtectPct).toBe(72);
    expect(sanitized.ditherStrengthPct).toBe(0);
    expect(sanitized.chromaEdgeRepairPct).toBe(0);
    expect(sanitized.mixPct).toBe(100);
  });

  it('returns exact bit-identical non-mutating output on bypass and preserves alpha verbatim', () => {
    const src = createBandedGradientWithChromaEdgeFrame(24, 24);
    const snapshot = new Uint8ClampedArray(src);

    const bypassCfg = createBypassVideoDebandingDitherConfig();
    expect(isVideoDebandingDitherBypassed(bypassCfg)).toBe(true);
    expect(isVideoDebandingDitherBypassed({ enabled: true, mixPct: 0, debandThreshold: 30 })).toBe(
      true,
    );

    const outBypass = processVideoDebandingDitherRgba(src, 24, 24, bypassCfg);
    expect(outBypass).not.toBe(src);
    expect(outBypass).toEqual(snapshot);
    expect(src).toEqual(snapshot);

    // Active preset run preserves alpha verbatim and never mutates input
    const skyPreset = getVideoDebandingDitherPresetById('sky-gradient-smooth')!;
    const outActive = processVideoDebandingDitherRgba(src, 24, 24, skyPreset.config);
    expect(src).toEqual(snapshot);
    for (let i = 3; i < src.length; i += 4) {
      expect(outActive[i]).toBe(src[i]);
    }
  });

  it('is 100% deterministic across repeated runs and smooths banded gradients while preserving sharp edges', () => {
    const src = createBandedGradientWithChromaEdgeFrame(32, 32);
    const skyPreset = getVideoDebandingDitherPresetById('sky-gradient-smooth')!;

    const run1 = processVideoDebandingDitherRgba(src, 32, 32, skyPreset.config);
    const run2 = processVideoDebandingDitherRgba(src, 32, 32, skyPreset.config);
    expect(run1).toEqual(run2);

    // Must differ from input in the banded sky gradient region
    let changedPixels = 0;
    for (let i = 0; i < src.length; i += 4) {
      if (run1[i] !== src[i] || run1[i + 1] !== src[i + 1] || run1[i + 2] !== src[i + 2]) {
        changedPixels += 1;
      }
    }
    expect(changedPixels).toBeGreaterThan(100);

    // Sharp white foreground interior (x >= 26) should stay very close to 240
    const interiorIdx = (16 * 32 + 29) * 4;
    expect(Math.abs(run1[interiorIdx] - 240)).toBeLessThanOrEqual(4);
  });

  it('repairs 4:2:0 chroma stair-stepping while keeping luma consistent', () => {
    const src = createBandedGradientWithChromaEdgeFrame(32, 32);
    const chromaPreset = getVideoDebandingDitherPresetById('chroma-420-edge-clean')!;
    const out = processVideoDebandingDitherRgba(src, 32, 32, chromaPreset.config);

    const telemetry = analyzeVideoDebandingDitherTelemetry(src, 32, 32, chromaPreset.config);
    expect(Object.isFrozen(telemetry)).toBe(true);
    expect(telemetry.isBypassed).toBe(false);
    expect(telemetry.pixelCount).toBe(32 * 32);
    expect(telemetry.chromaEdgeSmoothDelta).toBeGreaterThan(0);
    expect(Math.abs(telemetry.meanLumaAfter - telemetry.meanLumaBefore)).toBeLessThan(3.5);
    expect(out.length).toBe(src.length);
  });

  it('produces deterministic telemetry, safe FFmpeg filtergraphs, and concise summaries across all 4 presets', () => {
    const src = createBandedGradientWithChromaEdgeFrame(24, 24);
    const bypass = createBypassVideoDebandingDitherConfig();

    expect(buildVideoDebandingDitherFiltergraph(bypass)).toBe('null');
    expect(summarizeVideoDebandingDitherConfig(bypass)).toBe('Bypass (native 8-bit)');

    const bypassTel = analyzeVideoDebandingDitherTelemetry(src, 24, 24, bypass);
    expect(bypassTel.isBypassed).toBe(true);
    expect(bypassTel.ditherRmsAmplitude).toBe(0);
    expect(bypassTel.effectiveMixPct).toBe(0);

    for (const preset of VIDEO_DEBANDING_DITHER_PRESETS) {
      const fg = buildVideoDebandingDitherFiltergraph(preset.config);
      expect(fg).not.toBe('null');
      expect(fg).toContain('deband=');
      expect(fg).toContain('noise=');
      expect(fg).not.toMatch(/[;`$<>|&]/);

      const summary = summarizeVideoDebandingDitherConfig(preset.config);
      expect(summary).toContain(getVideoDebandingDitherModeLabel(preset.config.mode));
      expect(summary).toContain(`Mix ${Math.round(preset.config.mixPct)}%`);

      const tel = analyzeVideoDebandingDitherTelemetry(src, 24, 24, preset.config);
      expect(tel.isBypassed).toBe(false);
      expect(tel.effectiveMixPct).toBe(preset.config.mixPct);
    }

    const shadowPreset = getVideoDebandingDitherPresetById('dark-shadow-deband')!;
    expect(buildVideoDebandingDitherFiltergraph(shadowPreset.config)).toContain('gradfun=');
  });

  it('handles empty or mismatched RGBA buffers gracefully without throwing', () => {
    const empty = new Uint8ClampedArray(0);
    const preset = getVideoDebandingDitherPresetById('cinema-10bit-dither')!;
    expect(processVideoDebandingDitherRgba(empty, 0, 0, preset.config)).toEqual(empty);
    const tel = analyzeVideoDebandingDitherTelemetry(empty, 0, 0, preset.config);
    expect(tel.pixelCount).toBe(0);
    expect(tel.edgeDetailPreservedPct).toBe(100);
  });
});
