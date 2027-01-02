import { describe, expect, it } from 'vitest';
import {
  SKIN_RETOUCH_MAX_DETAIL_PRESERVE,
  SKIN_RETOUCH_MAX_FEATHER,
  SKIN_RETOUCH_MAX_MIX,
  SKIN_RETOUCH_MAX_REDNESS,
  SKIN_RETOUCH_MAX_SHINE,
  SKIN_RETOUCH_MAX_SMOOTHING,
  SKIN_RETOUCH_MAX_TOLERANCE,
  SKIN_RETOUCH_MAX_WARMTH,
  SKIN_RETOUCH_MIN_DETAIL_PRESERVE,
  SKIN_RETOUCH_MIN_FEATHER,
  SKIN_RETOUCH_MIN_MIX,
  SKIN_RETOUCH_MIN_REDNESS,
  SKIN_RETOUCH_MIN_SHINE,
  SKIN_RETOUCH_MIN_SMOOTHING,
  SKIN_RETOUCH_MIN_TOLERANCE,
  SKIN_RETOUCH_MIN_WARMTH,
  VIDEO_SKIN_TONE_RETOUCH_PRESET_MAP,
  VIDEO_SKIN_TONE_RETOUCH_PRESETS,
  buildSkinToneQualifierMask,
  computeSkinToneProbability,
  createBypassVideoSkinToneRetouchConfig,
  getVideoSkinToneRetouchPresetById,
  normalizeVideoSkinToneRetouchConfig,
  processRgbaFrameSkinToneRetouch,
  summarizeVideoSkinToneRetouchConfig,
} from '@/lib/videoSkinToneRetouchEngine';

function makePortraitTestFrame(width: number, height: number): Uint8ClampedArray {
  const rgba = new Uint8ClampedArray(width * height * 4);
  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      const idx = (y * width + x) * 4;
      const inFace = x >= 4 && x < width - 4 && y >= 4 && y < height - 4;
      if (inFace) {
        // Skin tone with subtle alternating blemish/texture variation + a bright shiny forehead patch
        const isForeheadShine = y >= 5 && y <= 7 && x >= 6 && x <= 10;
        const isEyeEdge = y === 10 && x >= 6 && x <= 9;
        if (isEyeEdge) {
          // Dark high-contrast eye/lash edge
          rgba[idx] = 22;
          rgba[idx + 1] = 20;
          rgba[idx + 2] = 24;
          rgba[idx + 3] = 250;
        } else if (isForeheadShine) {
          // Hot specular skin highlight
          rgba[idx] = 245;
          rgba[idx + 1] = 212;
          rgba[idx + 2] = 188;
          rgba[idx + 3] = 255;
        } else {
          // Mildly flushed warm skin tone with deterministic +/- 12 blemish variation
          const blemish = (x + y) % 2 === 0 ? 10 : -10;
          rgba[idx] = Math.min(255, Math.max(0, 214 + blemish));
          rgba[idx + 1] = Math.min(255, Math.max(0, 152 + Math.round(blemish * 0.7)));
          rgba[idx + 2] = Math.min(255, Math.max(0, 128 + Math.round(blemish * 0.6)));
          rgba[idx + 3] = 240;
        }
      } else {
        // Cool studio blue-teal background
        rgba[idx] = 28;
        rgba[idx + 1] = 96;
        rgba[idx + 2] = 148;
        rgba[idx + 3] = 200;
      }
    }
  }
  return rgba;
}

describe('Pro-NLE Phase 68 — Video Skin Tone Qualifier, Portrait Smoothing & Beauty Retouch Engine', () => {
  it('exports 4 deeply frozen studio presets backed by prototype-safe ReadonlyMap', () => {
    expect(VIDEO_SKIN_TONE_RETOUCH_PRESETS).toHaveLength(4);
    expect(Object.isFrozen(VIDEO_SKIN_TONE_RETOUCH_PRESETS)).toBe(true);
    expect(VIDEO_SKIN_TONE_RETOUCH_PRESET_MAP.size).toBe(4);

    const ids = VIDEO_SKIN_TONE_RETOUCH_PRESETS.map((p) => p.id);
    expect(ids).toEqual([
      'natural-interview',
      'broadcast-portrait',
      'studio-glamour',
      'warm-documentary',
    ]);

    for (const preset of VIDEO_SKIN_TONE_RETOUCH_PRESETS) {
      expect(Object.isFrozen(preset)).toBe(true);
      expect(Object.isFrozen(preset.config)).toBe(true);
      expect(getVideoSkinToneRetouchPresetById(preset.id)).toBe(preset);
    }

    // Prototype-safe fallback
    expect(getVideoSkinToneRetouchPresetById('__proto__')).toBe(VIDEO_SKIN_TONE_RETOUCH_PRESETS[0]);
    expect(getVideoSkinToneRetouchPresetById('constructor')).toBe(VIDEO_SKIN_TONE_RETOUCH_PRESETS[0]);
    expect(getVideoSkinToneRetouchPresetById('toString')).toBe(VIDEO_SKIN_TONE_RETOUCH_PRESETS[0]);
    expect(getVideoSkinToneRetouchPresetById(null)).toBe(VIDEO_SKIN_TONE_RETOUCH_PRESETS[0]);
  });

  it('strictly clamps hostile, out-of-range, and non-finite configuration inputs', () => {
    const high = normalizeVideoSkinToneRetouchConfig({
      enabled: true,
      presetId: 'unknown' as never,
      smoothing: 999,
      detailPreserve: 500,
      warmth: 250,
      rednessBalance: 300,
      shineControl: 400,
      hueTolerance: 999,
      saturationTolerance: 999,
      feather: 999,
      mix: 250,
      showMask: true,
    });

    expect(Object.isFrozen(high)).toBe(true);
    expect(high.presetId).toBeNull();
    expect(high.smoothing).toBe(SKIN_RETOUCH_MAX_SMOOTHING);
    expect(high.detailPreserve).toBe(SKIN_RETOUCH_MAX_DETAIL_PRESERVE);
    expect(high.warmth).toBe(SKIN_RETOUCH_MAX_WARMTH);
    expect(high.rednessBalance).toBe(SKIN_RETOUCH_MAX_REDNESS);
    expect(high.shineControl).toBe(SKIN_RETOUCH_MAX_SHINE);
    expect(high.hueTolerance).toBe(SKIN_RETOUCH_MAX_TOLERANCE);
    expect(high.saturationTolerance).toBe(SKIN_RETOUCH_MAX_TOLERANCE);
    expect(high.feather).toBe(SKIN_RETOUCH_MAX_FEATHER);
    expect(high.mix).toBe(SKIN_RETOUCH_MAX_MIX);
    expect(high.showMask).toBe(true);

    const low = normalizeVideoSkinToneRetouchConfig({
      enabled: true,
      presetId: 'studio-glamour',
      smoothing: -50,
      detailPreserve: -20,
      warmth: -999,
      rednessBalance: -30,
      shineControl: -10,
      hueTolerance: -15,
      saturationTolerance: -40,
      feather: -25,
      mix: -100,
      showMask: false,
    });

    expect(low.presetId).toBe('studio-glamour');
    expect(low.smoothing).toBe(SKIN_RETOUCH_MIN_SMOOTHING);
    expect(low.detailPreserve).toBe(SKIN_RETOUCH_MIN_DETAIL_PRESERVE);
    expect(low.warmth).toBe(SKIN_RETOUCH_MIN_WARMTH);
    expect(low.rednessBalance).toBe(SKIN_RETOUCH_MIN_REDNESS);
    expect(low.shineControl).toBe(SKIN_RETOUCH_MIN_SHINE);
    expect(low.hueTolerance).toBe(SKIN_RETOUCH_MIN_TOLERANCE);
    expect(low.saturationTolerance).toBe(SKIN_RETOUCH_MIN_TOLERANCE);
    expect(low.feather).toBe(SKIN_RETOUCH_MIN_FEATHER);
    expect(low.mix).toBe(SKIN_RETOUCH_MIN_MIX);

    const nanFallback = normalizeVideoSkinToneRetouchConfig({
      enabled: true,
      smoothing: Number.NaN,
      detailPreserve: Number.POSITIVE_INFINITY,
      warmth: Number.NEGATIVE_INFINITY,
      rednessBalance: Number.NaN,
      shineControl: Number.NaN,
      mix: Number.NaN,
    });
    expect(nanFallback.smoothing).toBe(0);
    expect(nanFallback.detailPreserve).toBe(68);
    expect(nanFallback.warmth).toBe(0);
    expect(nanFallback.rednessBalance).toBe(0);
    expect(nanFallback.shineControl).toBe(0);
    expect(nanFallback.mix).toBe(100);
  });

  it('qualifies diverse human skin tones while rejecting blue backgrounds, foliage green, black hair, and clipped white', () => {
    // Light, medium, and deep warm skin tones
    expect(computeSkinToneProbability(232, 185, 158)).toBeGreaterThan(0.5);
    expect(computeSkinToneProbability(198, 138, 108)).toBeGreaterThan(0.5);
    expect(computeSkinToneProbability(132, 84, 62)).toBeGreaterThan(0.35);

    // Non-skin colors should be strongly rejected
    expect(computeSkinToneProbability(28, 96, 148)).toBeLessThan(0.05); // blue background
    expect(computeSkinToneProbability(42, 165, 58)).toBeLessThan(0.05); // green foliage
    expect(computeSkinToneProbability(14, 14, 16)).toBe(0); // black hair / eye pupil
    expect(computeSkinToneProbability(255, 255, 255)).toBe(0); // clipped white
  });

  it('preserves exact bypass identity, alpha channel verbatim, and never mutates input buffers', () => {
    const width = 16;
    const height = 16;
    const frame = makePortraitTestFrame(width, height);
    const snapshot = new Uint8ClampedArray(frame);

    // Disabled bypass
    const bypassCfg = createBypassVideoSkinToneRetouchConfig();
    const resBypass = processRgbaFrameSkinToneRetouch(frame, width, height, bypassCfg);
    expect(Object.isFrozen(resBypass)).toBe(true);
    expect(resBypass.output).not.toBe(frame);
    expect(resBypass.output).toEqual(snapshot);
    expect(frame).toEqual(snapshot);
    expect(resBypass.summary).toContain('Skin Retouch · Bypass (0% mix)');

    // Enabled with all strengths = 0 & showMask = false also preserves exact identity
    const zeroStrength = processRgbaFrameSkinToneRetouch(frame, width, height, {
      enabled: true,
      smoothing: 0,
      warmth: 0,
      rednessBalance: 0,
      shineControl: 0,
      mix: 100,
      showMask: false,
    });
    expect(zeroStrength.output).toEqual(snapshot);

    // Empty / invalid dimensions safety
    const emptyRes = processRgbaFrameSkinToneRetouch(new Uint8ClampedArray(0), 0, 0, bypassCfg);
    expect(emptyRes.output.length).toBe(0);
    expect(emptyRes.skinCoveragePct).toBe(0);
    expect(Object.isFrozen(emptyRes)).toBe(true);
  });

  it('smooths skin blemishes while keeping background & eye edges intact, supports mask preview, and applies warmth/redness/shine deterministically', () => {
    const width = 16;
    const height = 16;
    const frame = makePortraitTestFrame(width, height);
    const snapshot = new Uint8ClampedArray(frame);

    const maskRes = buildSkinToneQualifierMask(frame, width, height);
    expect(Object.isFrozen(maskRes)).toBe(true);
    expect(maskRes.skinCoveragePct).toBeGreaterThan(10);
    expect(maskRes.activePixels).toBeGreaterThan(10);

    // Deterministic preset processing across all 4 studio presets
    for (const preset of VIDEO_SKIN_TONE_RETOUCH_PRESETS) {
      const resA = processRgbaFrameSkinToneRetouch(frame, width, height, preset.config);
      const resB = processRgbaFrameSkinToneRetouch(frame, width, height, preset.config);
      expect(resA.output).toEqual(resB.output);
      expect(frame).toEqual(snapshot);

      // Alpha preserved verbatim on every pixel
      for (let i = 3; i < frame.length; i += 4) {
        expect(resA.output[i]).toBe(frame[i]);
      }

      // Cool blue corner background pixel (0,0) untouched
      expect(resA.output[0]).toBe(frame[0]);
      expect(resA.output[1]).toBe(frame[1]);
      expect(resA.output[2]).toBe(frame[2]);

      // Dark eye edge pixel (7,10) stays dark (edge preserved)
      const eyeIdx = (10 * width + 7) * 4;
      expect(resA.output[eyeIdx]).toBeLessThan(35);

      expect(resA.summary).toContain(preset.label);
      expect(resA.summary).toContain(`Smooth ${preset.config.smoothing}%`);
    }

    // Smoothing reduces local pixel variance in skin region
    const smoothRes = processRgbaFrameSkinToneRetouch(frame, width, height, {
      enabled: true,
      smoothing: 85,
      detailPreserve: 10,
      warmth: 0,
      rednessBalance: 0,
      shineControl: 0,
      mix: 100,
    });
    const skinIdxA = (8 * width + 8) * 4;
    const skinIdxB = (8 * width + 9) * 4;
    const rawDiff = Math.abs(frame[skinIdxA] - frame[skinIdxB]);
    const smoothDiff = Math.abs(smoothRes.output[skinIdxA] - smoothRes.output[skinIdxB]);
    expect(smoothDiff).toBeLessThan(rawDiff);

    // Redness reduction lowers R-G excess on flushed skin
    const redRes = processRgbaFrameSkinToneRetouch(frame, width, height, {
      enabled: true,
      smoothing: 0,
      rednessBalance: 80,
      mix: 100,
    });
    const rawRG = frame[skinIdxA] - frame[skinIdxA + 1];
    const reducedRG = redRes.output[skinIdxA] - redRes.output[skinIdxA + 1];
    expect(reducedRG).toBeLessThan(rawRG);

    // Shine control attenuates hot specular forehead pixel luminance
    const shineRes = processRgbaFrameSkinToneRetouch(frame, width, height, {
      enabled: true,
      smoothing: 0,
      shineControl: 90,
      mix: 100,
    });
    const foreheadIdx = (6 * width + 8) * 4;
    const rawLuma = frame[foreheadIdx] + frame[foreheadIdx + 1] + frame[foreheadIdx + 2];
    const tamedLuma =
      shineRes.output[foreheadIdx] +
      shineRes.output[foreheadIdx + 1] +
      shineRes.output[foreheadIdx + 2];
    expect(tamedLuma).toBeLessThan(rawLuma);

    // Mask overlay mode dims background and highlights skin, reporting Mask ON in summary
    const maskPreviewRes = processRgbaFrameSkinToneRetouch(frame, width, height, {
      enabled: true,
      showMask: true,
      mix: 100,
    });
    expect(maskPreviewRes.summary).toContain('Mask ON');
    expect(maskPreviewRes.output[2]).toBeLessThan(frame[2]); // dimmed blue background
    expect(maskPreviewRes.output[3]).toBe(frame[3]); // alpha preserved verbatim

    // Standalone telemetry helper
    const summaryText = summarizeVideoSkinToneRetouchConfig(
      getVideoSkinToneRetouchPresetById('broadcast-portrait').config,
      42.5,
    );
    expect(summaryText).toBe(
      'Skin Retouch · Broadcast Portrait · Skin 42.5% · Smooth 46% · Detail 64% · Redness 38% · Shine 54% · Warmth +10',
    );
  });
});
