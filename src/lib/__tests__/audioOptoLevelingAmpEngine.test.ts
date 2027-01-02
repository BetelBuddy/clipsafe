import { describe, expect, it } from 'vitest';
import {
  AUDIO_OPTO_LEVELING_AMP_LIMITS,
  AUDIO_OPTO_LEVELING_AMP_MAX_SAMPLE_PEAK,
  AUDIO_OPTO_LEVELING_AMP_MODES,
  AUDIO_OPTO_LEVELING_AMP_PRESETS,
  analyzeAudioOptoLevelingAmpTelemetry,
  buildAudioOptoLevelingAmpFiltergraph,
  buildAudioOptoLevelingAmpWebAudioParams,
  createBypassAudioOptoLevelingAmpConfig,
  getAudioOptoLevelingAmpPresetById,
  isAudioOptoLevelingAmpBypassed,
  processAudioOptoLevelingAmpStereo,
  sanitizeAudioOptoLevelingAmpConfig,
  summarizeAudioOptoLevelingAmpConfig,
} from '@/lib/audioOptoLevelingAmpEngine';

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

describe('Pro-NLE Phase 149 — Audio Broadcast Stereo Optical T4B Opto-Cell Leveling Amplifier Engine', () => {
  it('exports deeply frozen presets/constants, prototype-safe lookup, and finite-guarded sanitization', () => {
    expect(Object.isFrozen(AUDIO_OPTO_LEVELING_AMP_MODES)).toBe(true);
    expect(Object.isFrozen(AUDIO_OPTO_LEVELING_AMP_LIMITS)).toBe(true);
    expect(Object.isFrozen(AUDIO_OPTO_LEVELING_AMP_PRESETS)).toBe(true);
    expect(AUDIO_OPTO_LEVELING_AMP_PRESETS.length).toBe(4);

    for (const preset of AUDIO_OPTO_LEVELING_AMP_PRESETS) {
      expect(Object.isFrozen(preset)).toBe(true);
      expect(Object.isFrozen(preset.config)).toBe(true);
      expect(preset.description.length).toBeGreaterThan(40);
      expect(getAudioOptoLevelingAmpPresetById(preset.id)).toBe(preset);
    }

    // Prototype-safe lookup rejects inherited keys
    expect(getAudioOptoLevelingAmpPresetById('constructor')).toBeUndefined();
    expect(getAudioOptoLevelingAmpPresetById('__proto__')).toBeUndefined();
    expect(getAudioOptoLevelingAmpPresetById('toString')).toBeUndefined();

    const clamped = sanitizeAudioOptoLevelingAmpConfig({
      enabled: true,
      mode: 'unknown-mode' as never,
      peakReduction: 999,
      makeupGainDb: -99,
      r37Emphasis: Number.NaN,
      releaseTailSec: 42,
      tubeWarmth: -20,
      stereoLink: Number.POSITIVE_INFINITY,
      mix: 150,
    });
    expect(Object.isFrozen(clamped)).toBe(true);
    expect(clamped.mode).toBe('compress');
    expect(clamped.peakReduction).toBe(100);
    expect(clamped.makeupGainDb).toBe(-12);
    expect(clamped.r37Emphasis).toBe(AUDIO_OPTO_LEVELING_AMP_LIMITS.r37Emphasis.default);
    expect(clamped.releaseTailSec).toBe(5);
    expect(clamped.tubeWarmth).toBe(0);
    expect(clamped.stereoLink).toBe(AUDIO_OPTO_LEVELING_AMP_LIMITS.stereoLink.default);
    expect(clamped.mix).toBe(100);
  });

  it('preserves exact bit-identical non-mutating bypass when disabled or mix is zero', () => {
    const bypass = createBypassAudioOptoLevelingAmpConfig();
    expect(isAudioOptoLevelingAmpBypassed(bypass)).toBe(true);
    expect(buildAudioOptoLevelingAmpFiltergraph(bypass)).toBe('anull');
    expect(summarizeAudioOptoLevelingAmpConfig(bypass)).toMatch(/Bypass/i);

    const webAudioBypass = buildAudioOptoLevelingAmpWebAudioParams(bypass);
    expect(Object.isFrozen(webAudioBypass)).toBe(true);
    expect(webAudioBypass.bypassed).toBe(true);
    expect(webAudioBypass.gain.dryLinear).toBe(1);
    expect(webAudioBypass.gain.wetLinear).toBe(0);

    const { left, right } = makeSineStereo(1000, 0.5, 0.35, 256);
    const origL = new Float32Array(left);
    const origR = new Float32Array(right);

    const res = processAudioOptoLevelingAmpStereo(left, right, bypass, 48000);
    expect(Object.isFrozen(res)).toBe(true);
    expect(res.bypassed).toBe(true);
    expect(res.peakGainReductionDb).toBe(0);
    expect(res.left).not.toBe(left);
    expect(res.right).not.toBe(right);
    expect(Array.from(res.left)).toEqual(Array.from(origL));
    expect(Array.from(res.right)).toEqual(Array.from(origR));
  });

  it('applies dual-stage program-dependent optical release, compress vs limit ratio, R37 sidechain emphasis, and stereo-link vs dual-mono', () => {
    // 1. Compress (3:1) vs Limit (10:1) should produce stronger GR in Limit mode
    const signal = makeSineStereo(1000, 0.75, 0.75, 4800, 48000);
    const compRes = processAudioOptoLevelingAmpStereo(
      signal.left,
      signal.right,
      { enabled: true, mode: 'compress', peakReduction: 65, makeupGainDb: 0, mix: 100 },
      48000,
    );
    const limitRes = processAudioOptoLevelingAmpStereo(
      signal.left,
      signal.right,
      { enabled: true, mode: 'limit', peakReduction: 65, makeupGainDb: 0, mix: 100 },
      48000,
    );
    expect(compRes.bypassed).toBe(false);
    expect(limitRes.peakGainReductionDb).toBeGreaterThan(compRes.peakGainReductionDb);
    expect(limitRes.peakAbs).toBeLessThanOrEqual(AUDIO_OPTO_LEVELING_AMP_MAX_SAMPLE_PEAK);

    // 2. Program-dependent memory tail: sustained loud passage yields longer effective release tail than brief transient
    const shortBurstL = new Float32Array(9600);
    const shortBurstR = new Float32Array(9600);
    for (let i = 0; i < 480; i += 1) {
      const s = Math.sin((2 * Math.PI * 1000 * i) / 48000) * 0.85;
      shortBurstL[i] = s;
      shortBurstR[i] = s;
    }
    const longBurstL = new Float32Array(9600);
    const longBurstR = new Float32Array(9600);
    for (let i = 0; i < 7200; i += 1) {
      const s = Math.sin((2 * Math.PI * 1000 * i) / 48000) * 0.85;
      longBurstL[i] = s;
      longBurstR[i] = s;
    }
    const tailCfg = {
      enabled: true,
      mode: 'broadcast-vocal' as const,
      peakReduction: 70,
      releaseTailSec: 3.0,
      mix: 100,
    };
    const shortRes = processAudioOptoLevelingAmpStereo(shortBurstL, shortBurstR, tailCfg, 48000);
    const longRes = processAudioOptoLevelingAmpStereo(longBurstL, longBurstR, tailCfg, 48000);
    expect(longRes.effectiveReleaseTailSec).toBeGreaterThan(shortRes.effectiveReleaseTailSec);

    // 3. R37 sidechain high-pass pre-emphasis reduces gain reduction on 60 Hz sub-bass compared to flat sidechain
    const subBass = makeSineStereo(60, 0.75, 0.75, 4800, 48000);
    const flatR37 = processAudioOptoLevelingAmpStereo(
      subBass.left,
      subBass.right,
      { enabled: true, mode: 'compress', peakReduction: 60, r37Emphasis: 0, mix: 100 },
      48000,
    );
    const highR37 = processAudioOptoLevelingAmpStereo(
      subBass.left,
      subBass.right,
      { enabled: true, mode: 'compress', peakReduction: 60, r37Emphasis: 100, mix: 100 },
      48000,
    );
    expect(highR37.avgGainReductionDb).toBeLessThan(flatR37.avgGainReductionDb);

    // 4. Stereo-link vs dual-mono: loud left + quiet right pulls down right channel more when linked
    const asym = makeSineStereo(1000, 0.85, 0.08, 4800, 48000);
    const linked = processAudioOptoLevelingAmpStereo(
      asym.left,
      asym.right,
      { enabled: true, mode: 'limit', peakReduction: 70, stereoLink: 100, makeupGainDb: 0, mix: 100 },
      48000,
    );
    const dualMono = processAudioOptoLevelingAmpStereo(
      asym.left,
      asym.right,
      { enabled: true, mode: 'limit', peakReduction: 70, stereoLink: 0, makeupGainDb: 0, mix: 100 },
      48000,
    );
    let linkedRightRms = 0;
    let dualMonoRightRms = 0;
    for (let i = 2000; i < 4800; i += 1) {
      linkedRightRms += linked.right[i] * linked.right[i];
      dualMonoRightRms += dualMono.right[i] * dualMono.right[i];
    }
    expect(linkedRightRms).toBeLessThan(dualMonoRightRms);
  });

  it('builds deterministic FFmpeg filtergraph, WebAudio params, and live telemetry summaries', () => {
    const vocalPreset = getAudioOptoLevelingAmpPresetById('broadcast-vocal-leveler')!;
    const telemetry = analyzeAudioOptoLevelingAmpTelemetry(vocalPreset.config);
    expect(Object.isFrozen(telemetry)).toBe(true);
    expect(telemetry.active).toBe(true);
    expect(telemetry.ratio).toBe(4.5);
    expect(telemetry.fastReleaseMs).toBe(60);
    expect(telemetry.slowReleaseTailSec).toBe(1.4);
    expect(telemetry.estimatedGainReductionDb).toBeGreaterThan(0);

    const filtergraph = buildAudioOptoLevelingAmpFiltergraph(vocalPreset.config);
    expect(filtergraph).toContain('acompressor=');
    expect(filtergraph).toContain('ratio=4.5');
    expect(filtergraph).toContain('lowshelf=f=120');
    expect(filtergraph).toContain('alimiter=limit=0.99');

    const webAudio = buildAudioOptoLevelingAmpWebAudioParams(vocalPreset.config);
    expect(Object.isFrozen(webAudio)).toBe(true);
    expect(webAudio.bypassed).toBe(false);
    expect(webAudio.compressor.ratio).toBe(4.5);
    expect(webAudio.sidechainR37Filter.type).toBe('highpass');
    expect(webAudio.sidechainR37Filter.frequencyHz).toBe(telemetry.r37HighPassHz);

    const summary = summarizeAudioOptoLevelingAmpConfig(vocalPreset.config);
    expect(summary).toContain('Broadcast Vocal');
    expect(summary).toContain('Tail 1.4s');
    expect(summary).toContain('R37');
  });
});
