import { describe, expect, it } from 'vitest';
import {
  AUDIO_TRUE_PEAK_LIMITER_MAX_CEILING_DB,
  AUDIO_TRUE_PEAK_LIMITER_MAX_DRIVE_DB,
  AUDIO_TRUE_PEAK_LIMITER_MAX_LOOKAHEAD_MS,
  AUDIO_TRUE_PEAK_LIMITER_MAX_RELEASE_MS,
  AUDIO_TRUE_PEAK_LIMITER_MIN_CEILING_DB,
  AUDIO_TRUE_PEAK_LIMITER_MIN_DRIVE_DB,
  AUDIO_TRUE_PEAK_LIMITER_MIN_LOOKAHEAD_MS,
  AUDIO_TRUE_PEAK_LIMITER_MIN_RELEASE_MS,
  AUDIO_TRUE_PEAK_LIMITER_PRESETS,
  AUDIO_TRUE_PEAK_LIMITER_PRESET_MAP,
  createBypassAudioTruePeakLimiterConfig,
  detectInterpolatedTruePeak,
  getAudioTruePeakLimiterPresetById,
  measureTruePeakAndLufs,
  normalizeAudioTruePeakLimiterConfig,
  processAudioTruePeakLimiterMono,
  processAudioTruePeakLimiterStereo,
  summarizeAudioTruePeakLimiterConfig,
  validateAudioTruePeakLimiterMode,
} from '@/lib/audioTruePeakLimiterEngine';

function generateSine(
  length: number,
  freqHz: number,
  amplitude: number,
  sampleRate = 48000,
): Float32Array {
  const buf = new Float32Array(length);
  for (let i = 0; i < length; i++) {
    buf[i] = amplitude * Math.sin((2 * Math.PI * freqHz * i) / sampleRate);
  }
  return buf;
}

describe('audioTruePeakLimiterEngine', () => {
  it('deeply freezes all 4 studio presets and provides prototype-safe ReadonlyMap lookup', () => {
    expect(AUDIO_TRUE_PEAK_LIMITER_PRESETS).toHaveLength(4);
    expect(Object.isFrozen(AUDIO_TRUE_PEAK_LIMITER_PRESETS)).toBe(true);
    expect(AUDIO_TRUE_PEAK_LIMITER_PRESET_MAP.size).toBe(4);

    const expectedIds = [
      'broadcast-ebu-r128',
      'youtube-spotify-14lufs',
      'podcast-voice-punch',
      'mastering-gentle-glue',
    ] as const;

    for (const id of expectedIds) {
      const preset = getAudioTruePeakLimiterPresetById(id);
      expect(preset.id).toBe(id);
      expect(Object.isFrozen(preset)).toBe(true);
      expect(Object.isFrozen(preset.config)).toBe(true);
      expect(preset.config.enabled).toBe(true);
    }

    // Prototype pollution safety fallback
    expect(getAudioTruePeakLimiterPresetById('__proto__').id).toBe('broadcast-ebu-r128');
    expect(getAudioTruePeakLimiterPresetById('constructor').id).toBe('broadcast-ebu-r128');
    expect(getAudioTruePeakLimiterPresetById('non-existent').id).toBe('broadcast-ebu-r128');
  });

  it('validates all 4 modes via switch and clamps non-finite & out-of-range inputs', () => {
    expect(validateAudioTruePeakLimiterMode('broadcast-ebu-r128')).toBe('broadcast-ebu-r128');
    expect(validateAudioTruePeakLimiterMode('streaming-lufs-14')).toBe('streaming-lufs-14');
    expect(validateAudioTruePeakLimiterMode('podcast-voice-max')).toBe('podcast-voice-max');
    expect(validateAudioTruePeakLimiterMode('transparent-brickwall')).toBe('transparent-brickwall');
    expect(validateAudioTruePeakLimiterMode('invalid-mode')).toBe('transparent-brickwall');

    const clampedHigh = normalizeAudioTruePeakLimiterConfig({
      enabled: true,
      mode: 'streaming-lufs-14',
      driveDb: 99,
      ceilingDb: 5,
      releaseMs: 9999,
      lookaheadMs: 250,
      oversampleFactor: 4,
      stereoLinkPercent: 180,
    });
    expect(Object.isFrozen(clampedHigh)).toBe(true);
    expect(clampedHigh.driveDb).toBe(AUDIO_TRUE_PEAK_LIMITER_MAX_DRIVE_DB);
    expect(clampedHigh.ceilingDb).toBe(AUDIO_TRUE_PEAK_LIMITER_MAX_CEILING_DB);
    expect(clampedHigh.releaseMs).toBe(AUDIO_TRUE_PEAK_LIMITER_MAX_RELEASE_MS);
    expect(clampedHigh.lookaheadMs).toBe(AUDIO_TRUE_PEAK_LIMITER_MAX_LOOKAHEAD_MS);
    expect(clampedHigh.stereoLinkPercent).toBe(100);

    const clampedLow = normalizeAudioTruePeakLimiterConfig({
      enabled: true,
      driveDb: -20,
      ceilingDb: -24,
      releaseMs: -5,
      lookaheadMs: -2,
      oversampleFactor: 2,
      stereoLinkPercent: -10,
    });
    expect(clampedLow.driveDb).toBe(AUDIO_TRUE_PEAK_LIMITER_MIN_DRIVE_DB);
    expect(clampedLow.ceilingDb).toBe(AUDIO_TRUE_PEAK_LIMITER_MIN_CEILING_DB);
    expect(clampedLow.releaseMs).toBe(AUDIO_TRUE_PEAK_LIMITER_MIN_RELEASE_MS);
    expect(clampedLow.lookaheadMs).toBe(AUDIO_TRUE_PEAK_LIMITER_MIN_LOOKAHEAD_MS);
    expect(clampedLow.oversampleFactor).toBe(2);
    expect(clampedLow.stereoLinkPercent).toBe(0);

    const nanSafe = normalizeAudioTruePeakLimiterConfig({
      enabled: true,
      driveDb: Number.NaN,
      ceilingDb: Number.POSITIVE_INFINITY,
      releaseMs: Number.NEGATIVE_INFINITY,
      lookaheadMs: Number.NaN,
    });
    expect(Number.isFinite(nanSafe.driveDb)).toBe(true);
    expect(Number.isFinite(nanSafe.ceilingDb)).toBe(true);
    expect(Number.isFinite(nanSafe.releaseMs)).toBe(true);
    expect(Number.isFinite(nanSafe.lookaheadMs)).toBe(true);
  });

  it('preserves exact bypass identity and never mutates input buffers', () => {
    const left = generateSine(2048, 1000, 0.5);
    const right = generateSine(2048, 440, 0.4);
    const leftCopy = new Float32Array(left);
    const rightCopy = new Float32Array(right);

    const bypass = createBypassAudioTruePeakLimiterConfig();
    const monoRes = processAudioTruePeakLimiterMono(left, bypass, 48000);
    expect(monoRes.summary.bypassed).toBe(true);
    expect(monoRes.summary.maxGainReductionDb).toBe(0);
    expect(monoRes.summary.loudnessDeltaLu).toBe(0);
    expect(monoRes.output).not.toBe(left);
    expect(Array.from(monoRes.output)).toEqual(Array.from(leftCopy));

    // Also exact bypass when driveDb === 0 && ceilingDb >= 0
    const stereoRes = processAudioTruePeakLimiterStereo(
      left,
      right,
      { enabled: true, driveDb: 0, ceilingDb: 0 },
      48000,
    );
    expect(stereoRes.summary.bypassed).toBe(true);
    expect(Array.from(stereoRes.left)).toEqual(Array.from(leftCopy));
    expect(Array.from(stereoRes.right)).toEqual(Array.from(rightCopy));

    // Input buffers untouched even when actively limited
    const activeRes = processAudioTruePeakLimiterStereo(
      left,
      right,
      getAudioTruePeakLimiterPresetById('youtube-spotify-14lufs').config,
      48000,
    );
    expect(activeRes.summary.bypassed).toBe(false);
    expect(Array.from(left)).toEqual(Array.from(leftCopy));
    expect(Array.from(right)).toEqual(Array.from(rightCopy));
  });

  it('detects inter-sample true peaks (2x & 4x) and strictly enforces the brickwall ceiling', () => {
    // Classic inter-sample peak pattern: [-0.95, +0.95, +0.95, -0.95] overshoots 0.95 between samples
    const isp = new Float32Array(1024);
    for (let i = 0; i < isp.length; i++) {
      const phase = i % 4;
      isp[i] = phase === 1 || phase === 2 ? 0.95 : -0.95;
    }

    const tp2x = detectInterpolatedTruePeak(isp, 2);
    const tp4x = detectInterpolatedTruePeak(isp, 4);
    expect(tp2x).toBeGreaterThan(0.95);
    expect(tp4x).toBeGreaterThanOrEqual(tp2x - 1e-6);

    const res = processAudioTruePeakLimiterMono(
      isp,
      {
        enabled: true,
        mode: 'broadcast-ebu-r128',
        driveDb: 6.0,
        ceilingDb: -1.0,
        releaseMs: 120,
        lookaheadMs: 4.0,
        oversampleFactor: 4,
      },
      48000,
    );

    expect(res.summary.bypassed).toBe(false);
    expect(res.summary.outputTruePeakDbtp).toBeLessThanOrEqual(-1.0 + 1e-3);
    expect(res.summary.outputPeakDbfs).toBeLessThanOrEqual(-1.0 + 1e-3);
    expect(res.summary.maxGainReductionDb).toBeGreaterThan(5);
  });

  it('preserves stereo image via stereo-linked gain reduction and increases loudness with drive', () => {
    const len = 4800; // 100 ms at 48 kHz
    const left = generateSine(len, 1000, 0.45, 48000);
    const right = generateSine(len, 1000, 0.225, 48000); // Exact 2:1 L/R balance

    const res = processAudioTruePeakLimiterStereo(
      left,
      right,
      {
        enabled: true,
        mode: 'streaming-lufs-14',
        driveDb: 9.0,
        ceilingDb: -1.0,
        releaseMs: 90,
        lookaheadMs: 3.0,
        oversampleFactor: 4,
        stereoLinkPercent: 100,
      },
      48000,
    );

    expect(res.summary.outputTruePeakDbtp).toBeLessThanOrEqual(-1.0 + 1e-3);
    expect(res.summary.outputLufs).toBeGreaterThan(res.summary.inputLufs);
    expect(res.summary.loudnessDeltaLu).toBeGreaterThan(0);
    expect(res.summary.maxGainReductionDb).toBeGreaterThan(0);

    // Check L/R ratio remains ~2.0 throughout steady-state region (stereo image preserved)
    let ratioSamples = 0;
    let maxRatioDrift = 0;
    for (let i = 1000; i < 4000; i++) {
      if (Math.abs(res.right[i]) > 0.05) {
        const ratio = res.left[i] / res.right[i];
        maxRatioDrift = Math.max(maxRatioDrift, Math.abs(ratio - 2.0));
        ratioSamples++;
      }
    }
    expect(ratioSamples).toBeGreaterThan(100);
    expect(maxRatioDrift).toBeLessThan(0.05);
  });

  it('measures deterministic K-weighted LUFS telemetry and formats human-readable summaries', () => {
    const quiet = generateSine(4800, 1000, 0.05, 48000);
    const loud = generateSine(4800, 1000, 0.5, 48000);

    const mQuiet = measureTruePeakAndLufs(quiet, undefined, 48000, 4);
    const mLoud = measureTruePeakAndLufs(loud, undefined, 48000, 4);

    // +20 dB amplitude difference should produce ~+20 LU integrated loudness difference
    expect(mLoud.integratedLufs - mQuiet.integratedLufs).toBeCloseTo(20, 0);
    expect(mLoud.samplePeakDbfs).toBeCloseTo(-6.02, 1);

    const bypassSummary = summarizeAudioTruePeakLimiterConfig(
      createBypassAudioTruePeakLimiterConfig(),
    );
    expect(bypassSummary).toBe('True-Peak Limiter · Bypass (0.0 dB drive)');

    const activeSummary = summarizeAudioTruePeakLimiterConfig(
      getAudioTruePeakLimiterPresetById('youtube-spotify-14lufs').config,
    );
    expect(activeSummary).toContain('Streaming -14 LUFS');
    expect(activeSummary).toContain('Drive +4.5 dB');
    expect(activeSummary).toContain('Ceiling -1.0 dBTP');
    expect(activeSummary).toContain('4× TP');
  });
});
