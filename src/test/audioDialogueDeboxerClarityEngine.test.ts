/**
 * Pro-NLE Phase 105 — Pure Zero-Dependency Audio Broadcast Dialogue De-Boxer,
 * Dynamic Nasal Notch & Vocal Clarity Restorer Engine Unit Tests.
 */
import { describe, expect, it } from 'vitest';
import {
  AUDIO_DIALOGUE_DEBOXER_CLARITY_MODES,
  AUDIO_DIALOGUE_DEBOXER_CLARITY_PRESETS,
  AUDIO_DIALOGUE_DEBOXER_CLARITY_PRESET_MAP,
  DEFAULT_AUDIO_DIALOGUE_DEBOXER_CLARITY_CONFIG,
  analyzeAudioDialogueDeboxerClarityTelemetry,
  buildAudioDialogueDeboxerClarityFiltergraph,
  createBypassAudioDialogueDeboxerClarityConfig,
  getAudioDialogueDeboxerClarityModeLabel,
  getAudioDialogueDeboxerClarityPresetById,
  processAudioDialogueDeboxerClarityStereo,
  sanitizeAudioDialogueDeboxerClarityConfig,
  sanitizeAudioDialogueDeboxerClarityMode,
  summarizeAudioDialogueDeboxerClarityConfig,
} from '@/lib/audioDialogueDeboxerClarityEngine';

function createSineStereo(
  freqHz: number,
  amplitude: number,
  length: number,
  sampleRate = 48000,
): { left: Float32Array; right: Float32Array } {
  const left = new Float32Array(length);
  const right = new Float32Array(length);
  const step = (2 * Math.PI * freqHz) / sampleRate;
  for (let i = 0; i < length; i += 1) {
    const v = amplitude * Math.sin(step * i);
    left[i] = v;
    right[i] = v;
  }
  return { left, right };
}

function measureRms(buf: Float32Array, start = 512): number {
  let sum = 0;
  let count = 0;
  for (let i = start; i < buf.length; i += 1) {
    const v = buf[i] ?? 0;
    sum += v * v;
    count += 1;
  }
  return count > 0 ? Math.sqrt(sum / count) : 0;
}

describe('Pro-NLE Phase 105 — Audio Broadcast Dialogue De-Boxer, Dynamic Nasal Notch & Vocal Clarity Restorer Engine', () => {
  it('deeply freezes modes, default config, and all 4 studio presets with prototype-safe ReadonlyMap lookup', () => {
    expect(Object.isFrozen(AUDIO_DIALOGUE_DEBOXER_CLARITY_MODES)).toBe(true);
    expect(AUDIO_DIALOGUE_DEBOXER_CLARITY_MODES).toEqual([
      'room-debox-250hz',
      'nasal-honk-1khz',
      'podcast-clarity-sculpt',
      'lavalier-chest-rescue',
    ]);
    expect(Object.isFrozen(DEFAULT_AUDIO_DIALOGUE_DEBOXER_CLARITY_CONFIG)).toBe(true);
    expect(Object.isFrozen(AUDIO_DIALOGUE_DEBOXER_CLARITY_PRESETS)).toBe(true);
    expect(AUDIO_DIALOGUE_DEBOXER_CLARITY_PRESETS).toHaveLength(4);
    expect(AUDIO_DIALOGUE_DEBOXER_CLARITY_PRESET_MAP.size).toBe(4);

    for (const preset of AUDIO_DIALOGUE_DEBOXER_CLARITY_PRESETS) {
      expect(Object.isFrozen(preset)).toBe(true);
      expect(Object.isFrozen(preset.config)).toBe(true);
      expect(preset.description.length).toBeGreaterThan(25);
      expect(getAudioDialogueDeboxerClarityPresetById(preset.id)).toBe(preset);
    }

    // Prototype-safe lookups must return null
    expect(getAudioDialogueDeboxerClarityPresetById('__proto__')).toBeNull();
    expect(getAudioDialogueDeboxerClarityPresetById('constructor')).toBeNull();
    expect(getAudioDialogueDeboxerClarityPresetById('toString')).toBeNull();
    expect(getAudioDialogueDeboxerClarityPresetById('non-existent')).toBeNull();
    expect(getAudioDialogueDeboxerClarityPresetById(null)).toBeNull();
    expect(getAudioDialogueDeboxerClarityPresetById(42)).toBeNull();
  });

  it('sanitizes and clamps out-of-range, NaN, Infinity, and invalid mode inputs deterministically', () => {
    expect(sanitizeAudioDialogueDeboxerClarityMode('lavalier-chest-rescue')).toBe(
      'lavalier-chest-rescue',
    );
    expect(sanitizeAudioDialogueDeboxerClarityMode('__proto__')).toBe('room-debox-250hz');
    expect(getAudioDialogueDeboxerClarityModeLabel('nasal-honk-1khz')).toBe('Nasal Honk 1 kHz');

    const clamped = sanitizeAudioDialogueDeboxerClarityConfig({
      enabled: true,
      mode: 'unknown' as never,
      boxFreqHz: 9999,
      boxCutDb: -99,
      nasalFreqHz: 100,
      nasalCutDb: 12,
      clarityBoostDb: 99,
      highPassHz: 5,
      mix: 250,
    });
    expect(Object.isFrozen(clamped)).toBe(true);
    expect(clamped).toEqual({
      enabled: true,
      mode: 'room-debox-250hz',
      boxFreqHz: 500,
      boxCutDb: -15,
      nasalFreqHz: 700,
      nasalCutDb: 0,
      clarityBoostDb: 9,
      highPassHz: 40,
      mix: 100,
    });

    const nanCfg = sanitizeAudioDialogueDeboxerClarityConfig({
      enabled: false,
      boxFreqHz: Number.NaN,
      boxCutDb: Number.POSITIVE_INFINITY,
      nasalFreqHz: Number.NEGATIVE_INFINITY,
      nasalCutDb: Number.NaN,
      clarityBoostDb: Number.NaN,
      highPassHz: Number.NaN,
      mix: Number.NaN,
    });
    expect(nanCfg).toEqual(DEFAULT_AUDIO_DIALOGUE_DEBOXER_CLARITY_CONFIG);
  });

  it('returns exact bit-identical non-mutating bypass when disabled, mix === 0, or empty buffers', () => {
    const { left, right } = createSineStereo(260, 0.35, 2048);
    const snapL = new Float32Array(left);
    const snapR = new Float32Array(right);

    const bypassRes = processAudioDialogueDeboxerClarityStereo(
      left,
      right,
      48000,
      createBypassAudioDialogueDeboxerClarityConfig(),
    );
    expect(bypassRes.bypassed).toBe(true);
    expect(bypassRes.telemetry.bypassed).toBe(true);
    expect(bypassRes.telemetry.boxAttenuationDb).toBe(0);
    expect(bypassRes.telemetry.nasalAttenuationDb).toBe(0);
    expect(bypassRes.telemetry.clarityLiftDb).toBe(0);
    expect(bypassRes.left).not.toBe(left);
    expect(bypassRes.right).not.toBe(right);
    expect(Array.from(bypassRes.left)).toEqual(Array.from(snapL));
    expect(Array.from(bypassRes.right)).toEqual(Array.from(snapR));

    // Mix 0 with enabled=true is also exact bypass
    const zeroMixRes = processAudioDialogueDeboxerClarityStereo(left, right, 48000, {
      enabled: true,
      mode: 'lavalier-chest-rescue',
      boxCutDb: -12,
      mix: 0,
    });
    expect(zeroMixRes.bypassed).toBe(true);
    expect(Array.from(zeroMixRes.left)).toEqual(Array.from(snapL));

    // Empty buffers
    const emptyRes = processAudioDialogueDeboxerClarityStereo(
      new Float32Array(0),
      new Float32Array(0),
      48000,
      { enabled: true, mix: 80 },
    );
    expect(emptyRes.bypassed).toBe(true);
    expect(emptyRes.left.length).toBe(0);
  });

  it('attenuates sub-bass rumble (HPF), 250 Hz box mud, and 1.1 kHz nasal honk while boosting 5 kHz vocal clarity', () => {
    // 1. Sub-bass 45 Hz rumble attenuation with 140 Hz HPF
    const rumble = createSineStereo(45, 0.4, 8192);
    const rumbleOut = processAudioDialogueDeboxerClarityStereo(rumble.left, rumble.right, 48000, {
      enabled: true,
      mode: 'room-debox-250hz',
      highPassHz: 140,
      boxCutDb: 0,
      nasalCutDb: 0,
      clarityBoostDb: 0,
      mix: 100,
    });
    expect(measureRms(rumbleOut.left)).toBeLessThan(measureRms(rumble.left) * 0.3);

    // 2. 250 Hz box-resonance dip
    const boxTone = createSineStereo(250, 0.35, 8192);
    const boxOut = processAudioDialogueDeboxerClarityStereo(boxTone.left, boxTone.right, 48000, {
      enabled: true,
      mode: 'room-debox-250hz',
      highPassHz: 40,
      boxFreqHz: 250,
      boxCutDb: -9,
      nasalCutDb: 0,
      clarityBoostDb: 0,
      mix: 100,
    });
    expect(measureRms(boxOut.left)).toBeLessThan(measureRms(boxTone.left) * 0.55);
    expect(boxOut.telemetry.boxAttenuationDb).toBeLessThan(-4);

    // 3. 1100 Hz nasal honk notch
    const nasalTone = createSineStereo(1100, 0.35, 8192);
    const nasalOut = processAudioDialogueDeboxerClarityStereo(
      nasalTone.left,
      nasalTone.right,
      48000,
      {
        enabled: true,
        mode: 'nasal-honk-1khz',
        highPassHz: 40,
        boxCutDb: 0,
        nasalFreqHz: 1100,
        nasalCutDb: -10,
        clarityBoostDb: 0,
        mix: 100,
      },
    );
    expect(measureRms(nasalOut.left)).toBeLessThan(measureRms(nasalTone.left) * 0.45);
    expect(nasalOut.telemetry.nasalAttenuationDb).toBeLessThan(-5);

    // 4. 6000 Hz vocal clarity boost
    const clarityTone = createSineStereo(6000, 0.2, 8192);
    const clarityOut = processAudioDialogueDeboxerClarityStereo(
      clarityTone.left,
      clarityTone.right,
      48000,
      {
        enabled: true,
        mode: 'podcast-clarity-sculpt',
        highPassHz: 40,
        boxCutDb: 0,
        nasalCutDb: 0,
        clarityBoostDb: 6,
        mix: 100,
      },
    );
    expect(measureRms(clarityOut.left)).toBeGreaterThan(measureRms(clarityTone.left) * 1.4);
    expect(clarityOut.telemetry.clarityLiftDb).toBeGreaterThan(3);
  });

  it('enforces Float32 soft-knee ceiling strictly <= 0.99 and sanitizes NaN/Infinity samples without mutating inputs', () => {
    const left = new Float32Array(2048);
    const right = new Float32Array(2048);
    for (let i = 0; i < left.length; i += 1) {
      left[i] = 1.6 * Math.sin((2 * Math.PI * 5000 * i) / 48000);
      right[i] = 1.6 * Math.cos((2 * Math.PI * 5000 * i) / 48000);
    }
    left[10] = Number.NaN;
    right[11] = Number.POSITIVE_INFINITY;
    left[12] = Number.NEGATIVE_INFINITY;

    const preset = getAudioDialogueDeboxerClarityPresetById('lavalier-mic-rescue');
    expect(preset).not.toBeNull();
    const res = processAudioDialogueDeboxerClarityStereo(left, right, 48000, {
      ...preset?.config,
      clarityBoostDb: 9,
      mix: 100,
    });

    expect(res.telemetry.ceilingSafe).toBe(true);
    expect(res.telemetry.peakCeilingLinear).toBeLessThanOrEqual(0.99);
    for (let i = 0; i < res.left.length; i += 1) {
      expect(Number.isFinite(res.left[i])).toBe(true);
      expect(Number.isFinite(res.right[i])).toBe(true);
      expect(Math.abs(res.left[i] ?? 0)).toBeLessThanOrEqual(0.99);
      expect(Math.abs(res.right[i] ?? 0)).toBeLessThanOrEqual(0.99);
    }
    // Original NaN untouched (non-mutating)
    expect(Number.isNaN(left[10])).toBe(true);
  });

  it('builds deterministic FFmpeg filtergraph, telemetry helper, and concise summary', () => {
    expect(buildAudioDialogueDeboxerClarityFiltergraph(null)).toBe('anull');
    expect(summarizeAudioDialogueDeboxerClarityConfig(null)).toBe('Bypass (flat response)');

    const preset = getAudioDialogueDeboxerClarityPresetById('podcast-debox-clean');
    expect(preset).not.toBeNull();
    const fg = buildAudioDialogueDeboxerClarityFiltergraph(preset?.config);
    expect(fg).toContain('highpass=f=80:poles=2');
    expect(fg).toContain('equalizer=f=250:t=q:');
    expect(fg).toContain('equalizer=f=1100:t=q:');
    expect(fg).toContain('treble=g=');
    expect(fg).toContain('alimiter=limit=0.99:level=false');

    const summary = summarizeAudioDialogueDeboxerClarityConfig(preset?.config);
    expect(summary).toContain('Room De-Box 250 Hz');
    expect(summary).toContain('HPF 80 Hz');
    expect(summary).toContain('Box 250 Hz (-5.5 dB)');
    expect(summary).toContain('Nasal 1100 Hz (-2.0 dB)');
    expect(summary).toContain('Clarity +3.0 dB');
    expect(summary).toContain('Mix 82%');

    const { left, right } = createSineStereo(250, 0.3, 2048);
    const t1 = analyzeAudioDialogueDeboxerClarityTelemetry(left, right, 48000, preset?.config);
    const t2 = analyzeAudioDialogueDeboxerClarityTelemetry(left, right, 48000, preset?.config);
    expect(Object.isFrozen(t1)).toBe(true);
    expect(t1).toEqual(t2);
  });
});
