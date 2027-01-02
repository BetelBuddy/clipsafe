/**
 * Pro-NLE Phase 141 — Pure Zero-Dep Audio Broadcast Stereo De-Clipper,
 * Peak Interpolator & Distorted Transient Restorer Engine Tests.
 */
import { describe, expect, it } from 'vitest';
import {
  AUDIO_DECLIPPER_RESTORER_LIMITS,
  AUDIO_DECLIPPER_RESTORER_MAX_SAMPLE_PEAK,
  AUDIO_DECLIPPER_RESTORER_MODES,
  AUDIO_DECLIPPER_RESTORER_PRESETS,
  AUDIO_DECLIPPER_RESTORER_PRESET_MAP,
  analyzeAudioDeclipperRestorerTelemetry,
  buildAudioDeclipperRestorerFiltergraph,
  createBypassAudioDeclipperRestorerConfig,
  getAudioDeclipperRestorerModeLabel,
  getAudioDeclipperRestorerPresetById,
  isAudioDeclipperRestorerBypassed,
  processAudioDeclipperRestorerStereo,
  sanitizeAudioDeclipperRestorerConfig,
  sanitizeAudioDeclipperRestorerMode,
  summarizeAudioDeclipperRestorerConfig,
} from '@/lib/audioDeclipperRestorerEngine';

function makeClippedStereoBuffers(length = 256, clipLevel = 0.96): {
  left: Float32Array;
  right: Float32Array;
} {
  const left = new Float32Array(length);
  const right = new Float32Array(length);
  for (let i = 0; i < length; i++) {
    const rawL = Math.sin((2 * Math.PI * i * 4) / length) * 1.35;
    const rawR = Math.sin((2 * Math.PI * i * 4) / length + 0.12) * 1.28;
    left[i] = Math.max(-clipLevel, Math.min(clipLevel, rawL));
    right[i] = Math.max(-clipLevel, Math.min(clipLevel, rawR));
  }
  return { left, right };
}

describe('audioDeclipperRestorerEngine (Pro-NLE Phase 141)', () => {
  it('freezes constants, modes, and 4 studio presets with prototype-safe ReadonlyMap lookup', () => {
    expect(Object.isFrozen(AUDIO_DECLIPPER_RESTORER_MODES)).toBe(true);
    expect(Object.isFrozen(AUDIO_DECLIPPER_RESTORER_LIMITS)).toBe(true);
    expect(Object.isFrozen(AUDIO_DECLIPPER_RESTORER_PRESETS)).toBe(true);
    expect(AUDIO_DECLIPPER_RESTORER_MODES).toHaveLength(4);
    expect(AUDIO_DECLIPPER_RESTORER_PRESETS).toHaveLength(4);
    expect(AUDIO_DECLIPPER_RESTORER_PRESET_MAP.size).toBe(4);

    for (const mode of AUDIO_DECLIPPER_RESTORER_MODES) {
      expect(sanitizeAudioDeclipperRestorerMode(mode)).toBe(mode);
      expect(getAudioDeclipperRestorerModeLabel(mode).length).toBeGreaterThan(3);
    }
    expect(sanitizeAudioDeclipperRestorerMode('invalid-mode')).toBe('cubic-spline-repair');
    expect(sanitizeAudioDeclipperRestorerMode('__proto__')).toBe('cubic-spline-repair');

    for (const preset of AUDIO_DECLIPPER_RESTORER_PRESETS) {
      expect(Object.isFrozen(preset)).toBe(true);
      expect(Object.isFrozen(preset.config)).toBe(true);
      expect(preset.description.length).toBeGreaterThan(40);
      expect(getAudioDeclipperRestorerPresetById(preset.id)).toBe(preset);
    }

    expect(getAudioDeclipperRestorerPresetById('unknown-preset')).toBeNull();
    expect(getAudioDeclipperRestorerPresetById('__proto__')).toBeNull();
    expect(getAudioDeclipperRestorerPresetById('constructor')).toBeNull();
    expect(getAudioDeclipperRestorerPresetById('toString')).toBeNull();
    expect(getAudioDeclipperRestorerPresetById('prototype')).toBeNull();
    expect(getAudioDeclipperRestorerPresetById(null)).toBeNull();
  });

  it('sanitizes out-of-range/NaN/Infinity inputs and preserves exact bit-identical non-mutating bypass', () => {
    const sanitized = sanitizeAudioDeclipperRestorerConfig({
      enabled: true,
      mode: 'constructor' as never,
      thresholdDb: Number.NaN,
      interpolationStrength: 999,
      deHarshFilter: -50,
      headroomAttenuationDb: Number.POSITIVE_INFINITY,
      stereoLink: 140,
      dryWetMix: -10,
    });

    expect(Object.isFrozen(sanitized)).toBe(true);
    expect(sanitized.mode).toBe('cubic-spline-repair');
    expect(sanitized.thresholdDb).toBe(AUDIO_DECLIPPER_RESTORER_LIMITS.thresholdDb.default);
    expect(sanitized.interpolationStrength).toBe(100);
    expect(sanitized.deHarshFilter).toBe(0);
    expect(sanitized.headroomAttenuationDb).toBe(
      AUDIO_DECLIPPER_RESTORER_LIMITS.headroomAttenuationDb.default,
    );
    expect(sanitized.stereoLink).toBe(100);
    expect(sanitized.dryWetMix).toBe(0);
    expect(isAudioDeclipperRestorerBypassed(sanitized)).toBe(true);

    const bypass = createBypassAudioDeclipperRestorerConfig();
    expect(isAudioDeclipperRestorerBypassed(bypass)).toBe(true);
    expect(buildAudioDeclipperRestorerFiltergraph(bypass)).toBe('anull');
    expect(summarizeAudioDeclipperRestorerConfig(bypass)).toBe(
      'Bypass (audio de-clipper off)',
    );

    const { left, right } = makeClippedStereoBuffers(64);
    const origL = new Float32Array(left);
    const origR = new Float32Array(right);

    const res = processAudioDeclipperRestorerStereo(left, right, bypass);
    expect(Object.isFrozen(res)).toBe(true);
    expect(res.bypassed).toBe(true);
    expect(res.left).not.toBe(left);
    expect(res.right).not.toBe(right);
    expect(Array.from(res.left)).toEqual(Array.from(origL));
    expect(Array.from(res.right)).toEqual(Array.from(origR));
    expect(Array.from(left)).toEqual(Array.from(origL));
    expect(Array.from(right)).toEqual(Array.from(origR));

    const emptyRes = processAudioDeclipperRestorerStereo(
      new Float32Array(0),
      new Float32Array(0),
      AUDIO_DECLIPPER_RESTORER_PRESETS[0].config,
    );
    expect(emptyRes.bypassed).toBe(true);
    expect(emptyRes.left.length).toBe(0);
  });

  it('reconstructs clipped flat-top peaks deterministically with strict <= 0.99 ceiling and non-mutating buffers', () => {
    const { left, right } = makeClippedStereoBuffers(256, 0.96);
    const origL = new Float32Array(left);
    const origR = new Float32Array(right);

    const preset = getAudioDeclipperRestorerPresetById('lavalier-field-rescue');
    expect(preset).not.toBeNull();

    const run1 = processAudioDeclipperRestorerStereo(left, right, preset!.config, 48000);
    const run2 = processAudioDeclipperRestorerStereo(left, right, preset!.config, 48000);

    // Deterministic output & non-mutating inputs
    expect(Array.from(run1.left)).toEqual(Array.from(run2.left));
    expect(Array.from(run1.right)).toEqual(Array.from(run2.right));
    expect(Array.from(left)).toEqual(Array.from(origL));
    expect(Array.from(right)).toEqual(Array.from(origR));

    expect(run1.bypassed).toBe(false);
    expect(run1.detectedClippedRuns).toBeGreaterThan(0);
    expect(run1.detectedClippedSamples).toBeGreaterThan(0);
    expect(run1.peakHeadroomRecoveredDb).toBeGreaterThan(0);
    expect(run1.peakAbs).toBeLessThanOrEqual(AUDIO_DECLIPPER_RESTORER_MAX_SAMPLE_PEAK);

    // Verify all output samples are finite and <= 0.99
    for (let i = 0; i < run1.left.length; i++) {
      expect(Number.isFinite(run1.left[i])).toBe(true);
      expect(Number.isFinite(run1.right[i])).toBe(true);
      expect(Math.abs(run1.left[i])).toBeLessThanOrEqual(
        AUDIO_DECLIPPER_RESTORER_MAX_SAMPLE_PEAK,
      );
      expect(Math.abs(run1.right[i])).toBeLessThanOrEqual(
        AUDIO_DECLIPPER_RESTORER_MAX_SAMPLE_PEAK,
      );
    }

    // Verify all 4 restoration modes produce valid bounded results
    for (const mode of AUDIO_DECLIPPER_RESTORER_MODES) {
      const modeRes = processAudioDeclipperRestorerStereo(left, right, {
        ...preset!.config,
        mode,
      });
      expect(modeRes.bypassed).toBe(false);
      expect(modeRes.peakAbs).toBeLessThanOrEqual(AUDIO_DECLIPPER_RESTORER_MAX_SAMPLE_PEAK);
      expect(modeRes.detectedClippedRuns).toBeGreaterThan(0);
    }
  });

  it('produces deterministic frozen telemetry, bounded FFmpeg filtergraph, and concise summary', () => {
    const preset = getAudioDeclipperRestorerPresetById('concert-transient-rebuild')!;
    const telemetry1 = analyzeAudioDeclipperRestorerTelemetry(preset.config);
    const telemetry2 = analyzeAudioDeclipperRestorerTelemetry(preset.config);

    expect(Object.isFrozen(telemetry1)).toBe(true);
    expect(telemetry1).toEqual(telemetry2);
    expect(telemetry1.detectedClippedRuns).toBeGreaterThan(0);
    expect(telemetry1.detectedClippedSamples).toBeGreaterThan(0);
    expect(telemetry1.peakHeadroomRecoveredDb).toBeGreaterThan(0);
    expect(telemetry1.deHarshAttenuationDb).toBeGreaterThan(0);

    const bypassTelemetry = analyzeAudioDeclipperRestorerTelemetry(
      createBypassAudioDeclipperRestorerConfig(),
    );
    expect(Object.isFrozen(bypassTelemetry)).toBe(true);
    expect(bypassTelemetry.detectedClippedRuns).toBe(0);
    expect(bypassTelemetry.peakHeadroomRecoveredDb).toBe(0);

    const fg = buildAudioDeclipperRestorerFiltergraph(preset.config);
    expect(fg).toContain('adeclip=');
    expect(fg).toContain('highshelf=');
    expect(fg).toContain('volume=-5.00dB');
    expect(fg).toContain('alimiter=limit=0.99:level=false');

    const summary = summarizeAudioDeclipperRestorerConfig(preset.config);
    expect(summary).toContain('Music Transient Rebuild');
    expect(summary).toContain('Thr -1.5 dB');
    expect(summary).toContain('Interp 92%');
    expect(summary).toContain('Headroom -5.0 dB');
  });
});
