import { describe, expect, it } from 'vitest';
import {
  AUDIO_ROTARY_SPEAKER_CABINET_LIMITS,
  AUDIO_ROTARY_SPEAKER_CABINET_MODES,
  AUDIO_ROTARY_SPEAKER_CABINET_PRESETS,
  AUDIO_ROTARY_SPEAKER_CABINET_PRESET_MAP,
  analyzeAudioRotarySpeakerCabinetTelemetry,
  buildAudioRotarySpeakerCabinetFiltergraph,
  createBypassAudioRotarySpeakerCabinetConfig,
  getAudioRotarySpeakerCabinetModeLabel,
  getAudioRotarySpeakerCabinetPresetById,
  isAudioRotarySpeakerCabinetBypassed,
  processAudioRotarySpeakerCabinetStereo,
  sanitizeAudioRotarySpeakerCabinetConfig,
  sanitizeAudioRotarySpeakerCabinetMode,
  summarizeAudioRotarySpeakerCabinetConfig,
} from '@/lib/audioRotarySpeakerCabinetEngine';

function createDualToneStereoBuffer(length: number, sampleRate: number) {
  const left = new Float32Array(length);
  const right = new Float32Array(length);
  for (let i = 0; i < length; i++) {
    const t = i / sampleRate;
    // Combine bass drum fundamental (140 Hz) + horn harmonic (2100 Hz)
    const sample = 0.42 * Math.sin(2 * Math.PI * 140 * t) + 0.36 * Math.sin(2 * Math.PI * 2100 * t);
    left[i] = sample;
    right[i] = sample;
  }
  return { left, right };
}

describe('Pro-NLE Phase 133 — Audio Broadcast Rotary Speaker Cabinet, Dual-Rotor Doppler & Tube Preamp Engine', () => {
  it('freezes all constants, modes, presets, and enforces prototype-safe ReadonlyMap preset lookup', () => {
    expect(Object.isFrozen(AUDIO_ROTARY_SPEAKER_CABINET_MODES)).toBe(true);
    expect(Object.isFrozen(AUDIO_ROTARY_SPEAKER_CABINET_LIMITS)).toBe(true);
    expect(Object.isFrozen(AUDIO_ROTARY_SPEAKER_CABINET_PRESETS)).toBe(true);
    expect(AUDIO_ROTARY_SPEAKER_CABINET_MODES).toEqual([
      'classic-leslie-122',
      'chorale-warm-organ',
      'tremolo-fast-horn',
      'studio-tube-cabinet',
    ]);
    expect(AUDIO_ROTARY_SPEAKER_CABINET_PRESETS).toHaveLength(4);
    expect(AUDIO_ROTARY_SPEAKER_CABINET_PRESET_MAP.size).toBe(4);

    for (const preset of AUDIO_ROTARY_SPEAKER_CABINET_PRESETS) {
      expect(Object.isFrozen(preset)).toBe(true);
      expect(Object.isFrozen(preset.config)).toBe(true);
      expect(getAudioRotarySpeakerCabinetPresetById(preset.id)).toBe(preset);
    }

    // Prototype-pollution & unknown key guards
    expect(getAudioRotarySpeakerCabinetPresetById('__proto__')).toBeNull();
    expect(getAudioRotarySpeakerCabinetPresetById('constructor')).toBeNull();
    expect(getAudioRotarySpeakerCabinetPresetById('toString')).toBeNull();
    expect(getAudioRotarySpeakerCabinetPresetById('prototype')).toBeNull();
    expect(getAudioRotarySpeakerCabinetPresetById('non-existent-preset')).toBeNull();
    expect(getAudioRotarySpeakerCabinetPresetById(null)).toBeNull();

    // Switch-validated mode sanitization & labels
    expect(sanitizeAudioRotarySpeakerCabinetMode('tremolo-fast-horn')).toBe('tremolo-fast-horn');
    expect(sanitizeAudioRotarySpeakerCabinetMode('__proto__')).toBe('classic-leslie-122');
    expect(getAudioRotarySpeakerCabinetModeLabel('classic-leslie-122')).toBe('Classic 122');
    expect(getAudioRotarySpeakerCabinetModeLabel('chorale-warm-organ')).toBe('Chorale Warm');
    expect(getAudioRotarySpeakerCabinetModeLabel('tremolo-fast-horn')).toBe('Tremolo Fast');
    expect(getAudioRotarySpeakerCabinetModeLabel('studio-tube-cabinet')).toBe('Studio Tube Cab');
  });

  it('sanitizes out-of-range/NaN/Infinity inputs and preserves exact bit-identical non-mutating bypass', () => {
    const sanitized = sanitizeAudioRotarySpeakerCabinetConfig({
      enabled: true,
      mode: 'unknown-mode' as never,
      hornRateHz: Number.POSITIVE_INFINITY,
      drumRateHz: -50,
      crossoverHz: 99999,
      dopplerDepth: Number.NaN,
      tubeDrive: 5,
      stereoMicSpread: -2,
      cabinetResonance: 99,
      dryWetMix: 1.8,
      outputTrimDb: 42,
    });

    expect(Object.isFrozen(sanitized)).toBe(true);
    expect(sanitized.mode).toBe('classic-leslie-122');
    expect(sanitized.hornRateHz).toBe(0.8); // fallback on Infinity
    expect(sanitized.drumRateHz).toBe(0.2);
    expect(sanitized.crossoverHz).toBe(1600);
    expect(sanitized.dopplerDepth).toBe(0.55); // fallback on NaN
    expect(sanitized.tubeDrive).toBe(1);
    expect(sanitized.stereoMicSpread).toBe(0);
    expect(sanitized.cabinetResonance).toBe(1);
    expect(sanitized.dryWetMix).toBe(1);
    expect(sanitized.outputTrimDb).toBe(6);

    const bypass = createBypassAudioRotarySpeakerCabinetConfig();
    expect(isAudioRotarySpeakerCabinetBypassed(bypass)).toBe(true);
    expect(buildAudioRotarySpeakerCabinetFiltergraph(bypass)).toBe('anull');
    expect(summarizeAudioRotarySpeakerCabinetConfig(bypass)).toBe(
      'Bypass (rotary speaker cabinet off)',
    );

    const { left, right } = createDualToneStereoBuffer(1024, 48000);
    const leftCopy = new Float32Array(left);
    const rightCopy = new Float32Array(right);

    const out = processAudioRotarySpeakerCabinetStereo(left, right, 48000, bypass);
    expect(Object.isFrozen(out)).toBe(true);
    expect(out.bypassed).toBe(true);
    expect(out.left).not.toBe(left);
    expect(out.right).not.toBe(right);
    expect(Array.from(out.left)).toEqual(Array.from(leftCopy));
    expect(Array.from(out.right)).toEqual(Array.from(rightCopy));
    // Source buffers untouched
    expect(Array.from(left)).toEqual(Array.from(leftCopy));
    expect(Array.from(right)).toEqual(Array.from(rightCopy));

    // Empty buffer handling
    const emptyOut = processAudioRotarySpeakerCabinetStereo(
      new Float32Array(0),
      new Float32Array(0),
      48000,
      AUDIO_ROTARY_SPEAKER_CABINET_PRESETS[0].config,
    );
    expect(emptyOut.bypassed).toBe(true);
    expect(emptyOut.left.length).toBe(0);
  });

  it('produces deterministic dual-rotor Doppler stereo width, warm tube overdrive, and obeys <= 0.99 soft-knee ceiling', () => {
    const sampleRate = 48000;
    const { left, right } = createDualToneStereoBuffer(4800, sampleRate);
    const leftSnap = new Float32Array(left);
    const rightSnap = new Float32Array(right);

    const gospelPreset = getAudioRotarySpeakerCabinetPresetById('gospel-fast-tremolo')!;
    const outA = processAudioRotarySpeakerCabinetStereo(left, right, sampleRate, gospelPreset.config);
    const outB = processAudioRotarySpeakerCabinetStereo(left, right, sampleRate, gospelPreset.config);

    // Deterministic output & non-mutating input
    expect(outA.bypassed).toBe(false);
    expect(Array.from(outA.left)).toEqual(Array.from(outB.left));
    expect(Array.from(outA.right)).toEqual(Array.from(outB.right));
    expect(Array.from(left)).toEqual(Array.from(leftSnap));
    expect(Array.from(right)).toEqual(Array.from(rightSnap));

    // Quadrature stereo mic spread creates real L/R difference from identical mono input
    expect(outA.stereoDifferenceDb).toBeGreaterThan(-30);
    expect(outA.stereoCorrelation).toBeLessThan(0.99);
    expect(outA.peakAbs).toBeLessThanOrEqual(0.99);

    // Extreme overdrive + +6 dB trim must still strictly respect <= 0.99 soft-knee ceiling
    const hotLeft = new Float32Array(2048).fill(0.95);
    const hotRight = new Float32Array(2048).fill(-0.95);
    const hotOut = processAudioRotarySpeakerCabinetStereo(hotLeft, hotRight, sampleRate, {
      enabled: true,
      mode: 'studio-tube-cabinet',
      hornRateHz: 8.5,
      drumRateHz: 6.5,
      crossoverHz: 800,
      dopplerDepth: 1,
      tubeDrive: 1,
      stereoMicSpread: 1,
      cabinetResonance: 1,
      dryWetMix: 1,
      outputTrimDb: 6,
    });
    expect(hotOut.peakAbs).toBeLessThanOrEqual(0.99);
    for (let i = 0; i < hotOut.left.length; i++) {
      expect(Number.isFinite(hotOut.left[i])).toBe(true);
      expect(Number.isFinite(hotOut.right[i])).toBe(true);
      expect(Math.abs(hotOut.left[i])).toBeLessThanOrEqual(0.99);
      expect(Math.abs(hotOut.right[i])).toBeLessThanOrEqual(0.99);
    }
  });

  it('produces frozen telemetry, bounded FFmpeg filtergraph, and concise summary strings', () => {
    const preset = getAudioRotarySpeakerCabinetPresetById('vintage-tube-cabinet')!;
    const telemetry = analyzeAudioRotarySpeakerCabinetTelemetry(preset.config);
    expect(Object.isFrozen(telemetry)).toBe(true);
    expect(telemetry.active).toBe(true);
    expect(telemetry.mode).toBe('studio-tube-cabinet');
    expect(telemetry.hornRpm).toBe(126);
    expect(telemetry.drumRpm).toBe(93);
    expect(telemetry.crossoverHz).toBe(750);
    expect(telemetry.dopplerCentsPeak).toBeGreaterThan(0);
    expect(telemetry.tubeHarmonicDrivePct).toBe(76);
    expect(telemetry.stereoWidthPct).toBe(72);
    expect(telemetry.cabinetResonanceDb).toBeGreaterThan(0);
    expect(telemetry.effectiveWetPct).toBe(88);

    const graph = buildAudioRotarySpeakerCabinetFiltergraph(preset.config);
    expect(graph).toContain('highpass=f=');
    expect(graph).toContain('lowpass=f=');
    expect(graph).toContain('vibrato=f=');
    expect(graph).toContain('apulsator=mode=sine:hz=');
    expect(graph).toContain('stereotools=mlev=');
    expect(graph).toContain('alimiter=limit=0.99:level=false');
    expect(graph).not.toMatch(/[;`$<>]/);

    const summary = summarizeAudioRotarySpeakerCabinetConfig(preset.config);
    expect(summary).toContain('Studio Tube Cab');
    expect(summary).toContain('Horn 2.10Hz / Drum 1.55Hz');
    expect(summary).toContain('Xover 750Hz');
    expect(summary).toContain('Tube 76%');
    expect(summary).toContain('Mix 88%');
  });
});
