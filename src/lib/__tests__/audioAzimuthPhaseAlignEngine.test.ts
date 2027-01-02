/**
 * Pro-NLE Phase 145 — Pure Zero-Dep Audio Broadcast Stereo Spectral Phase Linearizer,
 * Azimuth Alignment & Tape Head Skew Corrector Engine Tests.
 */
import { describe, expect, it } from 'vitest';
import {
  AUDIO_AZIMUTH_PHASE_ALIGN_LIMITS,
  AUDIO_AZIMUTH_PHASE_ALIGN_MAX_SAMPLE_PEAK,
  AUDIO_AZIMUTH_PHASE_ALIGN_MODES,
  AUDIO_AZIMUTH_PHASE_ALIGN_PRESETS,
  AUDIO_AZIMUTH_PHASE_ALIGN_PRESET_MAP,
  analyzeAudioAzimuthPhaseAlignTelemetry,
  buildAudioAzimuthPhaseAlignFiltergraph,
  buildAudioAzimuthPhaseAlignWebAudioGraph,
  createBypassAudioAzimuthPhaseAlignConfig,
  getAudioAzimuthPhaseAlignModeLabel,
  getAudioAzimuthPhaseAlignPresetById,
  isAudioAzimuthPhaseAlignBypassed,
  processAudioAzimuthPhaseAlignStereo,
  sanitizeAudioAzimuthPhaseAlignConfig,
  sanitizeAudioAzimuthPhaseAlignMode,
  summarizeAudioAzimuthPhaseAlignConfig,
} from '@/lib/audioAzimuthPhaseAlignEngine';

function makeSkewedStereoTapeBuffers(length = 512): {
  left: Float32Array;
  right: Float32Array;
} {
  const left = new Float32Array(length);
  const right = new Float32Array(length);
  // 2.2-sample azimuth lag on right channel
  for (let i = 0; i < length; i++) {
    const tL = i;
    const tR = i - 2.2;
    left[i] =
      0.4 * Math.sin((2 * Math.PI * tL * 5) / length) +
      0.22 * Math.sin((2 * Math.PI * tL * 27) / length);
    right[i] =
      0.39 * Math.sin((2 * Math.PI * tR * 5) / length) +
      0.21 * Math.sin((2 * Math.PI * tR * 27) / length);
  }
  return { left, right };
}

describe('audioAzimuthPhaseAlignEngine (Pro-NLE Phase 145)', () => {
  it('freezes constants, modes, and 4 studio presets with prototype-safe ReadonlyMap lookup', () => {
    expect(Object.isFrozen(AUDIO_AZIMUTH_PHASE_ALIGN_MODES)).toBe(true);
    expect(Object.isFrozen(AUDIO_AZIMUTH_PHASE_ALIGN_LIMITS)).toBe(true);
    expect(Object.isFrozen(AUDIO_AZIMUTH_PHASE_ALIGN_PRESETS)).toBe(true);
    expect(AUDIO_AZIMUTH_PHASE_ALIGN_MODES).toHaveLength(4);
    expect(AUDIO_AZIMUTH_PHASE_ALIGN_PRESETS).toHaveLength(4);
    expect(AUDIO_AZIMUTH_PHASE_ALIGN_PRESET_MAP.size).toBe(4);

    for (const mode of AUDIO_AZIMUTH_PHASE_ALIGN_MODES) {
      expect(sanitizeAudioAzimuthPhaseAlignMode(mode)).toBe(mode);
      expect(getAudioAzimuthPhaseAlignModeLabel(mode).length).toBeGreaterThan(3);
    }
    expect(sanitizeAudioAzimuthPhaseAlignMode('invalid-mode')).toBe('tape-azimuth-align');
    expect(sanitizeAudioAzimuthPhaseAlignMode('__proto__')).toBe('tape-azimuth-align');

    for (const preset of AUDIO_AZIMUTH_PHASE_ALIGN_PRESETS) {
      expect(Object.isFrozen(preset)).toBe(true);
      expect(Object.isFrozen(preset.config)).toBe(true);
      expect(preset.description.length).toBeGreaterThan(40);
      expect(getAudioAzimuthPhaseAlignPresetById(preset.id)).toBe(preset);
    }

    expect(getAudioAzimuthPhaseAlignPresetById('unknown-preset')).toBeNull();
    expect(getAudioAzimuthPhaseAlignPresetById('__proto__')).toBeNull();
    expect(getAudioAzimuthPhaseAlignPresetById('constructor')).toBeNull();
    expect(getAudioAzimuthPhaseAlignPresetById('toString')).toBeNull();
    expect(getAudioAzimuthPhaseAlignPresetById('prototype')).toBeNull();
    expect(getAudioAzimuthPhaseAlignPresetById(null)).toBeNull();
  });

  it('sanitizes NaN/Infinity/out-of-range inputs and preserves exact bit-identical non-mutating bypass', () => {
    const sanitized = sanitizeAudioAzimuthPhaseAlignConfig({
      enabled: true,
      mode: 'constructor' as never,
      azimuthSkewDeg: Number.NaN,
      channelDelayUs: 9999,
      phaseRotationDeg: -999,
      headGapHfCompDb: 25,
      monoCompatibilityLock: -15,
      allPassOrder: 9,
      dryWetMix: Number.POSITIVE_INFINITY,
      auditionMonoSum: false,
    });

    expect(Object.isFrozen(sanitized)).toBe(true);
    expect(sanitized.mode).toBe('tape-azimuth-align');
    expect(sanitized.azimuthSkewDeg).toBe(0);
    expect(sanitized.channelDelayUs).toBe(500);
    expect(sanitized.phaseRotationDeg).toBe(-180);
    expect(sanitized.headGapHfCompDb).toBe(12);
    expect(sanitized.monoCompatibilityLock).toBe(0);
    expect(sanitized.allPassOrder).toBe(4);
    expect(sanitized.dryWetMix).toBe(0);
    expect(isAudioAzimuthPhaseAlignBypassed(sanitized)).toBe(true);

    const bypass = createBypassAudioAzimuthPhaseAlignConfig();
    expect(isAudioAzimuthPhaseAlignBypassed(bypass)).toBe(true);
    expect(buildAudioAzimuthPhaseAlignFiltergraph(bypass)).toBe('anull');
    expect(summarizeAudioAzimuthPhaseAlignConfig(bypass)).toBe(
      'Bypass (azimuth phase aligner off)',
    );

    const { left, right } = makeSkewedStereoTapeBuffers(128);
    const origL = new Float32Array(left);
    const origR = new Float32Array(right);

    const res = processAudioAzimuthPhaseAlignStereo(left, right, bypass);
    expect(Object.isFrozen(res)).toBe(true);
    expect(res.bypassed).toBe(true);
    expect(res.left).not.toBe(left);
    expect(res.right).not.toBe(right);
    expect(Array.from(res.left)).toEqual(Array.from(origL));
    expect(Array.from(res.right)).toEqual(Array.from(origR));
    expect(Array.from(left)).toEqual(Array.from(origL));
    expect(Array.from(right)).toEqual(Array.from(origR));
  });

  it('aligns skewed stereo tape deterministically, improves correlation, enforces <= 0.99 ceiling, and supports Mono Sum audition', () => {
    const { left, right } = makeSkewedStereoTapeBuffers(512);
    const origL = new Float32Array(left);
    const origR = new Float32Array(right);

    const preset = getAudioAzimuthPhaseAlignPresetById('reel-to-reel-azimuth')!;
    const run1 = processAudioAzimuthPhaseAlignStereo(left, right, preset.config, 48000);
    const run2 = processAudioAzimuthPhaseAlignStereo(left, right, preset.config, 48000);

    expect(Array.from(run1.left)).toEqual(Array.from(run2.left));
    expect(Array.from(run1.right)).toEqual(Array.from(run2.right));
    expect(Array.from(left)).toEqual(Array.from(origL));
    expect(Array.from(right)).toEqual(Array.from(origR));

    expect(run1.bypassed).toBe(false);
    expect(run1.peakAbs).toBeLessThanOrEqual(AUDIO_AZIMUTH_PHASE_ALIGN_MAX_SAMPLE_PEAK);
    expect(run1.correlationAfter).toBeGreaterThan(run1.correlationBefore);
    expect(run1.correlationDelta).toBeGreaterThan(0);
    expect(run1.hfHeadGapLossDb).toBeGreaterThan(0);

    // Mono Sum audition outputs identical L and R channels
    const monoRun = processAudioAzimuthPhaseAlignStereo(
      left,
      right,
      { ...preset.config, auditionMonoSum: true },
      48000,
    );
    expect(monoRun.bypassed).toBe(false);
    expect(monoRun.auditioningMonoSum).toBe(true);
    expect(Array.from(monoRun.left)).toEqual(Array.from(monoRun.right));
    expect(monoRun.correlationAfter).toBeCloseTo(1, 2);

    for (const mode of AUDIO_AZIMUTH_PHASE_ALIGN_MODES) {
      const modeRes = processAudioAzimuthPhaseAlignStereo(left, right, {
        ...preset.config,
        mode,
      });
      expect(modeRes.bypassed).toBe(false);
      expect(modeRes.peakAbs).toBeLessThanOrEqual(AUDIO_AZIMUTH_PHASE_ALIGN_MAX_SAMPLE_PEAK);
    }
  });

  it('produces deterministic frozen telemetry, FFmpeg filtergraph, WebAudio graph descriptor, and summary', () => {
    const preset = getAudioAzimuthPhaseAlignPresetById('cassette-head-skew-rescue')!;
    const t1 = analyzeAudioAzimuthPhaseAlignTelemetry(preset.config);
    const t2 = analyzeAudioAzimuthPhaseAlignTelemetry(preset.config);

    expect(Object.isFrozen(t1)).toBe(true);
    expect(t1).toEqual(t2);
    expect(t1.hfHeadGapLossDb).toBeGreaterThan(1);
    expect(t1.azimuthSkewSamples).not.toBe(0);
    expect(t1.auditioningMonoSum).toBe(false);

    const bypassTel = analyzeAudioAzimuthPhaseAlignTelemetry(
      createBypassAudioAzimuthPhaseAlignConfig(),
    );
    expect(Object.isFrozen(bypassTel)).toBe(true);
    expect(bypassTel.azimuthSkewSamples).toBe(0);
    expect(bypassTel.correlationDelta).toBe(0);

    const fg = buildAudioAzimuthPhaseAlignFiltergraph({
      ...preset.config,
      auditionMonoSum: true,
    });
    expect(fg).toContain('adelay=');
    expect(fg).toContain('aphaseshift=');
    expect(fg).toContain('highshelf=f=5200:g=6.5');
    expect(fg).toContain('pan=stereo|c0=0.5*c0+0.5*c1|c1=0.5*c0+0.5*c1');
    expect(fg).toContain('alimiter=limit=0.99:level=false');

    const graph = buildAudioAzimuthPhaseAlignWebAudioGraph(preset.config);
    expect(Object.isFrozen(graph)).toBe(true);
    expect(graph).toHaveLength(4);
    expect(graph[0].active).toBe(true);
    expect(graph[2].params.frequencyHz).toBe(5200);
    expect(graph[2].params.gainDb).toBe(6.5);

    const summary = summarizeAudioAzimuthPhaseAlignConfig({
      ...preset.config,
      auditionMonoSum: true,
    });
    expect(summary).toContain('Tape Azimuth Align');
    expect(summary).toContain('Skew +74°');
    expect(summary).toContain('Delay -135 µs');
    expect(summary).toContain('HF +6.5 dB');
    expect(summary).toContain('Lock 58%');
    expect(summary).toContain('Mono Sum');
  });
});
