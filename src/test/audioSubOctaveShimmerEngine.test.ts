/**
 * Combined Wave 183 — Pro-NLE Phase 101 Pure Zero-Dep Audio Harmonic Sub-Octave Synthesizer,
 * Octave-Up Shimmer & Pitch-Tracked Bass Generator Engine Unit Tests
 */
import { describe, expect, it } from 'vitest';
import {
  AUDIO_SUB_OCTAVE_SHIMMER_MODES,
  AUDIO_SUB_OCTAVE_SHIMMER_PRESETS,
  AUDIO_SUB_OCTAVE_SHIMMER_PRESET_MAP,
  DEFAULT_AUDIO_SUB_OCTAVE_SHIMMER_CONFIG,
  analyzeAudioSubOctaveShimmerTelemetry,
  buildAudioSubOctaveShimmerFiltergraph,
  createBypassAudioSubOctaveShimmerConfig,
  getAudioSubOctaveShimmerModeLabel,
  getAudioSubOctaveShimmerPresetById,
  processAudioSubOctaveShimmerStereo,
  sanitizeAudioSubOctaveShimmerConfig,
  sanitizeAudioSubOctaveShimmerMode,
  summarizeAudioSubOctaveShimmerConfig,
} from '@/lib/audioSubOctaveShimmerEngine';

function createStereoTone(
  length: number,
  sampleRate: number,
  freqHz: number,
  amplitude = 0.5,
): { left: Float32Array; right: Float32Array } {
  const left = new Float32Array(length);
  const right = new Float32Array(length);
  for (let i = 0; i < length; i++) {
    const t = i / sampleRate;
    const sample = amplitude * Math.sin(2 * Math.PI * freqHz * t);
    left[i] = sample;
    right[i] = sample;
  }
  return { left, right };
}

describe('Pro-NLE Phase 101 — audioSubOctaveShimmerEngine', () => {
  it('exposes 4 deeply frozen studio presets, switch-validated modes, and prototype-safe ReadonlyMap lookup', () => {
    expect(AUDIO_SUB_OCTAVE_SHIMMER_MODES).toEqual([
      'analog-sub-octave',
      'cinema-lfe-boom',
      'octave-up-shimmer',
      'dual-octave-synth',
    ]);
    expect(Object.isFrozen(AUDIO_SUB_OCTAVE_SHIMMER_MODES)).toBe(true);
    expect(Object.isFrozen(DEFAULT_AUDIO_SUB_OCTAVE_SHIMMER_CONFIG)).toBe(true);
    expect(Object.isFrozen(AUDIO_SUB_OCTAVE_SHIMMER_PRESETS)).toBe(true);
    expect(AUDIO_SUB_OCTAVE_SHIMMER_PRESETS).toHaveLength(4);
    expect(AUDIO_SUB_OCTAVE_SHIMMER_PRESET_MAP.size).toBe(4);

    for (const preset of AUDIO_SUB_OCTAVE_SHIMMER_PRESETS) {
      expect(Object.isFrozen(preset)).toBe(true);
      expect(Object.isFrozen(preset.config)).toBe(true);
      expect(preset.description.length).toBeGreaterThan(25);
      expect(getAudioSubOctaveShimmerPresetById(preset.id)).toBe(preset);
    }

    for (const mode of AUDIO_SUB_OCTAVE_SHIMMER_MODES) {
      expect(sanitizeAudioSubOctaveShimmerMode(mode)).toBe(mode);
      expect(getAudioSubOctaveShimmerModeLabel(mode).length).toBeGreaterThan(5);
    }
    expect(sanitizeAudioSubOctaveShimmerMode('invalid-mode')).toBe('analog-sub-octave');

    // Prototype-safety checks
    for (const badKey of ['__proto__', 'constructor', 'prototype', 'toString', 'valueOf', 'unknown']) {
      expect(getAudioSubOctaveShimmerPresetById(badKey)).toBeNull();
    }
  });

  it('clamps out-of-range and non-finite config values deterministically', () => {
    const sanitized = sanitizeAudioSubOctaveShimmerConfig({
      enabled: true,
      mode: 'unknown-mode' as never,
      subLevel: 250,
      shimmerLevel: -40,
      crossoverHz: 999,
      harmonicsWarmth: Number.NaN,
      stereoSpread: Number.POSITIVE_INFINITY,
      mix: -5,
    });

    expect(Object.isFrozen(sanitized)).toBe(true);
    expect(sanitized.enabled).toBe(true);
    expect(sanitized.mode).toBe('analog-sub-octave');
    expect(sanitized.subLevel).toBe(100);
    expect(sanitized.shimmerLevel).toBe(0);
    expect(sanitized.crossoverHz).toBe(240);
    expect(sanitized.harmonicsWarmth).toBe(DEFAULT_AUDIO_SUB_OCTAVE_SHIMMER_CONFIG.harmonicsWarmth);
    expect(sanitized.stereoSpread).toBe(DEFAULT_AUDIO_SUB_OCTAVE_SHIMMER_CONFIG.stereoSpread);
    expect(sanitized.mix).toBe(0);

    const lowClamp = sanitizeAudioSubOctaveShimmerConfig({
      enabled: true,
      mode: 'cinema-lfe-boom',
      crossoverHz: 10,
      mix: 180,
    });
    expect(lowClamp.crossoverHz).toBe(40);
    expect(lowClamp.mix).toBe(100);
  });

  it('returns exact bit-identical non-mutating copy on bypass (!enabled || mix === 0)', () => {
    const { left, right } = createStereoTone(1024, 48000, 100, 0.45);
    const leftSnapshot = new Float32Array(left);
    const rightSnapshot = new Float32Array(right);

    const bypassRes = processAudioSubOctaveShimmerStereo(
      left,
      right,
      48000,
      createBypassAudioSubOctaveShimmerConfig(),
    );
    expect(bypassRes.bypassed).toBe(true);
    expect(bypassRes.telemetry.bypassed).toBe(true);
    expect(bypassRes.left).not.toBe(left);
    expect(bypassRes.right).not.toBe(right);
    expect(Array.from(bypassRes.left)).toEqual(Array.from(leftSnapshot));
    expect(Array.from(bypassRes.right)).toEqual(Array.from(rightSnapshot));
    expect(Array.from(left)).toEqual(Array.from(leftSnapshot));
    expect(Array.from(right)).toEqual(Array.from(rightSnapshot));

    const zeroMixRes = processAudioSubOctaveShimmerStereo(left, right, 48000, {
      enabled: true,
      mode: 'dual-octave-synth',
      subLevel: 80,
      shimmerLevel: 80,
      mix: 0,
    });
    expect(zeroMixRes.bypassed).toBe(true);
    expect(Array.from(zeroMixRes.left)).toEqual(Array.from(leftSnapshot));
    expect(Array.from(zeroMixRes.right)).toEqual(Array.from(rightSnapshot));
  });

  it('synthesizes sub-octave bass and stereo octave-up shimmer deterministically without mutating inputs or exceeding soft ceiling <= 0.99', () => {
    const sr = 48000;
    const len = 4096;
    const { left, right } = createStereoTone(len, sr, 90, 0.6);
    // Add a mid-frequency component for shimmer
    for (let i = 0; i < len; i++) {
      const mid = 0.25 * Math.sin(2 * Math.PI * 440 * (i / sr));
      left[i] += mid;
      right[i] += mid;
    }
    const leftSnapshot = new Float32Array(left);
    const rightSnapshot = new Float32Array(right);

    const preset = getAudioSubOctaveShimmerPresetById('dual-octave-organ-glue')!;
    const res1 = processAudioSubOctaveShimmerStereo(left, right, sr, preset.config);
    const res2 = processAudioSubOctaveShimmerStereo(left, right, sr, preset.config);

    // Pure non-mutating
    expect(Array.from(left)).toEqual(Array.from(leftSnapshot));
    expect(Array.from(right)).toEqual(Array.from(rightSnapshot));

    // Deterministic output
    expect(Array.from(res1.left)).toEqual(Array.from(res2.left));
    expect(Array.from(res1.right)).toEqual(Array.from(res2.right));

    expect(res1.bypassed).toBe(false);
    expect(res1.telemetry.ceilingSafe).toBe(true);
    expect(res1.telemetry.subEnergyPct).toBeGreaterThan(0);
    expect(res1.telemetry.shimmerEnergyPct).toBeGreaterThan(0);

    // Verify stereo spread creates L/R difference from identical mono input
    let lrDiff = 0;
    let maxAbs = 0;
    for (let i = 0; i < len; i++) {
      expect(Number.isFinite(res1.left[i])).toBe(true);
      expect(Number.isFinite(res1.right[i])).toBe(true);
      maxAbs = Math.max(maxAbs, Math.abs(res1.left[i]), Math.abs(res1.right[i]));
      lrDiff += Math.abs(res1.left[i] - res1.right[i]);
    }
    expect(maxAbs).toBeLessThanOrEqual(0.99);
    expect(lrDiff).toBeGreaterThan(0.1);

    // Extreme hot input + NaN/Infinity resilience
    const hotL = new Float32Array(512).fill(4.5);
    const hotR = new Float32Array(512).fill(-4.5);
    hotL[10] = Number.NaN;
    hotR[20] = Number.POSITIVE_INFINITY;
    const hotRes = processAudioSubOctaveShimmerStereo(hotL, hotR, sr, {
      enabled: true,
      mode: 'cinema-lfe-boom',
      subLevel: 100,
      shimmerLevel: 100,
      harmonicsWarmth: 100,
      stereoSpread: 100,
      mix: 100,
    });
    for (let i = 0; i < hotRes.left.length; i++) {
      expect(Number.isFinite(hotRes.left[i])).toBe(true);
      expect(Number.isFinite(hotRes.right[i])).toBe(true);
      expect(Math.abs(hotRes.left[i])).toBeLessThanOrEqual(0.99);
      expect(Math.abs(hotRes.right[i])).toBeLessThanOrEqual(0.99);
    }
    expect(hotRes.telemetry.ceilingSafe).toBe(true);
  });

  it('produces deterministic telemetry, FFmpeg filtergraph (anull on bypass), and human-readable summary', () => {
    const { left, right } = createStereoTone(2048, 48000, 100, 0.5);
    const bypassCfg = createBypassAudioSubOctaveShimmerConfig();

    expect(buildAudioSubOctaveShimmerFiltergraph(bypassCfg)).toBe('anull');
    expect(summarizeAudioSubOctaveShimmerConfig(bypassCfg)).toBe('Bypass (dry stereo bus)');

    const bypassTelemetry = analyzeAudioSubOctaveShimmerTelemetry(left, right, 48000, bypassCfg);
    expect(Object.isFrozen(bypassTelemetry)).toBe(true);
    expect(bypassTelemetry.bypassed).toBe(true);
    expect(bypassTelemetry.subEnergyPct).toBe(0);

    const activePreset = getAudioSubOctaveShimmerPresetById('cinematic-sub-drop')!;
    const activeTelemetry = analyzeAudioSubOctaveShimmerTelemetry(
      left,
      right,
      48000,
      activePreset.config,
    );
    expect(activeTelemetry.bypassed).toBe(false);
    expect(activeTelemetry.activeMode).toBe('cinema-lfe-boom');
    expect(activeTelemetry.subEnergyPct).toBeGreaterThan(0);
    expect(activeTelemetry.ceilingSafe).toBe(true);

    const filtergraph = buildAudioSubOctaveShimmerFiltergraph(activePreset.config);
    expect(filtergraph).toContain('lowpass=f=110');
    expect(filtergraph).toContain('bass=g=');
    expect(filtergraph).toContain('aexciter=');
    expect(filtergraph).toContain('alimiter=limit=0.98');

    const summary = summarizeAudioSubOctaveShimmerConfig(activePreset.config);
    expect(summary).toContain('Cinema LFE Boom');
    expect(summary).toContain('Sub 76%');
    expect(summary).toContain('Shimmer 12%');
    expect(summary).toContain('Xover 110 Hz');
    expect(summary).toContain('Mix 68%');
  });
});
