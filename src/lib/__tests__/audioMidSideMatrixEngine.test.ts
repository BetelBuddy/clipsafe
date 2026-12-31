/**
 * Pro-NLE Phase 79 — Audio Stereo Mid/Side Matrix, Mono Bass Tightener & Phase Correlation Engine unit tests
 */
import { describe, expect, it } from 'vitest';
import {
  AUDIO_MID_SIDE_MATRIX_PRESETS,
  AUDIO_MID_SIDE_MATRIX_PRESET_MAP,
  applyAudioMidSideMatrix,
  buildAudioMidSideMatrixFiltergraph,
  computeStereoPhaseCorrelation,
  createBypassAudioMidSideMatrixConfig,
  getAudioMidSideMatrixPresetById,
  isAudioMidSideMatrixNeutral,
  normalizeAudioMidSideMatrixConfig,
  normalizeAudioMidSideMatrixMode,
  processStereoMidSideBuffer,
  summarizeAudioMidSideMatrixConfig,
} from '@/lib/audioMidSideMatrixEngine';

function generateStereoSine(
  sampleRate: number,
  length: number,
  freqHz: number,
  leftAmp: number,
  rightAmp: number,
  rightPhaseOffsetRad = 0,
): { left: Float32Array; right: Float32Array } {
  const left = new Float32Array(length);
  const right = new Float32Array(length);
  const omega = (2 * Math.PI * freqHz) / sampleRate;
  for (let i = 0; i < length; i++) {
    left[i] = leftAmp * Math.sin(omega * i);
    right[i] = rightAmp * Math.sin(omega * i + rightPhaseOffsetRad);
  }
  return { left, right };
}

function rms(buf: Float32Array): number {
  let sum = 0;
  for (let i = 0; i < buf.length; i++) {
    sum += buf[i] * buf[i];
  }
  return Math.sqrt(sum / Math.max(1, buf.length));
}

describe('Pro-NLE Phase 79 — Audio Stereo Mid/Side Matrix, Mono Bass Tightener & Phase Correlation Engine', () => {
  it('exposes 4 deeply frozen studio presets backed by a prototype-safe ReadonlyMap', () => {
    expect(AUDIO_MID_SIDE_MATRIX_PRESETS).toHaveLength(4);
    expect(Object.isFrozen(AUDIO_MID_SIDE_MATRIX_PRESETS)).toBe(true);
    expect(AUDIO_MID_SIDE_MATRIX_PRESET_MAP.size).toBe(4);

    const expectedIds = [
      'club-mono-sub-tight',
      'wide-cinematic-ms',
      'podcast-center-focus',
      'vinyl-phase-safe',
    ] as const;

    for (const id of expectedIds) {
      const preset = getAudioMidSideMatrixPresetById(id);
      expect(preset.id).toBe(id);
      expect(Object.isFrozen(preset)).toBe(true);
      expect(Object.isFrozen(preset.config)).toBe(true);
      expect(preset.config.enabled).toBe(true);
    }

    // Prototype-safe fallback for unknown or prototype property keys
    expect(getAudioMidSideMatrixPresetById('__proto__').id).toBe('club-mono-sub-tight');
    expect(getAudioMidSideMatrixPresetById('constructor').id).toBe('club-mono-sub-tight');
    expect(getAudioMidSideMatrixPresetById('non-existent').id).toBe('club-mono-sub-tight');
  });

  it('validates modes via switch and clamps NaN/Infinity/out-of-range values safely', () => {
    expect(normalizeAudioMidSideMatrixMode('mid-side-balance')).toBe('mid-side-balance');
    expect(normalizeAudioMidSideMatrixMode('mono-bass-tightener')).toBe('mono-bass-tightener');
    expect(normalizeAudioMidSideMatrixMode('phase-corr-repair')).toBe('phase-corr-repair');
    expect(normalizeAudioMidSideMatrixMode('broadcast-mono-safe')).toBe('broadcast-mono-safe');
    expect(normalizeAudioMidSideMatrixMode('invalid-mode')).toBe('mid-side-balance');

    const clamped = normalizeAudioMidSideMatrixConfig({
      enabled: true,
      mode: 'unknown' as never,
      midGainDb: Number.NaN,
      sideGainDb: -999,
      widthPct: Number.POSITIVE_INFINITY,
      monoBassEnabled: true,
      monoBassHz: 10,
      invertRightPhase: true,
      sideHighPassHz: 9000,
      mix: 4.5,
    });

    expect(Object.isFrozen(clamped)).toBe(true);
    expect(clamped.mode).toBe('mid-side-balance');
    expect(clamped.midGainDb).toBe(0);
    expect(clamped.sideGainDb).toBe(-24);
    expect(clamped.widthPct).toBe(100);
    expect(clamped.monoBassHz).toBe(40);
    expect(clamped.sideHighPassHz).toBe(500);
    expect(clamped.mix).toBe(1);
  });

  it('preserves bit-identical bypass without mutating inputs and enforces Float32 soft ceiling <= 0.99', () => {
    const left = new Float32Array([0.1, -0.25, 0.5, -0.75, 0.2]);
    const right = new Float32Array([-0.15, 0.3, -0.45, 0.6, -0.2]);
    const leftSnap = new Float32Array(left);
    const rightSnap = new Float32Array(right);

    // Disabled bypass
    const bypassed = processStereoMidSideBuffer(
      left,
      right,
      48000,
      createBypassAudioMidSideMatrixConfig(),
    );
    expect(Array.from(bypassed.left)).toEqual(Array.from(leftSnap));
    expect(Array.from(bypassed.right)).toEqual(Array.from(rightSnap));
    expect(bypassed.left).not.toBe(left);
    expect(bypassed.right).not.toBe(right);

    // Neutral enabled config is also bit-identical
    const neutralCfg = normalizeAudioMidSideMatrixConfig({
      enabled: true,
      midGainDb: 0,
      sideGainDb: 0,
      widthPct: 100,
      monoBassEnabled: false,
      invertRightPhase: false,
      sideHighPassHz: 0,
      mix: 1,
    });
    expect(isAudioMidSideMatrixNeutral(neutralCfg)).toBe(true);
    const neutralOut = applyAudioMidSideMatrix(left, right, 48000, neutralCfg);
    expect(Array.from(neutralOut.left)).toEqual(Array.from(leftSnap));
    expect(Array.from(neutralOut.right)).toEqual(Array.from(rightSnap));

    // Extreme hot signal + NaN/Infinity sanitization stays finite and <= 0.99
    const hotL = new Float32Array([1.5, -2.0, Number.NaN, Number.POSITIVE_INFINITY, 0.95]);
    const hotR = new Float32Array([1.5, -2.0, 0.4, -0.4, -0.95]);
    const hotOut = processStereoMidSideBuffer(hotL, hotR, 48000, {
      enabled: true,
      midGainDb: 12,
      sideGainDb: 12,
      widthPct: 200,
      mix: 1,
    });
    for (let i = 0; i < hotOut.left.length; i++) {
      expect(Number.isFinite(hotOut.left[i])).toBe(true);
      expect(Number.isFinite(hotOut.right[i])).toBe(true);
      expect(Math.abs(hotOut.left[i])).toBeLessThanOrEqual(0.99);
      expect(Math.abs(hotOut.right[i])).toBeLessThanOrEqual(0.99);
    }
    // Original inputs untouched
    expect(Array.from(left)).toEqual(Array.from(leftSnap));
    expect(Array.from(right)).toEqual(Array.from(rightSnap));
  });

  it('tightens sub-bass below monoBassHz to mono while preserving upper stereo width', () => {
    const sr = 48000;
    const len = 4800;

    // 60 Hz pure side signal (L = +sine, R = -sine -> correlation = -1)
    const subSide = generateStereoSine(sr, len, 60, 0.4, 0.4, Math.PI);
    const beforeSubCorr = computeStereoPhaseCorrelation(subSide.left, subSide.right);
    expect(beforeSubCorr.correlation).toBeCloseTo(-1, 3);
    expect(beforeSubCorr.phaseCancellationWarning).toBe(true);
    expect(beforeSubCorr.compatibility).toBe('phase-risk');

    const tightenedSub = processStereoMidSideBuffer(subSide.left, subSide.right, sr, {
      enabled: true,
      mode: 'mono-bass-tightener',
      midGainDb: 0,
      sideGainDb: 0,
      widthPct: 100,
      monoBassEnabled: true,
      monoBassHz: 200,
      mix: 1,
    });

    // Sub-bass side energy should be strongly attenuated by the 200 Hz 2-pole side HPF
    const sideBefore = new Float32Array(len);
    const sideAfter = new Float32Array(len);
    for (let i = 0; i < len; i++) {
      sideBefore[i] = (subSide.left[i] - subSide.right[i]) * 0.5;
      sideAfter[i] = (tightenedSub.left[i] - tightenedSub.right[i]) * 0.5;
    }
    expect(rms(sideAfter)).toBeLessThan(rms(sideBefore) * 0.2);

    // 4000 Hz stereo side signal should remain largely intact above 200 Hz crossover
    const highSide = generateStereoSine(sr, len, 4000, 0.4, 0.4, Math.PI);
    const tightenedHigh = processStereoMidSideBuffer(highSide.left, highSide.right, sr, {
      enabled: true,
      mode: 'mono-bass-tightener',
      midGainDb: 0,
      sideGainDb: 0,
      widthPct: 100,
      monoBassEnabled: true,
      monoBassHz: 200,
      mix: 1,
    });
    const highSideAfter = new Float32Array(len);
    for (let i = 0; i < len; i++) {
      highSideAfter[i] = (tightenedHigh.left[i] - tightenedHigh.right[i]) * 0.5;
    }
    expect(rms(highSideAfter)).toBeGreaterThan(rms(sideBefore) * 0.9);
  });

  it('repairs inverted-polarity stereo tracks and computes accurate phase correlation metrics', () => {
    const sr = 48000;
    const len = 2048;

    // Identical mono signal -> correlation = +1
    const mono = generateStereoSine(sr, len, 440, 0.5, 0.5, 0);
    const monoCorr = computeStereoPhaseCorrelation(mono.left, mono.right);
    expect(monoCorr.correlation).toBeCloseTo(1, 4);
    expect(monoCorr.compatibility).toBe('mono-solid');
    expect(monoCorr.monoCompatibilityLabel).toBe('Mono-Solid');
    expect(monoCorr.phaseCancellationWarning).toBe(false);
    expect(monoCorr.midEnergyRatio).toBeCloseTo(1, 4);

    // Out-of-phase inverted right channel -> correlation = -1
    const inverted = generateStereoSine(sr, len, 440, 0.5, 0.5, Math.PI);
    const invCorr = computeStereoPhaseCorrelation(inverted.left, inverted.right);
    expect(invCorr.correlation).toBeCloseTo(-1, 4);
    expect(invCorr.phaseCancellationWarning).toBe(true);

    // Repair via invertRightPhase -> correlation becomes +1
    const repaired = processStereoMidSideBuffer(inverted.left, inverted.right, sr, {
      enabled: true,
      mode: 'phase-corr-repair',
      invertRightPhase: true,
      widthPct: 100,
      mix: 1,
    });
    const repairedCorr = computeStereoPhaseCorrelation(repaired.left, repaired.right);
    expect(repairedCorr.correlation).toBeCloseTo(1, 4);
    expect(repairedCorr.phaseCancellationWarning).toBe(false);
    expect(repairedCorr.compatibility).toBe('mono-solid');

    // Silence returns silence tier with no warning
    const silenceCorr = computeStereoPhaseCorrelation(new Float32Array(64), new Float32Array(64));
    expect(silenceCorr.compatibility).toBe('silence');
    expect(silenceCorr.phaseCancellationWarning).toBe(false);
  });

  it('builds validated FFmpeg filtergraphs and concise human-readable summaries', () => {
    expect(buildAudioMidSideMatrixFiltergraph(createBypassAudioMidSideMatrixConfig())).toBe('anull');
    expect(summarizeAudioMidSideMatrixConfig(createBypassAudioMidSideMatrixConfig())).toBe(
      'Bypass (neutral stereo M/S matrix)',
    );

    const clubPreset = getAudioMidSideMatrixPresetById('club-mono-sub-tight');
    const clubFg = buildAudioMidSideMatrixFiltergraph(clubPreset.config);
    expect(clubFg).toContain('pan=stereo|');
    expect(clubFg).toContain('stereotools=');
    expect(clubFg).toContain('alimiter=limit=0.99:level=false');

    const clubSummary = summarizeAudioMidSideMatrixConfig(clubPreset.config);
    expect(clubSummary).toContain('Mono Bass Tightener');
    expect(clubSummary).toContain('Mid +1.0 dB');
    expect(clubSummary).toContain('Side +1.5 dB');
    expect(clubSummary).toContain('Width 115%');
    expect(clubSummary).toContain('Mono Bass <120 Hz');

    const phaseFg = buildAudioMidSideMatrixFiltergraph({
      enabled: true,
      mode: 'phase-corr-repair',
      invertRightPhase: true,
      mix: 1,
    });
    expect(phaseFg).toContain('pan=stereo|c0=c0|c1=-1*c1');
  });
});
