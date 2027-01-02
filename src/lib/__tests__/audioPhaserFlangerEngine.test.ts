import { describe, expect, it } from 'vitest';
import {
  AUDIO_PHASER_FLANGER_PRESET_MAP,
  AUDIO_PHASER_FLANGER_PRESETS,
  DEFAULT_AUDIO_PHASER_FLANGER_CONFIG,
  analyzeAudioPhaserFlangerTelemetry,
  buildAudioPhaserFlangerFiltergraph,
  createBypassAudioPhaserFlangerConfig,
  getAudioPhaserFlangerModeLabel,
  getAudioPhaserFlangerPresetById,
  normalizeAudioPhaserFlangerConfig,
  normalizeAudioPhaserFlangerMode,
  processAudioPhaserFlangerStereo,
  summarizeAudioPhaserFlangerConfig,
  type AudioPhaserFlangerMode,
} from '@/lib/audioPhaserFlangerEngine';

function createStereoTone(sampleRate: number, seconds: number, amplitude = 0.5): {
  left: Float32Array;
  right: Float32Array;
} {
  const length = Math.round(sampleRate * seconds);
  const left = new Float32Array(length);
  const right = new Float32Array(length);
  for (let i = 0; i < length; i += 1) {
    const t = i / sampleRate;
    const sample =
      amplitude *
      (0.6 * Math.sin(2 * Math.PI * 220 * t) +
        0.3 * Math.sin(2 * Math.PI * 660 * t) +
        0.1 * Math.sin(2 * Math.PI * 1760 * t));
    left[i] = sample;
    right[i] = sample;
  }
  return { left, right };
}

describe('Pro-NLE Phase 89 — audioPhaserFlangerEngine', () => {
  it('exposes 4 deeply frozen studio presets, ReadonlyMap lookup, and prototype-safe null fallback', () => {
    expect(Object.isFrozen(DEFAULT_AUDIO_PHASER_FLANGER_CONFIG)).toBe(true);
    expect(AUDIO_PHASER_FLANGER_PRESETS).toHaveLength(4);
    expect(Object.isFrozen(AUDIO_PHASER_FLANGER_PRESETS)).toBe(true);
    expect(AUDIO_PHASER_FLANGER_PRESET_MAP.size).toBe(4);

    for (const preset of AUDIO_PHASER_FLANGER_PRESETS) {
      expect(Object.isFrozen(preset)).toBe(true);
      expect(Object.isFrozen(preset.config)).toBe(true);
      expect(getAudioPhaserFlangerPresetById(preset.id)).toBe(preset);
    }

    expect(getAudioPhaserFlangerPresetById('__proto__')).toBeNull();
    expect(getAudioPhaserFlangerPresetById('constructor')).toBeNull();
    expect(getAudioPhaserFlangerPresetById('toString')).toBeNull();
    expect(getAudioPhaserFlangerPresetById('non-existent-preset')).toBeNull();
  });

  it('validates all 4 modes via switch and clamps non-finite or out-of-range config values', () => {
    const modes: AudioPhaserFlangerMode[] = [
      'vintage-4stage-phaser',
      'jet-through-zero-flanger',
      'stereo-comb-resonator',
      'subtle-vocal-shimmer',
    ];
    for (const mode of modes) {
      expect(normalizeAudioPhaserFlangerMode(mode)).toBe(mode);
      expect(getAudioPhaserFlangerModeLabel(mode).length).toBeGreaterThan(4);
    }
    expect(normalizeAudioPhaserFlangerMode('invalid-mode')).toBe('vintage-4stage-phaser');

    const clamped = normalizeAudioPhaserFlangerConfig({
      enabled: true,
      mode: 'stereo-comb-resonator',
      rateHz: 999,
      depth: -50,
      feedback: -999,
      centerFreqHz: 50000,
      stages: 42,
      stereoPhaseDeg: 720,
      mix: 250,
    });
    expect(Object.isFrozen(clamped)).toBe(true);
    expect(clamped.rateHz).toBe(8.0);
    expect(clamped.depth).toBe(0);
    expect(clamped.feedback).toBe(-85);
    expect(clamped.centerFreqHz).toBe(4000);
    expect(clamped.stages).toBe(8);
    expect(clamped.stereoPhaseDeg).toBe(180);
    expect(clamped.mix).toBe(100);

    const nanFallback = normalizeAudioPhaserFlangerConfig({
      enabled: true,
      rateHz: Number.NaN,
      depth: Number.POSITIVE_INFINITY,
      feedback: Number.NEGATIVE_INFINITY,
      centerFreqHz: Number.NaN,
      stages: Number.NaN,
      stereoPhaseDeg: Number.NaN,
      mix: Number.NaN,
    });
    expect(nanFallback.rateHz).toBe(DEFAULT_AUDIO_PHASER_FLANGER_CONFIG.rateHz);
    expect(nanFallback.depth).toBe(DEFAULT_AUDIO_PHASER_FLANGER_CONFIG.depth);
    expect(nanFallback.feedback).toBe(DEFAULT_AUDIO_PHASER_FLANGER_CONFIG.feedback);
    expect(nanFallback.centerFreqHz).toBe(DEFAULT_AUDIO_PHASER_FLANGER_CONFIG.centerFreqHz);
    expect(nanFallback.stages).toBe(DEFAULT_AUDIO_PHASER_FLANGER_CONFIG.stages);
    expect(nanFallback.stereoPhaseDeg).toBe(DEFAULT_AUDIO_PHASER_FLANGER_CONFIG.stereoPhaseDeg);
    expect(nanFallback.mix).toBe(DEFAULT_AUDIO_PHASER_FLANGER_CONFIG.mix);
  });

  it('guarantees bit-identical non-mutating bypass when enabled === false or mix === 0', () => {
    const { left, right } = createStereoTone(48000, 0.1, 0.45);
    const origLeft = new Float32Array(left);
    const origRight = new Float32Array(right);

    const resDisabled = processAudioPhaserFlangerStereo(
      left,
      right,
      48000,
      createBypassAudioPhaserFlangerConfig(),
    );
    expect(resDisabled.bypassed).toBe(true);
    expect(resDisabled.left).not.toBe(left);
    expect(resDisabled.right).not.toBe(right);
    expect(Array.from(resDisabled.left)).toEqual(Array.from(origLeft));
    expect(Array.from(resDisabled.right)).toEqual(Array.from(origRight));
    expect(Array.from(left)).toEqual(Array.from(origLeft));
    expect(Array.from(right)).toEqual(Array.from(origRight));

    const resZeroMix = processAudioPhaserFlangerStereo(left, right, 48000, {
      enabled: true,
      mode: 'jet-through-zero-flanger',
      mix: 0,
    });
    expect(resZeroMix.bypassed).toBe(true);
    expect(Array.from(resZeroMix.left)).toEqual(Array.from(origLeft));
    expect(Array.from(resZeroMix.right)).toEqual(Array.from(origRight));
    expect(resZeroMix.telemetry.bypassed).toBe(true);
    expect(resZeroMix.telemetry.stereoWidthDelta).toBe(0);
    expect(resZeroMix.telemetry.stereoDecorrelationDelta).toBe(0);
  });

  it('processes all 4 modes cleanly, widens stereo image, sanitizes NaN/Infinity, and enforces <= 0.99 soft ceiling at ±85% feedback', () => {
    const clean = createStereoTone(48000, 0.25, 0.75);
    for (const preset of AUDIO_PHASER_FLANGER_PRESETS) {
      const extremeConfig = {
        ...preset.config,
        feedback: preset.config.feedback < 0 ? -85 : 85,
        mix: 80,
      };
      const result = processAudioPhaserFlangerStereo(clean.left, clean.right, 48000, extremeConfig);
      expect(result.bypassed).toBe(false);
      expect(result.left.length).toBe(clean.left.length);
      expect(result.right.length).toBe(clean.right.length);
      expect(result.telemetry.ceilingSafe).toBe(true);
      expect(result.telemetry.sweepMaxHz).toBeGreaterThanOrEqual(result.telemetry.sweepMinHz);
      expect(result.telemetry.stereoWidthDelta).toBeGreaterThan(0);

      let maxAbs = 0;
      for (let i = 0; i < result.left.length; i += 1) {
        expect(Number.isFinite(result.left[i])).toBe(true);
        expect(Number.isFinite(result.right[i])).toBe(true);
        maxAbs = Math.max(maxAbs, Math.abs(result.left[i]), Math.abs(result.right[i]));
      }
      expect(maxAbs).toBeLessThanOrEqual(0.99);
    }

    // Inject hazardous NaN/Infinity samples to prove strict Float32 safety and non-mutation
    const hazardous = createStereoTone(48000, 0.1, 0.9);
    hazardous.left[10] = Number.NaN;
    hazardous.right[10] = Number.POSITIVE_INFINITY;
    hazardous.left[11] = Number.NEGATIVE_INFINITY;
    const origLeft50 = hazardous.left[50];

    const safeResult = processAudioPhaserFlangerStereo(
      hazardous.left,
      hazardous.right,
      48000,
      AUDIO_PHASER_FLANGER_PRESETS[1].config,
    );
    expect(safeResult.telemetry.ceilingSafe).toBe(true);
    for (let i = 0; i < safeResult.left.length; i += 1) {
      expect(Number.isFinite(safeResult.left[i])).toBe(true);
      expect(Number.isFinite(safeResult.right[i])).toBe(true);
      expect(Math.abs(safeResult.left[i])).toBeLessThanOrEqual(0.99);
      expect(Math.abs(safeResult.right[i])).toBeLessThanOrEqual(0.99);
    }

    // Input buffers remain completely unmutated
    expect(Number.isNaN(hazardous.left[10])).toBe(true);
    expect(hazardous.left[50]).toBe(origLeft50);
  });

  it('produces deterministic telemetry, FFmpeg filtergraphs, and human-readable summaries', () => {
    const { left, right } = createStereoTone(48000, 0.15, 0.5);
    const phaserPreset = getAudioPhaserFlangerPresetById('classic-analog-phaser')!;
    const flangerPreset = getAudioPhaserFlangerPresetById('jet-sweep-flanger')!;
    const combPreset = getAudioPhaserFlangerPresetById('metallic-comb-synth')!;

    const tel1 = analyzeAudioPhaserFlangerTelemetry(left, right, 48000, phaserPreset.config);
    const tel2 = analyzeAudioPhaserFlangerTelemetry(left, right, 48000, phaserPreset.config);
    expect(Object.isFrozen(tel1)).toBe(true);
    expect(tel1).toEqual(tel2);
    expect(tel1.bypassed).toBe(false);
    expect(tel1.ceilingSafe).toBe(true);
    expect(tel1.modulationSummary).toContain('Vintage 4-Stage Phaser');
    expect(tel1.sweepMinHz).toBeGreaterThan(0);
    expect(tel1.sweepMaxHz).toBeGreaterThan(tel1.sweepMinHz);

    expect(buildAudioPhaserFlangerFiltergraph(DEFAULT_AUDIO_PHASER_FLANGER_CONFIG)).toBe('anull');
    expect(buildAudioPhaserFlangerFiltergraph(phaserPreset.config)).toContain('aphaser=');
    expect(buildAudioPhaserFlangerFiltergraph(phaserPreset.config)).toContain('alimiter=limit=0.99');
    expect(buildAudioPhaserFlangerFiltergraph(flangerPreset.config)).toContain('flanger=');
    expect(buildAudioPhaserFlangerFiltergraph(combPreset.config)).toContain('flanger=');

    expect(summarizeAudioPhaserFlangerConfig(DEFAULT_AUDIO_PHASER_FLANGER_CONFIG)).toBe(
      'Bypass (dry phaser/flanger)',
    );
    expect(summarizeAudioPhaserFlangerConfig(phaserPreset.config)).toContain(
      'Vintage 4-Stage Phaser · 0.65 Hz · Depth 68% · FB +45% · 950 Hz · Mix 50%',
    );
    expect(summarizeAudioPhaserFlangerConfig(flangerPreset.config)).toContain('FB -58%');
  });
});
