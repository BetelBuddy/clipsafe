/**
 * Unit tests for Pro-NLE Phase 81 — Audio Dynamic Chorus, Ensemble Doubler & Haas Micro-Delay Engine
 */
import { describe, expect, it } from 'vitest';
import {
  AUDIO_CHORUS_DOUBLER_PRESETS,
  AUDIO_CHORUS_DOUBLER_PRESET_MAP,
  analyzeAudioChorusDoublerTelemetry,
  buildAudioChorusDoublerFiltergraph,
  createBypassAudioChorusDoublerConfig,
  getAudioChorusDoublerModeLabel,
  getAudioChorusDoublerPresetById,
  normalizeAudioChorusDoublerConfig,
  normalizeAudioChorusDoublerMode,
  processStereoAudioChorusDoubler,
  summarizeAudioChorusDoublerConfig,
} from '@/lib/audioChorusDoublerEngine';

function makeSineStereo(
  length: number,
  sampleRate: number,
  freqHz: number,
  amplitude = 0.5,
): { left: Float32Array; right: Float32Array } {
  const left = new Float32Array(length);
  const right = new Float32Array(length);
  for (let i = 0; i < length; i++) {
    const s = amplitude * Math.sin((2 * Math.PI * freqHz * i) / sampleRate);
    left[i] = s;
    right[i] = s;
  }
  return { left, right };
}

describe('audioChorusDoublerEngine — Pro-NLE Phase 81', () => {
  it('exposes 4 deeply frozen studio presets backed by ReadonlyMap with prototype-safe lookup', () => {
    expect(AUDIO_CHORUS_DOUBLER_PRESETS).toHaveLength(4);
    expect(Object.isFrozen(AUDIO_CHORUS_DOUBLER_PRESETS)).toBe(true);
    expect(AUDIO_CHORUS_DOUBLER_PRESET_MAP.size).toBe(4);

    for (const preset of AUDIO_CHORUS_DOUBLER_PRESETS) {
      expect(Object.isFrozen(preset)).toBe(true);
      expect(Object.isFrozen(preset.config)).toBe(true);
      expect(getAudioChorusDoublerPresetById(preset.id)).toBe(preset);
    }

    // Prototype-key & invalid-id safety
    expect(getAudioChorusDoublerPresetById('__proto__').id).toBe('subtle-vocal-doubler');
    expect(getAudioChorusDoublerPresetById('constructor').id).toBe('subtle-vocal-doubler');
    expect(getAudioChorusDoublerPresetById('toString').id).toBe('subtle-vocal-doubler');
    expect(getAudioChorusDoublerPresetById('nonexistent').id).toBe('subtle-vocal-doubler');
    expect(getAudioChorusDoublerPresetById(null).id).toBe('subtle-vocal-doubler');
  });

  it('validates all 4 modes via switch and clamps non-finite/out-of-range numeric inputs', () => {
    expect(normalizeAudioChorusDoublerMode('vocal-doubler')).toBe('vocal-doubler');
    expect(normalizeAudioChorusDoublerMode('analog-bbd-chorus')).toBe('analog-bbd-chorus');
    expect(normalizeAudioChorusDoublerMode('wide-ensemble')).toBe('wide-ensemble');
    expect(normalizeAudioChorusDoublerMode('haas-micro-delay')).toBe('haas-micro-delay');
    expect(normalizeAudioChorusDoublerMode('invalid-mode')).toBe('vocal-doubler');

    expect(getAudioChorusDoublerModeLabel('vocal-doubler')).toBe('Vocal Doubler');
    expect(getAudioChorusDoublerModeLabel('analog-bbd-chorus')).toBe('Analog BBD Chorus');
    expect(getAudioChorusDoublerModeLabel('wide-ensemble')).toBe('Wide Ensemble');
    expect(getAudioChorusDoublerModeLabel('haas-micro-delay')).toBe('Haas Micro-Delay');

    const clamped = normalizeAudioChorusDoublerConfig({
      enabled: true,
      mode: 'wide-ensemble',
      voices: 99,
      rateHz: Number.NaN,
      depthMs: 100,
      baseDelayMs: -50,
      feedback: 5,
      stereoSpreadPct: Infinity,
      lowPassHz: 50,
      highPassHz: 5000,
      wetMix: 2.5,
    });

    expect(Object.isFrozen(clamped)).toBe(true);
    expect(clamped.voices).toBe(4);
    expect(clamped.rateHz).toBe(0.45);
    expect(clamped.depthMs).toBe(12);
    expect(clamped.baseDelayMs).toBe(1);
    expect(clamped.feedback).toBe(0.65);
    expect(clamped.stereoSpreadPct).toBe(70);
    expect(clamped.lowPassHz).toBe(1200);
    expect(clamped.highPassHz).toBe(600);
    expect(clamped.wetMix).toBe(1);
  });

  it('produces bit-identical non-mutating bypass when disabled or wetMix === 0', () => {
    const { left, right } = makeSineStereo(512, 48000, 440, 0.6);
    const leftSnap = new Float32Array(left);
    const rightSnap = new Float32Array(right);

    const bypassResult = processStereoAudioChorusDoubler(
      left,
      right,
      48000,
      createBypassAudioChorusDoublerConfig(),
    );
    expect(bypassResult.left).not.toBe(left);
    expect(bypassResult.right).not.toBe(right);
    expect(Array.from(bypassResult.left)).toEqual(Array.from(leftSnap));
    expect(Array.from(bypassResult.right)).toEqual(Array.from(rightSnap));

    const zeroWetResult = processStereoAudioChorusDoubler(left, right, 48000, {
      enabled: true,
      mode: 'analog-bbd-chorus',
      wetMix: 0,
    });
    expect(Array.from(zeroWetResult.left)).toEqual(Array.from(leftSnap));
    expect(Array.from(zeroWetResult.right)).toEqual(Array.from(rightSnap));
  });

  it('creates stereo voice decorrelation across all 4 presets while enforcing Float32 <= 0.99 soft ceiling', () => {
    const { left, right } = makeSineStereo(4096, 48000, 520, 0.95);

    for (const preset of AUDIO_CHORUS_DOUBLER_PRESETS) {
      const out = processStereoAudioChorusDoubler(left, right, 48000, preset.config);
      expect(out.left.length).toBe(4096);
      expect(out.right.length).toBe(4096);

      let maxAbs = 0;
      let stereoDiffSq = 0;
      for (let i = 0; i < out.left.length; i++) {
        expect(Number.isFinite(out.left[i])).toBe(true);
        expect(Number.isFinite(out.right[i])).toBe(true);
        maxAbs = Math.max(maxAbs, Math.abs(out.left[i]), Math.abs(out.right[i]));
        const diff = out.left[i] - out.right[i];
        stereoDiffSq += diff * diff;
      }

      // Soft safety ceiling strictly <= 0.99 in Float32
      expect(maxAbs).toBeLessThanOrEqual(0.99);
      // Mono input must become genuinely stereo-decorrelated
      expect(stereoDiffSq).toBeGreaterThan(0.05);
    }
  });

  it('computes pure modulation/width telemetry and handles silence & NaN inputs safely', () => {
    const silent = new Float32Array(256);
    const silentTelemetry = analyzeAudioChorusDoublerTelemetry(
      silent,
      silent,
      createBypassAudioChorusDoublerConfig(),
    );
    expect(Object.isFrozen(silentTelemetry)).toBe(true);
    expect(silentTelemetry.modulationIndex).toBe(0);
    expect(silentTelemetry.effectiveDelaySpanMs).toBe(0);
    expect(silentTelemetry.phaseCorrelation).toBe(0);
    expect(silentTelemetry.monoSafe).toBe(true);

    const { left, right } = makeSineStereo(2048, 48000, 600, 0.45);
    const bbdPreset = getAudioChorusDoublerPresetById('lush-80s-bbd-chorus');
    const processed = processStereoAudioChorusDoubler(left, right, 48000, bbdPreset.config);
    const telemetry = analyzeAudioChorusDoublerTelemetry(
      processed.left,
      processed.right,
      bbdPreset.config,
    );

    expect(telemetry.stereoSpreadPct).toBeGreaterThan(0);
    expect(telemetry.stereoSpreadPct).toBeLessThanOrEqual(100);
    expect(telemetry.modulationIndex).toBeCloseTo(0.75 * 4.2, 2);
    expect(telemetry.effectiveDelaySpanMs).toBeCloseTo(8.4, 2);
    expect(telemetry.phaseCorrelation).toBeGreaterThanOrEqual(-1);
    expect(telemetry.phaseCorrelation).toBeLessThanOrEqual(1);
  });

  it('builds deterministic validated FFmpeg filtergraphs (chorus/aecho + alimiter) and concise summaries', () => {
    expect(buildAudioChorusDoublerFiltergraph(createBypassAudioChorusDoublerConfig())).toBe('anull');
    expect(summarizeAudioChorusDoublerConfig(createBypassAudioChorusDoublerConfig())).toBe(
      'Bypass (dry unmodulated stereo)',
    );

    const bbdCfg = getAudioChorusDoublerPresetById('lush-80s-bbd-chorus').config;
    const bbdFilter = buildAudioChorusDoublerFiltergraph(bbdCfg);
    expect(bbdFilter).toContain('chorus=');
    expect(bbdFilter).toContain('highpass=f=');
    expect(bbdFilter).toContain('alimiter=limit=0.99:level=false');

    const haasCfg = getAudioChorusDoublerPresetById('tight-haas-widen').config;
    const haasFilter = buildAudioChorusDoublerFiltergraph(haasCfg);
    expect(haasFilter).toContain('aecho=');
    expect(haasFilter).toContain('alimiter=limit=0.99:level=false');

    const summary = summarizeAudioChorusDoublerConfig(
      getAudioChorusDoublerPresetById('cinematic-string-ensemble').config,
    );
    expect(summary).toContain('Wide Ensemble (4v)');
    expect(summary).toContain('0.35 Hz');
    expect(summary).toContain('5.5 ms');
    expect(summary).toContain('24 ms');
    expect(summary).toContain('55% wet');
  });
});
