/**
 * Pro-NLE Phase 109 — Pure Zero-Dependency Audio Vinyl/Tape Pitch Wow,
 * Flutter & Warm Lo-Fi Character Engine Unit Tests.
 */
import { describe, expect, it } from 'vitest';
import {
  AUDIO_TAPE_WOW_FLUTTER_MODES,
  AUDIO_TAPE_WOW_FLUTTER_PRESETS,
  AUDIO_TAPE_WOW_FLUTTER_PRESET_MAP,
  DEFAULT_AUDIO_TAPE_WOW_FLUTTER_CONFIG,
  analyzeAudioTapeWowFlutterTelemetry,
  buildAudioTapeWowFlutterFiltergraph,
  createBypassAudioTapeWowFlutterConfig,
  getAudioTapeWowFlutterModeLabel,
  getAudioTapeWowFlutterPresetById,
  processAudioTapeWowFlutterStereo,
  sanitizeAudioTapeWowFlutterConfig,
  sanitizeAudioTapeWowFlutterMode,
  summarizeAudioTapeWowFlutterConfig,
} from '@/lib/audioTapeWowFlutterEngine';

function createSineStereo(
  length: number,
  sampleRate: number,
  freqHz: number,
  amplitude = 0.5,
): { left: Float32Array; right: Float32Array } {
  const left = new Float32Array(length);
  const right = new Float32Array(length);
  const twoPi = 2 * Math.PI;
  for (let i = 0; i < length; i += 1) {
    const s = Math.sin((twoPi * freqHz * i) / sampleRate) * amplitude;
    left[i] = s;
    right[i] = s;
  }
  return { left, right };
}

describe('Pro-NLE Phase 109 — Audio Vinyl/Tape Pitch Wow, Flutter & Warm Lo-Fi Character Engine', () => {
  it('deeply freezes modes, defaults, and 4 studio presets with prototype-safe ReadonlyMap lookup', () => {
    expect(Object.isFrozen(AUDIO_TAPE_WOW_FLUTTER_MODES)).toBe(true);
    expect(AUDIO_TAPE_WOW_FLUTTER_MODES).toEqual([
      'cassette-wow-flutter',
      'reel-to-reel-15ips',
      'vinyl-warp-drift',
      'broken-tape-wobble',
    ]);
    expect(Object.isFrozen(DEFAULT_AUDIO_TAPE_WOW_FLUTTER_CONFIG)).toBe(true);
    expect(Object.isFrozen(AUDIO_TAPE_WOW_FLUTTER_PRESETS)).toBe(true);
    expect(AUDIO_TAPE_WOW_FLUTTER_PRESETS).toHaveLength(4);
    expect(AUDIO_TAPE_WOW_FLUTTER_PRESET_MAP.size).toBe(4);

    for (const preset of AUDIO_TAPE_WOW_FLUTTER_PRESETS) {
      expect(Object.isFrozen(preset)).toBe(true);
      expect(Object.isFrozen(preset.config)).toBe(true);
      expect(preset.description.length).toBeGreaterThan(25);
      expect(getAudioTapeWowFlutterPresetById(preset.id)).toBe(preset);
    }

    // Prototype-safe null returns
    expect(getAudioTapeWowFlutterPresetById('__proto__')).toBeNull();
    expect(getAudioTapeWowFlutterPresetById('constructor')).toBeNull();
    expect(getAudioTapeWowFlutterPresetById('toString')).toBeNull();
    expect(getAudioTapeWowFlutterPresetById('unknown-preset')).toBeNull();
    expect(getAudioTapeWowFlutterPresetById(null)).toBeNull();
    expect(getAudioTapeWowFlutterPresetById(123)).toBeNull();
  });

  it('sanitizes and clamps finite config values and validates modes via switch', () => {
    expect(sanitizeAudioTapeWowFlutterMode('vinyl-warp-drift')).toBe('vinyl-warp-drift');
    expect(sanitizeAudioTapeWowFlutterMode('__proto__')).toBe('cassette-wow-flutter');
    expect(sanitizeAudioTapeWowFlutterMode('invalid', 'reel-to-reel-15ips')).toBe(
      'reel-to-reel-15ips',
    );

    const sanitized = sanitizeAudioTapeWowFlutterConfig({
      enabled: true,
      mode: 'broken-tape-wobble',
      wowDepthPct: 999,
      wowRateHz: -5,
      flutterDepthPct: Number.NaN,
      flutterRateHz: 100,
      tapeWarmthPct: -20,
      hissLevelPct: Number.POSITIVE_INFINITY,
      mix: 150,
    });

    expect(Object.isFrozen(sanitized)).toBe(true);
    expect(sanitized.enabled).toBe(true);
    expect(sanitized.mode).toBe('broken-tape-wobble');
    expect(sanitized.wowDepthPct).toBe(100);
    expect(sanitized.wowRateHz).toBe(0.1);
    expect(sanitized.flutterDepthPct).toBe(DEFAULT_AUDIO_TAPE_WOW_FLUTTER_CONFIG.flutterDepthPct);
    expect(sanitized.flutterRateHz).toBe(15);
    expect(sanitized.tapeWarmthPct).toBe(0);
    expect(sanitized.hissLevelPct).toBe(DEFAULT_AUDIO_TAPE_WOW_FLUTTER_CONFIG.hissLevelPct);
    expect(sanitized.mix).toBe(100);

    for (const mode of AUDIO_TAPE_WOW_FLUTTER_MODES) {
      expect(getAudioTapeWowFlutterModeLabel(mode).length).toBeGreaterThan(5);
    }
  });

  it('returns exact bit-identical non-mutating copies on bypass (!enabled, mix === 0, or empty)', () => {
    const { left, right } = createSineStereo(1024, 48000, 440, 0.4);
    const origLeft = new Float32Array(left);
    const origRight = new Float32Array(right);

    const bypassResult = processAudioTapeWowFlutterStereo(
      left,
      right,
      48000,
      createBypassAudioTapeWowFlutterConfig(),
    );
    expect(bypassResult.bypassed).toBe(true);
    expect(bypassResult.telemetry.bypassed).toBe(true);
    expect(bypassResult.telemetry.maxPitchDeviationCents).toBe(0);
    expect(bypassResult.left).not.toBe(left);
    expect(bypassResult.right).not.toBe(right);
    expect(Array.from(bypassResult.left)).toEqual(Array.from(origLeft));
    expect(Array.from(bypassResult.right)).toEqual(Array.from(origRight));

    const zeroMixResult = processAudioTapeWowFlutterStereo(left, right, 48000, {
      enabled: true,
      mode: 'cassette-wow-flutter',
      wowDepthPct: 80,
      mix: 0,
    });
    expect(zeroMixResult.bypassed).toBe(true);
    expect(Array.from(zeroMixResult.left)).toEqual(Array.from(origLeft));
    expect(Array.from(zeroMixResult.right)).toEqual(Array.from(origRight));

    const emptyResult = processAudioTapeWowFlutterStereo(
      new Float32Array(0),
      new Float32Array(0),
      48000,
      { enabled: true, mix: 100 },
    );
    expect(emptyResult.bypassed).toBe(true);
    expect(emptyResult.left).toHaveLength(0);
    expect(emptyResult.right).toHaveLength(0);
  });

  it('applies wow/flutter pitch modulation with organic L/R stereo offset without mutating inputs', () => {
    const { left, right } = createSineStereo(4800, 48000, 440, 0.45);
    const snapshotL = new Float32Array(left);
    const snapshotR = new Float32Array(right);

    for (const preset of AUDIO_TAPE_WOW_FLUTTER_PRESETS) {
      const result = processAudioTapeWowFlutterStereo(left, right, 48000, preset.config);
      expect(result.bypassed).toBe(false);
      expect(result.telemetry.bypassed).toBe(false);
      expect(result.telemetry.activeMode).toBe(preset.config.mode);
      expect(result.telemetry.maxPitchDeviationCents).toBeGreaterThan(0);
      expect(result.telemetry.ceilingSafe).toBe(true);
      expect(result.telemetry.peakCeilingLinear).toBeLessThanOrEqual(0.99);

      // Subtle stereo L/R phase offset creates non-zero stereo difference on mono source
      let stereoDiffSum = 0;
      for (let i = 512; i < result.left.length; i += 1) {
        stereoDiffSum += Math.abs(result.left[i] - result.right[i]);
      }
      expect(stereoDiffSum).toBeGreaterThan(0.01);
    }

    // Inputs never mutated
    expect(Array.from(left)).toEqual(Array.from(snapshotL));
    expect(Array.from(right)).toEqual(Array.from(snapshotR));
  });

  it('generates deterministic Mulberry32 tape hiss (zero Math.random) and enforces soft ceiling <= 0.99', () => {
    const silenceL = new Float32Array(2048);
    const silenceR = new Float32Array(2048);

    const hissConfig = {
      enabled: true,
      mode: 'cassette-wow-flutter' as const,
      wowDepthPct: 0,
      flutterDepthPct: 0,
      tapeWarmthPct: 50,
      hissLevelPct: 60,
      mix: 100,
    };

    const run1 = processAudioTapeWowFlutterStereo(silenceL, silenceR, 48000, hissConfig);
    const run2 = processAudioTapeWowFlutterStereo(silenceL, silenceR, 48000, hissConfig);
    expect(Array.from(run1.left)).toEqual(Array.from(run2.left));
    expect(Array.from(run1.right)).toEqual(Array.from(run2.right));
    expect(run1.telemetry.hissFloorDb).toBeGreaterThan(-96);
    expect(Array.from(run1.left)).not.toEqual(Array.from(run1.right));

    const noHiss = processAudioTapeWowFlutterStereo(silenceL, silenceR, 48000, {
      ...hissConfig,
      hissLevelPct: 0,
    });
    expect(noHiss.telemetry.hissFloorDb).toBe(-96);

    // Hot +8 dB input clamped strictly <= 0.99
    const hot = createSineStereo(2048, 48000, 330, 2.5);
    const limited = processAudioTapeWowFlutterStereo(hot.left, hot.right, 48000, {
      enabled: true,
      mode: 'broken-tape-wobble',
      wowDepthPct: 80,
      flutterDepthPct: 60,
      tapeWarmthPct: 85,
      hissLevelPct: 50,
      mix: 100,
    });
    expect(limited.telemetry.ceilingSafe).toBe(true);
    expect(limited.telemetry.peakCeilingLinear).toBeLessThanOrEqual(0.99);
    for (let i = 0; i < limited.left.length; i += 1) {
      expect(Math.abs(limited.left[i])).toBeLessThanOrEqual(0.99);
      expect(Math.abs(limited.right[i])).toBeLessThanOrEqual(0.99);
    }
  });

  it('produces deterministic telemetry, valid FFmpeg filtergraph, and concise summary', () => {
    const { left, right } = createSineStereo(2400, 48000, 520, 0.5);
    const preset = getAudioTapeWowFlutterPresetById('lo-fi-cassette-deck');
    expect(preset).not.toBeNull();

    const tel = analyzeAudioTapeWowFlutterTelemetry(left, right, 48000, preset?.config);
    expect(Object.isFrozen(tel)).toBe(true);
    expect(tel.activeMode).toBe('cassette-wow-flutter');
    expect(tel.effectiveLpfCutoffHz).toBeLessThan(18500);
    expect(tel.ceilingSafe).toBe(true);

    expect(buildAudioTapeWowFlutterFiltergraph(createBypassAudioTapeWowFlutterConfig())).toBe(
      'anull',
    );
    const fg = buildAudioTapeWowFlutterFiltergraph(preset?.config);
    expect(fg).toContain('vibrato=f=');
    expect(fg).toContain('lowpass=f=');
    expect(fg).toContain('alimiter=limit=0.99:level=false');

    expect(summarizeAudioTapeWowFlutterConfig(createBypassAudioTapeWowFlutterConfig())).toBe(
      'Bypass (crystal-locked digital)',
    );
    const summary = summarizeAudioTapeWowFlutterConfig(preset?.config);
    expect(summary).toContain('Cassette Wow & Flutter');
    expect(summary).toContain('Wow 42% @ 0.65 Hz');
    expect(summary).toContain('Flutter 32% @ 7.2 Hz');
    expect(summary).toContain('Warmth 58%');
    expect(summary).toContain('Hiss 26%');
    expect(summary).toContain('Mix 88%');
  });
});
