import { describe, expect, it } from 'vitest';
import {
  AUDIO_BINAURAL_CROSSFEED_PRESET_MAP,
  AUDIO_BINAURAL_CROSSFEED_PRESETS,
  DEFAULT_AUDIO_BINAURAL_CROSSFEED_CONFIG,
  analyzeAudioBinauralCrossfeedTelemetry,
  buildAudioBinauralCrossfeedFiltergraph,
  createBypassAudioBinauralCrossfeedConfig,
  getAudioBinauralCrossfeedModeLabel,
  getAudioBinauralCrossfeedPresetById,
  normalizeAudioBinauralCrossfeedConfig,
  normalizeAudioBinauralCrossfeedMode,
  processAudioBinauralCrossfeedStereo,
  summarizeAudioBinauralCrossfeedConfig,
} from '@/lib/audioBinauralCrossfeedEngine';

function makeHardPannedLeftSignal(
  frames: number,
  sampleRate: number,
  freqHz = 300,
  amplitude = 0.6,
): { left: Float32Array; right: Float32Array } {
  const left = new Float32Array(frames);
  const right = new Float32Array(frames);
  for (let i = 0; i < frames; i += 1) {
    const t = i / sampleRate;
    left[i] = Math.sin(2 * Math.PI * freqHz * t) * amplitude;
    right[i] = 0;
  }
  return { left, right };
}

function makeDecorrelatedStereo(
  frames: number,
  sampleRate: number,
  amplitude = 0.5,
): { left: Float32Array; right: Float32Array } {
  const left = new Float32Array(frames);
  const right = new Float32Array(frames);
  for (let i = 0; i < frames; i += 1) {
    const t = i / sampleRate;
    left[i] = Math.sin(2 * Math.PI * 260 * t) * amplitude;
    right[i] = Math.sin(2 * Math.PI * 410 * t) * amplitude;
  }
  return { left, right };
}

describe('Pro-NLE Phase 95 — Pure Zero-Dep Audio Binaural Headphone Crossfeed & Studio Monitor Calibration Engine', () => {
  it('exposes 4 deeply frozen studio presets with prototype-safe ReadonlyMap lookup', () => {
    expect(AUDIO_BINAURAL_CROSSFEED_PRESETS).toHaveLength(4);
    expect(Object.isFrozen(AUDIO_BINAURAL_CROSSFEED_PRESETS)).toBe(true);
    expect(Object.isFrozen(DEFAULT_AUDIO_BINAURAL_CROSSFEED_CONFIG)).toBe(true);
    expect(AUDIO_BINAURAL_CROSSFEED_PRESET_MAP.size).toBe(4);

    for (const preset of AUDIO_BINAURAL_CROSSFEED_PRESETS) {
      expect(Object.isFrozen(preset)).toBe(true);
      expect(Object.isFrozen(preset.config)).toBe(true);
      expect(getAudioBinauralCrossfeedPresetById(preset.id)).toBe(preset);
    }

    // Prototype pollution / unknown key safety
    expect(getAudioBinauralCrossfeedPresetById('__proto__')).toBeNull();
    expect(getAudioBinauralCrossfeedPresetById('constructor')).toBeNull();
    expect(getAudioBinauralCrossfeedPresetById('toString')).toBeNull();
    expect(getAudioBinauralCrossfeedPresetById('hasOwnProperty')).toBeNull();
    expect(getAudioBinauralCrossfeedPresetById('non-existent')).toBeNull();
    expect(getAudioBinauralCrossfeedPresetById('')).toBeNull();
    expect(getAudioBinauralCrossfeedPresetById(null)).toBeNull();
    expect(getAudioBinauralCrossfeedPresetById(undefined)).toBeNull();
  });

  it('clamps non-finite and out-of-range config values and validates modes via switch', () => {
    expect(normalizeAudioBinauralCrossfeedMode('bauer-bs2b-700hz')).toBe('bauer-bs2b-700hz');
    expect(normalizeAudioBinauralCrossfeedMode('chu-moy-natural')).toBe('chu-moy-natural');
    expect(normalizeAudioBinauralCrossfeedMode('jmeier-studio-ref')).toBe('jmeier-studio-ref');
    expect(normalizeAudioBinauralCrossfeedMode('nearfield-speaker-sim')).toBe(
      'nearfield-speaker-sim',
    );
    expect(normalizeAudioBinauralCrossfeedMode('__proto__')).toBe('bauer-bs2b-700hz');

    expect(getAudioBinauralCrossfeedModeLabel('bauer-bs2b-700hz')).toBe('Bauer BS2B 700 Hz');
    expect(getAudioBinauralCrossfeedModeLabel('chu-moy-natural')).toBe('Chu Moy Natural');
    expect(getAudioBinauralCrossfeedModeLabel('jmeier-studio-ref')).toBe('Jan Meier Studio Ref');
    expect(getAudioBinauralCrossfeedModeLabel('nearfield-speaker-sim')).toBe(
      'Nearfield Speaker Sim',
    );

    const clampedHigh = normalizeAudioBinauralCrossfeedConfig({
      enabled: true,
      mode: 'nearfield-speaker-sim',
      cutoffHz: 9999,
      feedDb: 50,
      speakerAngleDeg: 180,
      highShelfCompDb: 24,
      mix: 250,
    });
    expect(Object.isFrozen(clampedHigh)).toBe(true);
    expect(clampedHigh.cutoffHz).toBe(1500);
    expect(clampedHigh.feedDb).toBe(15);
    expect(clampedHigh.speakerAngleDeg).toBe(60);
    expect(clampedHigh.highShelfCompDb).toBe(6);
    expect(clampedHigh.mix).toBe(100);

    const clampedLow = normalizeAudioBinauralCrossfeedConfig({
      enabled: true,
      cutoffHz: 20,
      feedDb: -5,
      speakerAngleDeg: 2,
      highShelfCompDb: -24,
      mix: -40,
    });
    expect(clampedLow.cutoffHz).toBe(300);
    expect(clampedLow.feedDb).toBe(1);
    expect(clampedLow.speakerAngleDeg).toBe(15);
    expect(clampedLow.highShelfCompDb).toBe(-6);
    expect(clampedLow.mix).toBe(0);

    const nonFinite = normalizeAudioBinauralCrossfeedConfig({
      enabled: true,
      cutoffHz: Number.NaN,
      feedDb: Number.POSITIVE_INFINITY,
      speakerAngleDeg: Number.NEGATIVE_INFINITY,
      highShelfCompDb: Number.NaN,
      mix: Number.POSITIVE_INFINITY,
    });
    expect(nonFinite.cutoffHz).toBe(DEFAULT_AUDIO_BINAURAL_CROSSFEED_CONFIG.cutoffHz);
    expect(nonFinite.feedDb).toBe(DEFAULT_AUDIO_BINAURAL_CROSSFEED_CONFIG.feedDb);
    expect(nonFinite.speakerAngleDeg).toBe(DEFAULT_AUDIO_BINAURAL_CROSSFEED_CONFIG.speakerAngleDeg);
    expect(nonFinite.highShelfCompDb).toBe(DEFAULT_AUDIO_BINAURAL_CROSSFEED_CONFIG.highShelfCompDb);
    expect(nonFinite.mix).toBe(DEFAULT_AUDIO_BINAURAL_CROSSFEED_CONFIG.mix);
  });

  it('guarantees exact bit-identical non-mutating bypass when disabled or mix === 0', () => {
    const { left, right } = makeDecorrelatedStereo(256, 48000, 0.45);
    const origL = new Float32Array(left);
    const origR = new Float32Array(right);

    const bypass1 = processAudioBinauralCrossfeedStereo(
      left,
      right,
      48000,
      createBypassAudioBinauralCrossfeedConfig(),
    );
    expect(bypass1.bypassed).toBe(true);
    expect(bypass1.left).not.toBe(left);
    expect(bypass1.right).not.toBe(right);
    expect(Array.from(bypass1.left)).toEqual(Array.from(origL));
    expect(Array.from(bypass1.right)).toEqual(Array.from(origR));
    expect(bypass1.telemetry.bypassed).toBe(true);
    expect(bypass1.telemetry.estimatedItdUs).toBe(0);

    const bypass2 = processAudioBinauralCrossfeedStereo(left, right, 48000, {
      enabled: true,
      mode: 'nearfield-speaker-sim',
      cutoffHz: 850,
      feedDb: 4,
      speakerAngleDeg: 30,
      highShelfCompDb: 2,
      mix: 0,
    });
    expect(bypass2.bypassed).toBe(true);
    expect(Array.from(bypass2.left)).toEqual(Array.from(origL));
    expect(Array.from(bypass2.right)).toEqual(Array.from(origR));
  });

  it('applies deterministic contralateral crossfeed + ITD delay without mutating inputs and enforces <= 0.99 ceiling', () => {
    const { left, right } = makeHardPannedLeftSignal(1024, 48000, 300, 0.7);
    const origL = new Float32Array(left);
    const origR = new Float32Array(right);

    const bs2bPreset = getAudioBinauralCrossfeedPresetById('mastering-reference-bs2b');
    expect(bs2bPreset).not.toBeNull();

    const runA = processAudioBinauralCrossfeedStereo(left, right, 48000, bs2bPreset!.config);
    const runB = processAudioBinauralCrossfeedStereo(left, right, 48000, bs2bPreset!.config);

    // Input immutability
    expect(Array.from(left)).toEqual(Array.from(origL));
    expect(Array.from(right)).toEqual(Array.from(origR));

    // 100% deterministic parity
    expect(Array.from(runA.left)).toEqual(Array.from(runB.left));
    expect(Array.from(runA.right)).toEqual(Array.from(runB.right));
    expect(runA.bypassed).toBe(false);

    // Hard-panned left signal must bleed measurably into right ear
    let rightEnergy = 0;
    for (let i = 0; i < runA.right.length; i += 1) {
      expect(Number.isFinite(runA.left[i])).toBe(true);
      expect(Number.isFinite(runA.right[i])).toBe(true);
      rightEnergy += runA.right[i] * runA.right[i];
    }
    expect(rightEnergy).toBeGreaterThan(0.5);

    // Hot clipping input + NaN sanitization must stay finite and <= 0.99
    const hotL = new Float32Array(512).fill(3.5);
    const hotR = new Float32Array(512).fill(-3.5);
    hotL[10] = Number.NaN;
    hotR[20] = Number.POSITIVE_INFINITY;
    const hotResult = processAudioBinauralCrossfeedStereo(hotL, hotR, 48000, {
      enabled: true,
      mode: 'nearfield-speaker-sim',
      cutoffHz: 1200,
      feedDb: 2,
      speakerAngleDeg: 45,
      highShelfCompDb: 6,
      mix: 100,
    });
    expect(hotResult.telemetry.ceilingSafe).toBe(true);
    for (let i = 0; i < hotResult.left.length; i += 1) {
      expect(Number.isFinite(hotResult.left[i])).toBe(true);
      expect(Number.isFinite(hotResult.right[i])).toBe(true);
      expect(Math.abs(hotResult.left[i])).toBeLessThanOrEqual(0.99);
      expect(Math.abs(hotResult.right[i])).toBeLessThanOrEqual(0.99);
    }
  });

  it('computes deterministic telemetry, FFmpeg filtergraphs, and human-readable summaries across all modes', () => {
    const { left, right } = makeDecorrelatedStereo(2048, 48000, 0.5);
    const nearfield = getAudioBinauralCrossfeedPresetById('nearfield-30deg-speakers')!;
    const telemetry = analyzeAudioBinauralCrossfeedTelemetry(left, right, 48000, nearfield.config);

    expect(Object.isFrozen(telemetry)).toBe(true);
    expect(telemetry.bypassed).toBe(false);
    expect(telemetry.ceilingSafe).toBe(true);
    expect(telemetry.estimatedItdUs).toBeGreaterThan(150);
    expect(telemetry.estimatedItdUs).toBeLessThan(800);
    expect(telemetry.crossfeedAttenuationDb).toBeGreaterThan(0);
    expect(telemetry.outputStereoCorrelation).toBeGreaterThan(telemetry.inputStereoCorrelation);
    expect(telemetry.effectiveStereoWidthIndex).toBeGreaterThanOrEqual(0);
    expect(telemetry.effectiveStereoWidthIndex).toBeLessThanOrEqual(1);
    expect(telemetry.outputPeakDbfs).toBeLessThanOrEqual(0);

    // Filtergraph checks
    expect(buildAudioBinauralCrossfeedFiltergraph(createBypassAudioBinauralCrossfeedConfig())).toBe(
      'anull',
    );
    const bs2bFg = buildAudioBinauralCrossfeedFiltergraph(
      getAudioBinauralCrossfeedPresetById('mastering-reference-bs2b')!.config,
    );
    expect(bs2bFg).toContain('bs2b=fcut=700:feed=45');
    expect(bs2bFg).toContain('treble=g=');
    expect(bs2bFg).toContain('alimiter=limit=0.99:level=false');

    const nearfieldFg = buildAudioBinauralCrossfeedFiltergraph(nearfield.config);
    expect(nearfieldFg).toContain('crossfeed=strength=');
    expect(nearfieldFg).toContain('treble=g=');
    expect(nearfieldFg).toContain('alimiter=limit=0.99:level=false');

    const subtleFg = buildAudioBinauralCrossfeedFiltergraph(
      getAudioBinauralCrossfeedPresetById('subtle-fatigue-relief')!.config,
    );
    expect(subtleFg).toContain('bs2b=fcut=950:feed=95');
    expect(subtleFg).not.toContain('treble=');

    // Summaries
    expect(summarizeAudioBinauralCrossfeedConfig(createBypassAudioBinauralCrossfeedConfig())).toBe(
      'Bypass (dry headphone monitor)',
    );
    expect(summarizeAudioBinauralCrossfeedConfig(nearfield.config)).toBe(
      'Nearfield Speaker Sim · 850 Hz · Feed 5.5 dB · 30° · Shelf +1.5 dB · Mix 90%',
    );
  });
});
