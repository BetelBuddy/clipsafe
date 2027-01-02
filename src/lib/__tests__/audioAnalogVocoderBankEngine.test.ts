import { describe, expect, it } from 'vitest';
import {
  AUDIO_ANALOG_VOCODER_BANK_BAND_COUNT,
  AUDIO_ANALOG_VOCODER_BANK_LIMITS,
  AUDIO_ANALOG_VOCODER_BANK_MODES,
  AUDIO_ANALOG_VOCODER_BANK_PRESETS,
  AUDIO_ANALOG_VOCODER_BANK_PRESET_MAP,
  analyzeAudioAnalogVocoderBankTelemetry,
  buildAudioAnalogVocoderBankFiltergraph,
  createBypassAudioAnalogVocoderBankConfig,
  getAudioAnalogVocoderBankModeLabel,
  getAudioAnalogVocoderBankPresetById,
  isAudioAnalogVocoderBankBypassed,
  processAudioAnalogVocoderBankStereo,
  sanitizeAudioAnalogVocoderBankConfig,
  sanitizeAudioAnalogVocoderBankMode,
  summarizeAudioAnalogVocoderBankConfig,
} from '@/lib/audioAnalogVocoderBankEngine';

function createSpeechLikeModulatorBuffer(length: number, sampleRate: number) {
  const left = new Float32Array(length);
  const right = new Float32Array(length);
  for (let i = 0; i < length; i++) {
    const t = i / sampleRate;
    // Voiced vowel formants (220 Hz, 680 Hz, 1850 Hz) + high-frequency unvoiced sibilance burst (6200 Hz)
    const sibilanceWindow = i > length * 0.55 && i < length * 0.78 ? 1 : 0;
    const voiced =
      0.34 * Math.sin(2 * Math.PI * 220 * t) +
      0.28 * Math.sin(2 * Math.PI * 680 * t) +
      0.22 * Math.sin(2 * Math.PI * 1850 * t);
    const sibilant =
      sibilanceWindow *
      (0.45 * Math.sin(2 * Math.PI * 6200 * t) + 0.3 * Math.sin(2 * Math.PI * 7400 * t));
    const sample = sibilanceWindow ? sibilant : voiced;
    left[i] = sample;
    right[i] = sample;
  }
  return { left, right };
}

describe('Pro-NLE Phase 135 — Audio Broadcast 16-Band Analog Vocoder, Carrier Synth Formant Bank & Unvoiced Sibilance Bypass Engine', () => {
  it('freezes all constants, modes, presets, and enforces prototype-safe ReadonlyMap preset lookup', () => {
    expect(AUDIO_ANALOG_VOCODER_BANK_BAND_COUNT).toBe(16);
    expect(Object.isFrozen(AUDIO_ANALOG_VOCODER_BANK_MODES)).toBe(true);
    expect(Object.isFrozen(AUDIO_ANALOG_VOCODER_BANK_LIMITS)).toBe(true);
    expect(Object.isFrozen(AUDIO_ANALOG_VOCODER_BANK_PRESETS)).toBe(true);
    expect(AUDIO_ANALOG_VOCODER_BANK_MODES).toEqual([
      'classic-16-band',
      'robot-saw-carrier',
      'choir-formant-pad',
      'broadcast-sibilance-blend',
    ]);
    expect(AUDIO_ANALOG_VOCODER_BANK_PRESETS).toHaveLength(4);
    expect(AUDIO_ANALOG_VOCODER_BANK_PRESET_MAP.size).toBe(4);

    for (const preset of AUDIO_ANALOG_VOCODER_BANK_PRESETS) {
      expect(Object.isFrozen(preset)).toBe(true);
      expect(Object.isFrozen(preset.config)).toBe(true);
      expect(getAudioAnalogVocoderBankPresetById(preset.id)).toBe(preset);
    }

    // Prototype-pollution & unknown key guards
    expect(getAudioAnalogVocoderBankPresetById('__proto__')).toBeNull();
    expect(getAudioAnalogVocoderBankPresetById('constructor')).toBeNull();
    expect(getAudioAnalogVocoderBankPresetById('toString')).toBeNull();
    expect(getAudioAnalogVocoderBankPresetById('prototype')).toBeNull();
    expect(getAudioAnalogVocoderBankPresetById('unknown-preset')).toBeNull();
    expect(getAudioAnalogVocoderBankPresetById(null)).toBeNull();

    // Switch-validated mode sanitization & labels
    expect(sanitizeAudioAnalogVocoderBankMode('choir-formant-pad')).toBe('choir-formant-pad');
    expect(sanitizeAudioAnalogVocoderBankMode('__proto__')).toBe('classic-16-band');
    expect(getAudioAnalogVocoderBankModeLabel('classic-16-band')).toBe('Classic 16-Band');
    expect(getAudioAnalogVocoderBankModeLabel('robot-saw-carrier')).toBe('Robot Saw');
    expect(getAudioAnalogVocoderBankModeLabel('choir-formant-pad')).toBe('Choir Formant');
    expect(getAudioAnalogVocoderBankModeLabel('broadcast-sibilance-blend')).toBe('Broadcast Blend');
  });

  it('sanitizes out-of-range/NaN/Infinity inputs and preserves exact bit-identical non-mutating bypass', () => {
    const sanitized = sanitizeAudioAnalogVocoderBankConfig({
      enabled: true,
      mode: 'invalid-mode' as never,
      carrierPitchHz: Number.POSITIVE_INFINITY,
      carrierDetuneCents: -25,
      formantShiftSemitones: 99,
      bandQ: Number.NaN,
      envelopeReleaseMs: 9999,
      sibilanceBypassThreshold: -5,
      sibilanceBypassMix: 3.5,
      dryWetMix: 2.2,
      outputTrimDb: 48,
    });

    expect(Object.isFrozen(sanitized)).toBe(true);
    expect(sanitized.mode).toBe('classic-16-band');
    expect(sanitized.carrierPitchHz).toBe(110); // fallback on Infinity
    expect(sanitized.carrierDetuneCents).toBe(0);
    expect(sanitized.formantShiftSemitones).toBe(12);
    expect(sanitized.bandQ).toBe(4.5); // fallback on NaN
    expect(sanitized.envelopeReleaseMs).toBe(250);
    expect(sanitized.sibilanceBypassThreshold).toBe(0.02);
    expect(sanitized.sibilanceBypassMix).toBe(1);
    expect(sanitized.dryWetMix).toBe(1);
    expect(sanitized.outputTrimDb).toBe(6);

    const bypass = createBypassAudioAnalogVocoderBankConfig();
    expect(isAudioAnalogVocoderBankBypassed(bypass)).toBe(true);
    expect(buildAudioAnalogVocoderBankFiltergraph(bypass)).toBe('anull');
    expect(summarizeAudioAnalogVocoderBankConfig(bypass)).toBe(
      'Bypass (16-band analog vocoder off)',
    );

    const { left, right } = createSpeechLikeModulatorBuffer(1024, 48000);
    const leftCopy = new Float32Array(left);
    const rightCopy = new Float32Array(right);

    const out = processAudioAnalogVocoderBankStereo(left, right, 48000, bypass);
    expect(Object.isFrozen(out)).toBe(true);
    expect(out.bypassed).toBe(true);
    expect(out.left).not.toBe(left);
    expect(out.right).not.toBe(right);
    expect(Array.from(out.left)).toEqual(Array.from(leftCopy));
    expect(Array.from(out.right)).toEqual(Array.from(rightCopy));
    // Source buffers untouched
    expect(Array.from(left)).toEqual(Array.from(leftCopy));
    expect(Array.from(right)).toEqual(Array.from(rightCopy));

    // Empty buffer handling
    const emptyOut = processAudioAnalogVocoderBankStereo(
      new Float32Array(0),
      new Float32Array(0),
      48000,
      AUDIO_ANALOG_VOCODER_BANK_PRESETS[0].config,
    );
    expect(emptyOut.bypassed).toBe(true);
    expect(emptyOut.left.length).toBe(0);
  });

  it('produces deterministic 16-band vocoded stereo output, triggers unvoiced sibilance bypass, and obeys <= 0.99 soft-knee ceiling', () => {
    const sampleRate = 48000;
    const { left, right } = createSpeechLikeModulatorBuffer(4800, sampleRate);
    const leftSnap = new Float32Array(left);
    const rightSnap = new Float32Array(right);

    const broadcastPreset = getAudioAnalogVocoderBankPresetById('broadcast-clarity-blend')!;
    const outA = processAudioAnalogVocoderBankStereo(left, right, sampleRate, broadcastPreset.config);
    const outB = processAudioAnalogVocoderBankStereo(left, right, sampleRate, broadcastPreset.config);

    // Deterministic output & non-mutating input
    expect(outA.bypassed).toBe(false);
    expect(Array.from(outA.left)).toEqual(Array.from(outB.left));
    expect(Array.from(outA.right)).toEqual(Array.from(outB.right));
    expect(Array.from(left)).toEqual(Array.from(leftSnap));
    expect(Array.from(right)).toEqual(Array.from(rightSnap));

    // Multi-band activity, unvoiced sibilance energy, stereo detune difference, and ceiling safety
    expect(outA.activeBandEnergyCount).toBeGreaterThanOrEqual(8);
    expect(outA.vocodedRmsDb).toBeGreaterThan(-60);
    expect(outA.sibilanceBypassRmsDb).toBeGreaterThan(-60);
    expect(outA.stereoDifferenceDb).toBeGreaterThan(-55);
    expect(outA.peakAbs).toBeLessThanOrEqual(0.99);

    // Extreme drive + high Q + +6 dB output trim must still strictly obey <= 0.99 soft-knee ceiling
    const hotLeft = new Float32Array(2048).fill(0.96);
    const hotRight = new Float32Array(2048).fill(-0.96);
    const hotOut = processAudioAnalogVocoderBankStereo(hotLeft, hotRight, sampleRate, {
      enabled: true,
      mode: 'robot-saw-carrier',
      carrierPitchHz: 110,
      carrierDetuneCents: 50,
      formantShiftSemitones: 4,
      bandQ: 12,
      envelopeReleaseMs: 10,
      sibilanceBypassThreshold: 0.02,
      sibilanceBypassMix: 1,
      dryWetMix: 1,
      outputTrimDb: 6,
    });
    expect(hotOut.peakAbs).toBeLessThanOrEqual(0.99);
    for (let i = 0; i < hotOut.left.length; i++) {
      expect(Number.isFinite(hotOut.left[i])).toBe(true);
      expect(Number.isFinite(hotOut.right[i])).toBe(true);
      expect(Math.abs(hotOut.left[i])).toBeLessThanOrEqual(0.99);
      expect(Math.abs(hotOut.right[i])).toBeLessThanOrEqual(0.99);
    }
  });

  it('produces frozen telemetry, bounded FFmpeg filtergraph, and concise summary strings', () => {
    const preset = getAudioAnalogVocoderBankPresetById('lush-choir-pad')!;
    const telemetry = analyzeAudioAnalogVocoderBankTelemetry(preset.config);
    expect(Object.isFrozen(telemetry)).toBe(true);
    expect(telemetry.active).toBe(true);
    expect(telemetry.mode).toBe('choir-formant-pad');
    expect(telemetry.bandCount).toBe(16);
    expect(telemetry.carrierPitchHz).toBe(146.8);
    expect(telemetry.carrierDetuneCents).toBe(34);
    expect(telemetry.formantShiftRatio).toBeCloseTo(1.189, 2);
    expect(telemetry.bandQ).toBe(3.6);
    expect(telemetry.envelopeReleaseMs).toBe(110);
    expect(telemetry.sibilanceBypassPct).toBe(25);
    expect(telemetry.effectiveWetPct).toBe(85);

    const graph = buildAudioAnalogVocoderBankFiltergraph(preset.config);
    expect(graph).toContain('highpass=f=120');
    expect(graph).toContain('equalizer=f=');
    expect(graph).toContain('tremolo=f=');
    expect(graph).toContain('vibrato=f=');
    expect(graph).toContain('treble=g=');
    expect(graph).toContain('alimiter=limit=0.99:level=false');
    expect(graph).not.toMatch(/[;`$<>]/);

    const summary = summarizeAudioAnalogVocoderBankConfig(preset.config);
    expect(summary).toContain('Choir Formant');
    expect(summary).toContain('16-Band');
    expect(summary).toContain('Carrier 146.8Hz (±34c)');
    expect(summary).toContain('Formant +3.0st');
    expect(summary).toContain('Sib 25%');
    expect(summary).toContain('Mix 85%');
  });
});
