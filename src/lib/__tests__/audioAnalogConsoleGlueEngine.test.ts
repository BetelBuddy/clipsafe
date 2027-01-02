/**
 * Combined Wave 203 — Pro-NLE Phase 121 Audio Stereo Harmonic Exciter,
 * Analog Console Transformer & Bus Tape Glue Engine Unit Tests
 */
import { describe, expect, it } from 'vitest';
import {
  AUDIO_ANALOG_CONSOLE_GLUE_MODES,
  AUDIO_ANALOG_CONSOLE_GLUE_PRESETS,
  AUDIO_ANALOG_CONSOLE_GLUE_PRESET_MAP,
  analyzeAudioAnalogConsoleGlueTelemetry,
  buildAudioAnalogConsoleGlueFiltergraph,
  createBypassAudioAnalogConsoleGlueConfig,
  getAudioAnalogConsoleGlueModeLabel,
  getAudioAnalogConsoleGluePresetById,
  processAudioAnalogConsoleGlueStereo,
  sanitizeAudioAnalogConsoleGlueConfig,
  summarizeAudioAnalogConsoleGlueConfig,
  validateAudioAnalogConsoleGlueMode,
} from '@/lib/audioAnalogConsoleGlueEngine';

function createStereoTone(
  freqHz: number,
  sampleRate: number,
  length: number,
  ampL = 0.5,
  ampR = 0.5,
): { left: Float32Array; right: Float32Array } {
  const left = new Float32Array(length);
  const right = new Float32Array(length);
  for (let i = 0; i < length; i += 1) {
    const phase = (2 * Math.PI * freqHz * i) / sampleRate;
    left[i] = ampL * Math.sin(phase);
    right[i] = ampR * Math.sin(phase);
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

describe('Pro-NLE Phase 121 — Audio Stereo Harmonic Exciter, Analog Console Transformer & Bus Tape Glue Engine', () => {
  it('exposes 4 deeply frozen studio presets, 4 modes, and prototype-safe preset lookup', () => {
    expect(AUDIO_ANALOG_CONSOLE_GLUE_MODES).toHaveLength(4);
    expect(Object.isFrozen(AUDIO_ANALOG_CONSOLE_GLUE_MODES)).toBe(true);
    expect(AUDIO_ANALOG_CONSOLE_GLUE_PRESETS).toHaveLength(4);
    expect(Object.isFrozen(AUDIO_ANALOG_CONSOLE_GLUE_PRESETS)).toBe(true);
    expect(AUDIO_ANALOG_CONSOLE_GLUE_PRESET_MAP.size).toBe(4);

    for (const preset of AUDIO_ANALOG_CONSOLE_GLUE_PRESETS) {
      expect(Object.isFrozen(preset)).toBe(true);
      expect(Object.isFrozen(preset.config)).toBe(true);
      expect(preset.description.length).toBeGreaterThan(30);
      expect(getAudioAnalogConsoleGluePresetById(preset.id)).toBe(preset);
    }

    // Prototype pollution / unknown key safety
    expect(getAudioAnalogConsoleGluePresetById('__proto__')).toBeNull();
    expect(getAudioAnalogConsoleGluePresetById('constructor')).toBeNull();
    expect(getAudioAnalogConsoleGluePresetById('toString')).toBeNull();
    expect(getAudioAnalogConsoleGluePresetById('unknown-preset')).toBeNull();
    expect(getAudioAnalogConsoleGluePresetById(null)).toBeNull();

    // Switch-validated modes & labels
    expect(validateAudioAnalogConsoleGlueMode('british-console-bus')).toBe('british-console-bus');
    expect(validateAudioAnalogConsoleGlueMode('american-transformer')).toBe('american-transformer');
    expect(validateAudioAnalogConsoleGlueMode('master-tape-glue')).toBe('master-tape-glue');
    expect(validateAudioAnalogConsoleGlueMode('harmonic-air-exciter')).toBe('harmonic-air-exciter');
    expect(validateAudioAnalogConsoleGlueMode('__proto__')).toBe('british-console-bus');

    expect(getAudioAnalogConsoleGlueModeLabel('british-console-bus')).toBe('British Console Bus');
    expect(getAudioAnalogConsoleGlueModeLabel('american-transformer')).toBe('American Transformer');
    expect(getAudioAnalogConsoleGlueModeLabel('master-tape-glue')).toBe('Master Tape Glue');
    expect(getAudioAnalogConsoleGlueModeLabel('harmonic-air-exciter')).toBe('Harmonic Air Exciter');
  });

  it('strictly clamps finite bounds and rejects invalid enums in sanitizeAudioAnalogConsoleGlueConfig', () => {
    const sanitized = sanitizeAudioAnalogConsoleGlueConfig({
      enabled: true,
      mode: 'constructor' as unknown as 'british-console-bus',
      transformerDriveDb: 99,
      evenHarmonicsPct: -50,
      oddHarmonicsPct: 250,
      tapeGlueCompPct: Number.NaN,
      highAirSheenDb: 42,
      stereoCrosstalkPct: 80,
      outputTrimDb: -99,
      mixPct: Number.POSITIVE_INFINITY,
    });

    expect(Object.isFrozen(sanitized)).toBe(true);
    expect(sanitized.mode).toBe('british-console-bus');
    expect(sanitized.transformerDriveDb).toBe(18);
    expect(sanitized.evenHarmonicsPct).toBe(0);
    expect(sanitized.oddHarmonicsPct).toBe(100);
    expect(sanitized.tapeGlueCompPct).toBe(0);
    expect(sanitized.highAirSheenDb).toBe(9);
    expect(sanitized.stereoCrosstalkPct).toBe(30);
    expect(sanitized.outputTrimDb).toBe(-12);
    expect(sanitized.mixPct).toBe(0);
  });

  it('performs exact bit-identical non-mutating bypass when disabled, mix is 0, or buffers are empty', () => {
    const { left, right } = createStereoTone(440, 48000, 1024, 0.45, 0.35);
    const leftCopy = new Float32Array(left);
    const rightCopy = new Float32Array(right);

    const bypassRes = processAudioAnalogConsoleGlueStereo(
      left,
      right,
      48000,
      createBypassAudioAnalogConsoleGlueConfig(),
    );
    expect(bypassRes.bypassed).toBe(true);
    expect(bypassRes.left).toEqual(leftCopy);
    expect(bypassRes.right).toEqual(rightCopy);
    expect(left).toEqual(leftCopy);
    expect(right).toEqual(rightCopy);
    expect(bypassRes.telemetry.bypassed).toBe(true);
    expect(bypassRes.telemetry.averageGlueGainReductionDb).toBe(0);
    expect(Object.isFrozen(bypassRes)).toBe(true);
    expect(Object.isFrozen(bypassRes.telemetry)).toBe(true);

    const mixZeroRes = processAudioAnalogConsoleGlueStereo(left, right, 48000, {
      ...AUDIO_ANALOG_CONSOLE_GLUE_PRESETS[0].config,
      mixPct: 0,
    });
    expect(mixZeroRes.bypassed).toBe(true);
    expect(mixZeroRes.left).toEqual(leftCopy);

    const emptyRes = processAudioAnalogConsoleGlueStereo(
      new Float32Array(0),
      new Float32Array(0),
      48000,
      AUDIO_ANALOG_CONSOLE_GLUE_PRESETS[0].config,
    );
    expect(emptyRes.bypassed).toBe(true);
    expect(emptyRes.left.length).toBe(0);
  });

  it('deterministically applies transformer harmonics with DC blocking, bus glue compression, crosstalk, and ceiling <= 0.99', () => {
    const sr = 48000;
    const len = 4096;
    // Left-only signal to verify stereo analog crosstalk bleed into Right channel
    const stereo = createStereoTone(1000, sr, len, 0.72, 0.0);
    const leftOrig = new Float32Array(stereo.left);
    const rightOrig = new Float32Array(stereo.right);

    const nevePreset = getAudioAnalogConsoleGluePresetById('neve-transformer-warmth')!;
    const run1 = processAudioAnalogConsoleGlueStereo(stereo.left, stereo.right, sr, nevePreset.config);
    const run2 = processAudioAnalogConsoleGlueStereo(stereo.left, stereo.right, sr, nevePreset.config);

    // Non-mutating & bit-deterministic
    expect(stereo.left).toEqual(leftOrig);
    expect(stereo.right).toEqual(rightOrig);
    expect(run1.left).toEqual(run2.left);
    expect(run1.right).toEqual(run2.right);
    expect(run1.telemetry).toEqual(run2.telemetry);

    // Measurable harmonic density, bus glue compression, and L->R crosstalk
    expect(run1.bypassed).toBe(false);
    expect(run1.telemetry.harmonicDensityIndex).toBeGreaterThan(2);
    expect(run1.telemetry.maxGlueGainReductionDb).toBeGreaterThan(0.5);
    expect(run1.telemetry.stereoCrosstalkRatio).toBeGreaterThan(0);

    // Right channel receives subtle deterministic crosstalk from Left
    let rightEnergy = 0;
    for (let i = 0; i < len; i += 1) {
      rightEnergy += Math.abs(run1.right[i]);
    }
    expect(rightEnergy).toBeGreaterThan(1.0);

    // DC blocker prevents significant DC offset even under high asymmetric even harmonics
    expect(Math.abs(computeMean(run1.left))).toBeLessThan(0.02);

    // Soft-knee ceiling strictly <= 0.99 even under hot input + +6 dB output trim
    const hot = createStereoTone(800, sr, 2048, 0.98, 0.98);
    const hotRes = processAudioAnalogConsoleGlueStereo(hot.left, hot.right, sr, {
      ...nevePreset.config,
      transformerDriveDb: 18,
      highAirSheenDb: 9,
      outputTrimDb: 6,
      mixPct: 100,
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
    const { left, right } = createStereoTone(2500, sr, 2048, 0.55, 0.4);
    const outputs = AUDIO_ANALOG_CONSOLE_GLUE_MODES.map((mode) =>
      analyzeAudioAnalogConsoleGlueTelemetry(left, right, sr, {
        enabled: true,
        mode,
        transformerDriveDb: 7,
        evenHarmonicsPct: 45,
        oddHarmonicsPct: 45,
        tapeGlueCompPct: 55,
        highAirSheenDb: 3,
        stereoCrosstalkPct: 12,
        outputTrimDb: 0,
        mixPct: 100,
      }),
    );

    const uniqueGlueGr = new Set(outputs.map((t) => t.averageGlueGainReductionDb));
    expect(uniqueGlueGr.size).toBeGreaterThanOrEqual(3);
    for (const t of outputs) {
      expect(Object.isFrozen(t)).toBe(true);
      expect(t.peakCeilingSafe).toBe(true);
    }
  });

  it('builds injection-safe FFmpeg filtergraphs and concise summaries', () => {
    const bypassCfg = createBypassAudioAnalogConsoleGlueConfig();
    expect(buildAudioAnalogConsoleGlueFiltergraph(bypassCfg)).toBe('anull');
    expect(summarizeAudioAnalogConsoleGlueConfig(bypassCfg)).toBe('Bypass (dry stereo)');

    const tapePreset = getAudioAnalogConsoleGluePresetById('master-15ips-tape-glue')!;
    const fg = buildAudioAnalogConsoleGlueFiltergraph(tapePreset.config);
    expect(fg).toContain('aexciter=');
    expect(fg).toContain('acompressor=');
    expect(fg).toContain('treble=');
    expect(fg).toContain('volume=-0.80dB');
    expect(fg).toContain('alimiter=limit=0.99');
    expect(fg).not.toMatch(/[;`$|\n]/);

    const summary = summarizeAudioAnalogConsoleGlueConfig(tapePreset.config);
    expect(summary).toContain('Master Tape Glue');
    expect(summary).toContain('Drive 6.5dB');
    expect(summary).toContain('Even 34% / Odd 58%');
    expect(summary).toContain('Glue 64%');
    expect(summary).toContain('Air +1.2dB');
    expect(summary).toContain('Xtalk 8%');
    expect(summary).toContain('Trim -0.8dB');
    expect(summary).toContain('Mix 100%');
  });
});
