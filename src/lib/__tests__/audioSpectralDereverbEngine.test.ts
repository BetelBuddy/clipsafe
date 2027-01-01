/**
 * Pro-NLE Phase 111 — Audio Stereo Spectral De-Reverb, Room Tail Suppressor
 * & Dialogue Dryness Engine Unit Tests
 */
import { describe, expect, it } from 'vitest';
import {
  AUDIO_SPECTRAL_DEREVERB_MODES,
  AUDIO_SPECTRAL_DEREVERB_PRESETS,
  AUDIO_SPECTRAL_DEREVERB_PRESET_MAP,
  DEFAULT_AUDIO_SPECTRAL_DEREVERB_CONFIG,
  analyzeAudioSpectralDereverbTelemetry,
  buildAudioSpectralDereverbFiltergraph,
  createBypassAudioSpectralDereverbConfig,
  getAudioSpectralDereverbModeLabel,
  getAudioSpectralDereverbPresetById,
  processAudioSpectralDereverbStereo,
  sanitizeAudioSpectralDereverbConfig,
  sanitizeAudioSpectralDereverbMode,
  summarizeAudioSpectralDereverbConfig,
} from '@/lib/audioSpectralDereverbEngine';

function createReverberantSpeechBuffer(sampleRate: number, durationSec: number): {
  left: Float32Array;
  right: Float32Array;
} {
  const length = Math.floor(sampleRate * durationSec);
  const left = new Float32Array(length);
  const right = new Float32Array(length);
  for (let i = 0; i < length; i += 1) {
    const t = i / sampleRate;
    // Direct speech burst during 0.05s..0.22s, followed by a decaying diffuse room tail 0.22s..0.80s
    let directEnv = 0;
    let tailEnv = 0;
    if (t >= 0.05 && t < 0.22) {
      directEnv = 0.65;
    } else if (t >= 0.22) {
      tailEnv = 0.28 * Math.exp(-(t - 0.22) / 0.24);
    }
    const voice =
      0.55 * Math.sin(2 * Math.PI * 220 * t) +
      0.3 * Math.sin(2 * Math.PI * 940 * t) +
      0.15 * Math.sin(2 * Math.PI * 3400 * t);
    const tailColor =
      0.4 * Math.sin(2 * Math.PI * 310 * t + 0.5) +
      0.35 * Math.sin(2 * Math.PI * 1450 * t + 1.1) +
      0.25 * Math.sin(2 * Math.PI * 4600 * t + 2.3);
    left[i] = directEnv * voice + tailEnv * tailColor;
    right[i] = directEnv * voice * 0.96 + tailEnv * tailColor * 1.04;
  }
  return { left, right };
}

function computeWindowRms(buf: Float32Array, start: number, end: number): number {
  let sumSq = 0;
  const count = Math.max(1, end - start);
  for (let i = start; i < end; i += 1) {
    const s = buf[i] ?? 0;
    sumSq += s * s;
  }
  return Math.sqrt(sumSq / count);
}

describe('Pro-NLE Phase 111 — Audio Stereo Spectral De-Reverb Engine', () => {
  it('freezes modes, default config, presets, and provides prototype-safe ReadonlyMap preset lookup', () => {
    expect(AUDIO_SPECTRAL_DEREVERB_MODES).toEqual([
      'dialogue-room-dry',
      'podcast-echo-tight',
      'hall-tail-clamp',
      'broadcast-proximity-focus',
    ]);
    expect(Object.isFrozen(AUDIO_SPECTRAL_DEREVERB_MODES)).toBe(true);
    expect(Object.isFrozen(DEFAULT_AUDIO_SPECTRAL_DEREVERB_CONFIG)).toBe(true);
    expect(Object.isFrozen(AUDIO_SPECTRAL_DEREVERB_PRESETS)).toBe(true);
    expect(AUDIO_SPECTRAL_DEREVERB_PRESETS).toHaveLength(4);
    expect(AUDIO_SPECTRAL_DEREVERB_PRESET_MAP.size).toBe(4);

    for (const mode of AUDIO_SPECTRAL_DEREVERB_MODES) {
      expect(sanitizeAudioSpectralDereverbMode(mode)).toBe(mode);
      expect(getAudioSpectralDereverbModeLabel(mode).length).toBeGreaterThan(5);
    }
    expect(sanitizeAudioSpectralDereverbMode('__proto__')).toBe('dialogue-room-dry');
    expect(sanitizeAudioSpectralDereverbMode('invalid-mode', 'hall-tail-clamp')).toBe(
      'hall-tail-clamp',
    );

    const expectedPresetIds = [
      'podcast-dry-booth',
      'interview-echo-clean',
      'conference-room-rescue',
      'subtle-tail-tighten',
    ] as const;

    for (const id of expectedPresetIds) {
      const preset = getAudioSpectralDereverbPresetById(id);
      expect(preset).not.toBeNull();
      expect(Object.isFrozen(preset)).toBe(true);
      expect(Object.isFrozen(preset?.config)).toBe(true);
      expect(preset?.config.enabled).toBe(true);
      expect(preset?.description.length).toBeGreaterThan(30);
    }

    // Prototype pollution / invalid key safety
    expect(getAudioSpectralDereverbPresetById('__proto__')).toBeNull();
    expect(getAudioSpectralDereverbPresetById('constructor')).toBeNull();
    expect(getAudioSpectralDereverbPresetById('toString')).toBeNull();
    expect(getAudioSpectralDereverbPresetById('unknown-preset')).toBeNull();
    expect(getAudioSpectralDereverbPresetById(null)).toBeNull();
    expect(getAudioSpectralDereverbPresetById(123)).toBeNull();
  });

  it('sanitizes and clamps out-of-range and non-finite config values safely', () => {
    const clampedHigh = sanitizeAudioSpectralDereverbConfig({
      enabled: true,
      mode: 'hall-tail-clamp',
      reductionDepth: 5,
      tailDecayMs: 99999,
      highFreqDamping: 9,
      lowCutHz: 5000,
      presenceRecovery: 4,
      dryWetMix: 2,
      outputTrimDb: 40,
    });
    expect(Object.isFrozen(clampedHigh)).toBe(true);
    expect(clampedHigh).toEqual({
      enabled: true,
      mode: 'hall-tail-clamp',
      reductionDepth: 1,
      tailDecayMs: 1200,
      highFreqDamping: 1,
      lowCutHz: 250,
      presenceRecovery: 1,
      dryWetMix: 1,
      outputTrimDb: 6,
    });

    const clampedLow = sanitizeAudioSpectralDereverbConfig({
      enabled: true,
      mode: 'podcast-echo-tight',
      reductionDepth: -2,
      tailDecayMs: -10,
      highFreqDamping: -1,
      lowCutHz: 0,
      presenceRecovery: -0.5,
      dryWetMix: -1,
      outputTrimDb: -50,
    });
    expect(clampedLow).toEqual({
      enabled: true,
      mode: 'podcast-echo-tight',
      reductionDepth: 0,
      tailDecayMs: 40,
      highFreqDamping: 0,
      lowCutHz: 20,
      presenceRecovery: 0,
      dryWetMix: 0,
      outputTrimDb: -12,
    });

    const nonFinite = sanitizeAudioSpectralDereverbConfig({
      enabled: 'yes' as unknown as boolean,
      mode: 'constructor' as unknown as 'dialogue-room-dry',
      reductionDepth: Number.NaN,
      tailDecayMs: Number.POSITIVE_INFINITY,
      highFreqDamping: Number.NEGATIVE_INFINITY,
      lowCutHz: Number.NaN,
      presenceRecovery: Number.NaN,
      dryWetMix: Number.NaN,
      outputTrimDb: Number.NaN,
    });
    expect(nonFinite).toEqual(DEFAULT_AUDIO_SPECTRAL_DEREVERB_CONFIG);
  });

  it('performs exact bit-identical non-mutating bypass when disabled, dryWetMix <= 0, reductionDepth <= 0, or empty', () => {
    const sampleRate = 48000;
    const { left, right } = createReverberantSpeechBuffer(sampleRate, 0.2);
    const origLeft = new Float32Array(left);
    const origRight = new Float32Array(right);

    const bypassCases = [
      createBypassAudioSpectralDereverbConfig(),
      { enabled: false, dryWetMix: 1, reductionDepth: 0.8 },
      { enabled: true, dryWetMix: 0, reductionDepth: 0.8 },
      { enabled: true, dryWetMix: 0.9, reductionDepth: 0 },
    ];

    for (const cfg of bypassCases) {
      const res = processAudioSpectralDereverbStereo(left, right, sampleRate, cfg);
      expect(res.bypassed).toBe(true);
      expect(res.telemetry.bypassed).toBe(true);
      expect(res.telemetry.averageGainReductionDb).toBe(0);
      expect(res.telemetry.estimatedTailSuppressionPct).toBe(0);
      expect(res.left).not.toBe(left);
      expect(res.right).not.toBe(right);
      expect(Array.from(res.left)).toEqual(Array.from(origLeft));
      expect(Array.from(res.right)).toEqual(Array.from(origRight));
    }

    // Empty buffers
    const emptyRes = processAudioSpectralDereverbStereo(
      new Float32Array(0),
      new Float32Array(0),
      sampleRate,
      getAudioSpectralDereverbPresetById('podcast-dry-booth')?.config,
    );
    expect(emptyRes.bypassed).toBe(true);
    expect(emptyRes.left.length).toBe(0);
    expect(emptyRes.right.length).toBe(0);
  });

  it('measurably attenuates room reverb tails, stays deterministic, never mutates inputs, and enforces <= 0.99 ceiling', () => {
    const sampleRate = 48000;
    const { left, right } = createReverberantSpeechBuffer(sampleRate, 0.75);
    const origLeft = new Float32Array(left);
    const origRight = new Float32Array(right);

    const rescuePreset = getAudioSpectralDereverbPresetById('conference-room-rescue')!;
    const run1 = processAudioSpectralDereverbStereo(left, right, sampleRate, rescuePreset.config);
    const run2 = processAudioSpectralDereverbStereo(left, right, sampleRate, rescuePreset.config);

    // Input buffers untouched
    expect(Array.from(left)).toEqual(Array.from(origLeft));
    expect(Array.from(right)).toEqual(Array.from(origRight));

    // Exact determinism
    expect(Array.from(run1.left)).toEqual(Array.from(run2.left));
    expect(Array.from(run1.right)).toEqual(Array.from(run2.right));

    // Tail window (0.30s..0.70s) should be measurably attenuated compared to input tail
    const tailStart = Math.floor(0.3 * sampleRate);
    const tailEnd = Math.floor(0.7 * sampleRate);
    const inputTailRms = computeWindowRms(left, tailStart, tailEnd);
    const outputTailRms = computeWindowRms(run1.left, tailStart, tailEnd);
    expect(outputTailRms).toBeLessThan(inputTailRms * 0.85);

    expect(run1.bypassed).toBe(false);
    expect(run1.telemetry.averageGainReductionDb).toBeGreaterThan(0);
    expect(run1.telemetry.maxGainReductionDb).toBeGreaterThan(0);
    expect(run1.telemetry.estimatedTailSuppressionPct).toBeGreaterThan(0);
    expect(run1.telemetry.effectiveLowCutHz).toBe(115);
    expect(run1.telemetry.ceilingSafe).toBe(true);
    expect(run1.telemetry.peakCeilingLinear).toBeLessThanOrEqual(0.99);

    // Analyze telemetry helper matches stereo processor telemetry
    const analyzed = analyzeAudioSpectralDereverbTelemetry(
      left,
      right,
      sampleRate,
      rescuePreset.config,
    );
    expect(analyzed).toEqual(run1.telemetry);

    // Hot spikes + NaN/Infinity input resilience with strict <= 0.99 Float32 ceiling
    const hotL = new Float32Array(2048);
    const hotR = new Float32Array(2048);
    for (let i = 0; i < hotL.length; i += 1) {
      hotL[i] = i % 17 === 0 ? Number.NaN : Math.sin(i * 0.12) * 3.5;
      hotR[i] = i % 19 === 0 ? Number.POSITIVE_INFINITY : Math.cos(i * 0.15) * -3.5;
    }
    const hotRes = processAudioSpectralDereverbStereo(hotL, hotR, sampleRate, {
      ...rescuePreset.config,
      outputTrimDb: 6,
    });
    expect(hotRes.telemetry.ceilingSafe).toBe(true);
    expect(hotRes.telemetry.peakCeilingLinear).toBeLessThanOrEqual(0.99);
    for (let i = 0; i < hotRes.left.length; i += 1) {
      expect(Number.isFinite(hotRes.left[i])).toBe(true);
      expect(Number.isFinite(hotRes.right[i])).toBe(true);
      expect(Math.abs(hotRes.left[i])).toBeLessThanOrEqual(0.99);
      expect(Math.abs(hotRes.right[i])).toBeLessThanOrEqual(0.99);
    }
  });

  it('builds deterministic FFmpeg filtergraphs and concise human-readable summaries', () => {
    expect(buildAudioSpectralDereverbFiltergraph(createBypassAudioSpectralDereverbConfig())).toBe(
      'anull',
    );
    expect(summarizeAudioSpectralDereverbConfig(createBypassAudioSpectralDereverbConfig())).toBe(
      'Bypass (natural room acoustics)',
    );

    const booth = getAudioSpectralDereverbPresetById('podcast-dry-booth')!;
    const filtergraph = buildAudioSpectralDereverbFiltergraph(booth.config);
    expect(filtergraph).toContain('highpass=f=85:poles=1');
    expect(filtergraph).toContain('afftdn=');
    expect(filtergraph).toContain('agate=');
    expect(filtergraph).toContain('lowpass=');
    expect(filtergraph).toContain('equalizer=f=3200');
    expect(filtergraph).toContain('volume=0.50dB');
    expect(filtergraph).toContain('alimiter=limit=0.99:level=false');

    const summary = summarizeAudioSpectralDereverbConfig(booth.config);
    expect(summary).toContain('Podcast Echo Tight');
    expect(summary).toContain('Depth 68%');
    expect(summary).toContain('Tail 220 ms');
    expect(summary).toContain('Low-Cut 85 Hz');
    expect(summary).toContain('Presence 42%');
    expect(summary).toContain('Mix 88%');
    expect(summary).toContain('Trim +0.5 dB');
  });
});
