/**
 * Pro-NLE Phase 127 — Audio Psychoacoustic Vocal Formant Shifter, Timbre Morpher & Harmony Doubler Engine Unit Tests
 */
import { describe, expect, it } from 'vitest';
import {
  AUDIO_FORMANT_TIMBRE_LIMITS,
  AUDIO_FORMANT_TIMBRE_MORPHER_PRESETS,
  AUDIO_FORMANT_TIMBRE_MORPHER_PRESET_MAP,
  AUDIO_HARMONY_VOICINGS,
  buildAudioFormantTimbreMorpherFiltergraph,
  calculatePsychoacousticMetrics,
  compileWebAudioChainParams,
  createBypassAudioFormantTimbreMorpherConfig,
  getAudioFormantTimbreMorpherPresetById,
  getAudioHarmonyVoicingLabel,
  isAudioFormantTimbreMorpherBypassed,
  processAudioFormantTimbreMorpherStereo,
  sanitizeAudioFormantTimbreMorpherConfig,
  summarizeAudioFormantTimbreMorpherConfig,
} from '@/lib/audioFormantTimbreMorpherEngine';

function createVocalTestBuffers(length = 2048, sampleRate = 48000) {
  const left = new Float32Array(length);
  const right = new Float32Array(length);
  for (let i = 0; i < length; i++) {
    const t = i / sampleRate;
    const fundamental = 0.45 * Math.sin(2 * Math.PI * 180 * t);
    const formant1 = 0.25 * Math.sin(2 * Math.PI * 620 * t);
    const formant2 = 0.15 * Math.sin(2 * Math.PI * 1850 * t);
    const sample = fundamental + formant1 + formant2;
    left[i] = sample;
    right[i] = sample * 0.95;
  }
  return { left, right };
}

describe('audioFormantTimbreMorpherEngine (Pro-NLE Phase 127)', () => {
  it('deeply freezes constants, voicings, presets, and provides prototype-safe ReadonlyMap lookup', () => {
    expect(Object.isFrozen(AUDIO_FORMANT_TIMBRE_LIMITS)).toBe(true);
    expect(Object.isFrozen(AUDIO_HARMONY_VOICINGS)).toBe(true);
    expect(AUDIO_HARMONY_VOICINGS).toEqual([
      'unison-double',
      'octave-below',
      'third-above',
      'fifth-above',
      'choir-quartet',
    ]);
    expect(Object.isFrozen(AUDIO_FORMANT_TIMBRE_MORPHER_PRESETS)).toBe(true);
    expect(AUDIO_FORMANT_TIMBRE_MORPHER_PRESETS).toHaveLength(5);
    expect(AUDIO_FORMANT_TIMBRE_MORPHER_PRESET_MAP.size).toBe(5);

    for (const preset of AUDIO_FORMANT_TIMBRE_MORPHER_PRESETS) {
      expect(Object.isFrozen(preset)).toBe(true);
      expect(Object.isFrozen(preset.config)).toBe(true);
      expect(getAudioFormantTimbreMorpherPresetById(preset.id)).toBe(preset);
    }

    expect(getAudioFormantTimbreMorpherPresetById('__proto__')).toBeNull();
    expect(getAudioFormantTimbreMorpherPresetById('constructor')).toBeNull();
    expect(getAudioFormantTimbreMorpherPresetById('prototype')).toBeNull();
    expect(getAudioFormantTimbreMorpherPresetById('nonexistent-preset')).toBeNull();
    expect(getAudioFormantTimbreMorpherPresetById(null)).toBeNull();

    expect(getAudioHarmonyVoicingLabel('unison-double')).toBe('Unison Double');
    expect(getAudioHarmonyVoicingLabel('octave-below')).toBe('Octave Below');
    expect(getAudioHarmonyVoicingLabel('third-above')).toBe('Third Above');
    expect(getAudioHarmonyVoicingLabel('fifth-above')).toBe('Fifth Above');
    expect(getAudioHarmonyVoicingLabel('choir-quartet')).toBe('Choir Quartet');
  });

  it('deterministically validates and clamps out-of-range, non-finite, and invalid inputs', () => {
    const sanitized = sanitizeAudioFormantTimbreMorpherConfig({
      enabled: true,
      harmonyVoicing: '__proto__' as never,
      formantShiftSemitones: 999,
      genderMorphPct: -500,
      chestWarmthDb: Number.NaN,
      nasalPresenceDb: Number.POSITIVE_INFINITY,
      airBrillianceDb: -99,
      breathinessPct: 240,
      harmonicSaturationPct: -50,
      voiceCount: 99,
      detuneCents: 120,
      haasDelayMs: -10,
      stereoWidthPct: 400,
      dryWetMix: 150,
    });

    expect(Object.isFrozen(sanitized)).toBe(true);
    expect(sanitized.harmonyVoicing).toBe('unison-double');
    expect(sanitized.formantShiftSemitones).toBe(12);
    expect(sanitized.genderMorphPct).toBe(-100);
    expect(sanitized.chestWarmthDb).toBe(0);
    expect(sanitized.nasalPresenceDb).toBe(0);
    expect(sanitized.airBrillianceDb).toBe(-12);
    expect(sanitized.breathinessPct).toBe(100);
    expect(sanitized.harmonicSaturationPct).toBe(0);
    expect(sanitized.voiceCount).toBe(4);
    expect(sanitized.detuneCents).toBe(50);
    expect(sanitized.haasDelayMs).toBe(0);
    expect(sanitized.stereoWidthPct).toBe(150);
    expect(sanitized.dryWetMix).toBe(100);
  });

  it('preserves exact bit-identical non-mutating bypass when disabled, mix=0, or invalid input', () => {
    const { left, right } = createVocalTestBuffers(512);
    const origL = new Float32Array(left);
    const origR = new Float32Array(right);

    const bypassCfg = createBypassAudioFormantTimbreMorpherConfig();
    expect(isAudioFormantTimbreMorpherBypassed(bypassCfg)).toBe(true);

    const out = processAudioFormantTimbreMorpherStereo(left, right, 48000, bypassCfg);
    expect(Object.isFrozen(out)).toBe(true);
    expect(out.bypassed).toBe(true);
    expect(out.left).not.toBe(left);
    expect(out.right).not.toBe(right);
    expect(Array.from(out.left)).toEqual(Array.from(origL));
    expect(Array.from(out.right)).toEqual(Array.from(origR));
    expect(Array.from(left)).toEqual(Array.from(origL));
    expect(Array.from(right)).toEqual(Array.from(origR));

    // Mismatched lengths or invalid sample rate also safely bypass
    const mismatched = processAudioFormantTimbreMorpherStereo(
      left,
      new Float32Array(128),
      48000,
      AUDIO_FORMANT_TIMBRE_MORPHER_PRESETS[0].config,
    );
    expect(mismatched.bypassed).toBe(true);

    const badSr = processAudioFormantTimbreMorpherStereo(
      left,
      right,
      0,
      AUDIO_FORMANT_TIMBRE_MORPHER_PRESETS[0].config,
    );
    expect(badSr.bypassed).toBe(true);
  });

  it('computes frozen psychoacoustic metrics and Web Audio filter/delay chain parameters accurately', () => {
    const bypassMetrics = calculatePsychoacousticMetrics(
      createBypassAudioFormantTimbreMorpherConfig(),
    );
    expect(Object.isFrozen(bypassMetrics)).toBe(true);
    expect(bypassMetrics.active).toBe(false);
    expect(bypassMetrics.vocalTractLengthCm).toBe(17.5);
    expect(bypassMetrics.formantShiftRatio).toBe(1.0);
    expect(bypassMetrics.phaseCoherenceScore).toBe(100);
    expect(bypassMetrics.stereoSpreadIndex).toBe(0);
    expect(bypassMetrics.cpuDspLatencyMs).toBe(0);

    const baritone = getAudioFormantTimbreMorpherPresetById('broadcast-baritone')!;
    const baritoneMetrics = calculatePsychoacousticMetrics(baritone.config, 48000);
    expect(baritoneMetrics.active).toBe(true);
    // Negative formant shift elongates apparent vocal tract length (> 17.5 cm)
    expect(baritoneMetrics.vocalTractLengthCm).toBeGreaterThan(17.5);
    expect(baritoneMetrics.formantShiftRatio).toBeLessThan(1.0);
    expect(baritoneMetrics.cpuDspLatencyMs).toBeGreaterThan(0);

    const choir = getAudioFormantTimbreMorpherPresetById('ethereal-choir-quartet')!;
    const choirMetrics = calculatePsychoacousticMetrics(choir.config, 48000);
    expect(choirMetrics.vocalTractLengthCm).toBeLessThan(17.5);
    expect(choirMetrics.stereoSpreadIndex).toBeGreaterThan(baritoneMetrics.stereoSpreadIndex);
    expect(choirMetrics.phaseCoherenceScore).toBeLessThan(100);

    const chain = compileWebAudioChainParams(choir.config, 48000);
    expect(Object.isFrozen(chain)).toBe(true);
    expect(Object.isFrozen(chain.filters)).toBe(true);
    expect(Object.isFrozen(chain.voices)).toBe(true);
    expect(chain.bypassed).toBe(false);
    expect(chain.filters).toHaveLength(3);
    expect(chain.voices).toHaveLength(4);
    expect(chain.voices.map((v) => v.intervalSemitones)).toEqual([-12, 0, 4, 7]);
    expect(chain.dryGain + chain.wetGain).toBeCloseTo(1.0, 4);
  });

  it('processes stereo audio deterministically with clip-safe <= 0.99 soft-knee ceiling', () => {
    const { left, right } = createVocalTestBuffers(2048, 48000);
    const preset = getAudioFormantTimbreMorpherPresetById('ethereal-choir-quartet')!;

    const run1 = processAudioFormantTimbreMorpherStereo(left, right, 48000, preset.config);
    const run2 = processAudioFormantTimbreMorpherStereo(left, right, 48000, preset.config);

    expect(run1.bypassed).toBe(false);
    expect(Array.from(run1.left)).toEqual(Array.from(run2.left));
    expect(Array.from(run1.right)).toEqual(Array.from(run2.right));

    // Must differ from dry input and stay strictly <= 0.99 with zero NaN/Infinity
    let maxDiff = 0;
    for (let i = 0; i < run1.left.length; i++) {
      expect(Number.isFinite(run1.left[i])).toBe(true);
      expect(Number.isFinite(run1.right[i])).toBe(true);
      expect(Math.abs(run1.left[i])).toBeLessThanOrEqual(0.99);
      expect(Math.abs(run1.right[i])).toBeLessThanOrEqual(0.99);
      maxDiff = Math.max(maxDiff, Math.abs(run1.left[i] - left[i]));
    }
    expect(maxDiff).toBeGreaterThan(0.01);
    expect(run1.peakAbs).toBeLessThanOrEqual(0.99);

    // Hot overloaded signal is still strictly capped <= 0.99
    const hotL = new Float32Array(512).fill(3.5);
    const hotR = new Float32Array(512).fill(-3.5);
    const hotOut = processAudioFormantTimbreMorpherStereo(hotL, hotR, 48000, {
      ...preset.config,
      chestWarmthDb: 12,
      nasalPresenceDb: 12,
      airBrillianceDb: 12,
      harmonicSaturationPct: 100,
      dryWetMix: 100,
    });
    expect(hotOut.peakAbs).toBeLessThanOrEqual(0.99);
  });

  it('synthesizes deterministic FFmpeg filtergraphs (standard & rubberband) and summary text', () => {
    const bypass = createBypassAudioFormantTimbreMorpherConfig();
    expect(buildAudioFormantTimbreMorpherFiltergraph(bypass)).toBe('anull');
    expect(summarizeAudioFormantTimbreMorpherConfig(bypass)).toBe('Bypass (dry vocal)');

    const charMorph = getAudioFormantTimbreMorpherPresetById('character-formant-morph')!;
    const stdGraph = buildAudioFormantTimbreMorpherFiltergraph(charMorph.config, 48000, 'standard');
    expect(stdGraph).toContain('asplit=2[dry][wetin]');
    expect(stdGraph).toContain('asetrate=');
    expect(stdGraph).toContain('aresample=48000');
    expect(stdGraph).toContain('equalizer=f=');
    expect(stdGraph).toContain('adelay=');
    expect(stdGraph).toContain('amix=inputs=2:weights=');

    const rbGraph = buildAudioFormantTimbreMorpherFiltergraph(charMorph.config, 48000, 'rubberband');
    expect(rbGraph).toContain('rubberband=pitch=1.0000:formant=');
    expect(rbGraph).toContain('equalizer=f=');
    expect(rbGraph).toContain('adelay=');
    expect(rbGraph).toContain('amix=inputs=2:weights=');

    const summary = summarizeAudioFormantTimbreMorpherConfig(charMorph.config);
    expect(summary).toContain('Octave Below');
    expect(summary).toContain('Formant -5.0st');
    expect(summary).toContain('Gender -65%');
    expect(summary).toContain('2v Haas 14ms');
    expect(summary).toContain('Width 110%');
    expect(summary).toContain('Mix 88%');
  });
});
