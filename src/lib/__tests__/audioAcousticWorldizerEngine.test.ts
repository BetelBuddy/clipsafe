/**
 * Combined Wave 207 — Pro-NLE Phase 125 Audio Acoustic Worldizer,
 * Speaker Impulse & Environmental Distance Simulator Engine Unit Tests
 */
import { describe, expect, it } from 'vitest';
import {
  AUDIO_ACOUSTIC_WORLDIZER_MODES,
  AUDIO_ACOUSTIC_WORLDIZER_PRESETS,
  AUDIO_ACOUSTIC_WORLDIZER_PRESET_MAP,
  analyzeAudioAcousticWorldizerTelemetry,
  buildAudioAcousticWorldizerFiltergraph,
  createBypassAudioAcousticWorldizerConfig,
  getAudioAcousticWorldizerModeLabel,
  getAudioAcousticWorldizerPresetById,
  processAudioAcousticWorldizerStereo,
  sanitizeAudioAcousticWorldizerConfig,
  summarizeAudioAcousticWorldizerConfig,
  validateAudioAcousticWorldizerMode,
} from '@/lib/audioAcousticWorldizerEngine';

function createBroadbandStereoSignal(
  sampleRate: number,
  length: number,
): { left: Float32Array; right: Float32Array } {
  const left = new Float32Array(length);
  const right = new Float32Array(length);
  for (let i = 0; i < length; i += 1) {
    const pos = i % 1600;
    const env = pos < 60 ? Math.min(1, pos / 10) : Math.exp(-(pos - 60) / 480);
    const low = 0.42 * Math.sin((2 * Math.PI * 140 * i) / sampleRate);
    const mid = 0.34 * Math.sin((2 * Math.PI * 1150 * i) / sampleRate);
    const high = 0.28 * Math.sin((2 * Math.PI * 6800 * i) / sampleRate);
    left[i] = env * (low + mid + high);
    right[i] = env * (low * 0.95 + mid * 1.04 + high * 0.88);
  }
  return { left, right };
}

function createHighFreqToneStereo(
  sampleRate: number,
  length: number,
  freqHz: number,
): { left: Float32Array; right: Float32Array } {
  const left = new Float32Array(length);
  const right = new Float32Array(length);
  for (let i = 0; i < length; i += 1) {
    const s = 0.55 * Math.sin((2 * Math.PI * freqHz * i) / sampleRate);
    left[i] = s;
    right[i] = s;
  }
  return { left, right };
}

function computeRms(buf: Float32Array): number {
  if (buf.length === 0) return 0;
  let sq = 0;
  for (let i = 0; i < buf.length; i += 1) {
    sq += buf[i] * buf[i];
  }
  return Math.sqrt(sq / buf.length);
}

function computeMean(buf: Float32Array): number {
  if (buf.length === 0) return 0;
  let sum = 0;
  for (let i = 0; i < buf.length; i += 1) {
    sum += buf[i];
  }
  return sum / buf.length;
}

describe('Pro-NLE Phase 125 — Audio Acoustic Worldizer, Speaker Impulse & Environmental Distance Simulator Engine', () => {
  it('exposes 4 deeply frozen studio presets, 4 switch-validated modes, and prototype-safe preset lookup', () => {
    expect(AUDIO_ACOUSTIC_WORLDIZER_MODES).toHaveLength(4);
    expect(Object.isFrozen(AUDIO_ACOUSTIC_WORLDIZER_MODES)).toBe(true);
    expect(AUDIO_ACOUSTIC_WORLDIZER_PRESETS).toHaveLength(4);
    expect(Object.isFrozen(AUDIO_ACOUSTIC_WORLDIZER_PRESETS)).toBe(true);
    expect(AUDIO_ACOUSTIC_WORLDIZER_PRESET_MAP.size).toBe(4);

    for (const preset of AUDIO_ACOUSTIC_WORLDIZER_PRESETS) {
      expect(Object.isFrozen(preset)).toBe(true);
      expect(Object.isFrozen(preset.config)).toBe(true);
      expect(preset.description.length).toBeGreaterThan(30);
      expect(getAudioAcousticWorldizerPresetById(preset.id)).toBe(preset);
    }

    // Prototype pollution / unknown key safety
    expect(getAudioAcousticWorldizerPresetById('__proto__')).toBeNull();
    expect(getAudioAcousticWorldizerPresetById('constructor')).toBeNull();
    expect(getAudioAcousticWorldizerPresetById('toString')).toBeNull();
    expect(getAudioAcousticWorldizerPresetById('unknown-preset')).toBeNull();
    expect(getAudioAcousticWorldizerPresetById(null)).toBeNull();

    // Switch-validated modes & labels
    expect(validateAudioAcousticWorldizerMode('car-cabin-stereo')).toBe('car-cabin-stereo');
    expect(validateAudioAcousticWorldizerMode('stadium-pa-horn')).toBe('stadium-pa-horn');
    expect(validateAudioAcousticWorldizerMode('vintage-tv-speaker')).toBe('vintage-tv-speaker');
    expect(validateAudioAcousticWorldizerMode('next-room-muffled')).toBe('next-room-muffled');
    expect(validateAudioAcousticWorldizerMode('__proto__')).toBe('car-cabin-stereo');

    expect(getAudioAcousticWorldizerModeLabel('car-cabin-stereo')).toBe('Car Cabin Stereo');
    expect(getAudioAcousticWorldizerModeLabel('stadium-pa-horn')).toBe('Stadium PA Horn');
    expect(getAudioAcousticWorldizerModeLabel('vintage-tv-speaker')).toBe('Vintage TV Speaker');
    expect(getAudioAcousticWorldizerModeLabel('next-room-muffled')).toBe('Next-Room Muffled');
  });

  it('strictly clamps finite bounds, preserves high > low cutoff invariant, and rejects invalid enums', () => {
    const sanitized = sanitizeAudioAcousticWorldizerConfig({
      enabled: true,
      mode: 'constructor' as unknown as 'car-cabin-stereo',
      speakerCutoffLowHz: 10,
      speakerCutoffHighHz: 45000,
      enclosureResonanceDb: 40,
      distanceMeters: 500,
      wallOcclusionPct: 180,
      earlyReflectionMix: -20,
      slapbackMs: 999,
      coneDrivePct: Number.NaN,
      dryWetMix: Number.POSITIVE_INFINITY,
    });

    expect(Object.isFrozen(sanitized)).toBe(true);
    expect(sanitized.mode).toBe('car-cabin-stereo');
    expect(sanitized.speakerCutoffLowHz).toBe(40);
    expect(sanitized.speakerCutoffHighHz).toBe(18000);
    expect(sanitized.enclosureResonanceDb).toBe(15);
    expect(sanitized.distanceMeters).toBe(80);
    expect(sanitized.wallOcclusionPct).toBe(100);
    expect(sanitized.earlyReflectionMix).toBe(0);
    expect(sanitized.slapbackMs).toBe(140);
    expect(sanitized.coneDrivePct).toBe(0);
    expect(sanitized.dryWetMix).toBe(0);

    // Crossover inversion guard: high cutoff must remain at least low + 200 Hz
    const inverted = sanitizeAudioAcousticWorldizerConfig({
      enabled: true,
      speakerCutoffLowHz: 1100,
      speakerCutoffHighHz: 850,
    });
    expect(inverted.speakerCutoffHighHz).toBeGreaterThanOrEqual(inverted.speakerCutoffLowHz + 200);
  });

  it('performs exact bit-identical non-mutating bypass when disabled, dryWetMix is 0, or buffers are empty', () => {
    const { left, right } = createBroadbandStereoSignal(48000, 1600);
    const leftCopy = new Float32Array(left);
    const rightCopy = new Float32Array(right);

    const bypassRes = processAudioAcousticWorldizerStereo(
      left,
      right,
      48000,
      createBypassAudioAcousticWorldizerConfig(),
    );
    expect(bypassRes.bypassed).toBe(true);
    expect(bypassRes.left).toEqual(leftCopy);
    expect(bypassRes.right).toEqual(rightCopy);
    expect(left).toEqual(leftCopy);
    expect(right).toEqual(rightCopy);
    expect(bypassRes.telemetry.bypassed).toBe(true);
    expect(bypassRes.telemetry.airAbsorptionLossDb).toBe(0);
    expect(bypassRes.telemetry.wallAttenuationDb).toBe(0);
    expect(bypassRes.telemetry.earlyReflectionRatio).toBe(0);
    expect(bypassRes.telemetry.coneHarmonicRatio).toBe(0);
    expect(Object.isFrozen(bypassRes)).toBe(true);
    expect(Object.isFrozen(bypassRes.telemetry)).toBe(true);

    const mixZeroRes = processAudioAcousticWorldizerStereo(left, right, 48000, {
      ...AUDIO_ACOUSTIC_WORLDIZER_PRESETS[0].config,
      dryWetMix: 0,
    });
    expect(mixZeroRes.bypassed).toBe(true);
    expect(mixZeroRes.left).toEqual(leftCopy);

    const emptyRes = processAudioAcousticWorldizerStereo(
      new Float32Array(0),
      new Float32Array(0),
      48000,
      AUDIO_ACOUSTIC_WORLDIZER_PRESETS[0].config,
    );
    expect(emptyRes.bypassed).toBe(true);
    expect(emptyRes.left.length).toBe(0);
  });

  it('progressively attenuates high frequencies under wall occlusion & distance, preserves DC neutrality, and enforces <= 0.99 Float32 ceiling', () => {
    const sampleRate = 48000;
    const hf = createHighFreqToneStereo(sampleRate, 4096, 6000);

    const openNear = processAudioAcousticWorldizerStereo(hf.left, hf.right, sampleRate, {
      enabled: true,
      mode: 'car-cabin-stereo',
      speakerCutoffLowHz: 100,
      speakerCutoffHighHz: 12000,
      enclosureResonanceDb: 0,
      distanceMeters: 1.0,
      wallOcclusionPct: 0,
      earlyReflectionMix: 0,
      slapbackMs: 15,
      coneDrivePct: 0,
      dryWetMix: 100,
    });

    const behindWall = processAudioAcousticWorldizerStereo(hf.left, hf.right, sampleRate, {
      enabled: true,
      mode: 'next-room-muffled',
      speakerCutoffLowHz: 80,
      speakerCutoffHighHz: 12000,
      enclosureResonanceDb: 0,
      distanceMeters: 18.0,
      wallOcclusionPct: 90,
      earlyReflectionMix: 25,
      slapbackMs: 32,
      coneDrivePct: 0,
      dryWetMix: 100,
    });

    expect(computeRms(behindWall.left)).toBeLessThan(computeRms(openNear.left) * 0.45);
    expect(behindWall.telemetry.effectiveHighCutoffHz).toBeLessThan(
      openNear.telemetry.effectiveHighCutoffHz,
    );
    expect(behindWall.telemetry.wallAttenuationDb).toBeGreaterThan(8);
    expect(behindWall.telemetry.airAbsorptionLossDb).toBeGreaterThan(
      openNear.telemetry.airAbsorptionLossDb,
    );

    // Extreme overdrive + resonance must stay strictly <= 0.99 and DC-blocked
    const hotLeft = new Float32Array(4096);
    const hotRight = new Float32Array(4096);
    for (let i = 0; i < 4096; i += 1) {
      hotLeft[i] = 1.6 * Math.sin((2 * Math.PI * 980 * i) / sampleRate);
      hotRight[i] = 1.6 * Math.sin((2 * Math.PI * 1450 * i) / sampleRate);
    }

    const driven = processAudioAcousticWorldizerStereo(hotLeft, hotRight, sampleRate, {
      enabled: true,
      mode: 'stadium-pa-horn',
      speakerCutoffLowHz: 200,
      speakerCutoffHighHz: 6000,
      enclosureResonanceDb: 15,
      distanceMeters: 1.0,
      wallOcclusionPct: 0,
      earlyReflectionMix: 75,
      slapbackMs: 42,
      coneDrivePct: 100,
      dryWetMix: 100,
    });

    expect(driven.telemetry.peakCeilingSafe).toBe(true);
    expect(driven.telemetry.peakLinear).toBeLessThanOrEqual(0.99);
    expect(driven.telemetry.coneHarmonicRatio).toBeGreaterThan(0);
    expect(driven.telemetry.earlyReflectionRatio).toBeGreaterThan(0);
    for (let i = 0; i < driven.left.length; i += 1) {
      expect(Math.abs(driven.left[i])).toBeLessThanOrEqual(0.99);
      expect(Math.abs(driven.right[i])).toBeLessThanOrEqual(0.99);
    }
    expect(Math.abs(computeMean(driven.left))).toBeLessThan(0.02);
  });

  it('produces 100% deterministic output and telemetry across repeated runs for all 4 presets', () => {
    const { left, right } = createBroadbandStereoSignal(48000, 3200);
    for (const preset of AUDIO_ACOUSTIC_WORLDIZER_PRESETS) {
      const runA = processAudioAcousticWorldizerStereo(left, right, 48000, preset.config);
      const runB = processAudioAcousticWorldizerStereo(left, right, 48000, preset.config);
      expect(runA.left).toEqual(runB.left);
      expect(runA.right).toEqual(runB.right);
      expect(runA.telemetry).toEqual(runB.telemetry);
      expect(analyzeAudioAcousticWorldizerTelemetry(left, right, 48000, preset.config)).toEqual(
        runA.telemetry,
      );
      expect(runA.telemetry.peakCeilingSafe).toBe(true);
    }
  });

  it('builds safe bounded numeric FFmpeg filtergraphs and concise deterministic summaries', () => {
    expect(buildAudioAcousticWorldizerFiltergraph(createBypassAudioAcousticWorldizerConfig())).toBe(
      'anull',
    );
    expect(summarizeAudioAcousticWorldizerConfig(createBypassAudioAcousticWorldizerConfig())).toBe(
      'Bypass (dry stereo)',
    );

    const stadiumPreset = getAudioAcousticWorldizerPresetById('stadium-pa-horn');
    expect(stadiumPreset).not.toBeNull();
    const graph = buildAudioAcousticWorldizerFiltergraph(stadiumPreset!.config);
    expect(graph).toContain('highpass=f=');
    expect(graph).toContain('lowpass=f=');
    expect(graph).toContain('equalizer=f=1450');
    expect(graph).toContain('aecho=');
    expect(graph).toContain('alimiter=limit=0.99');
    expect(graph).not.toMatch(/[;`$<>\\]/);

    const summary = summarizeAudioAcousticWorldizerConfig(stadiumPreset!.config);
    expect(summary).toContain('Stadium PA Horn');
    expect(summary).toContain('Band 340–4600Hz');
    expect(summary).toContain('Res +8.5dB');
    expect(summary).toContain('Dist 45.0m');
    expect(summary).toContain('Wall 18%');
    expect(summary).toContain('Refl 64% (96ms)');
    expect(summary).toContain('Cone 58%');
    expect(summary).toContain('Mix 95%');
  });
});
