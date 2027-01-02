import { describe, expect, it } from 'vitest';
import {
  AUDIO_BBD_DIMENSION_LIMITS,
  AUDIO_BBD_DIMENSION_MODES,
  AUDIO_BBD_DIMENSION_PRESETS,
  AUDIO_BBD_MAX_SAMPLE_PEAK,
  AUDIO_BBD_STAGE_COUNTS,
  analyzeAudioBbdDimensionChorusTelemetry,
  buildAudioBbdDimensionChorusFiltergraph,
  createBypassAudioBbdDimensionChorusConfig,
  getAudioBbdDimensionChorusLiveStatus,
  getAudioBbdDimensionChorusModeLabel,
  getAudioBbdDimensionChorusPresetById,
  isAudioBbdDimensionChorusBypassed,
  processAudioBbdDimensionChorusStereo,
  sanitizeAudioBbdDimensionChorusConfig,
  sanitizeAudioBbdDimensionChorusMode,
  sanitizeAudioBbdStageCount,
  summarizeAudioBbdDimensionChorusConfig,
} from '@/lib/audioBbdDimensionChorusEngine';

function makeStereoSignal(length: number, amplitude = 0.58, sampleRate = 48000): {
  left: Float32Array;
  right: Float32Array;
} {
  const left = new Float32Array(length);
  const right = new Float32Array(length);
  for (let i = 0; i < length; i++) {
    const t = i / sampleRate;
    const bass = Math.sin(2 * Math.PI * 80 * t) * amplitude * 0.45;
    const mid = Math.sin(2 * Math.PI * 440 * t) * amplitude * 0.45;
    const air = Math.sin(2 * Math.PI * 2400 * t) * amplitude * 0.25;
    const sample = Math.max(-0.95, Math.min(0.95, bass + mid + air));
    left[i] = sample;
    right[i] = sample;
  }
  return { left, right };
}

describe('Pro-NLE Phase 155 — Audio Analog BBD Ensemble Dimension Chorus & Clock-Noise Compander Engine', () => {
  it('deeply freezes constants, modes, stage counts, and presets with prototype-safe ReadonlyMap lookup', () => {
    expect(Object.isFrozen(AUDIO_BBD_DIMENSION_MODES)).toBe(true);
    expect(Object.isFrozen(AUDIO_BBD_STAGE_COUNTS)).toBe(true);
    expect(Object.isFrozen(AUDIO_BBD_DIMENSION_LIMITS)).toBe(true);
    expect(Object.isFrozen(AUDIO_BBD_DIMENSION_PRESETS)).toBe(true);
    expect(AUDIO_BBD_DIMENSION_MODES.length).toBe(4);
    expect(AUDIO_BBD_STAGE_COUNTS.length).toBe(4);
    expect(AUDIO_BBD_DIMENSION_PRESETS.length).toBe(6);

    for (const preset of AUDIO_BBD_DIMENSION_PRESETS) {
      expect(Object.isFrozen(preset)).toBe(true);
      expect(Object.isFrozen(preset.config)).toBe(true);
      expect(preset.description.length).toBeGreaterThan(40);
      expect(getAudioBbdDimensionChorusPresetById(preset.id)).toBe(preset);
    }

    // Prototype-pollution safety
    expect(getAudioBbdDimensionChorusPresetById('__proto__')).toBeNull();
    expect(getAudioBbdDimensionChorusPresetById('constructor')).toBeNull();
    expect(getAudioBbdDimensionChorusPresetById('toString')).toBeNull();
    expect(getAudioBbdDimensionChorusPresetById(null)).toBeNull();
  });

  it('sanitizes invalid/NaN/Infinity inputs and clamps all parameters to strict bounds', () => {
    expect(sanitizeAudioBbdDimensionChorusMode('invalid')).toBe('dimension-dual-bbd');
    expect(sanitizeAudioBbdDimensionChorusMode('ensemble-tri-chorus')).toBe('ensemble-tri-chorus');
    expect(getAudioBbdDimensionChorusModeLabel('broadcast-mono-safe')).toBe('Broadcast Mono-Safe');

    expect(sanitizeAudioBbdStageCount(Number.NaN)).toBe(1024);
    expect(sanitizeAudioBbdStageCount(100)).toBe(512);
    expect(sanitizeAudioBbdStageCount(2000)).toBe(2048);
    expect(sanitizeAudioBbdStageCount(9999)).toBe(4096);

    const sanitized = sanitizeAudioBbdDimensionChorusConfig({
      enabled: true,
      mode: 'bad' as never,
      bbdStages: 99999 as never,
      clockRateKhz: 5,
      lfoRateHz: 50,
      lfoDepthPct: Number.POSITIVE_INFINITY,
      stereoSpreadPct: -10,
      companderEmphasisPct: 300,
      clockNoiseFloorDb: 0,
      monoLowCutHz: 10,
      mix: 180,
    });

    expect(Object.isFrozen(sanitized)).toBe(true);
    expect(sanitized.mode).toBe('dimension-dual-bbd');
    expect(sanitized.bbdStages).toBe(4096);
    expect(sanitized.clockRateKhz).toBe(AUDIO_BBD_DIMENSION_LIMITS.clockRateKhz.min);
    expect(sanitized.lfoRateHz).toBe(AUDIO_BBD_DIMENSION_LIMITS.lfoRateHz.max);
    expect(sanitized.lfoDepthPct).toBe(AUDIO_BBD_DIMENSION_LIMITS.lfoDepthPct.default);
    expect(sanitized.stereoSpreadPct).toBe(0);
    expect(sanitized.companderEmphasisPct).toBe(100);
    expect(sanitized.clockNoiseFloorDb).toBe(AUDIO_BBD_DIMENSION_LIMITS.clockNoiseFloorDb.max);
    expect(sanitized.monoLowCutHz).toBe(AUDIO_BBD_DIMENSION_LIMITS.monoLowCutHz.min);
    expect(sanitized.mix).toBe(100);
  });

  it('guarantees exact bit-identical non-mutating bypass when disabled or mix <= 0 and returns anull filtergraph', () => {
    const bypassCfg = createBypassAudioBbdDimensionChorusConfig();
    expect(isAudioBbdDimensionChorusBypassed(bypassCfg)).toBe(true);
    expect(buildAudioBbdDimensionChorusFiltergraph(bypassCfg)).toBe('anull');
    expect(summarizeAudioBbdDimensionChorusConfig(bypassCfg)).toContain('Bypass');
    expect(getAudioBbdDimensionChorusLiveStatus(bypassCfg)).toContain('Bypass');

    const { left, right } = makeStereoSignal(1024, 0.55);
    const origLeft = new Float32Array(left);
    const origRight = new Float32Array(right);

    const res = processAudioBbdDimensionChorusStereo(left, right, bypassCfg, 48000);
    expect(Object.isFrozen(res)).toBe(true);
    expect(res.bypassed).toBe(true);
    expect(res.phaseCorrelation).toBe(1);
    expect(res.combFilterRisk).toBe('low');
    expect(res.left).not.toBe(left);
    expect(res.right).not.toBe(right);
    expect(Array.from(res.left)).toEqual(Array.from(origLeft));
    expect(Array.from(res.right)).toEqual(Array.from(origRight));
    expect(Array.from(left)).toEqual(Array.from(origLeft));
    expect(Array.from(right)).toEqual(Array.from(origRight));
  });

  it('models BBD delay/Nyquist telemetry, stereo decorrelation, compander clock-noise suppression, deterministic repeatability, soft-knee ceiling <= 0.99, and FFmpeg parity', () => {
    const { left, right } = makeStereoSignal(4800, 0.7, 48000);

    const ensemblePreset = getAudioBbdDimensionChorusPresetById('dimension-mode-4-ensemble')!;
    const monoSafePreset = getAudioBbdDimensionChorusPresetById('broadcast-mono-safe')!;

    const ensembleTelemetry = analyzeAudioBbdDimensionChorusTelemetry(ensemblePreset.config);
    const monoSafeTelemetry = analyzeAudioBbdDimensionChorusTelemetry(monoSafePreset.config);

    expect(Object.isFrozen(ensembleTelemetry)).toBe(true);
    expect(ensembleTelemetry.active).toBe(true);
    expect(ensembleTelemetry.delayWindowMs).toBeGreaterThan(monoSafeTelemetry.delayWindowMs);
    expect(ensembleTelemetry.nyquistCutoffHz).toBeLessThan(monoSafeTelemetry.nyquistCutoffHz);
    expect(monoSafeTelemetry.phaseCorrelation).toBeGreaterThan(ensembleTelemetry.phaseCorrelation);
    expect(monoSafeTelemetry.combFilterRisk).toBe('low');
    expect(monoSafeTelemetry.effectiveClockNoiseDb).toBeLessThan(monoSafePreset.config.clockNoiseFloorDb);

    // Deterministic stereo processing & stereo widening
    const res1 = processAudioBbdDimensionChorusStereo(left, right, ensemblePreset.config, 48000);
    const res2 = processAudioBbdDimensionChorusStereo(left, right, ensemblePreset.config, 48000);
    expect(res1.bypassed).toBe(false);
    expect(Array.from(res2.left)).toEqual(Array.from(res1.left));
    expect(Array.from(res2.right)).toEqual(Array.from(res1.right));

    // Stereo decorrelation: L and R should diverge from mono input
    let diffEnergy = 0;
    for (let i = 0; i < res1.left.length; i++) {
      const d = res1.left[i] - res1.right[i];
      diffEnergy += d * d;
    }
    expect(diffEnergy).toBeGreaterThan(0.1);

    // Extreme settings still enforce strict <= 0.99 Float32 ceiling
    const hot = makeStereoSignal(2400, 0.95, 48000);
    const extremeCfg = sanitizeAudioBbdDimensionChorusConfig({
      ...ensemblePreset.config,
      bbdStages: 4096,
      lfoDepthPct: 100,
      stereoSpreadPct: 100,
      companderEmphasisPct: 100,
      mix: 100,
    });
    const extremeRes = processAudioBbdDimensionChorusStereo(hot.left, hot.right, extremeCfg, 48000);
    expect(extremeRes.peakAbs).toBeLessThanOrEqual(AUDIO_BBD_MAX_SAMPLE_PEAK);
    for (let i = 0; i < extremeRes.left.length; i++) {
      expect(Math.abs(extremeRes.left[i])).toBeLessThanOrEqual(AUDIO_BBD_MAX_SAMPLE_PEAK);
      expect(Math.abs(extremeRes.right[i])).toBeLessThanOrEqual(AUDIO_BBD_MAX_SAMPLE_PEAK);
    }

    // FFmpeg filtergraph parity
    const filtergraph = buildAudioBbdDimensionChorusFiltergraph(ensemblePreset.config);
    expect(filtergraph).toContain('chorus=');
    expect(filtergraph).toContain('lowpass=f=');
    expect(filtergraph).toContain('stereotools=');
    expect(filtergraph).toContain('alimiter=limit=0.99');
  });
});
