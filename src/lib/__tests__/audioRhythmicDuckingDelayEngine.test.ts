/**
 * Pro-NLE Phase 129 — Audio Broadcast Multi-Tap Rhythmic Stereo Ping-Pong Delay,
 * Ducking Echo & Tape Feedback Engine Unit Tests
 */
import { describe, expect, it } from 'vitest';
import {
  AUDIO_RHYTHMIC_DUCKING_DELAY_LIMITS,
  AUDIO_RHYTHMIC_DUCKING_DELAY_MODES,
  AUDIO_RHYTHMIC_DUCKING_DELAY_PRESETS,
  AUDIO_RHYTHMIC_DUCKING_DELAY_PRESET_MAP,
  analyzeAudioRhythmicDuckingDelayTelemetry,
  buildAudioRhythmicDuckingDelayFiltergraph,
  createBypassAudioRhythmicDuckingDelayConfig,
  getAudioRhythmicDuckingDelayModeLabel,
  getAudioRhythmicDuckingDelayPresetById,
  isAudioRhythmicDuckingDelayBypassed,
  processAudioRhythmicDuckingDelayStereo,
  sanitizeAudioRhythmicDuckingDelayConfig,
  summarizeAudioRhythmicDuckingDelayConfig,
} from '@/lib/audioRhythmicDuckingDelayEngine';

function createSpeechBurstBuffers(length = 16000, sampleRate = 48000) {
  const left = new Float32Array(length);
  const right = new Float32Array(length);
  // Active speech burst in first 4000 samples (~83 ms), silence after for echo tail inspection
  for (let i = 0; i < Math.min(4000, length); i++) {
    const t = i / sampleRate;
    const sample =
      0.5 * Math.sin(2 * Math.PI * 220 * t) + 0.25 * Math.sin(2 * Math.PI * 880 * t);
    left[i] = sample;
    right[i] = sample * 0.9;
  }
  return { left, right };
}

describe('audioRhythmicDuckingDelayEngine (Pro-NLE Phase 129)', () => {
  it('deeply freezes constants, modes, presets, and provides prototype-safe ReadonlyMap lookup', () => {
    expect(Object.isFrozen(AUDIO_RHYTHMIC_DUCKING_DELAY_LIMITS)).toBe(true);
    expect(AUDIO_RHYTHMIC_DUCKING_DELAY_LIMITS.feedbackMax).toBeLessThan(0.9);
    expect(Object.isFrozen(AUDIO_RHYTHMIC_DUCKING_DELAY_MODES)).toBe(true);
    expect(AUDIO_RHYTHMIC_DUCKING_DELAY_MODES).toEqual([
      'stereo-ping-pong',
      'ducked-vocal-echo',
      'dotted-eighth-tape',
      'slapback-broadcast',
    ]);

    expect(Object.isFrozen(AUDIO_RHYTHMIC_DUCKING_DELAY_PRESETS)).toBe(true);
    expect(AUDIO_RHYTHMIC_DUCKING_DELAY_PRESETS).toHaveLength(4);
    expect(AUDIO_RHYTHMIC_DUCKING_DELAY_PRESET_MAP.size).toBe(4);

    for (const preset of AUDIO_RHYTHMIC_DUCKING_DELAY_PRESETS) {
      expect(Object.isFrozen(preset)).toBe(true);
      expect(Object.isFrozen(preset.config)).toBe(true);
      expect(preset.config.feedback).toBeLessThan(0.9);
      expect(getAudioRhythmicDuckingDelayPresetById(preset.id)).toBe(preset);
    }

    expect(getAudioRhythmicDuckingDelayPresetById('__proto__')).toBeNull();
    expect(getAudioRhythmicDuckingDelayPresetById('constructor')).toBeNull();
    expect(getAudioRhythmicDuckingDelayPresetById('prototype')).toBeNull();
    expect(getAudioRhythmicDuckingDelayPresetById('unknown-preset')).toBeNull();
    expect(getAudioRhythmicDuckingDelayPresetById(null)).toBeNull();

    expect(getAudioRhythmicDuckingDelayModeLabel('stereo-ping-pong')).toBe('Stereo Ping-Pong');
    expect(getAudioRhythmicDuckingDelayModeLabel('ducked-vocal-echo')).toBe('Ducked Vocal Echo');
    expect(getAudioRhythmicDuckingDelayModeLabel('dotted-eighth-tape')).toBe('Dotted-8th Tape');
    expect(getAudioRhythmicDuckingDelayModeLabel('slapback-broadcast')).toBe('Slapback Broadcast');
  });

  it('deterministically validates and clamps out-of-range, non-finite, and invalid inputs', () => {
    const sanitized = sanitizeAudioRhythmicDuckingDelayConfig({
      enabled: true,
      mode: '__proto__' as never,
      tempoBpm: 999,
      delayTimeMs: -50,
      feedback: 1.5,
      duckingAmount: 2.5,
      highCutHz: Number.NaN,
      stereoSpread: Number.POSITIVE_INFINITY,
      tapeWarmth: -0.4,
      dryWetMix: 1.8,
      outputTrimDb: 24,
    });

    expect(Object.isFrozen(sanitized)).toBe(true);
    expect(sanitized.mode).toBe('stereo-ping-pong');
    expect(sanitized.tempoBpm).toBe(240);
    expect(sanitized.delayTimeMs).toBe(20);
    expect(sanitized.feedback).toBe(0.88);
    expect(sanitized.duckingAmount).toBe(1);
    expect(sanitized.highCutHz).toBe(6500);
    expect(sanitized.stereoSpread).toBe(0.8);
    expect(sanitized.tapeWarmth).toBe(0);
    expect(sanitized.dryWetMix).toBe(1);
    expect(sanitized.outputTrimDb).toBe(6);
  });

  it('preserves exact bit-identical non-mutating bypass when disabled, mix=0, or invalid buffers', () => {
    const { left, right } = createSpeechBurstBuffers(1024);
    const origL = new Float32Array(left);
    const origR = new Float32Array(right);

    const bypassCfg = createBypassAudioRhythmicDuckingDelayConfig();
    expect(isAudioRhythmicDuckingDelayBypassed(bypassCfg)).toBe(true);

    const out = processAudioRhythmicDuckingDelayStereo(left, right, 48000, bypassCfg);
    expect(Object.isFrozen(out)).toBe(true);
    expect(out.bypassed).toBe(true);
    expect(out.peakDuckingDb).toBe(0);
    expect(out.left).not.toBe(left);
    expect(out.right).not.toBe(right);
    expect(Array.from(out.left)).toEqual(Array.from(origL));
    expect(Array.from(out.right)).toEqual(Array.from(origR));
    expect(Array.from(left)).toEqual(Array.from(origL));
    expect(Array.from(right)).toEqual(Array.from(origR));

    const empty = processAudioRhythmicDuckingDelayStereo(
      new Float32Array(0),
      new Float32Array(0),
      48000,
      AUDIO_RHYTHMIC_DUCKING_DELAY_PRESETS[0].config,
    );
    expect(empty.bypassed).toBe(true);

    const badSr = processAudioRhythmicDuckingDelayStereo(
      left,
      right,
      0,
      AUDIO_RHYTHMIC_DUCKING_DELAY_PRESETS[0].config,
    );
    expect(badSr.bypassed).toBe(true);
  });

  it('processes stereo rhythmic ping-pong and ducked vocal echo deterministically with ceiling <= 0.99', () => {
    const { left, right } = createSpeechBurstBuffers(16000, 48000);
    const duckPreset = getAudioRhythmicDuckingDelayPresetById('podcast-ducked-echo')!;

    // Use a short 40ms delay so echo taps clearly fall inside the 16000-sample (~333ms) buffer
    const activeCfg = { ...duckPreset.config, delayTimeMs: 40 };
    const run1 = processAudioRhythmicDuckingDelayStereo(left, right, 48000, activeCfg);
    const run2 = processAudioRhythmicDuckingDelayStereo(left, right, 48000, activeCfg);

    expect(run1.bypassed).toBe(false);
    expect(Array.from(run1.left)).toEqual(Array.from(run2.left));
    expect(Array.from(run1.right)).toEqual(Array.from(run2.right));
    expect(run1.peakDuckingDb).toBeLessThan(-1);
    expect(run1.peakAbs).toBeLessThanOrEqual(0.99);

    // Echo tail must be audible in the silent pause after sample 4500
    let tailEnergy = 0;
    for (let i = 4500; i < 12000; i++) {
      expect(Number.isFinite(run1.left[i])).toBe(true);
      expect(Number.isFinite(run1.right[i])).toBe(true);
      expect(Math.abs(run1.left[i])).toBeLessThanOrEqual(0.99);
      expect(Math.abs(run1.right[i])).toBeLessThanOrEqual(0.99);
      tailEnergy += Math.abs(run1.left[i]) + Math.abs(run1.right[i]);
    }
    expect(tailEnergy).toBeGreaterThan(5);

    // Overloaded hot input with max feedback and output trim still strictly <= 0.99
    const hotL = new Float32Array(2048).fill(3.2);
    const hotR = new Float32Array(2048).fill(-3.2);
    const hotOut = processAudioRhythmicDuckingDelayStereo(hotL, hotR, 48000, {
      enabled: true,
      mode: 'dotted-eighth-tape',
      tempoBpm: 180,
      delayTimeMs: 30,
      feedback: 0.88,
      duckingAmount: 0,
      highCutHz: 16000,
      stereoSpread: 1,
      tapeWarmth: 1,
      dryWetMix: 1,
      outputTrimDb: 6,
    });
    expect(hotOut.peakAbs).toBeLessThanOrEqual(0.99);
  });

  it('computes frozen telemetry, bounded FFmpeg filtergraphs, and concise summary text', () => {
    const bypass = createBypassAudioRhythmicDuckingDelayConfig();
    const bypassTelemetry = analyzeAudioRhythmicDuckingDelayTelemetry(bypass);
    expect(Object.isFrozen(bypassTelemetry)).toBe(true);
    expect(bypassTelemetry.active).toBe(false);
    expect(bypassTelemetry.estimatedTailSeconds).toBe(0);
    expect(bypassTelemetry.maxDuckingDepthDb).toBe(0);
    expect(buildAudioRhythmicDuckingDelayFiltergraph(bypass)).toBe('anull');
    expect(summarizeAudioRhythmicDuckingDelayConfig(bypass)).toBe('Bypass (rhythmic delay off)');

    const tapePreset = getAudioRhythmicDuckingDelayPresetById('vintage-dotted-tape')!;
    const tapeTelemetry = analyzeAudioRhythmicDuckingDelayTelemetry(tapePreset.config);
    expect(Object.isFrozen(tapeTelemetry)).toBe(true);
    expect(tapeTelemetry.active).toBe(true);
    expect(tapeTelemetry.effectivePrimaryDelayMs).toBeCloseTo((60000 / 126) * 0.75, 0);
    expect(tapeTelemetry.estimatedTailSeconds).toBeGreaterThan(1);
    expect(tapeTelemetry.feedbackStabilityMargin).toBeCloseTo(0.38, 2);

    const graph = buildAudioRhythmicDuckingDelayFiltergraph(tapePreset.config);
    expect(graph).toContain('aecho=');
    expect(graph).toContain('lowpass=f=3400:p=1');
    expect(graph).toContain('stereotools=');
    expect(graph).toContain('volume=-0.5dB');
    expect(graph).toContain('alimiter=limit=0.99:level=false');

    const summary = summarizeAudioRhythmicDuckingDelayConfig(tapePreset.config);
    expect(summary).toContain('Dotted-8th Tape');
    expect(summary).toContain('126 BPM');
    expect(summary).toContain('FB 62%');
    expect(summary).toContain('Duck 32%');
    expect(summary).toContain('LPF 3.4kHz');
    expect(summary).toContain('Mix 46%');
  });
});
