/**
 * Pro-NLE Phase 107 — Audio Cinematic Doppler Shift, Distance Air-Absorption &
 * Stereo Pan-Trajectory Engine Unit Tests
 */
import { describe, expect, it } from 'vitest';
import {
  AUDIO_DOPPLER_DISTANCE_MODES,
  AUDIO_DOPPLER_DISTANCE_PRESETS,
  AUDIO_DOPPLER_DISTANCE_PRESET_MAP,
  DEFAULT_AUDIO_DOPPLER_DISTANCE_CONFIG,
  analyzeAudioDopplerDistanceTelemetry,
  buildAudioDopplerDistanceFiltergraph,
  createBypassAudioDopplerDistanceConfig,
  getAudioDopplerDistanceModeLabel,
  getAudioDopplerDistancePresetById,
  processAudioDopplerDistanceStereo,
  sanitizeAudioDopplerDistanceConfig,
  sanitizeAudioDopplerDistanceMode,
  summarizeAudioDopplerDistanceConfig,
} from '@/lib/audioDopplerDistanceEngine';

function createToneStereo(
  length: number,
  sampleRate: number,
  freqHz: number,
  amplitude = 0.5,
): { left: Float32Array; right: Float32Array } {
  const left = new Float32Array(length);
  const right = new Float32Array(length);
  for (let i = 0; i < length; i += 1) {
    const val = amplitude * Math.sin((2 * Math.PI * freqHz * i) / sampleRate);
    left[i] = val;
    right[i] = val;
  }
  return { left, right };
}

function computeRmsRange(buf: Float32Array, start: number, end: number): number {
  let sumSq = 0;
  const count = Math.max(1, end - start);
  for (let i = start; i < end; i += 1) {
    const s = buf[i] ?? 0;
    sumSq += s * s;
  }
  return Math.sqrt(sumSq / count);
}

describe('Pro-NLE Phase 107 — Audio Cinematic Doppler Shift & Distance Air-Absorption Engine', () => {
  it('deeply freezes constants, modes, presets, and provides prototype-safe ReadonlyMap preset lookup', () => {
    expect(Object.isFrozen(AUDIO_DOPPLER_DISTANCE_MODES)).toBe(true);
    expect(AUDIO_DOPPLER_DISTANCE_MODES).toEqual([
      'vehicle-passby',
      'cinematic-whoosh',
      'flyover-arc',
      'pendulum-orbit',
    ]);
    expect(Object.isFrozen(DEFAULT_AUDIO_DOPPLER_DISTANCE_CONFIG)).toBe(true);
    expect(Object.isFrozen(AUDIO_DOPPLER_DISTANCE_PRESETS)).toBe(true);
    expect(AUDIO_DOPPLER_DISTANCE_PRESETS).toHaveLength(4);
    expect(AUDIO_DOPPLER_DISTANCE_PRESET_MAP.size).toBe(4);

    for (const preset of AUDIO_DOPPLER_DISTANCE_PRESETS) {
      expect(Object.isFrozen(preset)).toBe(true);
      expect(Object.isFrozen(preset.config)).toBe(true);
      expect(getAudioDopplerDistancePresetById(preset.id)).toBe(preset);
      expect(preset.description.length).toBeGreaterThan(25);
    }

    // Prototype-safe lookup rejects prototype keys and unknown values
    expect(getAudioDopplerDistancePresetById('__proto__')).toBeNull();
    expect(getAudioDopplerDistancePresetById('constructor')).toBeNull();
    expect(getAudioDopplerDistancePresetById('toString')).toBeNull();
    expect(getAudioDopplerDistancePresetById('unknown-preset')).toBeNull();
    expect(getAudioDopplerDistancePresetById(null)).toBeNull();
    expect(getAudioDopplerDistancePresetById(42)).toBeNull();
  });

  it('sanitizes and clamps non-finite and out-of-range configuration values deterministically', () => {
    expect(sanitizeAudioDopplerDistanceMode('flyover-arc')).toBe('flyover-arc');
    expect(sanitizeAudioDopplerDistanceMode('invalid-mode')).toBe('vehicle-passby');
    expect(getAudioDopplerDistanceModeLabel('pendulum-orbit')).toBe('Pendulum Orbit');

    const clamped = sanitizeAudioDopplerDistanceConfig({
      enabled: true,
      mode: 'not-a-mode' as unknown as 'vehicle-passby',
      speedMps: 999,
      closestDistanceM: -10,
      airAbsorption: Number.NaN,
      panSpan: 250,
      sweepPosition: -40,
      mix: Number.POSITIVE_INFINITY,
    });

    expect(Object.isFrozen(clamped)).toBe(true);
    expect(clamped).toEqual({
      enabled: true,
      mode: 'vehicle-passby',
      speedMps: 120,
      closestDistanceM: 1,
      airAbsorption: DEFAULT_AUDIO_DOPPLER_DISTANCE_CONFIG.airAbsorption,
      panSpan: 100,
      sweepPosition: 0,
      mix: DEFAULT_AUDIO_DOPPLER_DISTANCE_CONFIG.mix,
    });

    const bypassCfg = createBypassAudioDopplerDistanceConfig();
    expect(bypassCfg.enabled).toBe(false);
    expect(bypassCfg.mix).toBe(0);
  });

  it('returns exact bit-identical non-mutating copies when bypassed or mix === 0', () => {
    const sampleRate = 48000;
    const { left, right } = createToneStereo(4096, sampleRate, 440, 0.45);
    const origLeft = new Float32Array(left);
    const origRight = new Float32Array(right);

    const resBypass = processAudioDopplerDistanceStereo(left, right, sampleRate, {
      enabled: false,
      mode: 'vehicle-passby',
      speedMps: 60,
      mix: 100,
    });

    expect(resBypass.bypassed).toBe(true);
    expect(resBypass.telemetry.bypassed).toBe(true);
    expect(resBypass.left).not.toBe(left);
    expect(resBypass.right).not.toBe(right);
    expect(Array.from(resBypass.left)).toEqual(Array.from(origLeft));
    expect(Array.from(resBypass.right)).toEqual(Array.from(origRight));
    expect(Array.from(left)).toEqual(Array.from(origLeft));
    expect(Array.from(right)).toEqual(Array.from(origRight));

    const resZeroMix = processAudioDopplerDistanceStereo(left, right, sampleRate, {
      enabled: true,
      mode: 'cinematic-whoosh',
      speedMps: 80,
      mix: 0,
    });
    expect(resZeroMix.bypassed).toBe(true);
    expect(Array.from(resZeroMix.left)).toEqual(Array.from(origLeft));
    expect(Array.from(resZeroMix.right)).toEqual(Array.from(origRight));
  });

  it('applies deterministic Doppler shift, inverse-distance rolloff, air-absorption LPF, and L->R stereo panning', () => {
    const sampleRate = 48000;
    const length = 24000; // 0.5s pass-by
    const { left, right } = createToneStereo(length, sampleRate, 1800, 0.45);
    const origLeft = new Float32Array(left);
    const origRight = new Float32Array(right);

    const preset = getAudioDopplerDistancePresetById('highway-car-passby');
    expect(preset).not.toBeNull();

    const run1 = processAudioDopplerDistanceStereo(left, right, sampleRate, preset?.config);
    const run2 = processAudioDopplerDistanceStereo(left, right, sampleRate, preset?.config);

    // Non-mutating & 100% deterministic
    expect(Array.from(left)).toEqual(Array.from(origLeft));
    expect(Array.from(right)).toEqual(Array.from(origRight));
    expect(Array.from(run1.left)).toEqual(Array.from(run2.left));
    expect(Array.from(run1.right)).toEqual(Array.from(run2.right));

    expect(run1.bypassed).toBe(false);
    expect(run1.telemetry.ceilingSafe).toBe(true);
    expect(run1.telemetry.peakCeilingLinear).toBeLessThanOrEqual(0.99);
    expect(run1.telemetry.maxDopplerShiftSemitones).toBeGreaterThan(0.5);
    expect(run1.telemetry.minDistanceGainDb).toBeLessThan(-1);
    expect(run1.telemetry.minAirCutoffHz).toBeLessThan(18500);
    expect(run1.telemetry.maxPanExcursionPct).toBeGreaterThan(40);

    // Stereo panning check: early segment leans left, late segment leans right
    const earlyL = computeRmsRange(run1.left, 4000, 8000);
    const earlyR = computeRmsRange(run1.right, 4000, 8000);
    const lateL = computeRmsRange(run1.left, 16000, 20000);
    const lateR = computeRmsRange(run1.right, 16000, 20000);
    expect(earlyL).toBeGreaterThan(earlyR);
    expect(lateR).toBeGreaterThan(lateL);
  });

  it('enforces Float32 soft-knee ceiling strictly <= 0.99 on hot/NaN inputs across all 4 modes', () => {
    const sampleRate = 48000;
    const length = 8192;
    const left = new Float32Array(length);
    const right = new Float32Array(length);
    for (let i = 0; i < length; i += 1) {
      left[i] = i === 100 ? Number.NaN : 2.8 * Math.sin((2 * Math.PI * 600 * i) / sampleRate);
      right[i] = i === 200 ? Number.POSITIVE_INFINITY : 2.8 * Math.cos((2 * Math.PI * 600 * i) / sampleRate);
    }

    for (const mode of AUDIO_DOPPLER_DISTANCE_MODES) {
      const res = processAudioDopplerDistanceStereo(left, right, sampleRate, {
        enabled: true,
        mode,
        speedMps: 90,
        closestDistanceM: 2,
        airAbsorption: 60,
        panSpan: 95,
        sweepPosition: 50,
        mix: 100,
      });

      expect(res.telemetry.ceilingSafe).toBe(true);
      expect(res.telemetry.peakCeilingLinear).toBeLessThanOrEqual(0.99);
      for (let i = 0; i < length; i += 1) {
        expect(Number.isFinite(res.left[i])).toBe(true);
        expect(Number.isFinite(res.right[i])).toBe(true);
        expect(Math.abs(res.left[i] ?? 0)).toBeLessThanOrEqual(0.99);
        expect(Math.abs(res.right[i] ?? 0)).toBeLessThanOrEqual(0.99);
      }
    }
  });

  it('builds deterministic telemetry, FFmpeg filtergraphs, and human-readable summaries', () => {
    const { left, right } = createToneStereo(8192, 48000, 1000, 0.4);
    const telemetry = analyzeAudioDopplerDistanceTelemetry(left, right, 48000, {
      enabled: true,
      mode: 'flyover-arc',
      speedMps: 85,
      closestDistanceM: 8,
      airAbsorption: 75,
      panSpan: 80,
      sweepPosition: 50,
      mix: 90,
    });
    expect(telemetry.activeMode).toBe('flyover-arc');
    expect(telemetry.bypassed).toBe(false);
    expect(telemetry.ceilingSafe).toBe(true);

    expect(buildAudioDopplerDistanceFiltergraph(createBypassAudioDopplerDistanceConfig())).toBe(
      'anull',
    );
    const activeGraph = buildAudioDopplerDistanceFiltergraph({
      enabled: true,
      mode: 'trailer-transition-whoosh' as unknown as 'cinematic-whoosh',
      speedMps: 68,
      closestDistanceM: 2,
      airAbsorption: 62,
      panSpan: 100,
      sweepPosition: 45,
      mix: 100,
    });
    expect(activeGraph).toContain('lowpass=f=');
    expect(activeGraph).toContain('stereotools=balance_out=');
    expect(activeGraph).toContain('alimiter=limit=0.99:level=false');

    expect(summarizeAudioDopplerDistanceConfig(createBypassAudioDopplerDistanceConfig())).toBe(
      'Bypass (stationary source)',
    );
    const summary = summarizeAudioDopplerDistanceConfig(
      getAudioDopplerDistancePresetById('jet-flyover-overhead')?.config,
    );
    expect(summary).toContain('Flyover Arc');
    expect(summary).toContain('Speed 96.0 m/s');
    expect(summary).toContain('Closest 12.0 m');
    expect(summary).toContain('Air 78%');
    expect(summary).toContain('Pan 76%');
    expect(summary).toContain('Sweep 52%');
    expect(summary).toContain('Mix 95%');
  });
});
