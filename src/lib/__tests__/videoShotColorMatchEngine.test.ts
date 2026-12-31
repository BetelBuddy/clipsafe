import { describe, expect, it } from 'vitest';
import {
  VIDEO_SHOT_COLOR_MATCH_PRESETS,
  VIDEO_SHOT_COLOR_MATCH_PRESET_MAP,
  applyVideoShotColorMatchToRgba,
  computeShotColorDeltaMetrics,
  createBypassVideoShotColorMatchConfig,
  extractFrameColorStats,
  getVideoShotColorMatchPresetById,
  normalizeVideoShotColorMatchConfig,
  summarizeVideoShotColorMatchConfig,
  type VideoShotColorMatchMode,
} from '@/lib/videoShotColorMatchEngine';

function createGradientFrame(
  width: number,
  height: number,
  baseR: number,
  baseG: number,
  baseB: number,
  spread: number,
  alpha = 255,
): Uint8ClampedArray {
  const out = new Uint8ClampedArray(width * height * 4);
  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      const idx = (y * width + x) * 4;
      const t = (x / Math.max(1, width - 1) - 0.5) * 2;
      const s = (y / Math.max(1, height - 1) - 0.5) * 2;
      out[idx] = Math.max(0, Math.min(255, Math.round(baseR + t * spread)));
      out[idx + 1] = Math.max(0, Math.min(255, Math.round(baseG + s * spread * 0.8)));
      out[idx + 2] = Math.max(0, Math.min(255, Math.round(baseB - t * spread * 0.6)));
      out[idx + 3] = alpha;
    }
  }
  return out;
}

describe('videoShotColorMatchEngine (Pro-NLE Phase 74)', () => {
  it('guarantees exact bit-identical bypass identity and safe copy on empty/mismatched buffers', () => {
    const src = createGradientFrame(8, 8, 90, 120, 170, 35, 213);
    const snapshot = new Uint8ClampedArray(src);

    const bypass = createBypassVideoShotColorMatchConfig();
    const outBypass = applyVideoShotColorMatchToRgba(src, 8, 8, bypass);
    expect(outBypass).not.toBe(src);
    expect(Array.from(outBypass)).toEqual(Array.from(snapshot));

    // enabled: true but mix: 0 must also be bit-identical
    const outZeroMix = applyVideoShotColorMatchToRgba(src, 8, 8, {
      ...bypass,
      enabled: true,
      colorStrength: 90,
      lumaMatch: 80,
      whiteBalanceAlign: 70,
      mix: 0,
    });
    expect(Array.from(outZeroMix)).toEqual(Array.from(snapshot));

    // Empty and mismatched dimensions return safe non-mutated copy
    const empty = new Uint8ClampedArray(0);
    expect(applyVideoShotColorMatchToRgba(empty, 0, 0, { enabled: true, mix: 100 })).toHaveLength(0);

    const mismatched = applyVideoShotColorMatchToRgba(src, 16, 16, {
      enabled: true,
      colorStrength: 80,
      mix: 100,
    });
    expect(Array.from(mismatched)).toEqual(Array.from(snapshot));
    expect(Array.from(src)).toEqual(Array.from(snapshot));
  });

  it('never mutates source or reference buffers and preserves alpha channel verbatim', () => {
    const src = createGradientFrame(8, 8, 70, 110, 165, 30, 187);
    const ref = createGradientFrame(8, 8, 175, 130, 90, 45, 255);
    // Vary alpha per pixel
    for (let i = 0; i < 64; i += 1) {
      src[i * 4 + 3] = (i * 7) % 256;
    }
    const srcCopy = new Uint8ClampedArray(src);
    const refCopy = new Uint8ClampedArray(ref);

    const out = applyVideoShotColorMatchToRgba(
      src,
      8,
      8,
      {
        enabled: true,
        mode: 'reinhard-lab-transfer',
        colorStrength: 85,
        lumaMatch: 80,
        whiteBalanceAlign: 75,
        skinProtect: 50,
        mix: 100,
      },
      ref,
    );

    expect(Array.from(src)).toEqual(Array.from(srcCopy));
    expect(Array.from(ref)).toEqual(Array.from(refCopy));
    for (let i = 0; i < 64; i += 1) {
      expect(out[i * 4 + 3]).toBe(srcCopy[i * 4 + 3]);
    }
  });

  it('converges source frame mean/std toward a distinct reference frame across all 4 matching modes', () => {
    // Cool, darker source frame vs warm, brighter reference frame
    const src = createGradientFrame(12, 12, 72, 104, 158, 22);
    const ref = createGradientFrame(12, 12, 178, 146, 102, 46);

    const srcStats = extractFrameColorStats(src, 12, 12);
    const refStats = extractFrameColorStats(ref, 12, 12);
    const beforeMetrics = computeShotColorDeltaMetrics(srcStats, refStats);

    expect(srcStats.kelvinOffset).toBeLessThan(0);
    expect(refStats.kelvinOffset).toBeGreaterThan(0);
    expect(beforeMetrics.rgbMeanDelta).toBeGreaterThan(40);

    const modes: VideoShotColorMatchMode[] = [
      'reinhard-lab-transfer',
      'rgb-mean-std-match',
      'white-balance-align',
      'luma-contrast-curve',
    ];

    for (const mode of modes) {
      const matched = applyVideoShotColorMatchToRgba(
        src,
        12,
        12,
        {
          enabled: true,
          mode,
          colorStrength: 85,
          lumaMatch: 85,
          whiteBalanceAlign: 85,
          skinProtect: 0,
          mix: 100,
        },
        ref,
      );
      const matchedStats = extractFrameColorStats(matched, 12, 12);
      const afterMetrics = computeShotColorDeltaMetrics(matchedStats, refStats);

      expect(afterMetrics.rgbMeanDelta).toBeLessThan(beforeMetrics.rgbMeanDelta);
      expect(afterMetrics.lumaDelta).toBeLessThan(beforeMetrics.lumaDelta);
      expect(afterMetrics.matchScorePct).toBeGreaterThan(beforeMetrics.matchScorePct);
    }
  });

  it('reduces chroma shift on Rec.709 YCbCr skin-tone pixels when skinProtect is enabled', () => {
    // Warm skin-tone patch (R=205, G=150, B=118 -> Cb ~ 104, Cr ~ 154)
    const skinFrame = createGradientFrame(8, 8, 205, 150, 118, 6);
    // Strong cyan/blue reference frame to induce heavy chroma shift
    const coolRef = createGradientFrame(8, 8, 65, 145, 210, 20);

    const unprotected = applyVideoShotColorMatchToRgba(
      skinFrame,
      8,
      8,
      {
        enabled: true,
        mode: 'reinhard-lab-transfer',
        colorStrength: 100,
        lumaMatch: 0,
        whiteBalanceAlign: 80,
        skinProtect: 0,
        mix: 100,
      },
      coolRef,
    );

    const protectedOut = applyVideoShotColorMatchToRgba(
      skinFrame,
      8,
      8,
      {
        enabled: true,
        mode: 'reinhard-lab-transfer',
        colorStrength: 100,
        lumaMatch: 0,
        whiteBalanceAlign: 80,
        skinProtect: 100,
        mix: 100,
      },
      coolRef,
    );

    const origStats = extractFrameColorStats(skinFrame, 8, 8);
    const unprotectedStats = extractFrameColorStats(unprotected, 8, 8);
    const protectedStats = extractFrameColorStats(protectedOut, 8, 8);

    const shiftUnprotected = computeShotColorDeltaMetrics(origStats, unprotectedStats).chromaDelta;
    const shiftProtected = computeShotColorDeltaMetrics(origStats, protectedStats).chromaDelta;

    expect(shiftUnprotected).toBeGreaterThan(5);
    expect(shiftProtected).toBeLessThan(shiftUnprotected * 0.5);
  });

  it('exposes 4 deeply frozen presets with prototype-safe ReadonlyMap lookup', () => {
    expect(VIDEO_SHOT_COLOR_MATCH_PRESETS).toHaveLength(4);
    expect(Object.isFrozen(VIDEO_SHOT_COLOR_MATCH_PRESETS)).toBe(true);
    expect(VIDEO_SHOT_COLOR_MATCH_PRESET_MAP.size).toBe(4);

    for (const preset of VIDEO_SHOT_COLOR_MATCH_PRESETS) {
      expect(Object.isFrozen(preset)).toBe(true);
      expect(Object.isFrozen(preset.config)).toBe(true);
      expect(VIDEO_SHOT_COLOR_MATCH_PRESET_MAP.get(preset.id)).toBe(preset);
      expect(getVideoShotColorMatchPresetById(preset.id)).toBe(preset);
    }

    // Prototype pollution / invalid keys fall back safely
    expect(getVideoShotColorMatchPresetById('__proto__').id).toBe('multi-cam-interview-match');
    expect(getVideoShotColorMatchPresetById('constructor').id).toBe('multi-cam-interview-match');
    expect(getVideoShotColorMatchPresetById('toString').id).toBe('multi-cam-interview-match');
    expect(getVideoShotColorMatchPresetById(null).id).toBe('multi-cam-interview-match');
    expect(getVideoShotColorMatchPresetById(undefined).id).toBe('multi-cam-interview-match');
  });

  it('clamps out-of-range and non-finite config values safely and supports synthetic reference targets', () => {
    const normalized = normalizeVideoShotColorMatchConfig({
      enabled: true,
      mode: 'unknown-mode' as unknown as VideoShotColorMatchMode,
      colorStrength: Number.NaN,
      lumaMatch: 999,
      whiteBalanceAlign: -50,
      skinProtect: Number.POSITIVE_INFINITY,
      mix: 150,
    });

    expect(normalized.mode).toBe('reinhard-lab-transfer');
    expect(normalized.colorStrength).toBe(0);
    expect(normalized.lumaMatch).toBe(100);
    expect(normalized.whiteBalanceAlign).toBe(0);
    expect(normalized.skinProtect).toBe(50);
    expect(normalized.mix).toBe(100);

    // Works with no live referenceRgba using synthetic preset target
    const src = createGradientFrame(6, 6, 80, 100, 150, 15);
    const preset = getVideoShotColorMatchPresetById('daylight-to-tungsten-wb');
    const out = applyVideoShotColorMatchToRgba(src, 6, 6, preset.config);
    const outStats = extractFrameColorStats(out, 6, 6);
    const srcStats = extractFrameColorStats(src, 6, 6);
    expect(outStats.kelvinOffset).toBeGreaterThan(srcStats.kelvinOffset);
  });

  it('formats concise telemetry summaries for bypass, active configs, and delta metrics', () => {
    expect(summarizeVideoShotColorMatchConfig(createBypassVideoShotColorMatchConfig())).toBe(
      'Shot Color Match · Bypass (0% match)',
    );

    const preset = getVideoShotColorMatchPresetById('multi-cam-interview-match');
    expect(summarizeVideoShotColorMatchConfig(preset.config)).toBe(
      'Shot Color Match · Reinhard Lab · Color 75% · Luma 65% · WB 70% · Skin 80% · Mix 100%',
    );

    const srcStats = extractFrameColorStats(createGradientFrame(4, 4, 90, 110, 140, 10), 4, 4);
    const refStats = extractFrameColorStats(createGradientFrame(4, 4, 150, 130, 100, 20), 4, 4);
    const delta = computeShotColorDeltaMetrics(srcStats, refStats);
    const withDelta = summarizeVideoShotColorMatchConfig(preset.config, delta);
    expect(withDelta).toContain('Match ');
    expect(withDelta).toContain('ΔK +');
  });
});
