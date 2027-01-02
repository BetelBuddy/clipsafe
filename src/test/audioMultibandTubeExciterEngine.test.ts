/**
 * Pro-NLE Phase 103 — Pure Zero-Dependency Audio Multiband Stereo Exciter,
 * Tube Presence Harmonics & High-Frequency Air Sculptor Engine Tests.
 */
import { describe, expect, it } from 'vitest';
import {
  AUDIO_MULTIBAND_TUBE_EXCITER_MODES,
  AUDIO_MULTIBAND_TUBE_EXCITER_PRESET_MAP,
  AUDIO_MULTIBAND_TUBE_EXCITER_PRESETS,
  DEFAULT_AUDIO_MULTIBAND_TUBE_EXCITER_CONFIG,
  analyzeAudioMultibandTubeExciterTelemetry,
  buildAudioMultibandTubeExciterFiltergraph,
  createBypassAudioMultibandTubeExciterConfig,
  getAudioMultibandTubeExciterModeLabel,
  getAudioMultibandTubeExciterPresetById,
  processAudioMultibandTubeExciterStereo,
  sanitizeAudioMultibandTubeExciterConfig,
  sanitizeAudioMultibandTubeExciterMode,
  summarizeAudioMultibandTubeExciterConfig,
} from '@/lib/audioMultibandTubeExciterEngine';

function createToneStereo(
  length: number,
  sampleRate: number,
  leftHz: number,
  rightHz: number,
  amplitude = 0.35,
): { left: Float32Array; right: Float32Array } {
  const left = new Float32Array(length);
  const right = new Float32Array(length);
  for (let i = 0; i < length; i += 1) {
    const t = i / sampleRate;
    left[i] = amplitude * Math.sin(2 * Math.PI * leftHz * t);
    right[i] = amplitude * Math.sin(2 * Math.PI * rightHz * t);
  }
  return { left, right };
}

function createBroadbandStereo(length: number, sampleRate: number): {
  left: Float32Array;
  right: Float32Array;
} {
  const left = new Float32Array(length);
  const right = new Float32Array(length);
  for (let i = 0; i < length; i += 1) {
    const t = i / sampleRate;
    const low = 0.25 * Math.sin(2 * Math.PI * 180 * t);
    const mid = 0.2 * Math.sin(2 * Math.PI * 2400 * t);
    const highL = 0.14 * Math.sin(2 * Math.PI * 6200 * t);
    const highR = 0.14 * Math.sin(2 * Math.PI * 6200 * t + 0.45);
    const airL = 0.1 * Math.sin(2 * Math.PI * 12500 * t);
    const airR = 0.1 * Math.sin(2 * Math.PI * 12500 * t + 0.7);
    left[i] = low + mid + highL + airL;
    right[i] = low + mid + highR + airR;
  }
  return { left, right };
}

describe('Pro-NLE Phase 103 — Audio Multiband Stereo Exciter & Air Sculptor Engine', () => {
  it('deeply freezes constants, modes, and 4 studio presets with prototype-safe ReadonlyMap lookup', () => {
    expect(Object.isFrozen(AUDIO_MULTIBAND_TUBE_EXCITER_MODES)).toBe(true);
    expect(AUDIO_MULTIBAND_TUBE_EXCITER_MODES).toEqual([
      'triode-vocal-air',
      'tape-mid-presence',
      'master-sparkle-sheen',
      'warm-harmonic-glue',
    ]);
    expect(Object.isFrozen(DEFAULT_AUDIO_MULTIBAND_TUBE_EXCITER_CONFIG)).toBe(true);
    expect(Object.isFrozen(AUDIO_MULTIBAND_TUBE_EXCITER_PRESETS)).toBe(true);
    expect(AUDIO_MULTIBAND_TUBE_EXCITER_PRESETS).toHaveLength(4);
    expect(AUDIO_MULTIBAND_TUBE_EXCITER_PRESET_MAP.size).toBe(4);

    const expectedIds = [
      'broadcast-vocal-sheen',
      'warm-tube-master',
      'crispy-podcast-air',
      'analog-mid-presence',
    ];
    expect(AUDIO_MULTIBAND_TUBE_EXCITER_PRESETS.map((p) => p.id)).toEqual(expectedIds);

    for (const preset of AUDIO_MULTIBAND_TUBE_EXCITER_PRESETS) {
      expect(Object.isFrozen(preset)).toBe(true);
      expect(Object.isFrozen(preset.config)).toBe(true);
      expect(getAudioMultibandTubeExciterPresetById(preset.id)).toBe(preset);
    }

    // Prototype-safe lookup rejects prototype keys, unknown IDs, and non-strings
    expect(getAudioMultibandTubeExciterPresetById('__proto__')).toBeNull();
    expect(getAudioMultibandTubeExciterPresetById('constructor')).toBeNull();
    expect(getAudioMultibandTubeExciterPresetById('toString')).toBeNull();
    expect(getAudioMultibandTubeExciterPresetById('nonexistent-preset')).toBeNull();
    expect(getAudioMultibandTubeExciterPresetById(null)).toBeNull();
    expect(getAudioMultibandTubeExciterPresetById(42)).toBeNull();
  });

  it('sanitizes and clamps finite config values and switch-validates modes', () => {
    expect(sanitizeAudioMultibandTubeExciterMode('tape-mid-presence')).toBe('tape-mid-presence');
    expect(sanitizeAudioMultibandTubeExciterMode('__proto__')).toBe('triode-vocal-air');
    expect(sanitizeAudioMultibandTubeExciterMode(undefined)).toBe('triode-vocal-air');
    expect(getAudioMultibandTubeExciterModeLabel('master-sparkle-sheen')).toBe(
      'Master Sparkle Sheen',
    );

    const clamped = sanitizeAudioMultibandTubeExciterConfig({
      enabled: true,
      mode: 'invalid-mode' as unknown as 'triode-vocal-air',
      crossoverHz: 99999,
      evenHarmonics: -50,
      oddHarmonics: Number.NaN,
      airBoostDb: Number.POSITIVE_INFINITY,
      stereoSheen: 250,
      mix: -10,
    });
    expect(Object.isFrozen(clamped)).toBe(true);
    expect(clamped).toEqual({
      enabled: true,
      mode: 'triode-vocal-air',
      crossoverHz: 8000,
      evenHarmonics: 0,
      oddHarmonics: 30,
      airBoostDb: 3.5,
      stereoSheen: 100,
      mix: 0,
    });

    const lowClamped = sanitizeAudioMultibandTubeExciterConfig({
      enabled: true,
      crossoverHz: 100,
      airBoostDb: -4,
      mix: 150,
    });
    expect(lowClamped.crossoverHz).toBe(800);
    expect(lowClamped.airBoostDb).toBe(0);
    expect(lowClamped.mix).toBe(100);

    const bypass = createBypassAudioMultibandTubeExciterConfig();
    expect(bypass.enabled).toBe(false);
    expect(bypass.mix).toBe(0);
  });

  it('returns exact bit-identical non-mutating copies on bypass (disabled, mix=0, or empty buffers)', () => {
    const { left, right } = createBroadbandStereo(1024, 48000);
    const origL = new Float32Array(left);
    const origR = new Float32Array(right);

    const resDisabled = processAudioMultibandTubeExciterStereo(left, right, 48000, {
      enabled: false,
      mix: 80,
    });
    expect(resDisabled.bypassed).toBe(true);
    expect(resDisabled.left).not.toBe(left);
    expect(resDisabled.right).not.toBe(right);
    expect(Array.from(resDisabled.left)).toEqual(Array.from(origL));
    expect(Array.from(resDisabled.right)).toEqual(Array.from(origR));
    expect(Array.from(left)).toEqual(Array.from(origL));
    expect(Array.from(right)).toEqual(Array.from(origR));
    expect(resDisabled.telemetry.harmonicGainDb).toBe(0);
    expect(resDisabled.telemetry.airTiltDb).toBe(0);

    const resZeroMix = processAudioMultibandTubeExciterStereo(left, right, 48000, {
      enabled: true,
      mix: 0,
    });
    expect(resZeroMix.bypassed).toBe(true);
    expect(Array.from(resZeroMix.left)).toEqual(Array.from(origL));
    expect(Array.from(resZeroMix.right)).toEqual(Array.from(origR));

    const emptyRes = processAudioMultibandTubeExciterStereo(
      new Float32Array(0),
      new Float32Array(0),
      48000,
      { enabled: true, mix: 70 },
    );
    expect(emptyRes.bypassed).toBe(true);
    expect(emptyRes.left.length).toBe(0);
    expect(emptyRes.right.length).toBe(0);
  });

  it('excites upper harmonics, boosts >10 kHz air shelf, widens stereo sheen, and preserves determinism', () => {
    const { left, right } = createBroadbandStereo(4096, 48000);
    const origL = new Float32Array(left);
    const origR = new Float32Array(right);

    const preset = getAudioMultibandTubeExciterPresetById('crispy-podcast-air');
    expect(preset).not.toBeNull();

    const run1 = processAudioMultibandTubeExciterStereo(left, right, 48000, preset?.config);
    const run2 = processAudioMultibandTubeExciterStereo(left, right, 48000, preset?.config);

    // Input buffers untouched
    expect(Array.from(left)).toEqual(Array.from(origL));
    expect(Array.from(right)).toEqual(Array.from(origR));

    // Deterministic output
    expect(Array.from(run1.left)).toEqual(Array.from(run2.left));
    expect(Array.from(run1.right)).toEqual(Array.from(run2.right));
    expect(run1.telemetry).toEqual(run2.telemetry);

    // Positive air tilt and stereo spread
    expect(run1.bypassed).toBe(false);
    expect(run1.telemetry.airTiltDb).toBeGreaterThan(0.5);
    expect(run1.telemetry.stereoSpreadIndex).toBeGreaterThan(0);
    expect(run1.telemetry.peakCeilingLinear).toBeLessThanOrEqual(0.99);
    expect(run1.telemetry.activeMode).toBe('master-sparkle-sheen');
    expect(Object.isFrozen(run1.telemetry)).toBe(true);

    // Low-frequency fundamental below crossover remains nearly untouched
    const lowOnly = createToneStereo(2048, 48000, 120, 120, 0.3);
    const lowResult = processAudioMultibandTubeExciterStereo(
      lowOnly.left,
      lowOnly.right,
      48000,
      {
        enabled: true,
        mode: 'triode-vocal-air',
        crossoverHz: 4000,
        evenHarmonics: 80,
        oddHarmonics: 80,
        airBoostDb: 9,
        stereoSheen: 0,
        mix: 100,
      },
    );
    expect(Math.abs(lowResult.telemetry.harmonicGainDb)).toBeLessThan(0.5);

    // Increasing stereoSheen increases stereoSpreadIndex
    const narrow = analyzeAudioMultibandTubeExciterTelemetry(left, right, 48000, {
      enabled: true,
      mode: 'master-sparkle-sheen',
      crossoverHz: 2000,
      evenHarmonics: 50,
      oddHarmonics: 40,
      airBoostDb: 4,
      stereoSheen: 0,
      mix: 80,
    });
    const wide = analyzeAudioMultibandTubeExciterTelemetry(left, right, 48000, {
      enabled: true,
      mode: 'master-sparkle-sheen',
      crossoverHz: 2000,
      evenHarmonics: 50,
      oddHarmonics: 40,
      airBoostDb: 4,
      stereoSheen: 100,
      mix: 80,
    });
    expect(wide.stereoSpreadIndex).toBeGreaterThan(narrow.stereoSpreadIndex);
  });

  it('enforces strict Float32 soft-knee ceiling <= 0.99 and sanitizes NaN/Infinity input samples', () => {
    const hot = createBroadbandStereo(1024, 48000);
    for (let i = 0; i < hot.left.length; i += 1) {
      hot.left[i] *= 4.5;
      hot.right[i] *= 4.5;
    }
    hot.left[10] = Number.NaN;
    hot.right[11] = Number.POSITIVE_INFINITY;
    hot.left[12] = Number.NEGATIVE_INFINITY;

    const result = processAudioMultibandTubeExciterStereo(hot.left, hot.right, 48000, {
      enabled: true,
      mode: 'warm-harmonic-glue',
      crossoverHz: 1200,
      evenHarmonics: 100,
      oddHarmonics: 100,
      airBoostDb: 12,
      stereoSheen: 100,
      mix: 100,
    });

    for (let i = 0; i < result.left.length; i += 1) {
      expect(Number.isFinite(result.left[i])).toBe(true);
      expect(Number.isFinite(result.right[i])).toBe(true);
      expect(Math.abs(result.left[i])).toBeLessThanOrEqual(0.99);
      expect(Math.abs(result.right[i])).toBeLessThanOrEqual(0.99);
    }
    expect(result.telemetry.peakCeilingLinear).toBeLessThanOrEqual(0.99);
    expect(result.telemetry.ceilingSafe).toBe(true);
  });

  it('builds deterministic FFmpeg filtergraphs and human-readable summaries', () => {
    expect(buildAudioMultibandTubeExciterFiltergraph({ enabled: false, mix: 60 })).toBe('anull');
    expect(buildAudioMultibandTubeExciterFiltergraph({ enabled: true, mix: 0 })).toBe('anull');
    expect(summarizeAudioMultibandTubeExciterConfig({ enabled: false, mix: 60 })).toBe(
      'Bypass (flat response)',
    );
    expect(summarizeAudioMultibandTubeExciterConfig({ enabled: true, mix: 0 })).toBe(
      'Bypass (flat response)',
    );

    const vocalPreset = getAudioMultibandTubeExciterPresetById('broadcast-vocal-sheen');
    expect(vocalPreset).not.toBeNull();
    const filtergraph = buildAudioMultibandTubeExciterFiltergraph(vocalPreset?.config);
    expect(filtergraph).toContain('aexciter=');
    expect(filtergraph).toContain('freq=3400');
    expect(filtergraph).toContain('treble=');
    expect(filtergraph).toContain('stereotools=');
    expect(filtergraph).toContain('alimiter=limit=0.99:level=false');

    const summary = summarizeAudioMultibandTubeExciterConfig(vocalPreset?.config);
    expect(summary).toContain('Triode Vocal Air');
    expect(summary).toContain('Xover 3400 Hz');
    expect(summary).toContain('Even 64%');
    expect(summary).toContain('Odd 28%');
    expect(summary).toContain('Air +4.5 dB');
    expect(summary).toContain('Mix 58%');
  });
});
