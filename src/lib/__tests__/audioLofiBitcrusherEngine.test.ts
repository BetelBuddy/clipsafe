import { describe, expect, it } from 'vitest';
import {
  AUDIO_LOFI_BITCRUSHER_PRESET_MAP,
  AUDIO_LOFI_BITCRUSHER_PRESETS,
  DEFAULT_AUDIO_LOFI_BITCRUSHER_CONFIG,
  analyzeAudioLofiBitcrusherTelemetry,
  buildAudioLofiBitcrusherFiltergraph,
  createBypassAudioLofiBitcrusherConfig,
  getAudioLofiBitcrusherModeLabel,
  getAudioLofiBitcrusherPresetById,
  normalizeAudioLofiBitcrusherMode,
  processAudioLofiBitcrusherStereo,
  sanitizeAudioLofiBitcrusherConfig,
  summarizeAudioLofiBitcrusherConfig,
} from '@/lib/audioLofiBitcrusherEngine';

function makeSineStereo(
  frames: number,
  sampleRate: number,
  freqHz = 440,
  amplitude = 0.5,
): { left: Float32Array; right: Float32Array } {
  const left = new Float32Array(frames);
  const right = new Float32Array(frames);
  for (let i = 0; i < frames; i += 1) {
    const t = i / sampleRate;
    left[i] = Math.sin(2 * Math.PI * freqHz * t) * amplitude;
    right[i] = Math.sin(2 * Math.PI * (freqHz * 1.25) * t + 0.4) * amplitude;
  }
  return { left, right };
}

describe('Pro-NLE Phase 91 — Pure Zero-Dep Audio Lo-Fi Bitcrusher & Vinyl Crackle Engine', () => {
  it('exposes 4 deeply frozen presets with prototype-safe ReadonlyMap lookup', () => {
    expect(AUDIO_LOFI_BITCRUSHER_PRESETS).toHaveLength(4);
    expect(Object.isFrozen(AUDIO_LOFI_BITCRUSHER_PRESETS)).toBe(true);
    expect(Object.isFrozen(DEFAULT_AUDIO_LOFI_BITCRUSHER_CONFIG)).toBe(true);
    expect(AUDIO_LOFI_BITCRUSHER_PRESET_MAP.size).toBe(4);

    for (const preset of AUDIO_LOFI_BITCRUSHER_PRESETS) {
      expect(Object.isFrozen(preset)).toBe(true);
      expect(Object.isFrozen(preset.config)).toBe(true);
      expect(getAudioLofiBitcrusherPresetById(preset.id)).toBe(preset);
    }

    // Prototype pollution / unknown key safety
    expect(getAudioLofiBitcrusherPresetById('__proto__')).toBeNull();
    expect(getAudioLofiBitcrusherPresetById('constructor')).toBeNull();
    expect(getAudioLofiBitcrusherPresetById('toString')).toBeNull();
    expect(getAudioLofiBitcrusherPresetById('hasOwnProperty')).toBeNull();
    expect(getAudioLofiBitcrusherPresetById('non-existent')).toBeNull();
    expect(getAudioLofiBitcrusherPresetById('')).toBeNull();
    expect(getAudioLofiBitcrusherPresetById(null)).toBeNull();
    expect(getAudioLofiBitcrusherPresetById(undefined)).toBeNull();
  });

  it('clamps non-finite and out-of-range config values and validates modes via switch', () => {
    expect(normalizeAudioLofiBitcrusherMode('retro-8bit-crush')).toBe('retro-8bit-crush');
    expect(normalizeAudioLofiBitcrusherMode('lofi-vinyl-warmth')).toBe('lofi-vinyl-warmth');
    expect(normalizeAudioLofiBitcrusherMode('telephone-bandpass')).toBe('telephone-bandpass');
    expect(normalizeAudioLofiBitcrusherMode('tape-hiss-dust')).toBe('tape-hiss-dust');
    expect(normalizeAudioLofiBitcrusherMode('__proto__')).toBe('retro-8bit-crush');

    expect(getAudioLofiBitcrusherModeLabel('retro-8bit-crush')).toBe('Retro 8-Bit Crush');
    expect(getAudioLofiBitcrusherModeLabel('lofi-vinyl-warmth')).toBe('Lo-Fi Vinyl Warmth');
    expect(getAudioLofiBitcrusherModeLabel('telephone-bandpass')).toBe('Telephone Bandpass');
    expect(getAudioLofiBitcrusherModeLabel('tape-hiss-dust')).toBe('Tape Hiss & Dust');

    const clampedHigh = sanitizeAudioLofiBitcrusherConfig({
      enabled: true,
      mode: 'lofi-vinyl-warmth',
      bitDepth: 99,
      downsampleFactor: 100,
      crackleAmount: 500,
      hissAmount: 250,
      toneLowpassHz: 99999,
      mix: 200,
    });
    expect(Object.isFrozen(clampedHigh)).toBe(true);
    expect(clampedHigh.bitDepth).toBe(16);
    expect(clampedHigh.downsampleFactor).toBe(16);
    expect(clampedHigh.crackleAmount).toBe(100);
    expect(clampedHigh.hissAmount).toBe(100);
    expect(clampedHigh.toneLowpassHz).toBe(18000);
    expect(clampedHigh.mix).toBe(100);

    const clampedLow = sanitizeAudioLofiBitcrusherConfig({
      enabled: true,
      bitDepth: -5,
      downsampleFactor: 0,
      crackleAmount: -10,
      hissAmount: -20,
      toneLowpassHz: 50,
      mix: -1,
    });
    expect(clampedLow.bitDepth).toBe(4);
    expect(clampedLow.downsampleFactor).toBe(1);
    expect(clampedLow.crackleAmount).toBe(0);
    expect(clampedLow.hissAmount).toBe(0);
    expect(clampedLow.toneLowpassHz).toBe(1200);
    expect(clampedLow.mix).toBe(0);

    const nonFinite = sanitizeAudioLofiBitcrusherConfig({
      enabled: true,
      bitDepth: Number.NaN,
      downsampleFactor: Number.POSITIVE_INFINITY,
      crackleAmount: Number.NEGATIVE_INFINITY,
      hissAmount: Number.NaN,
      toneLowpassHz: Number.NaN,
      mix: Number.POSITIVE_INFINITY,
    });
    expect(nonFinite.bitDepth).toBe(DEFAULT_AUDIO_LOFI_BITCRUSHER_CONFIG.bitDepth);
    expect(nonFinite.downsampleFactor).toBe(DEFAULT_AUDIO_LOFI_BITCRUSHER_CONFIG.downsampleFactor);
    expect(nonFinite.crackleAmount).toBe(DEFAULT_AUDIO_LOFI_BITCRUSHER_CONFIG.crackleAmount);
    expect(nonFinite.hissAmount).toBe(DEFAULT_AUDIO_LOFI_BITCRUSHER_CONFIG.hissAmount);
    expect(nonFinite.toneLowpassHz).toBe(DEFAULT_AUDIO_LOFI_BITCRUSHER_CONFIG.toneLowpassHz);
    expect(nonFinite.mix).toBe(DEFAULT_AUDIO_LOFI_BITCRUSHER_CONFIG.mix);
  });

  it('performs exact bit-identical non-mutating bypass when disabled or mix === 0', () => {
    const { left, right } = makeSineStereo(512, 48000);
    const origL = new Float32Array(left);
    const origR = new Float32Array(right);

    const res1 = processAudioLofiBitcrusherStereo(
      left,
      right,
      48000,
      createBypassAudioLofiBitcrusherConfig(),
    );
    expect(res1.bypassed).toBe(true);
    expect(res1.telemetry.bypassed).toBe(true);
    expect(res1.telemetry.crackleImpulseCount).toBe(0);
    expect(res1.left).not.toBe(left);
    expect(res1.right).not.toBe(right);
    expect(Array.from(res1.left)).toEqual(Array.from(origL));
    expect(Array.from(res1.right)).toEqual(Array.from(origR));
    expect(Array.from(left)).toEqual(Array.from(origL));
    expect(Array.from(right)).toEqual(Array.from(origR));

    const res2 = processAudioLofiBitcrusherStereo(left, right, 48000, {
      enabled: true,
      mode: 'retro-8bit-crush',
      bitDepth: 4,
      downsampleFactor: 8,
      crackleAmount: 100,
      hissAmount: 100,
      mix: 0,
    });
    expect(res2.bypassed).toBe(true);
    expect(Array.from(res2.left)).toEqual(Array.from(origL));
    expect(Array.from(res2.right)).toEqual(Array.from(origR));
  });

  it('runs deterministic Mulberry32 vinyl crackle & hiss, quantizes/decimates, and protects Float32 ceiling (<= 0.99)', () => {
    const { left, right } = makeSineStereo(2048, 48000, 320, 0.75);
    const origL = new Float32Array(left);
    const origR = new Float32Array(right);

    const vinylPreset = getAudioLofiBitcrusherPresetById('vinyl-dust-crackle')!;
    const runA = processAudioLofiBitcrusherStereo(left, right, 48000, vinylPreset.config);
    const runB = processAudioLofiBitcrusherStereo(left, right, 48000, vinylPreset.config);

    expect(runA.bypassed).toBe(false);
    expect(Object.isFrozen(runA)).toBe(true);
    expect(Object.isFrozen(runA.telemetry)).toBe(true);
    // 100% deterministic repeatability (zero Math.random())
    expect(Array.from(runA.left)).toEqual(Array.from(runB.left));
    expect(Array.from(runA.right)).toEqual(Array.from(runB.right));
    expect(runA.telemetry.crackleImpulseCount).toBe(runB.telemetry.crackleImpulseCount);
    expect(runA.telemetry.effectiveSampleRateHz).toBe(24000);
    expect(runA.telemetry.quantizationLevels).toBe(16384);
    expect(runA.telemetry.ceilingSafe).toBe(true);
    // Non-mutating inputs
    expect(Array.from(left)).toEqual(Array.from(origL));
    expect(Array.from(right)).toEqual(Array.from(origR));

    // Stress test: extreme overdrive + NaN/Infinity input samples remain finite and <= 0.99
    const stressL = new Float32Array(512).fill(3.5);
    const stressR = new Float32Array(512).fill(-4.2);
    stressL[10] = Number.NaN;
    stressL[20] = Number.POSITIVE_INFINITY;
    stressR[30] = Number.NEGATIVE_INFINITY;

    const stressRes = processAudioLofiBitcrusherStereo(stressL, stressR, 48000, {
      enabled: true,
      mode: 'telephone-bandpass',
      bitDepth: 4,
      downsampleFactor: 8,
      crackleAmount: 100,
      hissAmount: 100,
      toneLowpassHz: 2400,
      mix: 100,
    });
    for (let i = 0; i < stressRes.left.length; i += 1) {
      expect(Number.isFinite(stressRes.left[i])).toBe(true);
      expect(Number.isFinite(stressRes.right[i])).toBe(true);
      expect(Math.abs(stressRes.left[i])).toBeLessThanOrEqual(0.99);
      expect(Math.abs(stressRes.right[i])).toBeLessThanOrEqual(0.99);
    }
    expect(stressRes.telemetry.ceilingSafe).toBe(true);
  });

  it('produces deterministic telemetry, FFmpeg filtergraphs, and human-readable summaries', () => {
    const { left, right } = makeSineStereo(1024, 48000);

    expect(buildAudioLofiBitcrusherFiltergraph(createBypassAudioLofiBitcrusherConfig())).toBe(
      'anull',
    );
    expect(summarizeAudioLofiBitcrusherConfig(createBypassAudioLofiBitcrusherConfig())).toBe(
      'Bypass (dry bitcrusher/lo-fi)',
    );

    const sampler = getAudioLofiBitcrusherPresetById('classic-12bit-sampler')!;
    const samplerGraph = buildAudioLofiBitcrusherFiltergraph(sampler.config);
    expect(samplerGraph).toBe(
      'acrusher=bits=12:mode=lin:samples=3:mix=0.7,lowpass=f=9500:p=1,alimiter=limit=0.99:level=false',
    );
    expect(summarizeAudioLofiBitcrusherConfig(sampler.config)).toBe(
      'Retro 8-Bit Crush · 12-bit · 3× SR · Crackle 8% · Hiss 12% · LP 9500 Hz · Mix 70%',
    );

    const amRadio = getAudioLofiBitcrusherPresetById('am-radio-voice')!;
    const amGraph = buildAudioLofiBitcrusherFiltergraph(amRadio.config);
    expect(amGraph).toContain('acrusher=bits=8:mode=lin:samples=5:mix=0.85');
    expect(amGraph).toContain('highpass=f=340:p=1');
    expect(amGraph).toContain('lowpass=f=2800:p=1');
    expect(amGraph).toContain('alimiter=limit=0.99:level=false');

    const telemetry = analyzeAudioLofiBitcrusherTelemetry(left, right, 48000, amRadio.config);
    expect(telemetry.bypassed).toBe(false);
    expect(telemetry.effectiveSampleRateHz).toBe(9600);
    expect(telemetry.quantizationLevels).toBe(256);
    expect(telemetry.ceilingSafe).toBe(true);
  });
});
