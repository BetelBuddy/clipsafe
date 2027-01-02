/**
 * Pro-NLE Phase 115 — Audio Broadcast Dialogue Intelligibility Enhancer,
 * Spectral Formant Presence & Consonant Clarity Engine Unit Tests
 */
import { describe, expect, it } from 'vitest';
import {
  AUDIO_DIALOGUE_INTELLIGIBILITY_MODES,
  AUDIO_DIALOGUE_INTELLIGIBILITY_PRESETS,
  AUDIO_DIALOGUE_INTELLIGIBILITY_PRESET_MAP,
  DEFAULT_AUDIO_DIALOGUE_INTELLIGIBILITY_CONFIG,
  analyzeAudioDialogueIntelligibilityTelemetry,
  buildAudioDialogueIntelligibilityFiltergraph,
  createBypassAudioDialogueIntelligibilityConfig,
  getAudioDialogueIntelligibilityModeLabel,
  getAudioDialogueIntelligibilityPresetById,
  isAudioDialogueIntelligibilityMode,
  processAudioDialogueIntelligibilityStereo,
  sanitizeAudioDialogueIntelligibilityConfig,
  summarizeAudioDialogueIntelligibilityConfig,
} from '@/lib/audioDialogueIntelligibilityEngine';

function createSineStereo(
  freqHz: number,
  sampleRate: number,
  frames: number,
  amplitude = 0.25,
): { left: Float32Array; right: Float32Array } {
  const left = new Float32Array(frames);
  const right = new Float32Array(frames);
  for (let i = 0; i < frames; i++) {
    const val = Math.sin((2 * Math.PI * freqHz * i) / sampleRate) * amplitude;
    left[i] = val;
    right[i] = val;
  }
  return { left, right };
}

function rms(buf: Float32Array, start = 0): number {
  let sumSq = 0;
  let count = 0;
  for (let i = start; i < buf.length; i++) {
    sumSq += buf[i] * buf[i];
    count++;
  }
  return count > 0 ? Math.sqrt(sumSq / count) : 0;
}

describe('Pro-NLE Phase 115 — Audio Broadcast Dialogue Intelligibility Engine', () => {
  it('deeply freezes modes, default config, and 4 studio presets with prototype-safe ReadonlyMap lookup', () => {
    expect(Object.isFrozen(AUDIO_DIALOGUE_INTELLIGIBILITY_MODES)).toBe(true);
    expect(AUDIO_DIALOGUE_INTELLIGIBILITY_MODES).toHaveLength(4);
    expect(Object.isFrozen(DEFAULT_AUDIO_DIALOGUE_INTELLIGIBILITY_CONFIG)).toBe(true);
    expect(Object.isFrozen(AUDIO_DIALOGUE_INTELLIGIBILITY_PRESETS)).toBe(true);
    expect(AUDIO_DIALOGUE_INTELLIGIBILITY_PRESETS).toHaveLength(4);
    expect(AUDIO_DIALOGUE_INTELLIGIBILITY_PRESET_MAP.size).toBe(4);

    for (const mode of AUDIO_DIALOGUE_INTELLIGIBILITY_MODES) {
      expect(isAudioDialogueIntelligibilityMode(mode)).toBe(true);
      expect(getAudioDialogueIntelligibilityModeLabel(mode).length).toBeGreaterThan(5);
    }
    expect(isAudioDialogueIntelligibilityMode('__proto__')).toBe(false);
    expect(isAudioDialogueIntelligibilityMode('unknown')).toBe(false);

    for (const preset of AUDIO_DIALOGUE_INTELLIGIBILITY_PRESETS) {
      expect(Object.isFrozen(preset)).toBe(true);
      expect(Object.isFrozen(preset.config)).toBe(true);
      expect(getAudioDialogueIntelligibilityPresetById(preset.id)).toBe(preset);
    }

    // Prototype-safe lookup returns null for unknown / prototype keys
    expect(getAudioDialogueIntelligibilityPresetById('__proto__')).toBeNull();
    expect(getAudioDialogueIntelligibilityPresetById('constructor')).toBeNull();
    expect(getAudioDialogueIntelligibilityPresetById('toString')).toBeNull();
    expect(getAudioDialogueIntelligibilityPresetById('')).toBeNull();
    expect(getAudioDialogueIntelligibilityPresetById(null)).toBeNull();
    expect(getAudioDialogueIntelligibilityPresetById(123)).toBeNull();
  });

  it('sanitizes non-finite, out-of-range, and invalid mode inputs deterministically', () => {
    const sanitized = sanitizeAudioDialogueIntelligibilityConfig({
      enabled: true,
      mode: 'constructor' as never,
      lowCutHz: Number.NaN,
      mudCutDb: -999,
      formantBoostDb: 999,
      consonantClarityPct: -50,
      sibilanceGuardPct: Number.POSITIVE_INFINITY,
      outputTrimDb: 42,
      dryWetMix: 150,
    });

    expect(Object.isFrozen(sanitized)).toBe(true);
    expect(sanitized.mode).toBe('broadcast-speech-focus');
    expect(sanitized.lowCutHz).toBe(85);
    expect(sanitized.mudCutDb).toBe(-12);
    expect(sanitized.formantBoostDb).toBe(10);
    expect(sanitized.consonantClarityPct).toBe(0);
    expect(sanitized.sibilanceGuardPct).toBe(40);
    expect(sanitized.outputTrimDb).toBe(6);
    expect(sanitized.dryWetMix).toBe(100);
  });

  it('performs exact bit-identical non-mutating bypass when disabled, dryWetMix <= 0, or empty buffers', () => {
    const { left, right } = createSineStereo(1000, 48000, 1024, 0.42);
    const leftSnapshot = new Float32Array(left);
    const rightSnapshot = new Float32Array(right);

    const bypassResult = processAudioDialogueIntelligibilityStereo(
      left,
      right,
      48000,
      createBypassAudioDialogueIntelligibilityConfig(),
    );
    expect(bypassResult.bypassed).toBe(true);
    expect(bypassResult.telemetry.bypassed).toBe(true);
    expect(bypassResult.left).not.toBe(left);
    expect(bypassResult.right).not.toBe(right);
    expect(Array.from(bypassResult.left)).toEqual(Array.from(leftSnapshot));
    expect(Array.from(bypassResult.right)).toEqual(Array.from(rightSnapshot));
    expect(Array.from(left)).toEqual(Array.from(leftSnapshot));

    const zeroMixResult = processAudioDialogueIntelligibilityStereo(left, right, 48000, {
      enabled: true,
      dryWetMix: 0,
      formantBoostDb: 8,
    });
    expect(zeroMixResult.bypassed).toBe(true);
    expect(Array.from(zeroMixResult.left)).toEqual(Array.from(leftSnapshot));

    const emptyResult = processAudioDialogueIntelligibilityStereo(
      new Float32Array(0),
      new Float32Array(0),
      48000,
      { enabled: true, dryWetMix: 100 },
    );
    expect(emptyResult.bypassed).toBe(true);
    expect(emptyResult.left).toHaveLength(0);
    expect(emptyResult.right).toHaveLength(0);
  });

  it('attenuates low-frequency rumble & 300 Hz chest mud while boosting 2.8 kHz vocal formants', () => {
    const sampleRate = 48000;
    const frames = 4800;

    // 45 Hz rumble should be attenuated by 120 Hz HPF
    const rumble = createSineStereo(45, sampleRate, frames, 0.35);
    const rumbleOut = processAudioDialogueIntelligibilityStereo(rumble.left, rumble.right, sampleRate, {
      enabled: true,
      mode: 'noisy-room-clarity',
      lowCutHz: 140,
      mudCutDb: 0,
      formantBoostDb: 0,
      consonantClarityPct: 0,
      sibilanceGuardPct: 0,
      outputTrimDb: 0,
      dryWetMix: 100,
    });
    expect(rms(rumbleOut.left, 800)).toBeLessThan(rms(rumble.left, 800) * 0.35);

    // 290 Hz chest mud should be attenuated by mudCutDb = -9 dB
    const mud = createSineStereo(290, sampleRate, frames, 0.3);
    const mudOut = processAudioDialogueIntelligibilityStereo(mud.left, mud.right, sampleRate, {
      enabled: true,
      mode: 'broadcast-speech-focus',
      lowCutHz: 40,
      mudCutDb: -9,
      formantBoostDb: 0,
      consonantClarityPct: 0,
      sibilanceGuardPct: 0,
      outputTrimDb: 0,
      dryWetMix: 100,
    });
    expect(rms(mudOut.left, 800)).toBeLessThan(rms(mud.left, 800) * 0.65);

    // 2.75 kHz vocal formant should be boosted by formantBoostDb = +6 dB
    const formant = createSineStereo(2750, sampleRate, frames, 0.15);
    const formantOut = processAudioDialogueIntelligibilityStereo(
      formant.left,
      formant.right,
      sampleRate,
      {
        enabled: true,
        mode: 'broadcast-speech-focus',
        lowCutHz: 40,
        mudCutDb: 0,
        formantBoostDb: 6,
        consonantClarityPct: 0,
        sibilanceGuardPct: 0,
        outputTrimDb: 0,
        dryWetMix: 100,
      },
    );
    expect(rms(formantOut.left, 800)).toBeGreaterThan(rms(formant.left, 800) * 1.6);
  });

  it('lifts transient 5.2 kHz consonants and engages gentle sibilance guard on hot 7.6 kHz fricatives while strictly obeying <= 0.99 ceiling', () => {
    const sampleRate = 48000;
    const frames = 4800;

    // Transient consonant burst at 5.2 kHz
    const left = new Float32Array(frames);
    const right = new Float32Array(frames);
    for (let i = 1000; i < 2000; i++) {
      const env = Math.exp(-(i - 1000) / 300);
      const val = Math.sin((2 * Math.PI * 5200 * i) / sampleRate) * 0.25 * env;
      left[i] = val;
      right[i] = val;
    }

    const consOut = processAudioDialogueIntelligibilityStereo(left, right, sampleRate, {
      enabled: true,
      mode: 'consonant-articulation',
      lowCutHz: 60,
      mudCutDb: 0,
      formantBoostDb: 0,
      consonantClarityPct: 90,
      sibilanceGuardPct: 0,
      outputTrimDb: 0,
      dryWetMix: 100,
    });
    expect(consOut.telemetry.consonantLiftDb).toBeGreaterThan(1.0);
    expect(rms(consOut.left, 1000)).toBeGreaterThan(rms(left, 1000) * 1.15);

    // Loud 7.6 kHz sibilant fricative with sibilance guard ON vs OFF
    const sib = createSineStereo(7600, sampleRate, frames, 0.35);
    const sibOff = processAudioDialogueIntelligibilityStereo(sib.left, sib.right, sampleRate, {
      enabled: true,
      mode: 'broadcast-speech-focus',
      lowCutHz: 60,
      mudCutDb: 0,
      formantBoostDb: 0,
      consonantClarityPct: 0,
      sibilanceGuardPct: 0,
      outputTrimDb: 0,
      dryWetMix: 100,
    });
    const sibOn = processAudioDialogueIntelligibilityStereo(sib.left, sib.right, sampleRate, {
      enabled: true,
      mode: 'broadcast-speech-focus',
      lowCutHz: 60,
      mudCutDb: 0,
      formantBoostDb: 0,
      consonantClarityPct: 0,
      sibilanceGuardPct: 85,
      outputTrimDb: 0,
      dryWetMix: 100,
    });
    expect(sibOn.telemetry.maxSibilanceAttenDb).toBeGreaterThan(0.5);
    expect(rms(sibOn.left, 800)).toBeLessThan(rms(sibOff.left, 800));

    // Extreme overdrive must remain strictly <= 0.99
    const hot = createSineStereo(2750, sampleRate, 2048, 0.95);
    const hotOut = processAudioDialogueIntelligibilityStereo(hot.left, hot.right, sampleRate, {
      enabled: true,
      mode: 'noisy-room-clarity',
      lowCutHz: 80,
      mudCutDb: -3,
      formantBoostDb: 10,
      consonantClarityPct: 100,
      sibilanceGuardPct: 50,
      outputTrimDb: 6,
      dryWetMix: 100,
    });
    expect(hotOut.telemetry.ceilingSafe).toBe(true);
    expect(hotOut.telemetry.peakCeilingLinear).toBeLessThanOrEqual(0.99);
    for (let i = 0; i < hotOut.left.length; i++) {
      expect(Math.abs(hotOut.left[i])).toBeLessThanOrEqual(0.99);
      expect(Math.abs(hotOut.right[i])).toBeLessThanOrEqual(0.99);
    }
  });

  it('produces deterministic telemetry, FFmpeg filtergraphs, and concise summaries across presets', () => {
    const { left, right } = createSineStereo(2500, 48000, 2048, 0.2);

    const t1 = analyzeAudioDialogueIntelligibilityTelemetry(
      left,
      right,
      48000,
      AUDIO_DIALOGUE_INTELLIGIBILITY_PRESETS[0].config,
    );
    const t2 = analyzeAudioDialogueIntelligibilityTelemetry(
      left,
      right,
      48000,
      AUDIO_DIALOGUE_INTELLIGIBILITY_PRESETS[0].config,
    );
    expect(t1).toEqual(t2);
    expect(Object.isFrozen(t1)).toBe(true);
    expect(t1.intelligibilityIndexPct).toBeGreaterThan(20);

    expect(
      buildAudioDialogueIntelligibilityFiltergraph(createBypassAudioDialogueIntelligibilityConfig()),
    ).toBe('anull');
    expect(
      summarizeAudioDialogueIntelligibilityConfig(createBypassAudioDialogueIntelligibilityConfig()),
    ).toBe('Bypass (unprocessed dialogue)');

    for (const preset of AUDIO_DIALOGUE_INTELLIGIBILITY_PRESETS) {
      const fg = buildAudioDialogueIntelligibilityFiltergraph(preset.config);
      expect(fg).toContain('highpass=');
      expect(fg).toContain('equalizer=');
      expect(fg).toContain('alimiter=limit=0.99:level=false');

      const summary = summarizeAudioDialogueIntelligibilityConfig(preset.config);
      expect(summary).toContain(getAudioDialogueIntelligibilityModeLabel(preset.config.mode));
      expect(summary).toContain(`HPF ${Math.round(preset.config.lowCutHz)} Hz`);
      expect(summary).toContain(`Mix ${Math.round(preset.config.dryWetMix)}%`);
    }
  });
});
