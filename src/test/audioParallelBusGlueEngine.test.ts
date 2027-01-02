/**
 * Pro-NLE Phase 99 — Pure Zero-Dep Audio Parallel New York Compression,
 * Saturation Blend & Bus Glue Engine Unit Tests
 */
import { describe, expect, it } from 'vitest';
import {
  AUDIO_PARALLEL_BUS_GLUE_MODES,
  AUDIO_PARALLEL_BUS_GLUE_PRESETS,
  AUDIO_PARALLEL_BUS_GLUE_PRESET_MAP,
  DEFAULT_AUDIO_PARALLEL_BUS_GLUE_CONFIG,
  analyzeAudioParallelBusGlueTelemetry,
  buildAudioParallelBusGlueFiltergraph,
  createBypassAudioParallelBusGlueConfig,
  getAudioParallelBusGlueModeLabel,
  getAudioParallelBusGluePresetById,
  normalizeAudioParallelBusGlueConfig,
  normalizeAudioParallelBusGlueMode,
  processAudioParallelBusGlueStereo,
  summarizeAudioParallelBusGlueConfig,
} from '@/lib/audioParallelBusGlueEngine';

function createStereoDrumTransientSignal(
  frameCount: number,
  sampleRate: number,
): { left: Float32Array; right: Float32Array } {
  const left = new Float32Array(frameCount);
  const right = new Float32Array(frameCount);
  for (let i = 0; i < frameCount; i += 1) {
    const t = i / sampleRate;
    const burst = Math.exp(-((i % 2400) / 360));
    left[i] = Math.sin(2 * Math.PI * 180 * t) * 0.72 * burst + Math.sin(2 * Math.PI * 920 * t) * 0.16;
    right[i] = Math.sin(2 * Math.PI * 220 * t) * 0.68 * burst + Math.cos(2 * Math.PI * 1040 * t) * 0.15;
  }
  return { left, right };
}

describe('Pro-NLE Phase 99 — Audio Parallel New York Compression & Bus Glue Engine', () => {
  it('validates all 4 modes via switch, freezes presets, and enforces prototype-safe ReadonlyMap preset lookup', () => {
    expect(AUDIO_PARALLEL_BUS_GLUE_MODES).toEqual([
      'ny-drum-smash',
      'vocal-parallel-weight',
      'master-bus-glue',
      'warm-transformer-crush',
    ]);
    expect(Object.isFrozen(AUDIO_PARALLEL_BUS_GLUE_MODES)).toBe(true);
    expect(Object.isFrozen(DEFAULT_AUDIO_PARALLEL_BUS_GLUE_CONFIG)).toBe(true);
    expect(Object.isFrozen(AUDIO_PARALLEL_BUS_GLUE_PRESETS)).toBe(true);
    expect(AUDIO_PARALLEL_BUS_GLUE_PRESETS).toHaveLength(4);
    expect(AUDIO_PARALLEL_BUS_GLUE_PRESET_MAP.size).toBe(4);

    for (const mode of AUDIO_PARALLEL_BUS_GLUE_MODES) {
      expect(normalizeAudioParallelBusGlueMode(mode)).toBe(mode);
      expect(getAudioParallelBusGlueModeLabel(mode).length).toBeGreaterThan(3);
    }
    expect(normalizeAudioParallelBusGlueMode('__proto__')).toBe('ny-drum-smash');
    expect(normalizeAudioParallelBusGlueMode('constructor')).toBe('ny-drum-smash');
    expect(normalizeAudioParallelBusGlueMode('unknown-mode')).toBe('ny-drum-smash');

    const expectedPresetModes = new Map([
      ['ny-punch-parallel', 'ny-drum-smash'],
      ['broadcast-vocal-thickener', 'vocal-parallel-weight'],
      ['ssl-style-bus-glue', 'master-bus-glue'],
      ['analog-console-crush', 'warm-transformer-crush'],
    ]);

    for (const [id, expectedMode] of expectedPresetModes.entries()) {
      const preset = getAudioParallelBusGluePresetById(id);
      expect(preset).not.toBeNull();
      expect(preset?.id).toBe(id);
      expect(preset?.config.mode).toBe(expectedMode);
      expect(Object.isFrozen(preset)).toBe(true);
      expect(Object.isFrozen(preset?.config)).toBe(true);
    }

    // Prototype pollution / invalid lookup rejection
    expect(getAudioParallelBusGluePresetById('__proto__')).toBeNull();
    expect(getAudioParallelBusGluePresetById('constructor')).toBeNull();
    expect(getAudioParallelBusGluePresetById('prototype')).toBeNull();
    expect(getAudioParallelBusGluePresetById('toString')).toBeNull();
    expect(getAudioParallelBusGluePresetById('non-existent')).toBeNull();
    expect(getAudioParallelBusGluePresetById(null)).toBeNull();
  });

  it('clamps finite config bounds and sanitizes NaN/Infinity inputs', () => {
    const clampedHigh = normalizeAudioParallelBusGlueConfig({
      enabled: true,
      mode: 'master-bus-glue',
      thresholdDb: 25,
      ratio: 99,
      attackMs: 500,
      releaseMs: 9000,
      saturationDrive: 250,
      makeupGainDb: 40,
      mix: 180,
    });
    expect(Object.isFrozen(clampedHigh)).toBe(true);
    expect(clampedHigh).toEqual({
      enabled: true,
      mode: 'master-bus-glue',
      thresholdDb: 0,
      ratio: 20,
      attackMs: 50,
      releaseMs: 500,
      saturationDrive: 100,
      makeupGainDb: 18,
      mix: 100,
    });

    const clampedLow = normalizeAudioParallelBusGlueConfig({
      enabled: true,
      mode: 'warm-transformer-crush',
      thresholdDb: -99,
      ratio: 0.2,
      attackMs: 0.01,
      releaseMs: 1,
      saturationDrive: -20,
      makeupGainDb: -10,
      mix: -5,
    });
    expect(clampedLow).toEqual({
      enabled: true,
      mode: 'warm-transformer-crush',
      thresholdDb: -40,
      ratio: 1.5,
      attackMs: 0.5,
      releaseMs: 20,
      saturationDrive: 0,
      makeupGainDb: 0,
      mix: 0,
    });

    const sanitizedNan = normalizeAudioParallelBusGlueConfig({
      enabled: true,
      mode: 'invalid' as never,
      thresholdDb: Number.NaN,
      ratio: Number.POSITIVE_INFINITY,
      attackMs: Number.NEGATIVE_INFINITY,
      releaseMs: Number.NaN,
      saturationDrive: Number.NaN,
      makeupGainDb: Number.POSITIVE_INFINITY,
      mix: Number.NaN,
    });
    expect(sanitizedNan).toEqual({
      ...DEFAULT_AUDIO_PARALLEL_BUS_GLUE_CONFIG,
      enabled: true,
    });
  });

  it('guarantees exact bit-identical non-mutating bypass when disabled or mix === 0', () => {
    const { left, right } = createStereoDrumTransientSignal(1024, 48000);
    const leftSnapshot = new Float32Array(left);
    const rightSnapshot = new Float32Array(right);

    const bypassRes = processAudioParallelBusGlueStereo(
      left,
      right,
      48000,
      createBypassAudioParallelBusGlueConfig(),
    );
    expect(bypassRes.bypassed).toBe(true);
    expect(bypassRes.left).not.toBe(left);
    expect(bypassRes.right).not.toBe(right);
    expect(Array.from(bypassRes.left)).toEqual(Array.from(leftSnapshot));
    expect(Array.from(bypassRes.right)).toEqual(Array.from(rightSnapshot));
    expect(Array.from(left)).toEqual(Array.from(leftSnapshot));
    expect(Array.from(right)).toEqual(Array.from(rightSnapshot));
    expect(bypassRes.telemetry.bypassed).toBe(true);
    expect(bypassRes.telemetry.gainReductionDb).toBe(0);
    expect(bypassRes.telemetry.effectiveParallelRatio).toBe(1);

    const zeroMixRes = processAudioParallelBusGlueStereo(left, right, 48000, {
      enabled: true,
      mode: 'ny-drum-smash',
      thresholdDb: -24,
      ratio: 10,
      mix: 0,
    });
    expect(zeroMixRes.bypassed).toBe(true);
    expect(Array.from(zeroMixRes.left)).toEqual(Array.from(leftSnapshot));
    expect(Array.from(zeroMixRes.right)).toEqual(Array.from(rightSnapshot));
  });

  it('processes stereo-linked parallel compression + transformer saturation with strict ceiling <= 0.99 and non-mutating inputs', () => {
    const { left, right } = createStereoDrumTransientSignal(4800, 48000);
    // Inject extreme peak & NaN/Infinity stress samples
    left[50] = 3.5;
    right[50] = -4.0;
    left[100] = Number.NaN;
    right[101] = Number.POSITIVE_INFINITY;

    const leftCopy = new Float32Array(left);
    const rightCopy = new Float32Array(right);

    const preset = getAudioParallelBusGluePresetById('analog-console-crush');
    expect(preset).not.toBeNull();
    const res = processAudioParallelBusGlueStereo(left, right, 48000, preset?.config);

    // Non-mutating inputs
    expect(left[50]).toBe(leftCopy[50]);
    expect(right[50]).toBe(rightCopy[50]);
    expect(Number.isNaN(left[100])).toBe(true);
    expect(right[101]).toBe(Number.POSITIVE_INFINITY);

    expect(res.bypassed).toBe(false);
    expect(res.left.length).toBe(left.length);
    expect(res.right.length).toBe(right.length);
    expect(res.telemetry.ceilingSafe).toBe(true);
    expect(res.telemetry.gainReductionDb).toBeGreaterThan(0);
    expect(res.telemetry.harmonicWarmthPct).toBeGreaterThan(0);
    expect(res.telemetry.effectiveParallelRatio).toBeGreaterThan(1);
    expect(res.telemetry.headroomMarginDb).toBeGreaterThanOrEqual(0);

    let maxAbs = 0;
    let diffSum = 0;
    for (let i = 0; i < res.left.length; i += 1) {
      expect(Number.isFinite(res.left[i])).toBe(true);
      expect(Number.isFinite(res.right[i])).toBe(true);
      maxAbs = Math.max(maxAbs, Math.abs(res.left[i]), Math.abs(res.right[i]));
      if (Number.isFinite(leftCopy[i])) {
        diffSum += Math.abs(res.left[i] - leftCopy[i]);
      }
    }
    expect(maxAbs).toBeLessThanOrEqual(0.99);
    expect(diffSum).toBeGreaterThan(1);
  });

  it('produces deterministic telemetry, FFmpeg filtergraph, and one-line summary', () => {
    expect(buildAudioParallelBusGlueFiltergraph(createBypassAudioParallelBusGlueConfig())).toBe(
      'anull',
    );
    expect(summarizeAudioParallelBusGlueConfig(createBypassAudioParallelBusGlueConfig())).toBe(
      'Bypass (dry stereo bus)',
    );

    const sslPreset = getAudioParallelBusGluePresetById('ssl-style-bus-glue');
    expect(sslPreset).not.toBeNull();

    const telemetry = analyzeAudioParallelBusGlueTelemetry(sslPreset?.config, {
      inputPeakDbfs: -2.0,
      inputRmsDbfs: -10.5,
    });
    expect(Object.isFrozen(telemetry)).toBe(true);
    expect(telemetry.bypassed).toBe(false);
    expect(telemetry.activeMode).toBe('master-bus-glue');
    expect(telemetry.gainReductionDb).toBeGreaterThan(0);
    expect(telemetry.harmonicWarmthPct).toBeGreaterThan(0);
    expect(Number.isFinite(telemetry.crestFactorDeltaDb)).toBe(true);
    expect(telemetry.effectiveParallelRatio).toBeCloseTo(2.95, 2);
    expect(telemetry.headroomMarginDb).toBeGreaterThanOrEqual(0);

    const fg = buildAudioParallelBusGlueFiltergraph(sslPreset?.config);
    expect(fg).toContain('asplit=2[dry][wet]');
    expect(fg).toContain('acompressor=');
    expect(fg).toContain('alimiter=');
    expect(fg).toContain('amix=inputs=2');
    expect(fg).not.toContain('NaN');
    expect(fg).not.toContain('Infinity');

    const summary = summarizeAudioParallelBusGlueConfig(sslPreset?.config);
    expect(summary).toContain('Master Bus Glue');
    expect(summary).toContain('-14 dB');
    expect(summary).toContain('4:1');
    expect(summary).toContain('Mix 65%');
  });
});
