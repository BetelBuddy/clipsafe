import { describe, expect, it } from 'vitest';
import {
  AUDIO_PARAMETRIC_EQ_MAX_BAND_DB,
  AUDIO_PARAMETRIC_EQ_MAX_LOW_CUT_HZ,
  AUDIO_PARAMETRIC_EQ_MAX_MIX_PCT,
  AUDIO_PARAMETRIC_EQ_MAX_Q,
  AUDIO_PARAMETRIC_EQ_MAX_TRIM_DB,
  AUDIO_PARAMETRIC_EQ_MIN_BAND_DB,
  AUDIO_PARAMETRIC_EQ_MIN_LOW_CUT_HZ,
  AUDIO_PARAMETRIC_EQ_MIN_MIX_PCT,
  AUDIO_PARAMETRIC_EQ_MIN_Q,
  AUDIO_PARAMETRIC_EQ_MIN_TRIM_DB,
  AUDIO_PARAMETRIC_EQ_PRESET_MAP,
  AUDIO_PARAMETRIC_EQ_PRESETS,
  computeParametricEqMagnitudeDb,
  createBypassAudioParametricEqConfig,
  getAudioParametricEqPresetById,
  normalizeAudioParametricEqConfig,
  processMonoBufferParametricEq,
  processStereoBuffersParametricEq,
  summarizeAudioParametricEqConfig,
  validateAudioParametricEqMode,
} from '@/lib/audioParametricEqEngine';

function makeSine(freqHz: number, sampleRate: number, length: number, amp = 0.5): Float32Array {
  const buf = new Float32Array(length);
  const w = (2 * Math.PI * freqHz) / sampleRate;
  for (let i = 0; i < length; i++) {
    buf[i] = amp * Math.sin(w * i);
  }
  return buf;
}

function measureRms(buf: Float32Array, start = 0): number {
  let sumSq = 0;
  let count = 0;
  for (let i = start; i < buf.length; i++) {
    sumSq += buf[i] * buf[i];
    count += 1;
  }
  return count > 0 ? Math.sqrt(sumSq / count) : 0;
}

describe('audioParametricEqEngine (Pro-NLE Phase 71)', () => {
  it('validates all 4 operating modes, clamps out-of-range/NaN inputs, and freezes configs & presets', () => {
    expect(validateAudioParametricEqMode('master-transparent')).toBe('master-transparent');
    expect(validateAudioParametricEqMode('vocal-presence')).toBe('vocal-presence');
    expect(validateAudioParametricEqMode('warm-analog-shelf')).toBe('warm-analog-shelf');
    expect(validateAudioParametricEqMode('broadcast-cleanup')).toBe('broadcast-cleanup');
    expect(validateAudioParametricEqMode('__proto__')).toBe('master-transparent');
    expect(validateAudioParametricEqMode('unknown-mode')).toBe('master-transparent');

    const clamped = normalizeAudioParametricEqConfig({
      enabled: true,
      mode: 'invalid' as unknown as 'master-transparent',
      lowCutHz: 9999,
      lowShelfDb: -99,
      lowMidBellDb: Number.NaN,
      presenceBellDb: Number.POSITIVE_INFINITY,
      highShelfDb: 42,
      qFactor: 0.01,
      outputTrimDb: 99,
      mix: 250,
    });

    expect(Object.isFrozen(clamped)).toBe(true);
    expect(clamped.mode).toBe('master-transparent');
    expect(clamped.lowCutHz).toBe(AUDIO_PARAMETRIC_EQ_MAX_LOW_CUT_HZ);
    expect(clamped.lowShelfDb).toBe(AUDIO_PARAMETRIC_EQ_MIN_BAND_DB);
    expect(clamped.lowMidBellDb).toBe(0);
    expect(clamped.presenceBellDb).toBe(0);
    expect(clamped.highShelfDb).toBe(AUDIO_PARAMETRIC_EQ_MAX_BAND_DB);
    expect(clamped.qFactor).toBe(AUDIO_PARAMETRIC_EQ_MIN_Q);
    expect(clamped.outputTrimDb).toBe(AUDIO_PARAMETRIC_EQ_MAX_TRIM_DB);
    expect(clamped.mix).toBe(AUDIO_PARAMETRIC_EQ_MAX_MIX_PCT);

    const lowClamped = normalizeAudioParametricEqConfig({
      enabled: true,
      lowCutHz: -50,
      qFactor: 50,
      outputTrimDb: -100,
      mix: -20,
    });
    expect(lowClamped.lowCutHz).toBe(AUDIO_PARAMETRIC_EQ_MIN_LOW_CUT_HZ);
    expect(lowClamped.qFactor).toBe(AUDIO_PARAMETRIC_EQ_MAX_Q);
    expect(lowClamped.outputTrimDb).toBe(AUDIO_PARAMETRIC_EQ_MIN_TRIM_DB);
    expect(lowClamped.mix).toBe(AUDIO_PARAMETRIC_EQ_MIN_MIX_PCT);

    // 4 deeply frozen studio presets + prototype-safe ReadonlyMap lookup
    expect(AUDIO_PARAMETRIC_EQ_PRESETS).toHaveLength(4);
    expect(Object.isFrozen(AUDIO_PARAMETRIC_EQ_PRESETS)).toBe(true);
    expect(AUDIO_PARAMETRIC_EQ_PRESET_MAP.size).toBe(4);
    for (const preset of AUDIO_PARAMETRIC_EQ_PRESETS) {
      expect(Object.isFrozen(preset)).toBe(true);
      expect(Object.isFrozen(preset.config)).toBe(true);
      expect(getAudioParametricEqPresetById(preset.id)).toBe(preset);
    }
    expect(getAudioParametricEqPresetById('constructor')).toBe(AUDIO_PARAMETRIC_EQ_PRESETS[0]);
    expect(getAudioParametricEqPresetById('toString')).toBe(AUDIO_PARAMETRIC_EQ_PRESETS[0]);
  });

  it('preserves exact bypass identity and never mutates caller mono/stereo buffers', () => {
    const sampleRate = 48000;
    const mono = makeSine(1000, sampleRate, 256, 0.42);
    const monoSnapshot = new Float32Array(mono);
    const bypass = createBypassAudioParametricEqConfig();

    expect(Object.isFrozen(bypass)).toBe(true);
    expect(summarizeAudioParametricEqConfig(bypass)).toBe(
      'Parametric 5-Band EQ · Bypass (Flat 0.0 dB)',
    );
    expect(computeParametricEqMagnitudeDb(bypass, 100, sampleRate)).toBe(0);
    expect(computeParametricEqMagnitudeDb(bypass, 3200, sampleRate)).toBe(0);

    const monoRes = processMonoBufferParametricEq(mono, sampleRate, bypass);
    expect(monoRes.summary.bypassed).toBe(true);
    expect(monoRes.output).not.toBe(mono);
    expect(Array.from(monoRes.output)).toEqual(Array.from(monoSnapshot));
    expect(Array.from(mono)).toEqual(Array.from(monoSnapshot));

    const left = makeSine(440, sampleRate, 256, 0.35);
    const right = makeSine(880, sampleRate, 256, 0.25);
    const leftSnap = new Float32Array(left);
    const rightSnap = new Float32Array(right);

    const stereoRes = processStereoBuffersParametricEq(left, right, sampleRate, bypass);
    expect(stereoRes.summary.bypassed).toBe(true);
    expect(Array.from(stereoRes.left)).toEqual(Array.from(leftSnap));
    expect(Array.from(stereoRes.right)).toEqual(Array.from(rightSnap));
    expect(Array.from(left)).toEqual(Array.from(leftSnap));
    expect(Array.from(right)).toEqual(Array.from(rightSnap));
  });

  it('applies 5-band RBJ biquad filtering matching analytical computeParametricEqMagnitudeDb', () => {
    const sampleRate = 48000;

    // 1. High-pass filter attenuates 40 Hz rumble when lowCutHz = 150 Hz
    const hpfConfig = normalizeAudioParametricEqConfig({
      enabled: true,
      mode: 'broadcast-cleanup',
      lowCutHz: 150,
      mix: 100,
    });
    const rumble = makeSine(40, sampleRate, 4800, 0.4);
    const hpfRes = processMonoBufferParametricEq(rumble, sampleRate, hpfConfig);
    const inRms40 = measureRms(rumble, 1200);
    const outRms40 = measureRms(hpfRes.output, 1200);
    const measuredDb40 = 20 * Math.log10(outRms40 / inRms40);
    const predictedDb40 = computeParametricEqMagnitudeDb(hpfConfig, 40, sampleRate);
    expect(measuredDb40).toBeLessThan(-12);
    expect(Math.abs(measuredDb40 - predictedDb40)).toBeLessThan(0.5);

    // 2. Presence bell boost (+6 dB @ 3200 Hz) lifts 3200 Hz tone accurately
    const presenceConfig = normalizeAudioParametricEqConfig({
      enabled: true,
      mode: 'vocal-presence',
      presenceBellDb: 6,
      mix: 100,
    });
    const tone3200 = makeSine(3200, sampleRate, 4800, 0.2);
    const presRes = processMonoBufferParametricEq(tone3200, sampleRate, presenceConfig);
    const measuredDb3200 =
      20 * Math.log10(measureRms(presRes.output, 1200) / measureRms(tone3200, 1200));
    const predictedDb3200 = computeParametricEqMagnitudeDb(presenceConfig, 3200, sampleRate);
    expect(measuredDb3200).toBeGreaterThan(5.0);
    expect(Math.abs(measuredDb3200 - predictedDb3200)).toBeLessThan(0.35);

    // 3. High-shelf air boost (+6 dB @ 10 kHz) lifts 12 kHz air band
    const airConfig = normalizeAudioParametricEqConfig({
      enabled: true,
      mode: 'master-transparent',
      highShelfDb: 6,
      mix: 100,
    });
    expect(computeParametricEqMagnitudeDb(airConfig, 12000, sampleRate)).toBeGreaterThan(3.5);
    expect(Math.abs(computeParametricEqMagnitudeDb(airConfig, 200, sampleRate))).toBeLessThan(0.4);
  });

  it('enforces Float32-safe soft safety ceiling (<= 0.99) and sanitizes non-finite samples', () => {
    const sampleRate = 48000;
    const hot = makeSine(3200, sampleRate, 1024, 0.85);
    hot[10] = Number.NaN;
    hot[11] = Number.POSITIVE_INFINITY;
    hot[12] = Number.NEGATIVE_INFINITY;
    const hotSnap = new Float32Array(hot);

    const boostConfig = normalizeAudioParametricEqConfig({
      enabled: true,
      mode: 'warm-analog-shelf',
      lowShelfDb: 12,
      presenceBellDb: 12,
      highShelfDb: 12,
      outputTrimDb: 6,
      mix: 100,
    });

    const res = processMonoBufferParametricEq(hot, sampleRate, boostConfig);
    expect(res.summary.bypassed).toBe(false);
    expect(res.summary.safetyCeilingEngaged).toBe(true);

    let maxAbs = 0;
    for (let i = 0; i < res.output.length; i++) {
      expect(Number.isFinite(res.output[i])).toBe(true);
      const a = Math.abs(res.output[i]);
      if (a > maxAbs) maxAbs = a;
    }
    expect(maxAbs).toBeLessThanOrEqual(0.99 + 1e-6);

    // Original buffer untouched (NaN still at index 10)
    expect(Number.isNaN(hot[10])).toBe(true);
    expect(hot[100]).toBe(hotSnap[100]);
  });

  it('processes stereo channels independently and formats human-readable telemetry summary', () => {
    const sampleRate = 48000;
    const left = makeSine(3200, sampleRate, 2048, 0.25);
    const right = makeSine(100, sampleRate, 2048, 0.25);
    const preset = getAudioParametricEqPresetById('podcast-voice-polish');

    const res = processStereoBuffersParametricEq(left, right, sampleRate, preset.config);
    expect(res.summary.bypassed).toBe(false);
    expect(res.summary.mode).toBe('vocal-presence');
    expect(res.summary.statusText).toBe(
      'Parametric 5-Band EQ · Vocal Presence · HPF 85 Hz · Low -1.5 dB · Mid -2.5 dB · Pres +3.5 dB · Air +2.0 dB · Mix 100%',
    );

    // Left (3.2 kHz) boosted by Presence, Right (100 Hz) attenuated by HPF + Low Shelf
    expect(measureRms(res.left, 512)).toBeGreaterThan(measureRms(left, 512));
    expect(measureRms(res.right, 512)).toBeLessThan(measureRms(right, 512));
  });
});
