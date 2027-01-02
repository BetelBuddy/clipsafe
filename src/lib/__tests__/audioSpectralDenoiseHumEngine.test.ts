import { describe, expect, it } from 'vitest';
import {
  AUDIO_SPECTRAL_DENOISE_HUM_PRESETS,
  AUDIO_SPECTRAL_DENOISE_HUM_PRESET_MAP,
  buildAudioSpectralDenoiseHumFfmpegFiltergraph,
  createBypassAudioSpectralDenoiseHumConfig,
  getAudioSpectralDenoiseHumPresetById,
  getHumNotchHarmonicsHz,
  normalizeAudioSpectralDenoiseHumConfig,
  processAudioSpectralDenoiseHumChannels,
  processAudioSpectralDenoiseHumMono,
  processAudioSpectralDenoiseHumStereo,
  summarizeAudioSpectralDenoiseHumConfig,
} from '@/lib/audioSpectralDenoiseHumEngine';

const SAMPLE_RATE = 48000;

function generateSine(freqHz: number, length: number, amp = 0.5, sampleRate = SAMPLE_RATE): Float32Array {
  const buf = new Float32Array(length);
  for (let i = 0; i < length; i += 1) {
    buf[i] = amp * Math.sin((2 * Math.PI * freqHz * i) / sampleRate);
  }
  return buf;
}

function measureRms(buf: Float32Array, skipSamples = 0): number {
  let sumSq = 0;
  let count = 0;
  for (let i = skipSamples; i < buf.length; i += 1) {
    const v = buf[i];
    sumSq += v * v;
    count += 1;
  }
  return count > 0 ? Math.sqrt(sumSq / count) : 0;
}

function rmsAttenuationDb(inputRms: number, outputRms: number): number {
  if (inputRms <= 1e-12) return 0;
  return 20 * Math.log10(inputRms / Math.max(outputRms, 1e-12));
}

describe('audioSpectralDenoiseHumEngine (Pro-NLE Phase 73)', () => {
  it('guarantees exact bit-identical bypass identity when disabled or mix === 0 without mutating input', () => {
    const input = new Float32Array([0, 0.25, -0.5, 0.75, -0.99, 0.123456]);
    const snapshot = new Float32Array(input);

    const disabledRes = processAudioSpectralDenoiseHumMono(
      input,
      SAMPLE_RATE,
      createBypassAudioSpectralDenoiseHumConfig(),
    );
    expect(disabledRes.summary.bypassed).toBe(true);
    expect(disabledRes.summary.estimatedAttenuationDb).toBe(0);
    expect(disabledRes.output).not.toBe(input);
    expect(Array.from(disabledRes.output)).toEqual(Array.from(snapshot));
    expect(Array.from(input)).toEqual(Array.from(snapshot));

    const zeroMixRes = processAudioSpectralDenoiseHumMono(input, SAMPLE_RATE, {
      enabled: true,
      mode: 'hum-60hz-notch',
      notchDepth: 100,
      reductionPct: 90,
      mix: 0,
    });
    expect(zeroMixRes.summary.bypassed).toBe(true);
    expect(Array.from(zeroMixRes.output)).toEqual(Array.from(snapshot));
  });

  it('deeply freezes all 4 studio presets and provides prototype-safe ReadonlyMap lookup', () => {
    expect(AUDIO_SPECTRAL_DENOISE_HUM_PRESETS).toHaveLength(4);
    expect(Object.isFrozen(AUDIO_SPECTRAL_DENOISE_HUM_PRESETS)).toBe(true);
    expect(AUDIO_SPECTRAL_DENOISE_HUM_PRESET_MAP.size).toBe(4);

    for (const preset of AUDIO_SPECTRAL_DENOISE_HUM_PRESETS) {
      expect(Object.isFrozen(preset)).toBe(true);
      expect(Object.isFrozen(preset.config)).toBe(true);
      expect(getAudioSpectralDenoiseHumPresetById(preset.id)).toBe(preset);
    }

    expect(getAudioSpectralDenoiseHumPresetById('__proto__')).toBeUndefined();
    expect(getAudioSpectralDenoiseHumPresetById('constructor')).toBeUndefined();
    expect(getAudioSpectralDenoiseHumPresetById('toString')).toBeUndefined();
    expect(getAudioSpectralDenoiseHumPresetById(null)).toBeUndefined();
  });

  it('strongly attenuates 60 Hz fundamental plus 120 Hz & 180 Hz harmonics while preserving 1 kHz dialogue', () => {
    const len = SAMPLE_RATE; // 1 second
    const settle = Math.floor(SAMPLE_RATE * 0.25);
    const preset = getAudioSpectralDenoiseHumPresetById('us-60hz-hum-killer')!;
    const cfg = { ...preset.config, reductionPct: 0 };

    expect(getHumNotchHarmonicsHz(60)).toEqual([60, 120, 180]);

    for (const freq of [60, 120, 180]) {
      const tone = generateSine(freq, len, 0.5);
      const res = processAudioSpectralDenoiseHumMono(tone, SAMPLE_RATE, cfg);
      const attenDb = rmsAttenuationDb(measureRms(tone, settle), measureRms(res.output, settle));
      expect(attenDb).toBeGreaterThan(12);
    }

    // Off-notch 1 kHz voice carrier should remain largely untouched
    const voiceTone = generateSine(1000, len, 0.5);
    const voiceRes = processAudioSpectralDenoiseHumMono(voiceTone, SAMPLE_RATE, cfg);
    const voiceAttenDb = rmsAttenuationDb(
      measureRms(voiceTone, settle),
      measureRms(voiceRes.output, settle),
    );
    expect(voiceAttenDb).toBeLessThan(1.5);
  });

  it('strongly attenuates 50 Hz fundamental plus 100 Hz & 150 Hz harmonics in EU 50 Hz Mains Notch mode', () => {
    const len = SAMPLE_RATE;
    const settle = Math.floor(SAMPLE_RATE * 0.25);
    const preset = getAudioSpectralDenoiseHumPresetById('eu-50hz-mains-notch')!;
    const cfg = { ...preset.config, reductionPct: 0 };

    expect(getHumNotchHarmonicsHz(50)).toEqual([50, 100, 150]);

    for (const freq of [50, 100, 150]) {
      const tone = generateSine(freq, len, 0.5);
      const res = processAudioSpectralDenoiseHumMono(tone, SAMPLE_RATE, cfg);
      const attenDb = rmsAttenuationDb(measureRms(tone, settle), measureRms(res.output, settle));
      expect(attenDb).toBeGreaterThan(12);
    }
  });

  it('attenuates quiet broadband noise floor and high-frequency hiss while keeping loud speech intact', () => {
    const len = SAMPLE_RATE;
    const settle = Math.floor(SAMPLE_RATE * 0.25);

    // Deterministic pseudo-noise at -46 dBFS (amplitude ~0.005)
    const quietNoise = new Float32Array(len);
    let seed = 1337;
    for (let i = 0; i < len; i += 1) {
      seed = (seed * 1664525 + 1013904223) >>> 0;
      const white = (seed / 0xffffffff) * 2 - 1;
      quietNoise[i] = white * 0.005;
    }

    const hissPreset = getAudioSpectralDenoiseHumPresetById('studio-tape-hiss-scrub')!;
    const noiseRes = processAudioSpectralDenoiseHumMono(quietNoise, SAMPLE_RATE, hissPreset.config);
    const noiseAttenDb = rmsAttenuationDb(
      measureRms(quietNoise, settle),
      measureRms(noiseRes.output, settle),
    );
    expect(noiseAttenDb).toBeGreaterThan(10);

    // Loud 1 kHz dialogue (-6 dBFS, amp 0.5) should pass with minimal attenuation
    const loudSpeech = generateSine(1000, len, 0.5);
    const speechRes = processAudioSpectralDenoiseHumMono(loudSpeech, SAMPLE_RATE, hissPreset.config);
    const speechAttenDb = rmsAttenuationDb(
      measureRms(loudSpeech, settle),
      measureRms(speechRes.output, settle),
    );
    expect(speechAttenDb).toBeLessThan(2.0);
  });

  it('builds valid FFmpeg filtergraphs (highpass + bandreject + afftdn) and anull on bypass', () => {
    expect(
      buildAudioSpectralDenoiseHumFfmpegFiltergraph(createBypassAudioSpectralDenoiseHumConfig()),
    ).toBe('anull');

    const us60 = getAudioSpectralDenoiseHumPresetById('us-60hz-hum-killer')!.config;
    const fg60 = buildAudioSpectralDenoiseHumFfmpegFiltergraph(us60);
    expect(fg60).toContain('highpass=f=35:poles=2');
    expect(fg60).toContain('bandreject=f=60:');
    expect(fg60).toContain('bandreject=f=120:');
    expect(fg60).toContain('bandreject=f=180:');
    expect(fg60).toContain('afftdn=');

    const eu50 = getAudioSpectralDenoiseHumPresetById('eu-50hz-mains-notch')!.config;
    const fg50 = buildAudioSpectralDenoiseHumFfmpegFiltergraph(eu50);
    expect(fg50).toContain('bandreject=f=50:');
    expect(fg50).toContain('bandreject=f=100:');
    expect(fg50).toContain('bandreject=f=150:');
  });

  it('clamps extreme/non-finite inputs, handles empty buffers, enforces <= 0.99 soft ceiling, and supports stereo & multi-channel', () => {
    const normalized = normalizeAudioSpectralDenoiseHumConfig({
      enabled: true,
      mode: 'unknown-mode' as unknown as 'voice-denoise',
      notchQ: Number.NaN,
      notchDepth: 999,
      noiseFloorDb: -999,
      reductionPct: -50,
      releaseMs: Number.POSITIVE_INFINITY,
      mix: 150,
    });
    expect(normalized.mode).toBe('voice-denoise');
    expect(normalized.notchQ).toBe(12);
    expect(normalized.notchDepth).toBe(100);
    expect(normalized.noiseFloorDb).toBe(-80);
    expect(normalized.reductionPct).toBe(0);
    expect(normalized.releaseMs).toBe(120);
    expect(normalized.mix).toBe(100);

    // Empty buffer
    const emptyRes = processAudioSpectralDenoiseHumMono(new Float32Array(0), SAMPLE_RATE, normalized);
    expect(emptyRes.output.length).toBe(0);
    expect(Number.isFinite(emptyRes.summary.inputRmsDbfs)).toBe(true);

    // Non-finite + hot peak clipping protection <= 0.99
    const dirty = new Float32Array([Number.NaN, Number.POSITIVE_INFINITY, -Number.POSITIVE_INFINITY, 2.5, -3.0, 0.4]);
    const safeRes = processAudioSpectralDenoiseHumMono(dirty, SAMPLE_RATE, {
      enabled: true,
      mode: 'voice-denoise',
      notchDepth: 50,
      reductionPct: 40,
      mix: 100,
    });
    for (let i = 0; i < safeRes.output.length; i += 1) {
      expect(Number.isFinite(safeRes.output[i])).toBe(true);
      expect(Math.abs(safeRes.output[i])).toBeLessThanOrEqual(0.99);
    }
    expect(safeRes.summary.safetyCeilingEngaged).toBe(true);

    // Stereo & Multi-channel helpers
    const left = generateSine(60, 2048, 0.4);
    const right = generateSine(120, 2048, 0.4);
    const center = generateSine(1000, 2048, 0.4);
    const us60Cfg = getAudioSpectralDenoiseHumPresetById('us-60hz-hum-killer')!.config;

    const stereoRes = processAudioSpectralDenoiseHumStereo(left, right, SAMPLE_RATE, us60Cfg);
    expect(stereoRes.left.length).toBe(2048);
    expect(stereoRes.right.length).toBe(2048);
    expect(stereoRes.summary.statusText).toContain('60 Hz Hum Notch');

    const multiRes = processAudioSpectralDenoiseHumChannels([left, right, center], SAMPLE_RATE, us60Cfg);
    expect(multiRes.channels).toHaveLength(3);
    expect(Object.isFrozen(multiRes.channels)).toBe(true);
    expect(summarizeAudioSpectralDenoiseHumConfig(createBypassAudioSpectralDenoiseHumConfig())).toBe(
      'Spectral Denoise & Hum · Bypass (0% NR)',
    );
  });
});
