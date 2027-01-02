import { describe, expect, it } from 'vitest';
import {
  AUDIO_PULTEC_HF_ATTEN_FREQS,
  AUDIO_PULTEC_HF_BOOST_FREQS,
  AUDIO_PULTEC_LF_FREQS,
  AUDIO_PULTEC_PROGRAM_EQ_LIMITS,
  AUDIO_PULTEC_PROGRAM_EQ_MAX_SAMPLE_PEAK,
  AUDIO_PULTEC_PROGRAM_EQ_MODES,
  AUDIO_PULTEC_PROGRAM_EQ_PRESETS,
  analyzeAudioPultecProgramEqTelemetry,
  buildAudioPultecProgramEqFiltergraph,
  buildAudioPultecProgramEqWebAudioParams,
  createBypassAudioPultecProgramEqConfig,
  getAudioPultecProgramEqModeLabel,
  getAudioPultecProgramEqPresetById,
  isAudioPultecProgramEqBypassed,
  processAudioPultecProgramEqStereo,
  sanitizeAudioPultecProgramEqConfig,
  summarizeAudioPultecProgramEqConfig,
} from '@/lib/audioPultecProgramEqEngine';

function makeSineStereo(
  freqHz: number,
  ampL: number,
  ampR: number,
  length: number,
  sampleRate = 48000,
): { left: Float32Array; right: Float32Array } {
  const left = new Float32Array(length);
  const right = new Float32Array(length);
  for (let i = 0; i < length; i += 1) {
    const phase = (2 * Math.PI * freqHz * i) / sampleRate;
    left[i] = Math.sin(phase) * ampL;
    right[i] = Math.sin(phase) * ampR;
  }
  return { left, right };
}

function measureRms(buf: Float32Array, skip = 512): number {
  let sum = 0;
  let count = 0;
  for (let i = skip; i < buf.length; i += 1) {
    const v = buf[i] ?? 0;
    sum += v * v;
    count += 1;
  }
  return count > 0 ? Math.sqrt(sum / count) : 0;
}

describe('Pro-NLE Phase 151 — Audio Broadcast Stereo Passive Pultec Program EQ & Transformer Iron Engine', () => {
  it('exports deeply frozen presets/constants, prototype-safe lookup, and finite-guarded sanitization', () => {
    expect(Object.isFrozen(AUDIO_PULTEC_PROGRAM_EQ_MODES)).toBe(true);
    expect(Object.isFrozen(AUDIO_PULTEC_LF_FREQS)).toBe(true);
    expect(Object.isFrozen(AUDIO_PULTEC_HF_BOOST_FREQS)).toBe(true);
    expect(Object.isFrozen(AUDIO_PULTEC_HF_ATTEN_FREQS)).toBe(true);
    expect(Object.isFrozen(AUDIO_PULTEC_PROGRAM_EQ_LIMITS)).toBe(true);
    expect(Object.isFrozen(AUDIO_PULTEC_PROGRAM_EQ_PRESETS)).toBe(true);
    expect(AUDIO_PULTEC_PROGRAM_EQ_MODES.length).toBe(4);
    expect(AUDIO_PULTEC_PROGRAM_EQ_PRESETS.length).toBe(4);

    for (const mode of AUDIO_PULTEC_PROGRAM_EQ_MODES) {
      expect(getAudioPultecProgramEqModeLabel(mode).length).toBeGreaterThan(5);
    }

    for (const preset of AUDIO_PULTEC_PROGRAM_EQ_PRESETS) {
      expect(Object.isFrozen(preset)).toBe(true);
      expect(Object.isFrozen(preset.config)).toBe(true);
      expect(preset.description.length).toBeGreaterThan(40);
      expect(getAudioPultecProgramEqPresetById(preset.id)).toBe(preset);
    }

    // Prototype-safe lookup rejects inherited keys
    expect(getAudioPultecProgramEqPresetById('constructor')).toBeUndefined();
    expect(getAudioPultecProgramEqPresetById('__proto__')).toBeUndefined();
    expect(getAudioPultecProgramEqPresetById('toString')).toBeUndefined();

    const clamped = sanitizeAudioPultecProgramEqConfig({
      enabled: true,
      mode: 'invalid-mode' as never,
      lfFreqHz: 999 as never,
      lfBoostDb: 99,
      lfAttenDb: -5,
      hfBoostFreqHz: 1234 as never,
      hfBoostDb: Number.NaN,
      hfBandwidthQ: 99,
      hfAttenFreqHz: 7777 as never,
      hfAttenDb: 42,
      transformerIron: Number.POSITIVE_INFINITY,
      outputTrimDb: -50,
      mix: 250,
    });
    expect(Object.isFrozen(clamped)).toBe(true);
    expect(clamped.mode).toBe('classic-eqp1a');
    expect(clamped.lfFreqHz).toBe(60);
    expect(clamped.lfBoostDb).toBe(10);
    expect(clamped.lfAttenDb).toBe(0);
    expect(clamped.hfBoostFreqHz).toBe(8000);
    expect(clamped.hfBoostDb).toBe(0);
    expect(clamped.hfBandwidthQ).toBe(2.5);
    expect(clamped.hfAttenFreqHz).toBe(10000);
    expect(clamped.hfAttenDb).toBe(10);
    expect(clamped.transformerIron).toBe(AUDIO_PULTEC_PROGRAM_EQ_LIMITS.transformerIron.default);
    expect(clamped.outputTrimDb).toBe(-12);
    expect(clamped.mix).toBe(100);
  });

  it('preserves exact bit-identical non-mutating bypass when disabled or mix is zero', () => {
    const bypass = createBypassAudioPultecProgramEqConfig();
    expect(isAudioPultecProgramEqBypassed(bypass)).toBe(true);
    expect(buildAudioPultecProgramEqFiltergraph(bypass)).toBe('anull');
    expect(summarizeAudioPultecProgramEqConfig(bypass)).toMatch(/Bypass/i);

    const webAudioBypass = buildAudioPultecProgramEqWebAudioParams(bypass);
    expect(Object.isFrozen(webAudioBypass)).toBe(true);
    expect(webAudioBypass.bypassed).toBe(true);
    expect(webAudioBypass.gain.dryLinear).toBe(1);
    expect(webAudioBypass.gain.wetLinear).toBe(0);

    const { left, right } = makeSineStereo(440, 0.45, 0.35, 256);
    const origL = new Float32Array(left);
    const origR = new Float32Array(right);

    const res = processAudioPultecProgramEqStereo(left, right, bypass, 48000);
    expect(Object.isFrozen(res)).toBe(true);
    expect(res.bypassed).toBe(true);
    expect(res.left).not.toBe(left);
    expect(res.right).not.toBe(right);
    expect(Array.from(res.left)).toEqual(Array.from(origL));
    expect(Array.from(res.right)).toEqual(Array.from(origR));
  });

  it('models simultaneous Pultec LF boost+attenuate, HF bell boost, HF shelf attenuation, transformer iron warmth, and <= 0.99 ceiling', () => {
    // 1. LF Boost lifts 40 Hz sub-bass, while simultaneous LF Atten reduces upper-bass
    const sub40 = makeSineStereo(40, 0.25, 0.25, 4800, 48000);
    const lfBoostOnly = processAudioPultecProgramEqStereo(
      sub40.left,
      sub40.right,
      {
        enabled: true,
        mode: 'mastering-low-trick',
        lfFreqHz: 60,
        lfBoostDb: 6,
        lfAttenDb: 0,
        transformerIron: 0,
        mix: 100,
      },
      48000,
    );
    expect(measureRms(lfBoostOnly.left)).toBeGreaterThan(measureRms(sub40.left) * 1.35);

    const upperBass140 = makeSineStereo(140, 0.25, 0.25, 4800, 48000);
    const lowTrickRes = processAudioPultecProgramEqStereo(
      upperBass140.left,
      upperBass140.right,
      {
        enabled: true,
        mode: 'mastering-low-trick',
        lfFreqHz: 60,
        lfBoostDb: 4,
        lfAttenDb: 6,
        transformerIron: 0,
        mix: 100,
      },
      48000,
    );
    expect(lowTrickRes.lowTrickDipFreqHz).toBe(Math.round(60 * 1.9));
    expect(measureRms(lowTrickRes.left)).toBeLessThan(measureRms(upperBass140.left));

    // 2. HF Bell boost lifts 10 kHz air; HF Atten shelf cuts 16 kHz top end
    const air10k = makeSineStereo(10000, 0.2, 0.2, 2400, 48000);
    const hfBoostRes = processAudioPultecProgramEqStereo(
      air10k.left,
      air10k.right,
      {
        enabled: true,
        mode: 'vocal-silk-air',
        hfBoostFreqHz: 10000,
        hfBoostDb: 6,
        hfBandwidthQ: 0.7,
        hfAttenDb: 0,
        transformerIron: 0,
        mix: 100,
      },
      48000,
    );
    expect(measureRms(hfBoostRes.left, 256)).toBeGreaterThan(measureRms(air10k.left, 256) * 1.5);

    const top16k = makeSineStereo(16000, 0.3, 0.3, 2400, 48000);
    const hfAttenRes = processAudioPultecProgramEqStereo(
      top16k.left,
      top16k.right,
      {
        enabled: true,
        mode: 'classic-eqp1a',
        hfBoostDb: 0,
        hfAttenFreqHz: 10000,
        hfAttenDb: 8,
        transformerIron: 0,
        mix: 100,
      },
      48000,
    );
    expect(measureRms(hfAttenRes.left, 256)).toBeLessThan(measureRms(top16k.left, 256) * 0.7);

    // 3. Hot input + max boost + max iron warmth remains strictly <= 0.99 and deterministic
    const hot = makeSineStereo(60, 0.95, 0.95, 1024, 48000);
    const hotConfig = {
      enabled: true,
      mode: 'transformer-iron-warmth' as const,
      lfFreqHz: 60 as const,
      lfBoostDb: 10,
      lfAttenDb: 0,
      hfBoostFreqHz: 10000 as const,
      hfBoostDb: 10,
      hfAttenDb: 0,
      transformerIron: 100,
      outputTrimDb: 6,
      mix: 100,
    };
    const run1 = processAudioPultecProgramEqStereo(hot.left, hot.right, hotConfig, 48000);
    const run2 = processAudioPultecProgramEqStereo(hot.left, hot.right, hotConfig, 48000);
    expect(run1.peakAbs).toBeLessThanOrEqual(AUDIO_PULTEC_PROGRAM_EQ_MAX_SAMPLE_PEAK);
    expect(Array.from(run1.left)).toEqual(Array.from(run2.left));
    expect(Array.from(run1.right)).toEqual(Array.from(run2.right));
  });

  it('builds deterministic telemetry, summary, WebAudio params, and bounded FFmpeg filtergraph', () => {
    const preset = getAudioPultecProgramEqPresetById('mastering-low-end-trick');
    expect(preset).toBeDefined();

    const telemetry = analyzeAudioPultecProgramEqTelemetry(preset!.config);
    expect(Object.isFrozen(telemetry)).toBe(true);
    expect(telemetry.active).toBe(true);
    expect(telemetry.lowTrickActive).toBe(true);
    expect(telemetry.lowDipFreqHz).toBeGreaterThan(preset!.config.lfFreqHz);
    expect(telemetry.transformerHarmonicPct).toBeGreaterThan(0);

    const summary = summarizeAudioPultecProgramEqConfig(preset!.config);
    expect(summary).toContain('Mastering Low-End Trick');
    expect(summary).toContain('Low-Trick Dip');
    expect(summary).toContain('Iron 30%');

    const webAudio = buildAudioPultecProgramEqWebAudioParams(preset!.config);
    expect(Object.isFrozen(webAudio)).toBe(true);
    expect(webAudio.bypassed).toBe(false);
    expect(webAudio.lfBoostShelf.frequencyHz).toBe(60);
    expect(webAudio.lfAttenShelf.frequencyHz).toBeGreaterThan(60);
    expect(webAudio.hfBoostBell.type).toBe('peaking');
    expect(webAudio.hfAttenShelf.type).toBe('highshelf');

    const fg = buildAudioPultecProgramEqFiltergraph(preset!.config);
    expect(fg).toContain('lowshelf=f=60');
    expect(fg).toContain('equalizer=f=10000');
    expect(fg).toContain('highshelf=f=20000');
    expect(fg).toContain('asoftclip=type=tanh');
    expect(fg).toContain('alimiter=limit=0.99');
  });
});
