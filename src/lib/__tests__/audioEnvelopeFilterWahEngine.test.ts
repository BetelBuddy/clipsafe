import { describe, expect, it } from 'vitest';
import {
  AUDIO_ENVELOPE_FILTER_WAH_MODES,
  AUDIO_ENVELOPE_FILTER_WAH_PRESET_MAP,
  AUDIO_ENVELOPE_FILTER_WAH_PRESETS,
  DEFAULT_AUDIO_ENVELOPE_FILTER_WAH_CONFIG,
  analyzeAudioEnvelopeFilterWahTelemetry,
  buildAudioEnvelopeFilterWahFiltergraph,
  createBypassAudioEnvelopeFilterWahConfig,
  getAudioEnvelopeFilterWahModeLabel,
  getAudioEnvelopeFilterWahPresetById,
  normalizeAudioEnvelopeFilterWahConfig,
  normalizeAudioEnvelopeFilterWahMode,
  processAudioEnvelopeFilterWahStereo,
  summarizeAudioEnvelopeFilterWahConfig,
} from '@/lib/audioEnvelopeFilterWahEngine';

function createDynamicBurstStereo(
  sampleRate = 48000,
  frameCount = 4800,
): { left: Float32Array; right: Float32Array } {
  const left = new Float32Array(frameCount);
  const right = new Float32Array(frameCount);
  for (let i = 0; i < frameCount; i += 1) {
    const t = i / sampleRate;
    // Percussive envelope bursts to exercise envelope follower sweep
    const env = i < 2400 ? Math.exp(-((i % 800) / 260)) : 0.35;
    const harmonic =
      0.5 * Math.sin(2 * Math.PI * 220 * t) +
      0.3 * Math.sin(2 * Math.PI * 660 * t) +
      0.2 * Math.sin(2 * Math.PI * 1320 * t);
    left[i] = harmonic * env;
    right[i] =
      (0.5 * Math.sin(2 * Math.PI * 220 * t + 0.3) +
        0.3 * Math.sin(2 * Math.PI * 880 * t) +
        0.2 * Math.sin(2 * Math.PI * 1760 * t)) *
      env;
  }
  return { left, right };
}

describe('Pro-NLE Phase 97 — Audio Stereo Auto-Wah, Envelope Filter & Dynamic Resonance Sweeper Engine', () => {
  it('exposes 4 deeply frozen presets, ReadonlyMap backing, and prototype-safe preset lookup', () => {
    expect(AUDIO_ENVELOPE_FILTER_WAH_PRESETS).toHaveLength(4);
    expect(AUDIO_ENVELOPE_FILTER_WAH_MODES).toHaveLength(4);
    expect(Object.isFrozen(AUDIO_ENVELOPE_FILTER_WAH_PRESETS)).toBe(true);
    expect(Object.isFrozen(AUDIO_ENVELOPE_FILTER_WAH_MODES)).toBe(true);
    expect(Object.isFrozen(DEFAULT_AUDIO_ENVELOPE_FILTER_WAH_CONFIG)).toBe(true);
    expect(AUDIO_ENVELOPE_FILTER_WAH_PRESET_MAP.size).toBe(4);

    for (const preset of AUDIO_ENVELOPE_FILTER_WAH_PRESETS) {
      expect(Object.isFrozen(preset)).toBe(true);
      expect(Object.isFrozen(preset.config)).toBe(true);
      expect(preset.description.length).toBeGreaterThan(20);
      expect(getAudioEnvelopeFilterWahPresetById(preset.id)).toBe(preset);
      expect(AUDIO_ENVELOPE_FILTER_WAH_PRESET_MAP.get(preset.id)).toBe(preset);
    }

    // Prototype pollution / invalid key safety
    expect(getAudioEnvelopeFilterWahPresetById('__proto__')).toBeNull();
    expect(getAudioEnvelopeFilterWahPresetById('constructor')).toBeNull();
    expect(getAudioEnvelopeFilterWahPresetById('toString')).toBeNull();
    expect(getAudioEnvelopeFilterWahPresetById('valueOf')).toBeNull();
    expect(getAudioEnvelopeFilterWahPresetById('unknown-preset')).toBeNull();
    expect(getAudioEnvelopeFilterWahPresetById(null)).toBeNull();
    expect(getAudioEnvelopeFilterWahPresetById(123)).toBeNull();
  });

  it('normalizes and clamps finite config values safely, handling NaN/Infinity/out-of-range inputs', () => {
    expect(normalizeAudioEnvelopeFilterWahConfig(null)).toBe(
      DEFAULT_AUDIO_ENVELOPE_FILTER_WAH_CONFIG,
    );
    expect(normalizeAudioEnvelopeFilterWahMode('__proto__')).toBe('funk-auto-wah');
    expect(getAudioEnvelopeFilterWahModeLabel('funk-auto-wah')).toBe('Funk Auto-Wah');
    expect(getAudioEnvelopeFilterWahModeLabel('vocal-bandpass-sweep')).toBe(
      'Vocal Bandpass Sweep',
    );
    expect(getAudioEnvelopeFilterWahModeLabel('sub-bass-lowpass-env')).toBe(
      'Sub-Bass Low-Pass Env',
    );
    expect(getAudioEnvelopeFilterWahModeLabel('lfo-resonant-morph')).toBe('LFO Resonant Morph');

    const clamped = normalizeAudioEnvelopeFilterWahConfig({
      enabled: true,
      mode: 'invalid-mode' as unknown as 'funk-auto-wah',
      sensitivity: 999,
      baseFreqHz: 10,
      resonanceQ: 50,
      attackMs: -5,
      releaseMs: 9000,
      mix: 150,
    });

    expect(Object.isFrozen(clamped)).toBe(true);
    expect(clamped.enabled).toBe(true);
    expect(clamped.mode).toBe('funk-auto-wah');
    expect(clamped.sensitivity).toBe(100);
    expect(clamped.baseFreqHz).toBe(100);
    expect(clamped.resonanceQ).toBe(12);
    expect(clamped.attackMs).toBe(1);
    expect(clamped.releaseMs).toBe(500);
    expect(clamped.mix).toBe(100);

    const nanRecovered = normalizeAudioEnvelopeFilterWahConfig({
      enabled: true,
      sensitivity: Number.NaN,
      baseFreqHz: Number.POSITIVE_INFINITY,
      resonanceQ: Number.NEGATIVE_INFINITY,
      attackMs: Number.NaN,
      releaseMs: Number.POSITIVE_INFINITY,
      mix: Number.NaN,
    });
    expect(nanRecovered.sensitivity).toBe(DEFAULT_AUDIO_ENVELOPE_FILTER_WAH_CONFIG.sensitivity);
    expect(nanRecovered.baseFreqHz).toBe(DEFAULT_AUDIO_ENVELOPE_FILTER_WAH_CONFIG.baseFreqHz);
    expect(nanRecovered.resonanceQ).toBe(DEFAULT_AUDIO_ENVELOPE_FILTER_WAH_CONFIG.resonanceQ);
    expect(nanRecovered.attackMs).toBe(DEFAULT_AUDIO_ENVELOPE_FILTER_WAH_CONFIG.attackMs);
    expect(nanRecovered.releaseMs).toBe(DEFAULT_AUDIO_ENVELOPE_FILTER_WAH_CONFIG.releaseMs);
    expect(nanRecovered.mix).toBe(DEFAULT_AUDIO_ENVELOPE_FILTER_WAH_CONFIG.mix);
  });

  it('guarantees exact bit-identical non-mutating bypass when disabled or mix === 0', () => {
    const { left, right } = createDynamicBurstStereo(48000, 1024);
    const origLeft = new Float32Array(left);
    const origRight = new Float32Array(right);

    const bypassRes = processAudioEnvelopeFilterWahStereo(
      left,
      right,
      48000,
      createBypassAudioEnvelopeFilterWahConfig(),
    );

    expect(bypassRes.bypassed).toBe(true);
    expect(bypassRes.left).not.toBe(left);
    expect(bypassRes.right).not.toBe(right);
    expect(Array.from(bypassRes.left)).toEqual(Array.from(origLeft));
    expect(Array.from(bypassRes.right)).toEqual(Array.from(origRight));
    expect(Array.from(left)).toEqual(Array.from(origLeft));
    expect(Array.from(right)).toEqual(Array.from(origRight));
    expect(bypassRes.telemetry.bypassed).toBe(true);
    expect(bypassRes.telemetry.envelopeActivityPct).toBe(0);

    const zeroMixRes = processAudioEnvelopeFilterWahStereo(left, right, 48000, {
      enabled: true,
      mode: 'vocal-bandpass-sweep',
      mix: 0,
    });
    expect(zeroMixRes.bypassed).toBe(true);
    expect(Array.from(zeroMixRes.left)).toEqual(Array.from(origLeft));
    expect(Array.from(zeroMixRes.right)).toEqual(Array.from(origRight));
  });

  it('runs deterministic planar Float32 stereo DSP across all 4 modes with non-mutation and <= 0.99 soft ceiling', () => {
    const { left, right } = createDynamicBurstStereo(48000, 4800);
    const origLeft = new Float32Array(left);
    const origRight = new Float32Array(right);

    // Hot signal to verify soft ceiling <= 0.99 even at max Q=12 and high sensitivity
    const hotLeft = new Float32Array(2048);
    const hotRight = new Float32Array(2048);
    for (let i = 0; i < 2048; i += 1) {
      hotLeft[i] = 1.8 * Math.sin((2 * Math.PI * 440 * i) / 48000);
      hotRight[i] = 1.8 * Math.cos((2 * Math.PI * 440 * i) / 48000);
    }

    for (const preset of AUDIO_ENVELOPE_FILTER_WAH_PRESETS) {
      const resA = processAudioEnvelopeFilterWahStereo(left, right, 48000, preset.config);
      const resB = processAudioEnvelopeFilterWahStereo(left, right, 48000, preset.config);

      expect(resA.bypassed).toBe(false);
      expect(Object.isFrozen(resA)).toBe(true);
      expect(Object.isFrozen(resA.telemetry)).toBe(true);
      expect(resA.telemetry.activeMode).toBe(preset.config.mode);
      expect(resA.telemetry.estimatedPeakCutoffHz).toBeGreaterThanOrEqual(
        preset.config.baseFreqHz,
      );
      expect(resA.telemetry.estimatedPeakCutoffHz).toBeLessThan(48000 * 0.42);
      expect(resA.telemetry.envelopeActivityPct).toBeGreaterThan(0);
      expect(resA.telemetry.ceilingSafe).toBe(true);

      // Bit-identical determinism across repeated runs
      expect(Array.from(resA.left)).toEqual(Array.from(resB.left));
      expect(Array.from(resA.right)).toEqual(Array.from(resB.right));

      // Verify input was never mutated
      expect(Array.from(left)).toEqual(Array.from(origLeft));
      expect(Array.from(right)).toEqual(Array.from(origRight));

      // Verify hot signal respects <= 0.99 soft ceiling with zero NaNs
      const hotRes = processAudioEnvelopeFilterWahStereo(hotLeft, hotRight, 48000, {
        ...preset.config,
        resonanceQ: 12,
        sensitivity: 100,
        mix: 100,
      });
      for (let i = 0; i < hotRes.left.length; i += 1) {
        expect(Number.isFinite(hotRes.left[i])).toBe(true);
        expect(Number.isFinite(hotRes.right[i])).toBe(true);
        expect(Math.abs(hotRes.left[i])).toBeLessThanOrEqual(0.99);
        expect(Math.abs(hotRes.right[i])).toBeLessThanOrEqual(0.99);
      }
      expect(hotRes.telemetry.ceilingSafe).toBe(true);
    }

    const telemetryOnly = analyzeAudioEnvelopeFilterWahTelemetry(
      left,
      right,
      48000,
      AUDIO_ENVELOPE_FILTER_WAH_PRESETS[0].config,
    );
    expect(telemetryOnly.activeMode).toBe('funk-auto-wah');
    expect(telemetryOnly.bypassed).toBe(false);
    expect(telemetryOnly.inputPeakDbfs).toBeGreaterThan(-40);
    expect(telemetryOnly.outputRmsDbfs).toBeGreaterThan(-96);
  });

  it('builds deterministic FFmpeg filtergraphs and human-readable summaries', () => {
    expect(
      buildAudioEnvelopeFilterWahFiltergraph(createBypassAudioEnvelopeFilterWahConfig()),
    ).toBe('anull');
    expect(summarizeAudioEnvelopeFilterWahConfig(createBypassAudioEnvelopeFilterWahConfig())).toBe(
      'Bypass (dry stereo signal)',
    );

    const funkPreset = getAudioEnvelopeFilterWahPresetById('classic-funk-envelope');
    const lowpassPreset = getAudioEnvelopeFilterWahPresetById('warm-synth-lowpass');
    const vocalPreset = getAudioEnvelopeFilterWahPresetById('talking-vocal-wah');
    const lfoPreset = getAudioEnvelopeFilterWahPresetById('slow-ambient-sweep');

    expect(funkPreset).not.toBeNull();
    expect(lowpassPreset).not.toBeNull();
    expect(vocalPreset).not.toBeNull();
    expect(lfoPreset).not.toBeNull();

    const funkGraph = buildAudioEnvelopeFilterWahFiltergraph(funkPreset!.config);
    expect(funkGraph).toContain('bandpass=f=');
    expect(funkGraph).toContain('alimiter=limit=0.99:level=false');

    const lowpassGraph = buildAudioEnvelopeFilterWahFiltergraph(lowpassPreset!.config);
    expect(lowpassGraph).toContain('lowpass=f=');
    expect(lowpassGraph).toContain('alimiter=limit=0.99:level=false');

    const vocalGraph = buildAudioEnvelopeFilterWahFiltergraph(vocalPreset!.config);
    expect(vocalGraph).toContain('bandpass=f=');
    expect(vocalGraph).toContain('csg=1');
    expect(vocalGraph).toContain('alimiter=limit=0.99:level=false');

    const lfoGraph = buildAudioEnvelopeFilterWahFiltergraph(lfoPreset!.config);
    expect(lfoGraph).toContain('bandpass=f=');
    expect(lfoGraph).toContain('lowpass=f=');
    expect(lfoGraph).toContain('alimiter=limit=0.99:level=false');

    const funkSummary = summarizeAudioEnvelopeFilterWahConfig(funkPreset!.config);
    expect(funkSummary).toContain('Funk Auto-Wah');
    expect(funkSummary).toContain('380 Hz');
    expect(funkSummary).toContain('Q 5.5');
    expect(funkSummary).toContain('Sens 75%');
    expect(funkSummary).toContain('Env 8/120 ms');
    expect(funkSummary).toContain('Mix 85%');
  });
});
