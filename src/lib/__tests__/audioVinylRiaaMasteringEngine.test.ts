/**
 * Pro-NLE Phase 131 — Audio Vinyl Mastering RIAA Curve, Elliptical Low-End Monoizer
 * & Groove Sibilance Limiter Engine Unit Tests
 */
import { describe, expect, it } from 'vitest';
import {
  AUDIO_VINYL_RIAA_LIMITS,
  AUDIO_VINYL_RIAA_MODES,
  AUDIO_VINYL_RIAA_PRESETS,
  AUDIO_VINYL_RIAA_PRESET_MAP,
  AUDIO_VINYL_RPM_SPEEDS,
  analyzeAudioVinylRiaaTelemetry,
  buildAudioVinylRiaaFiltergraph,
  createBypassAudioVinylRiaaConfig,
  evaluateRiaaCurveDb,
  getAudioVinylRiaaModeLabel,
  getAudioVinylRiaaPresetById,
  isAudioVinylRiaaBypassed,
  processAudioVinylRiaaStereo,
  sanitizeAudioVinylRiaaConfig,
  summarizeAudioVinylRiaaConfig,
} from '@/lib/audioVinylRiaaMasteringEngine';

function createOutOfPhaseBassBuffers(length = 8192, sampleRate = 48000) {
  const left = new Float32Array(length);
  const right = new Float32Array(length);
  for (let i = 0; i < length; i++) {
    const t = i / sampleRate;
    const sub = 0.55 * Math.sin(2 * Math.PI * 55 * t);
    const mid = 0.15 * Math.sin(2 * Math.PI * 1000 * t);
    // Out-of-phase sub-bass (pure vertical excursion) + in-phase 1 kHz mid
    left[i] = mid + sub;
    right[i] = mid - sub;
  }
  return { left, right };
}

function createSibilantBurstBuffers(length = 8192, sampleRate = 48000) {
  const left = new Float32Array(length);
  const right = new Float32Array(length);
  for (let i = 0; i < length; i++) {
    const t = i / sampleRate;
    const sibilance = 0.72 * Math.sin(2 * Math.PI * 7500 * t);
    left[i] = sibilance;
    right[i] = sibilance;
  }
  return { left, right };
}

describe('audioVinylRiaaMasteringEngine (Pro-NLE Phase 131)', () => {
  it('deeply freezes constants, modes, RPM speeds, presets, and provides prototype-safe ReadonlyMap lookup', () => {
    expect(Object.isFrozen(AUDIO_VINYL_RIAA_LIMITS)).toBe(true);
    expect(Object.isFrozen(AUDIO_VINYL_RIAA_MODES)).toBe(true);
    expect(Object.isFrozen(AUDIO_VINYL_RPM_SPEEDS)).toBe(true);
    expect(AUDIO_VINYL_RIAA_MODES).toEqual([
      'riaa-pre-emphasis',
      'riaa-de-emphasis',
      'neumann-hf-comp',
      'dubplate-warm-70s',
      'club-12in-45rpm',
    ]);
    expect(AUDIO_VINYL_RPM_SPEEDS).toEqual([33, 45]);

    expect(Object.isFrozen(AUDIO_VINYL_RIAA_PRESETS)).toBe(true);
    expect(AUDIO_VINYL_RIAA_PRESETS).toHaveLength(4);
    expect(AUDIO_VINYL_RIAA_PRESET_MAP.size).toBe(4);

    for (const preset of AUDIO_VINYL_RIAA_PRESETS) {
      expect(Object.isFrozen(preset)).toBe(true);
      expect(Object.isFrozen(preset.config)).toBe(true);
      expect(preset.description.length).toBeGreaterThan(30);
      expect(getAudioVinylRiaaPresetById(preset.id)).toBe(preset);
    }

    expect(getAudioVinylRiaaPresetById('__proto__')).toBeNull();
    expect(getAudioVinylRiaaPresetById('constructor')).toBeNull();
    expect(getAudioVinylRiaaPresetById('prototype')).toBeNull();
    expect(getAudioVinylRiaaPresetById('toString')).toBeNull();
    expect(getAudioVinylRiaaPresetById('unknown-preset')).toBeNull();
    expect(getAudioVinylRiaaPresetById(null)).toBeNull();

    expect(getAudioVinylRiaaModeLabel('riaa-pre-emphasis')).toBe('RIAA Pre-Emphasis');
    expect(getAudioVinylRiaaModeLabel('riaa-de-emphasis')).toBe('RIAA De-Emphasis');
    expect(getAudioVinylRiaaModeLabel('neumann-hf-comp')).toBe('Neumann HF Comp');
    expect(getAudioVinylRiaaModeLabel('dubplate-warm-70s')).toBe('Warm 70s Dubplate');
    expect(getAudioVinylRiaaModeLabel('club-12in-45rpm')).toBe('Club 12" 45 RPM');
  });

  it('deterministically validates and clamps out-of-range, non-finite, and invalid inputs', () => {
    const sanitized = sanitizeAudioVinylRiaaConfig({
      enabled: true,
      mode: '__proto__' as never,
      curveIntensity: 250,
      monoCutoffHz: 9999,
      sibilanceThresholdDb: -99,
      sibilanceCeilingDb: 12,
      innerGrooveRatio: Number.POSITIVE_INFINITY,
      rpmSpeed: 78 as never,
      dryWetMix: -0.5,
      outputTrimDb: Number.NaN,
    });

    expect(Object.isFrozen(sanitized)).toBe(true);
    expect(sanitized.mode).toBe('riaa-pre-emphasis');
    expect(sanitized.curveIntensity).toBe(100);
    expect(sanitized.monoCutoffHz).toBe(400);
    expect(sanitized.sibilanceThresholdDb).toBe(-30);
    expect(sanitized.sibilanceCeilingDb).toBe(0);
    expect(sanitized.innerGrooveRatio).toBe(0.35);
    expect(sanitized.rpmSpeed).toBe(33);
    expect(sanitized.dryWetMix).toBe(0);
    expect(sanitized.outputTrimDb).toBe(0);
  });

  it('preserves exact bit-identical non-mutating bypass when disabled, mix=0, or empty buffers', () => {
    const { left, right } = createOutOfPhaseBassBuffers(1024);
    const origL = new Float32Array(left);
    const origR = new Float32Array(right);

    const bypassCfg = createBypassAudioVinylRiaaConfig();
    expect(isAudioVinylRiaaBypassed(bypassCfg)).toBe(true);
    expect(summarizeAudioVinylRiaaConfig(bypassCfg)).toBe('Bypass (vinyl RIAA mastering off)');
    expect(buildAudioVinylRiaaFiltergraph(bypassCfg)).toBe('anull');

    const out = processAudioVinylRiaaStereo(left, right, 48000, bypassCfg);
    expect(Object.isFrozen(out)).toBe(true);
    expect(out.bypassed).toBe(true);
    expect(out.lowEndSideReductionDb).toBe(0);
    expect(out.peakSibilanceReductionDb).toBe(0);
    expect(out.left).not.toBe(left);
    expect(out.right).not.toBe(right);
    expect(Array.from(out.left)).toEqual(Array.from(origL));
    expect(Array.from(out.right)).toEqual(Array.from(origR));
    expect(Array.from(left)).toEqual(Array.from(origL));
    expect(Array.from(right)).toEqual(Array.from(origR));

    const empty = processAudioVinylRiaaStereo(
      new Float32Array(0),
      new Float32Array(0),
      48000,
      AUDIO_VINYL_RIAA_PRESETS[0].config,
    );
    expect(empty.bypassed).toBe(true);
    expect(empty.left.length).toBe(0);
  });

  it('evaluates accurate RIAA curves, collapses low-end vertical side energy, and limits HF sibilance', () => {
    // 1 kHz normalization = 0 dB
    expect(evaluateRiaaCurveDb(1000, 'riaa-pre-emphasis', 100)).toBe(0);
    expect(evaluateRiaaCurveDb(1000, 'riaa-de-emphasis', 100)).toBe(0);
    expect(evaluateRiaaCurveDb(100, 'riaa-pre-emphasis', 0)).toBe(0);

    // Canonical RIAA pre-emphasis attenuates 100 Hz (~ -13.1 dB) and boosts 10 kHz (~ +13.7 dB)
    const pre100 = evaluateRiaaCurveDb(100, 'riaa-pre-emphasis', 100);
    const de100 = evaluateRiaaCurveDb(100, 'riaa-de-emphasis', 100);
    const pre10k = evaluateRiaaCurveDb(10000, 'riaa-pre-emphasis', 100);
    const de10k = evaluateRiaaCurveDb(10000, 'riaa-de-emphasis', 100);
    expect(pre100).toBeLessThan(-12);
    expect(pre100).toBeGreaterThan(-14.5);
    expect(pre10k).toBeGreaterThan(12.5);
    expect(pre10k).toBeLessThan(15);
    expect(pre100 + de100).toBeCloseTo(0, 1);
    expect(pre10k + de10k).toBeCloseTo(0, 1);

    // Elliptical low-end monoizer collapses out-of-phase 55 Hz bass Side energy
    const { left: bassL, right: bassR } = createOutOfPhaseBassBuffers(8192, 48000);
    const riaaPreset = getAudioVinylRiaaPresetById('standard-1955-riaa');
    expect(riaaPreset).not.toBeNull();
    const monoOut = processAudioVinylRiaaStereo(bassL, bassR, 48000, riaaPreset!.config);
    expect(monoOut.bypassed).toBe(false);
    expect(monoOut.lowEndSideReductionDb).toBeGreaterThan(3);
    expect(monoOut.peakAbs).toBeLessThanOrEqual(AUDIO_VINYL_RIAA_LIMITS.softKneeCeiling);

    // Groove sibilance limiter catches loud 7.5 kHz bursts
    const { left: sibL, right: sibR } = createSibilantBurstBuffers(8192, 48000);
    const neumannPreset = getAudioVinylRiaaPresetById('neumann-cutting-head');
    const sibOut = processAudioVinylRiaaStereo(sibL, sibR, 48000, neumannPreset!.config);
    expect(sibOut.bypassed).toBe(false);
    expect(sibOut.peakSibilanceReductionDb).toBeGreaterThan(2);
    expect(sibOut.peakAbs).toBeLessThanOrEqual(AUDIO_VINYL_RIAA_LIMITS.softKneeCeiling);
  });

  it('computes deterministic telemetry and builds safe bounded FFmpeg audio filtergraphs', () => {
    const club45 = getAudioVinylRiaaPresetById('modern-club-12in-45rpm')!;
    const lp33 = getAudioVinylRiaaPresetById('standard-1955-riaa')!;

    const tel45 = analyzeAudioVinylRiaaTelemetry(club45.config);
    const tel33 = analyzeAudioVinylRiaaTelemetry(lp33.config);
    expect(Object.isFrozen(tel45)).toBe(true);
    expect(tel45.active).toBe(true);
    expect(tel45.rpmSpeed).toBe(45);
    expect(tel45.grooveWidthHeadroomDb).toBeGreaterThan(tel33.grooveWidthHeadroomDb);
    expect(tel45.estimatedSideDurationMin).toBeLessThan(tel33.estimatedSideDurationMin);

    const fg = buildAudioVinylRiaaFiltergraph(club45.config);
    expect(fg).toContain('highpass=f=');
    expect(fg).toContain('lowpass=f=');
    expect(fg).toContain('equalizer=f=100:');
    expect(fg).toContain('equalizer=f=10000:');
    expect(fg).toContain('extrastereo=m=');
    expect(fg).toContain('deesser=i=');
    expect(fg).toContain('alimiter=limit=');
    expect(fg).not.toMatch(/[;&|`$<>]/);

    const summary = summarizeAudioVinylRiaaConfig(club45.config);
    expect(summary).toContain('Club 12" 45 RPM');
    expect(summary).toContain('45 RPM');
    expect(summary).toContain('Mono <120Hz');
  });
});
