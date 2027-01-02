/**
 * Pro-NLE Phase 113 — Audio Stereo Harmonic Sub-Bass Tightener,
 * Phase-Aligned Low-End Sculptor & Club Mono-Sub Engine Unit Tests.
 */
import { describe, expect, it } from 'vitest';
import {
  AUDIO_PHASE_ALIGNED_SUB_SCULPTOR_MODES,
  AUDIO_PHASE_ALIGNED_SUB_SCULPTOR_PRESETS,
  AUDIO_PHASE_ALIGNED_SUB_SCULPTOR_PRESET_MAP,
  DEFAULT_AUDIO_PHASE_ALIGNED_SUB_SCULPTOR_CONFIG,
  analyzeAudioPhaseAlignedSubSculptorTelemetry,
  buildAudioPhaseAlignedSubSculptorFiltergraph,
  createBypassAudioPhaseAlignedSubSculptorConfig,
  getAudioPhaseAlignedSubSculptorModeLabel,
  getAudioPhaseAlignedSubSculptorPresetById,
  isAudioPhaseAlignedSubSculptorMode,
  processAudioPhaseAlignedSubSculptorStereo,
  sanitizeAudioPhaseAlignedSubSculptorConfig,
  summarizeAudioPhaseAlignedSubSculptorConfig,
} from '@/lib/audioPhaseAlignedSubSculptorEngine';

function createStereoTone(
  length: number,
  sampleRate: number,
  freqHz: number,
  ampL: number,
  ampR: number,
  phaseOffsetRad = 0,
): { left: Float32Array; right: Float32Array } {
  const left = new Float32Array(length);
  const right = new Float32Array(length);
  for (let i = 0; i < length; i++) {
    const t = i / sampleRate;
    left[i] = ampL * Math.sin(2 * Math.PI * freqHz * t);
    right[i] = ampR * Math.sin(2 * Math.PI * freqHz * t + phaseOffsetRad);
  }
  return { left, right };
}

function computeRms(buf: Float32Array, start = 0): number {
  let sum = 0;
  const count = Math.max(1, buf.length - start);
  for (let i = start; i < buf.length; i++) {
    sum += buf[i] * buf[i];
  }
  return Math.sqrt(sum / count);
}

describe('Pro-NLE Phase 113 — Audio Phase-Aligned Sub-Bass Sculptor & Club Mono-Sub Engine', () => {
  it('deeply freezes constants/presets and provides prototype-safe ReadonlyMap preset lookup', () => {
    expect(Object.isFrozen(AUDIO_PHASE_ALIGNED_SUB_SCULPTOR_MODES)).toBe(true);
    expect(AUDIO_PHASE_ALIGNED_SUB_SCULPTOR_MODES).toHaveLength(4);
    expect(Object.isFrozen(DEFAULT_AUDIO_PHASE_ALIGNED_SUB_SCULPTOR_CONFIG)).toBe(true);
    expect(Object.isFrozen(AUDIO_PHASE_ALIGNED_SUB_SCULPTOR_PRESETS)).toBe(true);
    expect(AUDIO_PHASE_ALIGNED_SUB_SCULPTOR_PRESETS).toHaveLength(4);
    expect(AUDIO_PHASE_ALIGNED_SUB_SCULPTOR_PRESET_MAP.size).toBe(4);

    for (const preset of AUDIO_PHASE_ALIGNED_SUB_SCULPTOR_PRESETS) {
      expect(Object.isFrozen(preset)).toBe(true);
      expect(Object.isFrozen(preset.config)).toBe(true);
      expect(getAudioPhaseAlignedSubSculptorPresetById(preset.id)).toBe(preset);
    }

    // Prototype pollution / unknown key resistance
    expect(getAudioPhaseAlignedSubSculptorPresetById('__proto__')).toBeNull();
    expect(getAudioPhaseAlignedSubSculptorPresetById('constructor')).toBeNull();
    expect(getAudioPhaseAlignedSubSculptorPresetById('toString')).toBeNull();
    expect(getAudioPhaseAlignedSubSculptorPresetById('nonexistent-preset')).toBeNull();
    expect(getAudioPhaseAlignedSubSculptorPresetById(null)).toBeNull();
    expect(getAudioPhaseAlignedSubSculptorPresetById(42)).toBeNull();

    // Switch-validated modes
    for (const mode of AUDIO_PHASE_ALIGNED_SUB_SCULPTOR_MODES) {
      expect(isAudioPhaseAlignedSubSculptorMode(mode)).toBe(true);
      expect(getAudioPhaseAlignedSubSculptorModeLabel(mode).length).toBeGreaterThan(3);
    }
    expect(isAudioPhaseAlignedSubSculptorMode('__proto__')).toBe(false);
    expect(isAudioPhaseAlignedSubSculptorMode('unknown')).toBe(false);
  });

  it('strictly clamps finite config bounds and falls back on NaN/Infinity/invalid mode', () => {
    const sanitized = sanitizeAudioPhaseAlignedSubSculptorConfig({
      enabled: true,
      mode: '__proto__' as never,
      crossoverHz: 9999,
      subRumbleHpfHz: -10,
      monoSubWidthPct: 250,
      subGainDb: -99,
      harmonicWarmthPct: Number.NaN,
      phaseShiftDeg: Number.POSITIVE_INFINITY,
      mix: -20,
    });

    expect(Object.isFrozen(sanitized)).toBe(true);
    expect(sanitized.enabled).toBe(true);
    expect(sanitized.mode).toBe('club-mono-sub');
    expect(sanitized.crossoverHz).toBe(250);
    expect(sanitized.subRumbleHpfHz).toBe(15);
    expect(sanitized.monoSubWidthPct).toBe(100);
    expect(sanitized.subGainDb).toBe(-12);
    expect(sanitized.harmonicWarmthPct).toBe(35);
    expect(sanitized.phaseShiftDeg).toBe(0);
    expect(sanitized.mix).toBe(0);

    const upper = sanitizeAudioPhaseAlignedSubSculptorConfig({
      crossoverHz: 10,
      subRumbleHpfHz: 120,
      monoSubWidthPct: -5,
      subGainDb: 50,
      harmonicWarmthPct: 180,
      phaseShiftDeg: -360,
      mix: 150,
    });
    expect(upper.crossoverHz).toBe(40);
    expect(upper.subRumbleHpfHz).toBe(60);
    expect(upper.monoSubWidthPct).toBe(0);
    expect(upper.subGainDb).toBe(12);
    expect(upper.harmonicWarmthPct).toBe(100);
    expect(upper.phaseShiftDeg).toBe(-180);
    expect(upper.mix).toBe(100);
  });

  it('performs exact bit-identical non-mutating bypass when disabled or mix === 0', () => {
    const { left, right } = createStereoTone(1024, 48000, 60, 0.5, -0.3);
    const leftSnapshot = new Float32Array(left);
    const rightSnapshot = new Float32Array(right);

    const bypassCfg = createBypassAudioPhaseAlignedSubSculptorConfig();
    const resDisabled = processAudioPhaseAlignedSubSculptorStereo(left, right, 48000, bypassCfg);
    expect(resDisabled.bypassed).toBe(true);
    expect(resDisabled.telemetry.bypassed).toBe(true);
    expect(Array.from(resDisabled.left)).toEqual(Array.from(leftSnapshot));
    expect(Array.from(resDisabled.right)).toEqual(Array.from(rightSnapshot));
    expect(Array.from(left)).toEqual(Array.from(leftSnapshot));
    expect(Array.from(right)).toEqual(Array.from(rightSnapshot));

    const resZeroMix = processAudioPhaseAlignedSubSculptorStereo(left, right, 48000, {
      enabled: true,
      mode: 'club-mono-sub',
      mix: 0,
    });
    expect(resZeroMix.bypassed).toBe(true);
    expect(Array.from(resZeroMix.left)).toEqual(Array.from(leftSnapshot));
    expect(Array.from(resZeroMix.right)).toEqual(Array.from(rightSnapshot));
  });

  it('collapses wide stereo sub-bass below crossover to mono while preserving high-band stereo width', () => {
    const sr = 48000;
    const len = 4800;
    // Wide 60 Hz sub-bass (L=0.45, R=0.05) + wide 4 kHz high tone (L=0.25, R=-0.25)
    const sub = createStereoTone(len, sr, 60, 0.45, 0.05);
    const high = createStereoTone(len, sr, 4000, 0.25, -0.25);

    const subMonoRes = processAudioPhaseAlignedSubSculptorStereo(sub.left, sub.right, sr, {
      enabled: true,
      mode: 'club-mono-sub',
      crossoverHz: 140,
      subRumbleHpfHz: 20,
      monoSubWidthPct: 0,
      subGainDb: 0,
      harmonicWarmthPct: 0,
      phaseShiftDeg: 0,
      mix: 100,
    });

    // After crossover settling, L-R difference on pure 60 Hz tone should be dramatically reduced
    const inDiff = new Float32Array(len);
    const outDiff = new Float32Array(len);
    for (let i = 0; i < len; i++) {
      inDiff[i] = sub.left[i] - sub.right[i];
      outDiff[i] = subMonoRes.left[i] - subMonoRes.right[i];
    }
    expect(computeRms(outDiff, 1200)).toBeLessThan(computeRms(inDiff, 1200) * 0.25);
    expect(subMonoRes.telemetry.subMonoCoherencePct).toBeGreaterThan(99);

    // High-frequency stereo signal (4 kHz) remains wide (out-of-phase L/R preserved)
    const highRes = processAudioPhaseAlignedSubSculptorStereo(high.left, high.right, sr, {
      enabled: true,
      mode: 'club-mono-sub',
      crossoverHz: 110,
      subRumbleHpfHz: 28,
      monoSubWidthPct: 0,
      subGainDb: 0,
      harmonicWarmthPct: 0,
      phaseShiftDeg: 0,
      mix: 100,
    });
    const highOutDiff = new Float32Array(len);
    for (let i = 0; i < len; i++) {
      highOutDiff[i] = highRes.left[i] - highRes.right[i];
    }
    expect(computeRms(highOutDiff, 1200)).toBeGreaterThan(0.3);
  });

  it('attenuates subsonic rumble, rotates phase deterministically, adds harmonic warmth, and enforces <= 0.99 ceiling', () => {
    const sr = 48000;
    const len = 4800;

    // 1. Subsonic rumble HPF attenuates 12 Hz infrasonic energy
    const rumble = createStereoTone(len, sr, 12, 0.5, 0.5);
    const hpfRes = processAudioPhaseAlignedSubSculptorStereo(rumble.left, rumble.right, sr, {
      enabled: true,
      mode: 'vinyl-sub-filter',
      crossoverHz: 140,
      subRumbleHpfHz: 55,
      monoSubWidthPct: 0,
      subGainDb: 0,
      harmonicWarmthPct: 0,
      phaseShiftDeg: 0,
      mix: 100,
    });
    expect(computeRms(hpfRes.left, 2000)).toBeLessThan(computeRms(rumble.left, 2000) * 0.4);

    // 2. Phase alignment rotation produces distinct waveforms for 0 deg vs -60 deg vs 180 deg
    const sub60 = createStereoTone(len, sr, 60, 0.4, 0.4);
    const p0 = processAudioPhaseAlignedSubSculptorStereo(sub60.left, sub60.right, sr, {
      enabled: true,
      mode: 'tight-kick-punch',
      crossoverHz: 120,
      subRumbleHpfHz: 20,
      monoSubWidthPct: 0,
      subGainDb: 0,
      harmonicWarmthPct: 0,
      phaseShiftDeg: 0,
      mix: 100,
    });
    const pNeg60 = processAudioPhaseAlignedSubSculptorStereo(sub60.left, sub60.right, sr, {
      enabled: true,
      mode: 'tight-kick-punch',
      crossoverHz: 120,
      subRumbleHpfHz: 20,
      monoSubWidthPct: 0,
      subGainDb: 0,
      harmonicWarmthPct: 0,
      phaseShiftDeg: -60,
      mix: 100,
    });
    let maxPhaseDelta = 0;
    for (let i = 1000; i < len; i++) {
      const d = Math.abs(p0.left[i] - pNeg60.left[i]);
      if (d > maxPhaseDelta) maxPhaseDelta = d;
    }
    expect(maxPhaseDelta).toBeGreaterThan(0.05);

    // 3. Hot input + +12 dB sub gain + 100% harmonic warmth still strictly respects <= 0.99 ceiling
    const hot = createStereoTone(len, sr, 55, 0.95, 0.95);
    const hotRes = processAudioPhaseAlignedSubSculptorStereo(hot.left, hot.right, sr, {
      enabled: true,
      mode: 'warm-harmonic-lows',
      crossoverHz: 150,
      subRumbleHpfHz: 20,
      monoSubWidthPct: 0,
      subGainDb: 12,
      harmonicWarmthPct: 100,
      phaseShiftDeg: 30,
      mix: 100,
    });
    for (let i = 0; i < len; i++) {
      expect(Number.isFinite(hotRes.left[i])).toBe(true);
      expect(Number.isFinite(hotRes.right[i])).toBe(true);
      expect(Math.abs(hotRes.left[i])).toBeLessThanOrEqual(0.99);
      expect(Math.abs(hotRes.right[i])).toBeLessThanOrEqual(0.99);
    }
    expect(hotRes.telemetry.ceilingSafe).toBe(true);
    expect(hotRes.telemetry.peakCeilingLinear).toBeLessThanOrEqual(0.99);

    // Deterministic telemetry helper matches stereo processor telemetry
    const telemetry = analyzeAudioPhaseAlignedSubSculptorTelemetry(
      hot.left,
      hot.right,
      sr,
      hotRes.config,
    );
    expect(Object.isFrozen(telemetry)).toBe(true);
    expect(telemetry).toEqual(hotRes.telemetry);
  });

  it('builds deterministic FFmpeg filtergraphs and concise config summaries', () => {
    expect(
      buildAudioPhaseAlignedSubSculptorFiltergraph(createBypassAudioPhaseAlignedSubSculptorConfig()),
    ).toBe('anull');
    expect(
      summarizeAudioPhaseAlignedSubSculptorConfig(createBypassAudioPhaseAlignedSubSculptorConfig()),
    ).toBe('Bypass (flat low-end)');

    const clubPreset = getAudioPhaseAlignedSubSculptorPresetById('club-pa-mono-sub');
    expect(clubPreset).not.toBeNull();
    const graph = buildAudioPhaseAlignedSubSculptorFiltergraph(clubPreset!.config);
    expect(graph).toContain('highpass=f=30:poles=2');
    expect(graph).toContain('bass=g=');
    expect(graph).toContain('stereotools=');
    expect(graph).toContain('alimiter=limit=0.99:level=false');

    const summary = summarizeAudioPhaseAlignedSubSculptorConfig(clubPreset!.config);
    expect(summary).toContain('Club Mono Sub');
    expect(summary).toContain('Xover 115 Hz');
    expect(summary).toContain('HPF 30 Hz');
    expect(summary).toContain('Width 0%');
    expect(summary).toContain('Gain +3.0 dB');
    expect(summary).toContain('Warmth 35%');
    expect(summary).toContain('Phase 0°');
    expect(summary).toContain('Mix 100%');
  });
});
