/**
 * Pro-NLE Phase 143 — Pure Zero-Dep Audio Broadcast Stereo Vinyl Crackle,
 * Impulse De-Click & Tape Splice Restorer Engine Tests.
 */
import { describe, expect, it } from 'vitest';
import {
  AUDIO_IMPULSE_DECLICK_RESTORER_LIMITS,
  AUDIO_IMPULSE_DECLICK_RESTORER_MAX_SAMPLE_PEAK,
  AUDIO_IMPULSE_DECLICK_RESTORER_MODES,
  AUDIO_IMPULSE_DECLICK_RESTORER_PRESETS,
  AUDIO_IMPULSE_DECLICK_RESTORER_PRESET_MAP,
  analyzeAudioImpulseDeclickRestorerTelemetry,
  buildAudioImpulseDeclickRestorerFiltergraph,
  buildAudioImpulseDeclickRestorerWebAudioGraph,
  createBypassAudioImpulseDeclickRestorerConfig,
  getAudioImpulseDeclickRestorerModeLabel,
  getAudioImpulseDeclickRestorerPresetById,
  isAudioImpulseDeclickRestorerBypassed,
  processAudioImpulseDeclickRestorerStereo,
  sanitizeAudioImpulseDeclickRestorerConfig,
  sanitizeAudioImpulseDeclickRestorerMode,
  summarizeAudioImpulseDeclickRestorerConfig,
} from '@/lib/audioImpulseDeclickRestorerEngine';

function makeVinylClickStereoBuffers(length = 512): {
  left: Float32Array;
  right: Float32Array;
} {
  const left = new Float32Array(length);
  const right = new Float32Array(length);
  for (let i = 0; i < length; i++) {
    left[i] = 0.35 * Math.sin((2 * Math.PI * i * 3) / length);
    right[i] = 0.33 * Math.sin((2 * Math.PI * i * 3) / length + 0.15);
  }
  // Deterministic vinyl clicks & tape splice ticks
  for (const idx of [40, 120, 210, 320, 420]) {
    if (idx < length) {
      left[idx] = idx % 2 === 0 ? 0.95 : -0.93;
      right[idx] = idx % 2 === 0 ? 0.91 : -0.9;
    }
  }
  return { left, right };
}

describe('audioImpulseDeclickRestorerEngine (Pro-NLE Phase 143)', () => {
  it('freezes constants, modes, and 4 archival studio presets with prototype-safe ReadonlyMap lookup', () => {
    expect(Object.isFrozen(AUDIO_IMPULSE_DECLICK_RESTORER_MODES)).toBe(true);
    expect(Object.isFrozen(AUDIO_IMPULSE_DECLICK_RESTORER_LIMITS)).toBe(true);
    expect(Object.isFrozen(AUDIO_IMPULSE_DECLICK_RESTORER_PRESETS)).toBe(true);
    expect(AUDIO_IMPULSE_DECLICK_RESTORER_MODES).toHaveLength(4);
    expect(AUDIO_IMPULSE_DECLICK_RESTORER_PRESETS).toHaveLength(4);
    expect(AUDIO_IMPULSE_DECLICK_RESTORER_PRESET_MAP.size).toBe(4);

    for (const mode of AUDIO_IMPULSE_DECLICK_RESTORER_MODES) {
      expect(sanitizeAudioImpulseDeclickRestorerMode(mode)).toBe(mode);
      expect(getAudioImpulseDeclickRestorerModeLabel(mode).length).toBeGreaterThan(3);
    }
    expect(sanitizeAudioImpulseDeclickRestorerMode('invalid-mode')).toBe('vinyl-crackle-declick');
    expect(sanitizeAudioImpulseDeclickRestorerMode('__proto__')).toBe('vinyl-crackle-declick');

    for (const preset of AUDIO_IMPULSE_DECLICK_RESTORER_PRESETS) {
      expect(Object.isFrozen(preset)).toBe(true);
      expect(Object.isFrozen(preset.config)).toBe(true);
      expect(preset.description.length).toBeGreaterThan(40);
      expect(getAudioImpulseDeclickRestorerPresetById(preset.id)).toBe(preset);
    }

    expect(getAudioImpulseDeclickRestorerPresetById('unknown-preset')).toBeNull();
    expect(getAudioImpulseDeclickRestorerPresetById('__proto__')).toBeNull();
    expect(getAudioImpulseDeclickRestorerPresetById('constructor')).toBeNull();
    expect(getAudioImpulseDeclickRestorerPresetById('toString')).toBeNull();
    expect(getAudioImpulseDeclickRestorerPresetById('prototype')).toBeNull();
    expect(getAudioImpulseDeclickRestorerPresetById(null)).toBeNull();
  });

  it('sanitizes NaN/Infinity/out-of-range inputs and preserves exact bit-identical non-mutating bypass', () => {
    const sanitized = sanitizeAudioImpulseDeclickRestorerConfig({
      enabled: true,
      mode: 'constructor' as never,
      impulseSensitivity: Number.NaN,
      clickWidthMs: 999,
      crackleSuppression: -40,
      interpolationOrder: 9,
      spliceCrossfadeMs: Number.POSITIVE_INFINITY,
      airPreservation: 180,
      dryWetMix: -5,
      auditionDeltaClicks: false,
    });

    expect(Object.isFrozen(sanitized)).toBe(true);
    expect(sanitized.mode).toBe('vinyl-crackle-declick');
    expect(sanitized.impulseSensitivity).toBe(
      AUDIO_IMPULSE_DECLICK_RESTORER_LIMITS.impulseSensitivity.default,
    );
    expect(sanitized.clickWidthMs).toBe(12);
    expect(sanitized.crackleSuppression).toBe(0);
    expect(sanitized.interpolationOrder).toBe(5);
    expect(sanitized.spliceCrossfadeMs).toBe(
      AUDIO_IMPULSE_DECLICK_RESTORER_LIMITS.spliceCrossfadeMs.default,
    );
    expect(sanitized.airPreservation).toBe(100);
    expect(sanitized.dryWetMix).toBe(0);
    expect(isAudioImpulseDeclickRestorerBypassed(sanitized)).toBe(true);

    const bypass = createBypassAudioImpulseDeclickRestorerConfig();
    expect(isAudioImpulseDeclickRestorerBypassed(bypass)).toBe(true);
    expect(buildAudioImpulseDeclickRestorerFiltergraph(bypass)).toBe('anull');
    expect(summarizeAudioImpulseDeclickRestorerConfig(bypass)).toBe(
      'Bypass (impulse de-clicker off)',
    );

    const { left, right } = makeVinylClickStereoBuffers(128);
    const origL = new Float32Array(left);
    const origR = new Float32Array(right);

    const res = processAudioImpulseDeclickRestorerStereo(left, right, bypass);
    expect(Object.isFrozen(res)).toBe(true);
    expect(res.bypassed).toBe(true);
    expect(res.left).not.toBe(left);
    expect(res.right).not.toBe(right);
    expect(Array.from(res.left)).toEqual(Array.from(origL));
    expect(Array.from(res.right)).toEqual(Array.from(origR));
    expect(Array.from(left)).toEqual(Array.from(origL));
    expect(Array.from(right)).toEqual(Array.from(origR));
  });

  it('detects and interpolates vinyl clicks deterministically with <= 0.99 ceiling and delta audition support', () => {
    const { left, right } = makeVinylClickStereoBuffers(512);
    const origL = new Float32Array(left);
    const origR = new Float32Array(right);

    const preset = getAudioImpulseDeclickRestorerPresetById('vinyl-lp-archival')!;
    const run1 = processAudioImpulseDeclickRestorerStereo(left, right, preset.config, 48000);
    const run2 = processAudioImpulseDeclickRestorerStereo(left, right, preset.config, 48000);

    expect(Array.from(run1.left)).toEqual(Array.from(run2.left));
    expect(Array.from(run1.right)).toEqual(Array.from(run2.right));
    expect(Array.from(left)).toEqual(Array.from(origL));
    expect(Array.from(right)).toEqual(Array.from(origR));

    expect(run1.bypassed).toBe(false);
    expect(run1.detectedClicks).toBeGreaterThan(0);
    expect(run1.impulseDetectionRatePerSec).toBeGreaterThan(0);
    expect(run1.estimatedSnrImprovementDb).toBeGreaterThan(0);
    expect(run1.peakAbs).toBeLessThanOrEqual(AUDIO_IMPULSE_DECLICK_RESTORER_MAX_SAMPLE_PEAK);

    // Click peak at index 40 should be significantly reduced vs original 0.95 spike
    expect(Math.abs(run1.left[40])).toBeLessThan(0.55);

    // Delta audition isolates removed click energy
    const deltaRun = processAudioImpulseDeclickRestorerStereo(
      left,
      right,
      { ...preset.config, auditionDeltaClicks: true },
      48000,
    );
    expect(deltaRun.bypassed).toBe(false);
    expect(Math.abs(deltaRun.left[40])).toBeGreaterThan(0.3);
    expect(deltaRun.peakAbs).toBeLessThanOrEqual(AUDIO_IMPULSE_DECLICK_RESTORER_MAX_SAMPLE_PEAK);

    for (const mode of AUDIO_IMPULSE_DECLICK_RESTORER_MODES) {
      const modeRes = processAudioImpulseDeclickRestorerStereo(left, right, {
        ...preset.config,
        mode,
      });
      expect(modeRes.bypassed).toBe(false);
      expect(modeRes.peakAbs).toBeLessThanOrEqual(AUDIO_IMPULSE_DECLICK_RESTORER_MAX_SAMPLE_PEAK);
      expect(modeRes.detectedClicks).toBeGreaterThan(0);
    }
  });

  it('produces deterministic frozen telemetry, FFmpeg filtergraph, WebAudio graph descriptor, and summary', () => {
    const preset = getAudioImpulseDeclickRestorerPresetById('shellac-78rpm-rescue')!;
    const t1 = analyzeAudioImpulseDeclickRestorerTelemetry(preset.config);
    const t2 = analyzeAudioImpulseDeclickRestorerTelemetry(preset.config);

    expect(Object.isFrozen(t1)).toBe(true);
    expect(t1).toEqual(t2);
    expect(t1.detectedClicks).toBeGreaterThan(0);
    expect(t1.impulseDetectionRatePerSec).toBeGreaterThan(0);
    expect(t1.spectralPreservationScore).toBeGreaterThan(50);
    expect(t1.estimatedSnrImprovementDb).toBeGreaterThan(0);
    expect(t1.auditioningDelta).toBe(false);

    const bypassTel = analyzeAudioImpulseDeclickRestorerTelemetry(
      createBypassAudioImpulseDeclickRestorerConfig(),
    );
    expect(Object.isFrozen(bypassTel)).toBe(true);
    expect(bypassTel.detectedClicks).toBe(0);
    expect(bypassTel.estimatedSnrImprovementDb).toBe(0);

    const fg = buildAudioImpulseDeclickRestorerFiltergraph(preset.config);
    expect(fg).toContain('adeclick=');
    expect(fg).toContain('highshelf=f=10000');
    expect(fg).toContain('alimiter=limit=0.99:level=false');

    const graph = buildAudioImpulseDeclickRestorerWebAudioGraph(preset.config);
    expect(Object.isFrozen(graph)).toBe(true);
    expect(graph).toHaveLength(4);
    expect(graph[0].params.frequencyHz).toBe(45);
    expect(graph[1].active).toBe(true);

    const summary = summarizeAudioImpulseDeclickRestorerConfig({
      ...preset.config,
      auditionDeltaClicks: true,
    });
    expect(summary).toContain('78 RPM Shellac');
    expect(summary).toContain('Sens 84%');
    expect(summary).toContain('Width 5.5 ms');
    expect(summary).toContain('Crackle 78%');
    expect(summary).toContain('Order 5');
    expect(summary).toContain('Delta Audition');
  });
});
