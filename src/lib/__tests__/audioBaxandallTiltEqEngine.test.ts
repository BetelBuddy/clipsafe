/**
 * Pro-NLE Phase 85 — Unit Tests for Audio Harmonic Bass/Treble Tilt EQ,
 * Baxandall Shelf & Stereo Air Enhancer Engine.
 */
import { describe, expect, it } from 'vitest';
import {
  AUDIO_BAXANDALL_TILT_EQ_PRESETS,
  AUDIO_BAXANDALL_TILT_EQ_PRESET_MAP,
  DEFAULT_AUDIO_BAXANDALL_TILT_EQ_CONFIG,
  analyzeAudioBaxandallTiltEqTelemetry,
  buildAudioBaxandallTiltEqFiltergraph,
  createBypassAudioBaxandallTiltEqConfig,
  getAudioBaxandallTiltEqPresetById,
  normalizeAudioBaxandallTiltEqConfig,
  normalizeAudioBaxandallTiltEqMode,
  processAudioBaxandallTiltEq,
  summarizeAudioBaxandallTiltEqConfig,
} from '@/lib/audioBaxandallTiltEqEngine';

function createTestSine(freqHz: number, sampleRate: number, length: number, amplitude = 0.25): Float32Array {
  const out = new Float32Array(length);
  for (let i = 0; i < length; i += 1) {
    out[i] = amplitude * Math.sin((2 * Math.PI * freqHz * i) / sampleRate);
  }
  return out;
}

function measureRms(buf: Float32Array, start = 0): number {
  let sumSq = 0;
  const count = Math.max(1, buf.length - start);
  for (let i = start; i < buf.length; i += 1) {
    sumSq += buf[i] * buf[i];
  }
  return Math.sqrt(sumSq / count);
}

describe('Pro-NLE Phase 85 — Audio Baxandall Tilt EQ & Stereo Air Enhancer Engine', () => {
  it('deeply freezes defaults and all 4 studio presets and enforces prototype-safe ReadonlyMap lookup', () => {
    expect(Object.isFrozen(DEFAULT_AUDIO_BAXANDALL_TILT_EQ_CONFIG)).toBe(true);
    expect(Object.isFrozen(AUDIO_BAXANDALL_TILT_EQ_PRESETS)).toBe(true);
    expect(AUDIO_BAXANDALL_TILT_EQ_PRESETS).toHaveLength(4);
    expect(AUDIO_BAXANDALL_TILT_EQ_PRESET_MAP.size).toBe(4);

    for (const preset of AUDIO_BAXANDALL_TILT_EQ_PRESETS) {
      expect(Object.isFrozen(preset)).toBe(true);
      expect(Object.isFrozen(preset.config)).toBe(true);
      expect(getAudioBaxandallTiltEqPresetById(preset.id)).toBe(preset);
    }

    // Prototype-pollution & unknown keys must return undefined safely
    expect(getAudioBaxandallTiltEqPresetById('__proto__')).toBeUndefined();
    expect(getAudioBaxandallTiltEqPresetById('constructor')).toBeUndefined();
    expect(getAudioBaxandallTiltEqPresetById('toString')).toBeUndefined();
    expect(getAudioBaxandallTiltEqPresetById('non-existent')).toBeUndefined();
  });

  it('clamps out-of-range and non-finite config values and switch-validates modes', () => {
    expect(normalizeAudioBaxandallTiltEqMode('baxandall-tilt')).toBe('baxandall-tilt');
    expect(normalizeAudioBaxandallTiltEqMode('warm-analog-shelf')).toBe('warm-analog-shelf');
    expect(normalizeAudioBaxandallTiltEqMode('air-sparkle-presence')).toBe('air-sparkle-presence');
    expect(normalizeAudioBaxandallTiltEqMode('broadcast-dialogue-tilt')).toBe('broadcast-dialogue-tilt');
    expect(normalizeAudioBaxandallTiltEqMode('__proto__')).toBe('baxandall-tilt');

    const normalized = normalizeAudioBaxandallTiltEqConfig({
      enabled: true,
      mode: 'unknown-mode' as never,
      tiltDb: 99,
      pivotHz: 50,
      bassShelfDb: -99,
      bassFreqHz: 9999,
      trebleShelfDb: Number.NaN,
      trebleFreqHz: 100,
      airBoostDb: 25,
      airFreqHz: 40000,
      outputTrimDb: 20,
      mix: 250,
    });

    expect(Object.isFrozen(normalized)).toBe(true);
    expect(normalized.mode).toBe('baxandall-tilt');
    expect(normalized.tiltDb).toBe(12);
    expect(normalized.pivotHz).toBe(200);
    expect(normalized.bassShelfDb).toBe(-12);
    expect(normalized.bassFreqHz).toBe(300);
    expect(normalized.trebleShelfDb).toBe(0);
    expect(normalized.trebleFreqHz).toBe(2500);
    expect(normalized.airBoostDb).toBe(9);
    expect(normalized.airFreqHz).toBe(16000);
    expect(normalized.outputTrimDb).toBe(6);
    expect(normalized.mix).toBe(100);
  });

  it('returns exact bit-identical non-mutated bypass copy when disabled or mix === 0', () => {
    const left = createTestSine(440, 48000, 1024, 0.35);
    const right = createTestSine(880, 48000, 1024, 0.25);
    const leftSnap = new Float32Array(left);
    const rightSnap = new Float32Array(right);

    const bypassRes = processAudioBaxandallTiltEq(
      [left, right],
      48000,
      createBypassAudioBaxandallTiltEqConfig(),
    );

    expect(bypassRes.bypassed).toBe(true);
    expect(bypassRes.telemetry.bypassed).toBe(true);
    expect(bypassRes.channels[0]).not.toBe(left);
    expect(Array.from(bypassRes.channels[0])).toEqual(Array.from(leftSnap));
    expect(Array.from(bypassRes.channels[1])).toEqual(Array.from(rightSnap));
    expect(Array.from(left)).toEqual(Array.from(leftSnap));
    expect(Array.from(right)).toEqual(Array.from(rightSnap));

    const zeroMixRes = processAudioBaxandallTiltEq([left], 48000, {
      enabled: true,
      tiltDb: 6,
      airBoostDb: 6,
      mix: 0,
    });
    expect(zeroMixRes.bypassed).toBe(true);
    expect(Array.from(zeroMixRes.channels[0])).toEqual(Array.from(leftSnap));
  });

  it('shapes bass/treble tilt & stereo air shelf accurately while clamping peaks <= 0.99', () => {
    const sr = 48000;
    const len = 4096;
    const lowTone = createTestSine(100, sr, len, 0.2);
    const highTone = createTestSine(10000, sr, len, 0.2);

    const warmResLow = processAudioBaxandallTiltEq([lowTone], sr, {
      enabled: true,
      mode: 'warm-analog-shelf',
      tiltDb: -6,
      pivotHz: 1000,
      bassShelfDb: 4,
      bassFreqHz: 120,
      trebleShelfDb: -3,
      trebleFreqHz: 6000,
      airBoostDb: 0,
      outputTrimDb: 0,
      mix: 100,
    });

    const warmResHigh = processAudioBaxandallTiltEq([highTone], sr, {
      enabled: true,
      mode: 'warm-analog-shelf',
      tiltDb: -6,
      pivotHz: 1000,
      bassShelfDb: 4,
      bassFreqHz: 120,
      trebleShelfDb: -3,
      trebleFreqHz: 6000,
      airBoostDb: 0,
      outputTrimDb: 0,
      mix: 100,
    });

    expect(measureRms(warmResLow.channels[0], 512)).toBeGreaterThan(measureRms(lowTone, 512) * 1.4);
    expect(measureRms(warmResHigh.channels[0], 512)).toBeLessThan(measureRms(highTone, 512) * 0.7);
    expect(warmResLow.telemetry.lowBandDeltaDb).toBeGreaterThan(3);
    expect(warmResLow.telemetry.highBandDeltaDb).toBeLessThan(-2);
    expect(warmResLow.telemetry.spectralTiltSlopeDbPerOct).toBeLessThan(0);

    // Bright air boost on hot stereo signal must lift highs and obey Float32 soft ceiling <= 0.99
    const hotLeft = createTestSine(12000, sr, len, 0.85);
    const hotRight = createTestSine(12500, sr, len, 0.85);
    const hotRes = processAudioBaxandallTiltEq([hotLeft, hotRight], sr, {
      enabled: true,
      mode: 'air-sparkle-presence',
      tiltDb: 8,
      bassShelfDb: 6,
      trebleShelfDb: 8,
      airBoostDb: 9,
      airFreqHz: 11000,
      outputTrimDb: 6,
      mix: 100,
    });

    for (const ch of hotRes.channels) {
      for (let i = 0; i < ch.length; i += 1) {
        expect(Number.isFinite(ch[i])).toBe(true);
        expect(Math.abs(ch[i])).toBeLessThanOrEqual(0.99);
      }
    }
    expect(hotRes.telemetry.airLiftDb).toBeGreaterThan(3);
    expect(hotRes.telemetry.peakOutputDbfs).toBeLessThanOrEqual(0);
  });

  it('produces deterministic telemetry, FFmpeg filtergraphs, and human-readable summaries', () => {
    expect(buildAudioBaxandallTiltEqFiltergraph(createBypassAudioBaxandallTiltEqConfig())).toBe(
      'anull',
    );
    expect(summarizeAudioBaxandallTiltEqConfig(createBypassAudioBaxandallTiltEqConfig())).toBe(
      'Bypass (flat tilt & shelves)',
    );

    const preset = getAudioBaxandallTiltEqPresetById('bright-vocal-air');
    expect(preset).toBeDefined();
    const fg = buildAudioBaxandallTiltEqFiltergraph(preset?.config);
    expect(fg).toContain('bass=');
    expect(fg).toContain('treble=');
    expect(fg).toContain('equalizer=');
    expect(fg).toContain('volume=');
    expect(fg).toContain('alimiter=limit=0.99:level=false');

    const summary = summarizeAudioBaxandallTiltEqConfig(preset?.config);
    expect(summary).toContain('Air Sparkle');
    expect(summary).toContain('Tilt +2.0 dB @ 1200 Hz');
    expect(summary).toContain('Bass -1.5 dB');
    expect(summary).toContain('Air +4.5 dB');
    expect(summary).toContain('Mix 100%');

    const mono = createTestSine(1000, 48000, 1024, 0.2);
    const t1 = analyzeAudioBaxandallTiltEqTelemetry([mono], [mono], 48000, preset?.config);
    const t2 = analyzeAudioBaxandallTiltEqTelemetry([mono], [mono], 48000, preset?.config);
    expect(Object.isFrozen(t1)).toBe(true);
    expect(t1).toEqual(t2);
  });
});
