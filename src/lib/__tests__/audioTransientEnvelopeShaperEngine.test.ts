/**
 * Combined Wave 205 — Pro-NLE Phase 123 Audio Multiband Transient Envelope Shaper,
 * Sub-Harmonic Punch & Room Decay Controller Engine Unit Tests
 */
import { describe, expect, it } from 'vitest';
import {
  AUDIO_TRANSIENT_ENVELOPE_SHAPER_MODES,
  AUDIO_TRANSIENT_ENVELOPE_SHAPER_PRESETS,
  AUDIO_TRANSIENT_ENVELOPE_SHAPER_PRESET_MAP,
  analyzeAudioTransientEnvelopeShaperTelemetry,
  buildAudioTransientEnvelopeShaperFiltergraph,
  createBypassAudioTransientEnvelopeShaperConfig,
  getAudioTransientEnvelopeShaperModeLabel,
  getAudioTransientEnvelopeShaperPresetById,
  processAudioTransientEnvelopeShaperStereo,
  sanitizeAudioTransientEnvelopeShaperConfig,
  summarizeAudioTransientEnvelopeShaperConfig,
  validateAudioTransientEnvelopeShaperMode,
} from '@/lib/audioTransientEnvelopeShaperEngine';

function createPercussiveBurstStereo(
  sampleRate: number,
  length: number,
): { left: Float32Array; right: Float32Array } {
  const left = new Float32Array(length);
  const right = new Float32Array(length);
  for (let i = 0; i < length; i += 1) {
    // Periodic kick+snare-like impulse every 1200 samples with decaying room tail
    const pos = i % 1200;
    const env = pos < 80 ? Math.min(1, pos / 12) : Math.exp(-(pos - 80) / 380);
    const low = 0.55 * Math.sin((2 * Math.PI * 95 * i) / sampleRate);
    const mid = 0.3 * Math.sin((2 * Math.PI * 920 * i) / sampleRate);
    const high = 0.2 * Math.sin((2 * Math.PI * 5400 * i) / sampleRate);
    left[i] = env * (low + mid + high);
    right[i] = env * (low + mid * 0.92 + high * 1.05);
  }
  return { left, right };
}

function computeMean(buf: Float32Array): number {
  if (buf.length === 0) return 0;
  let sum = 0;
  for (let i = 0; i < buf.length; i += 1) {
    sum += buf[i];
  }
  return sum / buf.length;
}

describe('Pro-NLE Phase 123 — Audio Multiband Transient Envelope Shaper, Sub-Harmonic Punch & Room Decay Controller Engine', () => {
  it('exposes 4 deeply frozen studio presets, 4 switch-validated modes, and prototype-safe preset lookup', () => {
    expect(AUDIO_TRANSIENT_ENVELOPE_SHAPER_MODES).toHaveLength(4);
    expect(Object.isFrozen(AUDIO_TRANSIENT_ENVELOPE_SHAPER_MODES)).toBe(true);
    expect(AUDIO_TRANSIENT_ENVELOPE_SHAPER_PRESETS).toHaveLength(4);
    expect(Object.isFrozen(AUDIO_TRANSIENT_ENVELOPE_SHAPER_PRESETS)).toBe(true);
    expect(AUDIO_TRANSIENT_ENVELOPE_SHAPER_PRESET_MAP.size).toBe(4);

    for (const preset of AUDIO_TRANSIENT_ENVELOPE_SHAPER_PRESETS) {
      expect(Object.isFrozen(preset)).toBe(true);
      expect(Object.isFrozen(preset.config)).toBe(true);
      expect(preset.description.length).toBeGreaterThan(30);
      expect(getAudioTransientEnvelopeShaperPresetById(preset.id)).toBe(preset);
    }

    // Prototype pollution / unknown key safety
    expect(getAudioTransientEnvelopeShaperPresetById('__proto__')).toBeNull();
    expect(getAudioTransientEnvelopeShaperPresetById('constructor')).toBeNull();
    expect(getAudioTransientEnvelopeShaperPresetById('toString')).toBeNull();
    expect(getAudioTransientEnvelopeShaperPresetById('unknown-preset')).toBeNull();
    expect(getAudioTransientEnvelopeShaperPresetById(null)).toBeNull();

    // Switch-validated modes & labels
    expect(validateAudioTransientEnvelopeShaperMode('drum-bus-punch')).toBe('drum-bus-punch');
    expect(validateAudioTransientEnvelopeShaperMode('dialogue-room-tight')).toBe(
      'dialogue-room-tight',
    );
    expect(validateAudioTransientEnvelopeShaperMode('acoustic-snap-sustain')).toBe(
      'acoustic-snap-sustain',
    );
    expect(validateAudioTransientEnvelopeShaperMode('master-transient-glue')).toBe(
      'master-transient-glue',
    );
    expect(validateAudioTransientEnvelopeShaperMode('__proto__')).toBe('drum-bus-punch');

    expect(getAudioTransientEnvelopeShaperModeLabel('drum-bus-punch')).toBe('Drum Bus Punch');
    expect(getAudioTransientEnvelopeShaperModeLabel('dialogue-room-tight')).toBe(
      'Dialogue Room Tight',
    );
    expect(getAudioTransientEnvelopeShaperModeLabel('acoustic-snap-sustain')).toBe(
      'Acoustic Snap & Sustain',
    );
    expect(getAudioTransientEnvelopeShaperModeLabel('master-transient-glue')).toBe(
      'Master Transient Glue',
    );
  });

  it('strictly clamps finite bounds and rejects invalid enums in sanitizeAudioTransientEnvelopeShaperConfig', () => {
    const sanitized = sanitizeAudioTransientEnvelopeShaperConfig({
      enabled: true,
      mode: 'constructor' as unknown as 'drum-bus-punch',
      lowCrossoverHz: 15,
      highCrossoverHz: 25000,
      lowAttackDb: 42,
      midAttackDb: -40,
      highAttackDb: Number.NaN,
      roomDecayDb: 99,
      subPunch: 180,
      outputTrimDb: 24,
      dryWetMix: Number.POSITIVE_INFINITY,
    });

    expect(Object.isFrozen(sanitized)).toBe(true);
    expect(sanitized.mode).toBe('drum-bus-punch');
    expect(sanitized.lowCrossoverHz).toBe(60);
    expect(sanitized.highCrossoverHz).toBe(8000);
    expect(sanitized.lowAttackDb).toBe(12);
    expect(sanitized.midAttackDb).toBe(-12);
    expect(sanitized.highAttackDb).toBe(0);
    expect(sanitized.roomDecayDb).toBe(12);
    expect(sanitized.subPunch).toBe(100);
    expect(sanitized.outputTrimDb).toBe(6);
    expect(sanitized.dryWetMix).toBe(0);
  });

  it('performs exact bit-identical non-mutating bypass when disabled, dryWetMix is 0, or buffers are empty', () => {
    const { left, right } = createPercussiveBurstStereo(48000, 1200);
    const leftCopy = new Float32Array(left);
    const rightCopy = new Float32Array(right);

    const bypassRes = processAudioTransientEnvelopeShaperStereo(
      left,
      right,
      48000,
      createBypassAudioTransientEnvelopeShaperConfig(),
    );
    expect(bypassRes.bypassed).toBe(true);
    expect(bypassRes.left).toEqual(leftCopy);
    expect(bypassRes.right).toEqual(rightCopy);
    expect(left).toEqual(leftCopy);
    expect(right).toEqual(rightCopy);
    expect(bypassRes.telemetry.bypassed).toBe(true);
    expect(bypassRes.telemetry.averageTransientBoostDb).toBe(0);
    expect(bypassRes.telemetry.subHarmonicEnergyRatio).toBe(0);
    expect(Object.isFrozen(bypassRes)).toBe(true);
    expect(Object.isFrozen(bypassRes.telemetry)).toBe(true);

    const mixZeroRes = processAudioTransientEnvelopeShaperStereo(left, right, 48000, {
      ...AUDIO_TRANSIENT_ENVELOPE_SHAPER_PRESETS[0].config,
      dryWetMix: 0,
    });
    expect(mixZeroRes.bypassed).toBe(true);
    expect(mixZeroRes.left).toEqual(leftCopy);

    const emptyRes = processAudioTransientEnvelopeShaperStereo(
      new Float32Array(0),
      new Float32Array(0),
      48000,
      AUDIO_TRANSIENT_ENVELOPE_SHAPER_PRESETS[0].config,
    );
    expect(emptyRes.bypassed).toBe(true);
    expect(emptyRes.left.length).toBe(0);
  });

  it('deterministically shapes 3-band transients, synthesizes DC-blocked sub-harmonic punch, controls room decay, and enforces ceiling <= 0.99', () => {
    const sr = 48000;
    const len = 4800;
    const stereo = createPercussiveBurstStereo(sr, len);
    const leftOrig = new Float32Array(stereo.left);
    const rightOrig = new Float32Array(stereo.right);

    const drumPreset = getAudioTransientEnvelopeShaperPresetById('drum-bus-punch')!;
    const run1 = processAudioTransientEnvelopeShaperStereo(
      stereo.left,
      stereo.right,
      sr,
      drumPreset.config,
    );
    const run2 = processAudioTransientEnvelopeShaperStereo(
      stereo.left,
      stereo.right,
      sr,
      drumPreset.config,
    );

    // Non-mutating & bit-deterministic
    expect(stereo.left).toEqual(leftOrig);
    expect(stereo.right).toEqual(rightOrig);
    expect(run1.left).toEqual(run2.left);
    expect(run1.right).toEqual(run2.right);
    expect(run1.telemetry).toEqual(run2.telemetry);

    // Measurable transient boost, negative room decay tightening, and sub-harmonic synthesis
    expect(run1.bypassed).toBe(false);
    expect(run1.telemetry.maxTransientBoostDb).toBeGreaterThan(1.0);
    expect(run1.telemetry.averageRoomDecayGainDb).toBeLessThan(0);
    expect(run1.telemetry.subHarmonicEnergyRatio).toBeGreaterThan(0.01);

    // DC blocker prevents significant added DC offset even under sub-harmonic punch
    expect(Math.abs(computeMean(run1.left) - computeMean(stereo.left))).toBeLessThan(0.015);

    // Dialogue room tight vs acoustic sustain produce opposite room decay telemetry signs
    const roomTight = analyzeAudioTransientEnvelopeShaperTelemetry(
      stereo.left,
      stereo.right,
      sr,
      getAudioTransientEnvelopeShaperPresetById('dialogue-room-tight')!.config,
    );
    const acousticSustain = analyzeAudioTransientEnvelopeShaperTelemetry(
      stereo.left,
      stereo.right,
      sr,
      getAudioTransientEnvelopeShaperPresetById('acoustic-snap-sustain')!.config,
    );
    expect(roomTight.averageRoomDecayGainDb).toBeLessThan(-1.0);
    expect(acousticSustain.averageRoomDecayGainDb).toBeGreaterThan(0.5);

    // Soft-knee ceiling strictly <= 0.99 even under extreme boosts + +6 dB output trim
    const hotRes = processAudioTransientEnvelopeShaperStereo(stereo.left, stereo.right, sr, {
      ...drumPreset.config,
      lowAttackDb: 12,
      midAttackDb: 12,
      highAttackDb: 12,
      roomDecayDb: 12,
      subPunch: 100,
      outputTrimDb: 6,
      dryWetMix: 100,
    });
    expect(hotRes.telemetry.peakCeilingSafe).toBe(true);
    expect(hotRes.telemetry.peakLinear).toBeLessThanOrEqual(0.99);
    for (let i = 0; i < hotRes.left.length; i += 1) {
      expect(Math.abs(hotRes.left[i])).toBeLessThanOrEqual(0.99);
      expect(Math.abs(hotRes.right[i])).toBeLessThanOrEqual(0.99);
    }
  });

  it('distinguishes all 4 operating modes and analyzes deterministic telemetry', () => {
    const sr = 48000;
    const { left, right } = createPercussiveBurstStereo(sr, 3600);
    const outputs = AUDIO_TRANSIENT_ENVELOPE_SHAPER_MODES.map((mode) =>
      analyzeAudioTransientEnvelopeShaperTelemetry(left, right, sr, {
        enabled: true,
        mode,
        lowCrossoverHz: 160,
        highCrossoverHz: 3800,
        lowAttackDb: 6,
        midAttackDb: 4,
        highAttackDb: 3,
        roomDecayDb: -5,
        subPunch: 50,
        outputTrimDb: 0,
        dryWetMix: 100,
      }),
    );

    const uniqueDecay = new Set(outputs.map((t) => t.averageRoomDecayGainDb));
    expect(uniqueDecay.size).toBeGreaterThanOrEqual(3);
    for (const t of outputs) {
      expect(Object.isFrozen(t)).toBe(true);
      expect(t.peakCeilingSafe).toBe(true);
    }
  });

  it('builds injection-safe FFmpeg filtergraphs and concise summaries', () => {
    const bypassCfg = createBypassAudioTransientEnvelopeShaperConfig();
    expect(buildAudioTransientEnvelopeShaperFiltergraph(bypassCfg)).toBe('anull');
    expect(summarizeAudioTransientEnvelopeShaperConfig(bypassCfg)).toBe('Bypass (dry stereo)');

    const drumPreset = getAudioTransientEnvelopeShaperPresetById('drum-bus-punch')!;
    const drumFg = buildAudioTransientEnvelopeShaperFiltergraph(drumPreset.config);
    expect(drumFg).toContain('bass=');
    expect(drumFg).toContain('equalizer=');
    expect(drumFg).toContain('treble=');
    expect(drumFg).toContain('agate=');
    expect(drumFg).toContain('volume=-1.00dB');
    expect(drumFg).toContain('alimiter=limit=0.99');
    expect(drumFg).not.toMatch(/[;`$|\n]/);

    const acousticPreset = getAudioTransientEnvelopeShaperPresetById('acoustic-snap-sustain')!;
    const acousticFg = buildAudioTransientEnvelopeShaperFiltergraph(acousticPreset.config);
    expect(acousticFg).toContain('acompressor=');
    expect(acousticFg).toContain('alimiter=limit=0.99');

    const summary = summarizeAudioTransientEnvelopeShaperConfig(drumPreset.config);
    expect(summary).toContain('Drum Bus Punch');
    expect(summary).toContain('Xover 140/3400Hz');
    expect(summary).toContain('Atk +5.5dB/+4.0dB/+3.0dB');
    expect(summary).toContain('Decay -3.5dB');
    expect(summary).toContain('Sub 58%');
    expect(summary).toContain('Trim -1.0dB');
    expect(summary).toContain('Mix 90%');
  });
});
