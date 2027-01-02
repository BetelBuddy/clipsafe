import { describe, expect, it } from 'vitest';
import {
  VIDEO_TEMPORAL_DENOISE_PRESETS,
  VIDEO_TEMPORAL_DENOISE_PRESET_MAP,
  analyzeVideoTemporalDenoiseFrame,
  applyVideoTemporalDenoiseToRgba,
  createBypassVideoTemporalDenoiseConfig,
  getVideoTemporalDenoisePresetById,
  normalizeVideoTemporalDenoiseConfig,
  normalizeVideoTemporalDenoiseMode,
  processVideoTemporalDenoiseFrame,
  summarizeVideoTemporalDenoiseConfig,
} from '@/lib/videoTemporalDenoiseEngine';

function createSolidFrame(
  width: number,
  height: number,
  r: number,
  g: number,
  b: number,
  a = 255,
): Uint8ClampedArray {
  const buf = new Uint8ClampedArray(width * height * 4);
  for (let i = 0; i < width * height; i += 1) {
    buf[i * 4] = r;
    buf[i * 4 + 1] = g;
    buf[i * 4 + 2] = b;
    buf[i * 4 + 3] = a;
  }
  return buf;
}

describe('videoTemporalDenoiseEngine (Pro-NLE Phase 72)', () => {
  it('deeply freezes presets and resolves prototype-safe preset lookups via ReadonlyMap', () => {
    expect(VIDEO_TEMPORAL_DENOISE_PRESETS).toHaveLength(4);
    expect(Object.isFrozen(VIDEO_TEMPORAL_DENOISE_PRESETS)).toBe(true);
    expect(VIDEO_TEMPORAL_DENOISE_PRESET_MAP.size).toBe(4);

    for (const preset of VIDEO_TEMPORAL_DENOISE_PRESETS) {
      expect(Object.isFrozen(preset)).toBe(true);
      expect(Object.isFrozen(preset.config)).toBe(true);
      expect(getVideoTemporalDenoisePresetById(preset.id).id).toBe(preset.id);
    }

    // Prototype pollution / invalid ID safety
    expect(getVideoTemporalDenoisePresetById('__proto__').id).toBe('night-iso-cleanup');
    expect(getVideoTemporalDenoisePresetById('constructor').id).toBe('night-iso-cleanup');
    expect(getVideoTemporalDenoisePresetById(null).id).toBe('night-iso-cleanup');
  });

  it('normalizes modes and clamps non-finite/out-of-range numeric parameters safely', () => {
    expect(normalizeVideoTemporalDenoiseMode('low-light-iso')).toBe('low-light-iso');
    expect(normalizeVideoTemporalDenoiseMode('temporal-motion-guard')).toBe('temporal-motion-guard');
    expect(normalizeVideoTemporalDenoiseMode('chroma-color-speckle')).toBe('chroma-color-speckle');
    expect(normalizeVideoTemporalDenoiseMode('detail-safe-broadcast')).toBe('detail-safe-broadcast');
    expect(normalizeVideoTemporalDenoiseMode('invalid-mode')).toBe('low-light-iso');

    const normalized = normalizeVideoTemporalDenoiseConfig({
      enabled: true,
      mode: 'chroma-color-speckle',
      lumaDenoise: Number.NaN,
      chromaDenoise: 999,
      temporalBlend: -40,
      motionThreshold: Number.POSITIVE_INFINITY,
      detailPreserve: 150,
      mix: 120,
    });
    expect(Object.isFrozen(normalized)).toBe(true);
    expect(normalized.enabled).toBe(true);
    expect(normalized.lumaDenoise).toBe(0);
    expect(normalized.chromaDenoise).toBe(100);
    expect(normalized.temporalBlend).toBe(0);
    expect(normalized.motionThreshold).toBe(65);
    expect(normalized.detailPreserve).toBe(100);
    expect(normalized.mix).toBe(100);
  });

  it('returns exact non-mutating bypass identity and preserves alpha verbatim', () => {
    const src = new Uint8ClampedArray([
      10, 20, 30, 128,
      200, 150, 90, 64,
      45, 220, 110, 255,
      12, 34, 56, 0,
    ]);
    const snapshot = new Uint8ClampedArray(src);
    const bypass = createBypassVideoTemporalDenoiseConfig();
    const out = applyVideoTemporalDenoiseToRgba(src, null, 2, 2, bypass);

    expect(out).not.toBe(src);
    expect(Array.from(out)).toEqual(Array.from(snapshot));
    expect(Array.from(src)).toEqual(Array.from(snapshot));

    // Active processing still preserves alpha verbatim and never mutates input
    const active = getVideoTemporalDenoisePresetById('night-iso-cleanup').config;
    const denoised = applyVideoTemporalDenoiseToRgba(src, snapshot, 2, 2, active);
    expect(Array.from(src)).toEqual(Array.from(snapshot));
    expect(denoised[3]).toBe(128);
    expect(denoised[7]).toBe(64);
    expect(denoised[11]).toBe(255);
    expect(denoised[15]).toBe(0);
  });

  it('blends static noisy pixels temporally while rejecting high-motion pixels to prevent ghosting', () => {
    const width = 4;
    const height = 4;
    // Current frame: left half static ~80 with +10 noise; right half bright moving object (240)
    const current = createSolidFrame(width, height, 90, 90, 90, 255);
    const previous = createSolidFrame(width, height, 76, 76, 76, 255);

    // Put a bright moving block on right half of current frame (big delta vs previous 76)
    for (let y = 0; y < height; y += 1) {
      for (let x = 2; x < width; x += 1) {
        const idx = (y * width + x) * 4;
        current[idx] = 240;
        current[idx + 1] = 240;
        current[idx + 2] = 240;
      }
    }

    const config = normalizeVideoTemporalDenoiseConfig({
      enabled: true,
      mode: 'temporal-motion-guard',
      lumaDenoise: 0,
      chromaDenoise: 0,
      temporalBlend: 80,
      motionThreshold: 70,
      detailPreserve: 0,
      mix: 100,
    });

    const result = processVideoTemporalDenoiseFrame(current, previous, width, height, config);
    expect(Object.isFrozen(result)).toBe(true);
    expect(Object.isFrozen(result.telemetry)).toBe(true);

    // Static left pixel (x=0, y=0) should blend down toward previous (76) from 90
    const staticPixelR = result.output[0];
    expect(staticPixelR).toBeLessThan(88);
    expect(staticPixelR).toBeGreaterThanOrEqual(76);

    // Moving right pixel (x=3, y=0) should be rejected by motion guard and remain 240 (zero ghosting)
    const movingIdx = (0 * width + 3) * 4;
    expect(result.output[movingIdx]).toBe(240);

    // Telemetry should reflect ~50% temporal lock and ~50% motion rejection
    expect(result.telemetry.hasTemporalReference).toBe(true);
    expect(result.telemetry.temporalLockPct).toBeCloseTo(50, 0);
    expect(result.telemetry.motionRejectedPct).toBeCloseTo(50, 0);
    expect(result.summary).toContain('Lock 50%');
  });

  it('reduces low-light chroma color speckle while keeping luma contrast and reporting deterministic telemetry', () => {
    const width = 5;
    const height = 5;
    // Uniform mid-gray background with a magenta/green chroma speckle at center pixel
    const frame = createSolidFrame(width, height, 60, 60, 60, 255);
    const centerIdx = (2 * width + 2) * 4;
    // Magenta speckle with similar luma (~60)
    frame[centerIdx] = 95;
    frame[centerIdx + 1] = 44;
    frame[centerIdx + 2] = 95;

    const chromaSpreadBefore = Math.abs(frame[centerIdx] - frame[centerIdx + 1]);
    const preset = getVideoTemporalDenoisePresetById('interview-chroma-smooth').config;
    const out = applyVideoTemporalDenoiseToRgba(frame, null, width, height, preset);
    const chromaSpreadAfter = Math.abs(out[centerIdx] - out[centerIdx + 1]);

    expect(chromaSpreadAfter).toBeLessThan(chromaSpreadBefore);

    const telemetry = analyzeVideoTemporalDenoiseFrame(frame, null, width, height, preset);
    expect(telemetry.hasTemporalReference).toBe(false);
    expect(telemetry.chromaSmoothingPct).toBe(84);
    expect(telemetry.estimatedNoiseReductionPct).toBeGreaterThan(20);

    const summary = summarizeVideoTemporalDenoiseConfig(preset, telemetry);
    expect(summary).toContain('Temporal Denoise · Interview Chroma Smooth');
    expect(summary).toContain('Chroma 84%');
    expect(summary).toContain('Est. NR');
    expect(summarizeVideoTemporalDenoiseConfig(createBypassVideoTemporalDenoiseConfig())).toBe(
      'Temporal Denoise · Bypass (0% NR)',
    );
  });
});
