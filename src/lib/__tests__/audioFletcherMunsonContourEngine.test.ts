import { describe, expect, it } from 'vitest';
import {
  AUDIO_FLETCHER_MUNSON_CONTOUR_LIMITS,
  AUDIO_FLETCHER_MUNSON_CONTOUR_MAX_SAMPLE_PEAK,
  AUDIO_FLETCHER_MUNSON_CONTOUR_MODES,
  AUDIO_FLETCHER_MUNSON_CONTOUR_PRESETS,
  AUDIO_FLETCHER_MUNSON_CONTOUR_PRESET_MAP,
  analyzeAudioFletcherMunsonContourTelemetry,
  buildAudioFletcherMunsonContourFiltergraph,
  createBypassAudioFletcherMunsonContourConfig,
  getAudioFletcherMunsonContourModeLabel,
  getAudioFletcherMunsonContourPresetById,
  isAudioFletcherMunsonContourBypassed,
  processAudioFletcherMunsonContourStereo,
  sanitizeAudioFletcherMunsonContourConfig,
  summarizeAudioFletcherMunsonContourConfig,
} from '@/lib/audioFletcherMunsonContourEngine';

function makeTestStereoTone(length: number, freqHz: number, sampleRate = 48000, amp = 0.45): {
  left: Float32Array;
  right: Float32Array;
} {
  const left = new Float32Array(length);
  const right = new Float32Array(length);
  for (let i = 0; i < length; i += 1) {
    const t = i / sampleRate;
    left[i] = Math.sin(2 * Math.PI * freqHz * t) * amp;
    right[i] = Math.cos(2 * Math.PI * freqHz * t) * amp;
  }
  return { left, right };
}

function rms(buf: Float32Array, start = 256): number {
  let sum = 0;
  let count = 0;
  for (let i = start; i < buf.length; i += 1) {
    const s = buf[i] ?? 0;
    sum += s * s;
    count += 1;
  }
  return count > 0 ? Math.sqrt(sum / count) : 0;
}

describe('Pro-NLE Phase 147 — Audio Fletcher-Munson Equal-Loudness Contour & Reference Monitor Calibration Engine', () => {
  it('exposes deeply frozen constants, 4 modes, 4 rich studio presets, and prototype-safe ReadonlyMap lookups', () => {
    expect(Object.isFrozen(AUDIO_FLETCHER_MUNSON_CONTOUR_LIMITS)).toBe(true);
    expect(Object.isFrozen(AUDIO_FLETCHER_MUNSON_CONTOUR_MODES)).toBe(true);
    expect(AUDIO_FLETCHER_MUNSON_CONTOUR_MODES).toHaveLength(4);
    expect(Object.isFrozen(AUDIO_FLETCHER_MUNSON_CONTOUR_PRESETS)).toBe(true);
    expect(AUDIO_FLETCHER_MUNSON_CONTOUR_PRESETS).toHaveLength(4);
    expect(AUDIO_FLETCHER_MUNSON_CONTOUR_PRESET_MAP.size).toBe(4);

    for (const mode of AUDIO_FLETCHER_MUNSON_CONTOUR_MODES) {
      expect(getAudioFletcherMunsonContourModeLabel(mode).length).toBeGreaterThan(5);
    }

    const descriptions = new Set<string>();
    for (const preset of AUDIO_FLETCHER_MUNSON_CONTOUR_PRESETS) {
      expect(Object.isFrozen(preset)).toBe(true);
      expect(Object.isFrozen(preset.config)).toBe(true);
      expect(preset.description.length).toBeGreaterThan(40);
      descriptions.add(preset.description);
      expect(getAudioFletcherMunsonContourPresetById(preset.id)).toBe(preset);
    }
    expect(descriptions.size).toBe(4);

    // Prototype-safe null returns for unknown / prototype keys
    expect(getAudioFletcherMunsonContourPresetById('__proto__')).toBeNull();
    expect(getAudioFletcherMunsonContourPresetById('constructor')).toBeNull();
    expect(getAudioFletcherMunsonContourPresetById('toString')).toBeNull();
    expect(getAudioFletcherMunsonContourPresetById('prototype')).toBeNull();
    expect(getAudioFletcherMunsonContourPresetById('nonexistent-preset')).toBeNull();
    expect(getAudioFletcherMunsonContourPresetById(42)).toBeNull();
  });

  it('sanitizes out-of-range/non-finite inputs and guarantees exact bit-identical non-mutating bypass', () => {
    const sanitized = sanitizeAudioFletcherMunsonContourConfig({
      enabled: true,
      mode: 'invalid-mode' as unknown as 'iso226-loudness-comp',
      referenceSplDb: Number.NaN,
      listeningSplDb: -999,
      contourStrength: Number.POSITIVE_INFINITY,
      roomBoundaryTrimDb: -50,
      tweeterTiltDb: 99,
      midPresenceDb: -99,
      mix: 250,
    });
    expect(Object.isFrozen(sanitized)).toBe(true);
    expect(sanitized.mode).toBe('iso226-loudness-comp');
    expect(sanitized.referenceSplDb).toBe(85);
    expect(sanitized.listeningSplDb).toBe(45);
    expect(sanitized.contourStrength).toBe(100);
    expect(sanitized.roomBoundaryTrimDb).toBe(-12);
    expect(sanitized.tweeterTiltDb).toBe(6);
    expect(sanitized.midPresenceDb).toBe(-4);
    expect(sanitized.mix).toBe(100);

    const bypassConfig = createBypassAudioFletcherMunsonContourConfig();
    expect(isAudioFletcherMunsonContourBypassed(bypassConfig)).toBe(true);
    expect(isAudioFletcherMunsonContourBypassed({ ...bypassConfig, enabled: true, mix: 0 })).toBe(
      true,
    );

    const { left, right } = makeTestStereoTone(1024, 120);
    const origL = new Float32Array(left);
    const origR = new Float32Array(right);

    const bypassRes = processAudioFletcherMunsonContourStereo(left, right, bypassConfig, 48000);
    expect(Object.isFrozen(bypassRes)).toBe(true);
    expect(bypassRes.bypassed).toBe(true);
    expect(bypassRes.left).not.toBe(left);
    expect(bypassRes.right).not.toBe(right);
    expect(Array.from(bypassRes.left)).toEqual(Array.from(origL));
    expect(Array.from(bypassRes.right)).toEqual(Array.from(origR));
    expect(Array.from(left)).toEqual(Array.from(origL));
    expect(Array.from(right)).toEqual(Array.from(origR));
    expect(buildAudioFletcherMunsonContourFiltergraph(bypassConfig)).toBe('anull');
    expect(summarizeAudioFletcherMunsonContourConfig(bypassConfig)).toBe(
      'Bypass (Fletcher-Munson contour off)',
    );
  });

  it('applies deterministic ISO 226 low-bass & high-presence contour boosts at low SPL while respecting <= 0.99 ceiling', () => {
    const lateNight = getAudioFletcherMunsonContourPresetById('late-night-60db-contour');
    expect(lateNight).not.toBeNull();

    // Low 65 Hz tone should receive noticeable Fletcher-Munson bass lift at 60 dB vs 85 dB ref
    const bassTone = makeTestStereoTone(2048, 65, 48000, 0.25);
    const run1 = processAudioFletcherMunsonContourStereo(
      bassTone.left,
      bassTone.right,
      lateNight!.config,
      48000,
    );
    const run2 = processAudioFletcherMunsonContourStereo(
      bassTone.left,
      bassTone.right,
      lateNight!.config,
      48000,
    );

    expect(run1.bypassed).toBe(false);
    expect(run1.splDeltaDb).toBe(25);
    expect(run1.lowContourGainDb).toBeGreaterThan(4);
    expect(run1.highContourGainDb).toBeGreaterThan(2);
    expect(rms(run1.left)).toBeGreaterThan(rms(bassTone.left) * 1.2);
    // Deterministic repeatability
    expect(Array.from(run1.left)).toEqual(Array.from(run2.left));
    expect(Array.from(run1.right)).toEqual(Array.from(run2.right));

    // Hot 0.98 signal must remain strictly <= 0.99 soft-knee ceiling
    const hot = makeTestStereoTone(2048, 70, 48000, 0.98);
    const hotOut = processAudioFletcherMunsonContourStereo(
      hot.left,
      hot.right,
      lateNight!.config,
      48000,
    );
    expect(hotOut.peakAbs).toBeLessThanOrEqual(AUDIO_FLETCHER_MUNSON_CONTOUR_MAX_SAMPLE_PEAK);
    for (let i = 0; i < hotOut.left.length; i += 1) {
      expect(Math.abs(hotOut.left[i] ?? 0)).toBeLessThanOrEqual(
        AUDIO_FLETCHER_MUNSON_CONTOUR_MAX_SAMPLE_PEAK + 1e-6,
      );
      expect(Math.abs(hotOut.right[i] ?? 0)).toBeLessThanOrEqual(
        AUDIO_FLETCHER_MUNSON_CONTOUR_MAX_SAMPLE_PEAK + 1e-6,
      );
    }
  });

  it('produces frozen telemetry, bounded FFmpeg filtergraphs, and concise summaries across all presets', () => {
    for (const preset of AUDIO_FLETCHER_MUNSON_CONTOUR_PRESETS) {
      const telemetry = analyzeAudioFletcherMunsonContourTelemetry(preset.config);
      expect(Object.isFrozen(telemetry)).toBe(true);
      expect(telemetry.active).toBe(true);
      expect(Number.isFinite(telemetry.lowContourGainDb)).toBe(true);
      expect(Number.isFinite(telemetry.highContourGainDb)).toBe(true);

      const fg = buildAudioFletcherMunsonContourFiltergraph(preset.config);
      expect(fg).not.toBe('anull');
      expect(fg).toContain('alimiter=limit=0.99');
      expect(fg).not.toMatch(/[;`$()]/);

      const summary = summarizeAudioFletcherMunsonContourConfig(preset.config);
      expect(summary).toContain('dB');
      expect(summary).toContain('Mix');
    }
  });
});
