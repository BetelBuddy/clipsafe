/**
 * Pro-NLE Phase 83 — Pure Zero-Dependency Audio Dynamic Sidechain Gate,
 * Expander & Breath/Click Reducer Engine Unit Tests.
 */
import { describe, expect, it } from 'vitest';
import {
  AUDIO_DYNAMIC_EXPANDER_GATE_PRESETS,
  AUDIO_DYNAMIC_EXPANDER_GATE_PRESET_MAP,
  DEFAULT_AUDIO_DYNAMIC_EXPANDER_GATE_CONFIG,
  analyzeAudioDynamicExpanderGateTelemetry,
  applyAudioDynamicExpanderGate,
  buildAudioDynamicExpanderGateFiltergraph,
  createBypassAudioDynamicExpanderGateConfig,
  getAudioDynamicExpanderGateModeLabel,
  getAudioDynamicExpanderGatePresetById,
  isAudioDynamicExpanderGateMode,
  normalizeAudioDynamicExpanderGateConfig,
  normalizeAudioDynamicExpanderGateMode,
  summarizeAudioDynamicExpanderGateConfig,
} from '@/lib/audioDynamicExpanderGateEngine';

function createSpeechAndNoiseBuffer(sampleRate: number, durationSec: number): Float32Array {
  const length = Math.round(sampleRate * durationSec);
  const out = new Float32Array(length);
  for (let i = 0; i < length; i++) {
    const t = i / sampleRate;
    // Active vocal tone in [0.15s..0.45s], quiet room noise everywhere else
    const inSpeech = t >= 0.15 && t <= 0.45;
    const roomFloor = 0.008 * Math.sin(2 * Math.PI * 180 * t); // ~-42 dBFS floor
    const speech = inSpeech ? 0.35 * Math.sin(2 * Math.PI * 440 * t) : 0;
    out[i] = speech + roomFloor;
  }
  return out;
}

function rmsSlice(buf: Float32Array, start: number, end: number): number {
  let sumSq = 0;
  const count = Math.max(1, end - start);
  for (let i = start; i < end; i++) {
    sumSq += buf[i] * buf[i];
  }
  return Math.sqrt(sumSq / count);
}

describe('audioDynamicExpanderGateEngine', () => {
  it('validates all 4 modes via switch and rejects invalid/prototype-polluting values', () => {
    const validModes = [
      'vocal-breath-gate',
      'podcast-downward-expander',
      'studio-room-floor-clamp',
      'de-click-transient-guard',
    ] as const;

    for (const mode of validModes) {
      expect(isAudioDynamicExpanderGateMode(mode)).toBe(true);
      expect(normalizeAudioDynamicExpanderGateMode(mode)).toBe(mode);
      expect(getAudioDynamicExpanderGateModeLabel(mode).length).toBeGreaterThan(3);
    }

    for (const bad of ['__proto__', 'constructor', 'toString', 'unknown-mode', null, 42]) {
      expect(isAudioDynamicExpanderGateMode(bad)).toBe(false);
      expect(normalizeAudioDynamicExpanderGateMode(bad)).toBe('vocal-breath-gate');
    }
  });

  it('exposes 4 deeply frozen studio presets backed by ReadonlyMap with prototype-safe lookup', () => {
    expect(AUDIO_DYNAMIC_EXPANDER_GATE_PRESETS).toHaveLength(4);
    expect(Object.isFrozen(AUDIO_DYNAMIC_EXPANDER_GATE_PRESETS)).toBe(true);
    expect(AUDIO_DYNAMIC_EXPANDER_GATE_PRESET_MAP.size).toBe(4);
    expect(Object.isFrozen(DEFAULT_AUDIO_DYNAMIC_EXPANDER_GATE_CONFIG)).toBe(true);

    const expectedIds = [
      'podcast-breath-control',
      'voiceover-room-expander',
      'broadcast-hard-gate',
      'mouth-click-de-crackle',
    ] as const;

    for (const id of expectedIds) {
      const preset = getAudioDynamicExpanderGatePresetById(id);
      expect(preset.id).toBe(id);
      expect(Object.isFrozen(preset)).toBe(true);
      expect(Object.isFrozen(preset.config)).toBe(true);
      expect(AUDIO_DYNAMIC_EXPANDER_GATE_PRESET_MAP.get(id)).toBe(preset);
    }

    // Prototype-safe fallback
    expect(getAudioDynamicExpanderGatePresetById('__proto__').id).toBe('podcast-breath-control');
    expect(getAudioDynamicExpanderGatePresetById('constructor').id).toBe('podcast-breath-control');
    expect(getAudioDynamicExpanderGatePresetById('toString').id).toBe('podcast-breath-control');
    expect(getAudioDynamicExpanderGatePresetById(undefined).id).toBe('podcast-breath-control');
  });

  it('guarantees bit-identical bypass when disabled or mix === 0 without mutating inputs', () => {
    const sr = 48000;
    const left = createSpeechAndNoiseBuffer(sr, 0.2);
    const right = new Float32Array(left);
    const leftSnapshot = new Float32Array(left);

    const disabledRes = applyAudioDynamicExpanderGate(
      [left, right],
      sr,
      createBypassAudioDynamicExpanderGateConfig(),
    );
    expect(disabledRes.bypassed).toBe(true);
    expect(disabledRes.telemetry.bypassed).toBe(true);
    expect(disabledRes.telemetry.gatedFramePercent).toBe(0);
    expect(disabledRes.channels[0]).not.toBe(left);
    for (let i = 0; i < left.length; i++) {
      expect(disabledRes.channels[0][i]).toBe(leftSnapshot[i]);
      expect(left[i]).toBe(leftSnapshot[i]);
    }

    const zeroMixRes = applyAudioDynamicExpanderGate([left], sr, {
      enabled: true,
      mode: 'broadcast-hard-gate' as unknown as 'studio-room-floor-clamp',
      mix: 0,
    });
    expect(zeroMixRes.bypassed).toBe(true);
    for (let i = 0; i < left.length; i++) {
      expect(zeroMixRes.channels[0][i]).toBe(leftSnapshot[i]);
    }
  });

  it('attenuates quiet noise floor via gating/expansion while preserving active speech and <= 0.99 ceiling', () => {
    const sr = 48000;
    const input = createSpeechAndNoiseBuffer(sr, 0.8);
    // Inject a hot transient peak > 1.0 during speech to verify soft ceiling <= 0.99
    input[Math.round(sr * 0.3)] = 1.45;
    input[Math.round(sr * 0.3) + 1] = -1.35;

    const preset = getAudioDynamicExpanderGatePresetById('broadcast-hard-gate');
    const result = applyAudioDynamicExpanderGate([input, input], sr, preset.config);

    expect(result.bypassed).toBe(false);
    expect(result.channels).toHaveLength(2);
    expect(result.telemetry.gatedFramePercent).toBeGreaterThan(20);
    expect(result.telemetry.peakAttenuationDb).toBeLessThan(-10);
    expect(result.telemetry.noiseFloorDeltaDb).toBeLessThan(-6);
    expect(result.telemetry.peakOutputLinear).toBeLessThanOrEqual(0.99);

    // Tail silence region (0.62s..0.78s) should be significantly quieter than input
    const tailStart = Math.round(sr * 0.62);
    const tailEnd = Math.round(sr * 0.78);
    const inTailRms = rmsSlice(input, tailStart, tailEnd);
    const outTailRms = rmsSlice(result.channels[0], tailStart, tailEnd);
    expect(outTailRms).toBeLessThan(inTailRms * 0.25);

    // Active speech region (0.20s..0.40s) should stay strong
    const speechStart = Math.round(sr * 0.2);
    const speechEnd = Math.round(sr * 0.4);
    const inSpeechRms = rmsSlice(input, speechStart, speechEnd);
    const outSpeechRms = rmsSlice(result.channels[0], speechStart, speechEnd);
    expect(outSpeechRms).toBeGreaterThan(inSpeechRms * 0.8);

    // Verify all samples are finite and bounded by <= 0.99
    for (let i = 0; i < result.channels[0].length; i++) {
      const s = result.channels[0][i];
      expect(Number.isFinite(s)).toBe(true);
      expect(Math.abs(s)).toBeLessThanOrEqual(0.99);
    }
  });

  it('detects and suppresses isolated mouth-click / impulse spikes and reports deterministic telemetry', () => {
    const sr = 48000;
    const length = Math.round(sr * 0.25);
    const input = new Float32Array(length);
    for (let i = 0; i < length; i++) {
      input[i] = 0.08 * Math.sin((2 * Math.PI * 300 * i) / sr);
    }
    const spikeIndices = [2000, 4500, 7200, 9600];
    for (const idx of spikeIndices) {
      input[idx] = 0.82;
    }

    const deClickPreset = getAudioDynamicExpanderGatePresetById('mouth-click-de-crackle');
    const result = applyAudioDynamicExpanderGate([input], sr, deClickPreset.config);
    const telemetry = analyzeAudioDynamicExpanderGateTelemetry([input], sr, deClickPreset.config);

    expect(result.telemetry).toEqual(telemetry);
    expect(telemetry.detectedClickCount).toBeGreaterThanOrEqual(spikeIndices.length);

    for (const idx of spikeIndices) {
      expect(Math.abs(result.channels[0][idx])).toBeLessThan(0.35);
    }
  });

  it('builds deterministic FFmpeg filtergraphs and concise config summaries', () => {
    expect(buildAudioDynamicExpanderGateFiltergraph(createBypassAudioDynamicExpanderGateConfig())).toBe(
      'anull',
    );
    expect(summarizeAudioDynamicExpanderGateConfig(createBypassAudioDynamicExpanderGateConfig())).toBe(
      'Bypass (unprocessed dynamics)',
    );

    const expanderFg = buildAudioDynamicExpanderGateFiltergraph(
      getAudioDynamicExpanderGatePresetById('voiceover-room-expander').config,
    );
    expect(expanderFg).toContain('adeclick=');
    expect(expanderFg).toContain('compand=');
    expect(expanderFg).toContain('alimiter=');

    const gateFg = buildAudioDynamicExpanderGateFiltergraph(
      getAudioDynamicExpanderGatePresetById('broadcast-hard-gate').config,
    );
    expect(gateFg).toContain('agate=');
    expect(gateFg).toContain('alimiter=');

    const noDeClickFg = buildAudioDynamicExpanderGateFiltergraph(
      normalizeAudioDynamicExpanderGateConfig({
        enabled: true,
        mode: 'studio-room-floor-clamp',
        deClickStrength: 0,
        mix: 1,
      }),
    );
    expect(noDeClickFg).not.toContain('adeclick=');
    expect(noDeClickFg).toContain('agate=');

    const summary = summarizeAudioDynamicExpanderGateConfig(
      getAudioDynamicExpanderGatePresetById('podcast-breath-control').config,
    );
    expect(summary).toContain('Vocal Breath Gate');
    expect(summary).toContain('Thresh -34 dB');
    expect(summary).toContain('Ratio 3.5:1');
    expect(summary).toContain('Range -22 dB');
    expect(summary).toContain('De-Click 35%');
  });
});
