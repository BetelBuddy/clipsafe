import { describe, expect, it } from 'vitest';
import {
  AUDIO_MASTERING_SOFT_CLIPPER_LIMITS,
  AUDIO_MASTERING_SOFT_CLIPPER_MAX_SAMPLE_PEAK,
  AUDIO_MASTERING_SOFT_CLIPPER_MODES,
  AUDIO_MASTERING_SOFT_CLIPPER_OVERSAMPLE_FACTORS,
  AUDIO_MASTERING_SOFT_CLIPPER_PRESETS,
  AUDIO_MASTERING_SOFT_CLIPPER_PRESET_MAP,
  analyzeAudioMasteringSoftClipperTelemetry,
  buildAudioMasteringSoftClipperFiltergraph,
  createBypassAudioMasteringSoftClipperConfig,
  getAudioMasteringSoftClipperModeLabel,
  getAudioMasteringSoftClipperPresetById,
  isAudioMasteringSoftClipperBypassed,
  processAudioMasteringSoftClipperStereo,
  sanitizeAudioMasteringSoftClipperConfig,
  sanitizeAudioMasteringSoftClipperMode,
  sanitizeAudioMasteringSoftClipperOversampleFactor,
  summarizeAudioMasteringSoftClipperConfig,
} from '@/lib/audioMasteringSoftClipperEngine';

function createDynamicTransientStereo(length: number, sampleRate: number) {
  const left = new Float32Array(length);
  const right = new Float32Array(length);
  for (let i = 0; i < length; i++) {
    const t = i / sampleRate;
    const base = 0.35 * Math.sin(2 * Math.PI * 220 * t) + 0.18 * Math.sin(2 * Math.PI * 660 * t);
    // Inject periodic sharp drum-like transient peaks
    const transient = i % 240 < 12 ? 0.6 * Math.exp(-(i % 240) * 0.25) : 0;
    left[i] = base + transient;
    right[i] = base * 0.9 + transient * 0.72;
  }
  return { left, right };
}

describe('Pro-NLE Phase 139 — Audio Broadcast Stereo Mastering Soft-Clipper, Oversampled Crest-Factor Sculptor & Harmonic Ceiling Engine', () => {
  it('freezes all constants, modes, oversample factors, presets, and enforces prototype-safe ReadonlyMap lookup', () => {
    expect(AUDIO_MASTERING_SOFT_CLIPPER_MAX_SAMPLE_PEAK).toBe(0.99);
    expect(Object.isFrozen(AUDIO_MASTERING_SOFT_CLIPPER_MODES)).toBe(true);
    expect(Object.isFrozen(AUDIO_MASTERING_SOFT_CLIPPER_OVERSAMPLE_FACTORS)).toBe(true);
    expect(Object.isFrozen(AUDIO_MASTERING_SOFT_CLIPPER_LIMITS)).toBe(true);
    expect(Object.isFrozen(AUDIO_MASTERING_SOFT_CLIPPER_PRESETS)).toBe(true);

    expect(AUDIO_MASTERING_SOFT_CLIPPER_MODES).toEqual([
      'hard-brickwall',
      'cubic-soft-knee',
      'tape-tanh-saturation',
      'tube-asymmetric-clip',
    ]);
    expect(AUDIO_MASTERING_SOFT_CLIPPER_OVERSAMPLE_FACTORS).toEqual([1, 2, 4]);
    expect(AUDIO_MASTERING_SOFT_CLIPPER_PRESETS).toHaveLength(4);
    expect(AUDIO_MASTERING_SOFT_CLIPPER_PRESET_MAP.size).toBe(4);

    for (const preset of AUDIO_MASTERING_SOFT_CLIPPER_PRESETS) {
      expect(Object.isFrozen(preset)).toBe(true);
      expect(Object.isFrozen(preset.config)).toBe(true);
      expect(getAudioMasteringSoftClipperPresetById(preset.id)).toBe(preset);
    }

    // Prototype-pollution & unknown key guards
    expect(getAudioMasteringSoftClipperPresetById('__proto__')).toBeNull();
    expect(getAudioMasteringSoftClipperPresetById('constructor')).toBeNull();
    expect(getAudioMasteringSoftClipperPresetById('toString')).toBeNull();
    expect(getAudioMasteringSoftClipperPresetById('prototype')).toBeNull();
    expect(getAudioMasteringSoftClipperPresetById('unknown-preset')).toBeNull();
    expect(getAudioMasteringSoftClipperPresetById(null)).toBeNull();

    // Switch-validated mode & oversample sanitization + labels
    expect(sanitizeAudioMasteringSoftClipperMode('tube-asymmetric-clip')).toBe(
      'tube-asymmetric-clip',
    );
    expect(sanitizeAudioMasteringSoftClipperMode('__proto__')).toBe('cubic-soft-knee');
    expect(sanitizeAudioMasteringSoftClipperOversampleFactor(4)).toBe(4);
    expect(sanitizeAudioMasteringSoftClipperOversampleFactor(8)).toBe(2);

    expect(getAudioMasteringSoftClipperModeLabel('hard-brickwall')).toBe('Hard Brickwall');
    expect(getAudioMasteringSoftClipperModeLabel('cubic-soft-knee')).toBe('Cubic Soft-Knee');
    expect(getAudioMasteringSoftClipperModeLabel('tape-tanh-saturation')).toBe('Tape Tanh');
    expect(getAudioMasteringSoftClipperModeLabel('tube-asymmetric-clip')).toBe('Tube Asymmetric');
  });

  it('sanitizes out-of-range/NaN/Infinity inputs and preserves exact bit-identical non-mutating bypass', () => {
    const sanitized = sanitizeAudioMasteringSoftClipperConfig({
      enabled: true,
      mode: 'invalid' as never,
      inputDriveDb: Number.POSITIVE_INFINITY,
      ceilingDb: 12,
      kneeSoftness: -25,
      asymmetryBias: 250,
      stereoLink: Number.NaN,
      oversampleFactor: 16 as never,
      outputTrimDb: -48,
      dryWetMix: 180,
    });

    expect(Object.isFrozen(sanitized)).toBe(true);
    expect(sanitized.mode).toBe('cubic-soft-knee');
    expect(sanitized.inputDriveDb).toBe(0);
    expect(sanitized.ceilingDb).toBe(0);
    expect(sanitized.kneeSoftness).toBe(0);
    expect(sanitized.asymmetryBias).toBe(100);
    expect(sanitized.stereoLink).toBe(75);
    expect(sanitized.oversampleFactor).toBe(2);
    expect(sanitized.outputTrimDb).toBe(-12);
    expect(sanitized.dryWetMix).toBe(100);

    const bypass = createBypassAudioMasteringSoftClipperConfig();
    expect(isAudioMasteringSoftClipperBypassed(bypass)).toBe(true);
    expect(buildAudioMasteringSoftClipperFiltergraph(bypass)).toBe('anull');
    expect(summarizeAudioMasteringSoftClipperConfig(bypass)).toBe(
      'Bypass (mastering soft-clipper off)',
    );

    const { left, right } = createDynamicTransientStereo(256, 48000);
    const origL = Float32Array.from(left);
    const origR = Float32Array.from(right);

    const res = processAudioMasteringSoftClipperStereo(left, right, bypass, 48000);
    expect(Object.isFrozen(res)).toBe(true);
    expect(res.bypassed).toBe(true);
    expect(res.clippedSamples).toBe(0);
    expect(res.left).not.toBe(left);
    expect(res.right).not.toBe(right);
    expect(res.left).toEqual(origL);
    expect(res.right).toEqual(origR);
    expect(left).toEqual(origL);
    expect(right).toEqual(origR);

    // Empty buffer bypass
    const emptyRes = processAudioMasteringSoftClipperStereo(
      new Float32Array(0),
      new Float32Array(0),
      AUDIO_MASTERING_SOFT_CLIPPER_PRESETS[0].config,
      48000,
    );
    expect(emptyRes.bypassed).toBe(true);
    expect(emptyRes.left.length).toBe(0);
  });

  it('processes all 4 studio presets deterministically with strict <= 0.99 ceiling, DC blocking on tube mode, and distinct harmonic transfer curves', () => {
    const sampleRate = 48000;
    const { left, right } = createDynamicTransientStereo(2048, sampleRate);
    const origL = Float32Array.from(left);
    const origR = Float32Array.from(right);

    const modeOutputs = new Map<string, Float32Array>();

    for (const preset of AUDIO_MASTERING_SOFT_CLIPPER_PRESETS) {
      const outA = processAudioMasteringSoftClipperStereo(left, right, preset.config, sampleRate);
      const outB = processAudioMasteringSoftClipperStereo(left, right, preset.config, sampleRate);

      expect(outA.bypassed).toBe(false);
      expect(outA.peakAbs).toBeLessThanOrEqual(AUDIO_MASTERING_SOFT_CLIPPER_MAX_SAMPLE_PEAK);
      expect(outA.clippedSamples).toBeGreaterThan(0);

      // Strict determinism
      expect(outA.left).toEqual(outB.left);
      expect(outA.right).toEqual(outB.right);

      // Input buffers untouched
      expect(left).toEqual(origL);
      expect(right).toEqual(origR);

      for (let i = 0; i < outA.left.length; i++) {
        expect(Number.isFinite(outA.left[i])).toBe(true);
        expect(Number.isFinite(outA.right[i])).toBe(true);
        expect(Math.abs(outA.left[i])).toBeLessThanOrEqual(
          AUDIO_MASTERING_SOFT_CLIPPER_MAX_SAMPLE_PEAK,
        );
        expect(Math.abs(outA.right[i])).toBeLessThanOrEqual(
          AUDIO_MASTERING_SOFT_CLIPPER_MAX_SAMPLE_PEAK,
        );
      }

      modeOutputs.set(preset.config.mode, outA.left);

      // Verify measured telemetry is deeply frozen and finite
      const measuredTelemetry = analyzeAudioMasteringSoftClipperTelemetry(
        preset.config,
        { left, right },
        { left: outA.left, right: outA.right },
      );
      expect(Object.isFrozen(measuredTelemetry)).toBe(true);
      expect(measuredTelemetry.crestReductionDb).toBeGreaterThan(0);
      expect(measuredTelemetry.clippedSamplePercent).toBeGreaterThan(0);
      expect(measuredTelemetry.harmonicWarmthIndex).toBeGreaterThan(0);
    }

    // Verify DC-blocker keeps tube-asymmetric-clip mean near 0
    const tubeOut = modeOutputs.get('tube-asymmetric-clip')!;
    let sum = 0;
    for (let i = 512; i < tubeOut.length; i++) {
      sum += tubeOut[i];
    }
    const dcMean = Math.abs(sum / (tubeOut.length - 512));
    expect(dcMean).toBeLessThan(0.02);

    // Verify different presets produce distinct waveforms
    const cubicOut = modeOutputs.get('cubic-soft-knee')!;
    const tapeOut = modeOutputs.get('tape-tanh-saturation')!;
    let diffEnergy = 0;
    for (let i = 0; i < cubicOut.length; i++) {
      diffEnergy += Math.abs(cubicOut[i] - tapeOut[i]);
    }
    expect(diffEnergy).toBeGreaterThan(1.0);
  });

  it('builds safe bounded numeric FFmpeg filtergraphs and concise summaries for all modes', () => {
    for (const preset of AUDIO_MASTERING_SOFT_CLIPPER_PRESETS) {
      const fg = buildAudioMasteringSoftClipperFiltergraph(preset.config);
      expect(fg).toContain('asoftclip=type=');
      expect(fg).toContain('alimiter=limit=0.99:level=false');
      expect(fg).not.toMatch(/[;`$()[\]{}\\]/);

      const summary = summarizeAudioMasteringSoftClipperConfig(preset.config);
      expect(summary).toContain(getAudioMasteringSoftClipperModeLabel(preset.config.mode));
      expect(summary).toContain('dBTP');
      expect(summary).toContain(`${preset.config.oversampleFactor}× OS`);

      const uiTelemetry = analyzeAudioMasteringSoftClipperTelemetry(preset.config);
      expect(Object.isFrozen(uiTelemetry)).toBe(true);
      expect(Number.isFinite(uiTelemetry.outputPeakDb)).toBe(true);
      expect(uiTelemetry.crestReductionDb).toBeGreaterThan(0);
    }
  });
});
