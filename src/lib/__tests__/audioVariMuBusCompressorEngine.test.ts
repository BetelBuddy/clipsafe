import { describe, expect, it } from 'vitest';
import {
  AUDIO_VARI_MU_LIMITS,
  AUDIO_VARI_MU_MAX_SAMPLE_PEAK,
  AUDIO_VARI_MU_MODES,
  AUDIO_VARI_MU_PRESETS,
  AUDIO_VARI_MU_TIME_CONSTANTS,
  analyzeAudioVariMuBusCompressorTelemetry,
  buildAudioVariMuBusCompressorFiltergraph,
  createBypassAudioVariMuBusCompressorConfig,
  getAudioVariMuBusCompressorLiveStatus,
  getAudioVariMuBusCompressorModeLabel,
  getAudioVariMuBusCompressorPresetById,
  getAudioVariMuTimeConstantSpec,
  isAudioVariMuBusCompressorBypassed,
  processAudioVariMuBusCompressorStereo,
  sanitizeAudioVariMuBusCompressorConfig,
  sanitizeAudioVariMuBusCompressorMode,
  sanitizeAudioVariMuTimeConstant,
  summarizeAudioVariMuBusCompressorConfig,
} from '@/lib/audioVariMuBusCompressorEngine';

function makeTestStereoSignal(length: number, amplitude = 0.6, sampleRate = 48000): {
  left: Float32Array;
  right: Float32Array;
} {
  const left = new Float32Array(length);
  const right = new Float32Array(length);
  for (let i = 0; i < length; i++) {
    const t = i / sampleRate;
    // Mix of 220 Hz center + 660 Hz side harmonic + periodic transient bursts
    const burst = i % 2400 < 240 ? 1.4 : 0.75;
    const mid = Math.sin(2 * Math.PI * 220 * t) * amplitude * burst;
    const side = Math.sin(2 * Math.PI * 660 * t) * amplitude * 0.35;
    left[i] = Math.max(-0.95, Math.min(0.95, mid + side));
    right[i] = Math.max(-0.95, Math.min(0.95, mid - side));
  }
  return { left, right };
}

describe('Pro-NLE Phase 153 — Audio Vari-Mu Vacuum-Tube Mastering Bus Compressor Engine', () => {
  it('deeply freezes constants, modes, time constants, and presets with prototype-safe ReadonlyMap lookup', () => {
    expect(Object.isFrozen(AUDIO_VARI_MU_MODES)).toBe(true);
    expect(Object.isFrozen(AUDIO_VARI_MU_TIME_CONSTANTS)).toBe(true);
    expect(Object.isFrozen(AUDIO_VARI_MU_LIMITS)).toBe(true);
    expect(Object.isFrozen(AUDIO_VARI_MU_PRESETS)).toBe(true);
    expect(AUDIO_VARI_MU_MODES.length).toBe(4);
    expect(AUDIO_VARI_MU_TIME_CONSTANTS.length).toBe(6);
    expect(AUDIO_VARI_MU_PRESETS.length).toBe(4);

    for (const preset of AUDIO_VARI_MU_PRESETS) {
      expect(Object.isFrozen(preset)).toBe(true);
      expect(Object.isFrozen(preset.config)).toBe(true);
      expect(getAudioVariMuBusCompressorPresetById(preset.id)).toBe(preset);
    }

    // Prototype-pollution safety
    expect(getAudioVariMuBusCompressorPresetById('__proto__')).toBeNull();
    expect(getAudioVariMuBusCompressorPresetById('constructor')).toBeNull();
    expect(getAudioVariMuBusCompressorPresetById('toString')).toBeNull();
    expect(getAudioVariMuBusCompressorPresetById(null)).toBeNull();
  });

  it('sanitizes invalid/NaN/Infinity inputs and clamps all parameters to strict bounds', () => {
    expect(sanitizeAudioVariMuBusCompressorMode('unknown')).toBe('fairchild-stereo-link');
    expect(sanitizeAudioVariMuBusCompressorMode('lateral-vertical-ms')).toBe('lateral-vertical-ms');
    expect(getAudioVariMuBusCompressorModeLabel('tube-overdrive-limit')).toBe('Tube Overdrive Limit');

    expect(sanitizeAudioVariMuTimeConstant(Number.NaN)).toBe(2);
    expect(sanitizeAudioVariMuTimeConstant(-3)).toBe(1);
    expect(sanitizeAudioVariMuTimeConstant(99)).toBe(6);
    expect(getAudioVariMuTimeConstantSpec(6).dualStageWeight).toBeGreaterThan(0);

    const sanitized = sanitizeAudioVariMuBusCompressorConfig({
      enabled: true,
      mode: 'invalid' as never,
      inputDriveDb: 999,
      dcThresholdDb: -999,
      timeConstant: 12 as never,
      tubeBiasWarmth: Number.POSITIVE_INFINITY,
      sidechainHpfHz: 5,
      stereoLinkPct: -50,
      outputMakeupDb: 40,
      mix: 250,
    });

    expect(Object.isFrozen(sanitized)).toBe(true);
    expect(sanitized.mode).toBe('fairchild-stereo-link');
    expect(sanitized.inputDriveDb).toBe(AUDIO_VARI_MU_LIMITS.inputDriveDb.max);
    expect(sanitized.dcThresholdDb).toBe(AUDIO_VARI_MU_LIMITS.dcThresholdDb.min);
    expect(sanitized.timeConstant).toBe(6);
    expect(sanitized.tubeBiasWarmth).toBe(AUDIO_VARI_MU_LIMITS.tubeBiasWarmth.default);
    expect(sanitized.sidechainHpfHz).toBe(AUDIO_VARI_MU_LIMITS.sidechainHpfHz.min);
    expect(sanitized.stereoLinkPct).toBe(0);
    expect(sanitized.outputMakeupDb).toBe(AUDIO_VARI_MU_LIMITS.outputMakeupDb.max);
    expect(sanitized.mix).toBe(100);
  });

  it('guarantees exact bit-identical non-mutating bypass when disabled or mix <= 0 and returns anull filtergraph', () => {
    const bypassCfg = createBypassAudioVariMuBusCompressorConfig();
    expect(isAudioVariMuBusCompressorBypassed(bypassCfg)).toBe(true);
    expect(buildAudioVariMuBusCompressorFiltergraph(bypassCfg)).toBe('anull');
    expect(summarizeAudioVariMuBusCompressorConfig(bypassCfg)).toContain('Bypass');
    expect(getAudioVariMuBusCompressorLiveStatus(bypassCfg)).toContain('Bypass');

    const { left, right } = makeTestStereoSignal(1024, 0.55);
    const origLeft = new Float32Array(left);
    const origRight = new Float32Array(right);

    const res = processAudioVariMuBusCompressorStereo(left, right, bypassCfg, 48000);
    expect(Object.isFrozen(res)).toBe(true);
    expect(res.bypassed).toBe(true);
    expect(res.peakGrDb).toBe(0);
    expect(res.effectiveDynamicRatio).toBe(1);
    expect(res.left).not.toBe(left);
    expect(res.right).not.toBe(right);
    expect(Array.from(res.left)).toEqual(Array.from(origLeft));
    expect(Array.from(res.right)).toEqual(Array.from(origRight));
    expect(Array.from(left)).toEqual(Array.from(origLeft));
    expect(Array.from(right)).toEqual(Array.from(origRight));
  });

  it('exhibits progressive variable-mu ratio curvature, Lateral/Vertical M/S separation, soft-knee ceiling <= 0.99, deterministic repeatability, and bounded FFmpeg filtergraph', () => {
    const { left, right } = makeTestStereoSignal(4800, 0.72, 48000);
    const quiet = makeTestStereoSignal(4800, 0.12, 48000);

    const gluePreset = getAudioVariMuBusCompressorPresetById('fairchild-670-master-glue')!;
    const loudRes = processAudioVariMuBusCompressorStereo(left, right, gluePreset.config, 48000);
    const quietRes = processAudioVariMuBusCompressorStereo(quiet.left, quiet.right, gluePreset.config, 48000);

    // Progressive variable-mu curvature: louder signal triggers deeper GR and higher dynamic ratio
    expect(loudRes.bypassed).toBe(false);
    expect(loudRes.peakGrDb).toBeGreaterThan(quietRes.peakGrDb);
    expect(loudRes.effectiveDynamicRatio).toBeGreaterThan(quietRes.effectiveDynamicRatio);
    expect(loudRes.harmonicThdPct).toBeGreaterThan(0);

    // Determinism
    const loudRes2 = processAudioVariMuBusCompressorStereo(left, right, gluePreset.config, 48000);
    expect(Array.from(loudRes2.left)).toEqual(Array.from(loudRes.left));
    expect(Array.from(loudRes2.right)).toEqual(Array.from(loudRes.right));

    // Extreme overdrive still respects strict <= 0.99 Float32 ceiling
    const overdrivePreset = getAudioVariMuBusCompressorPresetById('transformer-bloom-tube-limiter')!;
    const extremeCfg = sanitizeAudioVariMuBusCompressorConfig({
      ...overdrivePreset.config,
      inputDriveDb: 18,
      outputMakeupDb: 12,
      tubeBiasWarmth: 100,
      mix: 100,
    });
    const extremeRes = processAudioVariMuBusCompressorStereo(left, right, extremeCfg, 48000);
    expect(extremeRes.peakAbs).toBeLessThanOrEqual(AUDIO_VARI_MU_MAX_SAMPLE_PEAK);
    for (let i = 0; i < extremeRes.left.length; i++) {
      expect(Math.abs(extremeRes.left[i])).toBeLessThanOrEqual(AUDIO_VARI_MU_MAX_SAMPLE_PEAK);
      expect(Math.abs(extremeRes.right[i])).toBeLessThanOrEqual(AUDIO_VARI_MU_MAX_SAMPLE_PEAK);
    }

    // Lateral/Vertical M/S mode telemetry & FFmpeg filtergraph
    const msPreset = getAudioVariMuBusCompressorPresetById('lat-vert-ms-wide-master')!;
    const msTelemetry = analyzeAudioVariMuBusCompressorTelemetry(msPreset.config);
    expect(Object.isFrozen(msTelemetry)).toBe(true);
    expect(msTelemetry.active).toBe(true);
    expect(msTelemetry.lateralVerticalActive).toBe(true);
    expect(msTelemetry.peakGrDb).toBeGreaterThan(0);

    const filtergraph = buildAudioVariMuBusCompressorFiltergraph(msPreset.config);
    expect(filtergraph).toContain('acompressor=');
    expect(filtergraph).toContain('asoftclip=');
    expect(filtergraph).toContain('alimiter=limit=0.99');
  });
});
