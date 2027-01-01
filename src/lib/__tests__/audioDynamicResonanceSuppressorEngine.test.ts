/**
 * Combined Wave 201 — Pro-NLE Phase 119 Audio Multiband Stereo Dynamic De-Harsher,
 * Resonance Suppressor & Smoothness Sculptor Engine Unit Tests
 */
import { describe, expect, it } from 'vitest';
import {
  AUDIO_DYNAMIC_RESONANCE_BAND_SPECS,
  AUDIO_DYNAMIC_RESONANCE_PRESETS,
  AUDIO_DYNAMIC_RESONANCE_PRESET_MAP,
  AUDIO_DYNAMIC_RESONANCE_PROCESSING_MODES,
  AUDIO_DYNAMIC_RESONANCE_STEREO_LINK_MODES,
  analyzeDynamicResonanceProfile,
  buildDynamicResonanceFilterChain,
  createBypassAudioDynamicResonanceConfig,
  estimateSpectralSmoothnessMetrics,
  getAudioDynamicResonanceModeLabel,
  getAudioDynamicResonancePresetById,
  getAudioDynamicResonanceStereoLinkLabel,
  processAudioDynamicResonanceStereo,
  sanitizeAudioDynamicResonanceConfig,
  summarizeAudioDynamicResonanceConfig,
} from '@/lib/audioDynamicResonanceSuppressorEngine';

function createSineStereo(
  freqHz: number,
  sampleRate: number,
  length: number,
  ampL = 0.5,
  ampR = 0.5,
  phaseOffsetR = 0,
): { left: Float32Array; right: Float32Array } {
  const left = new Float32Array(length);
  const right = new Float32Array(length);
  for (let i = 0; i < length; i += 1) {
    const phase = (2 * Math.PI * freqHz * i) / sampleRate;
    left[i] = ampL * Math.sin(phase);
    right[i] = ampR * Math.sin(phase + phaseOffsetR);
  }
  return { left, right };
}

function computeRms(buf: Float32Array): number {
  if (buf.length === 0) return 0;
  let sum = 0;
  for (let i = 0; i < buf.length; i += 1) {
    sum += buf[i] * buf[i];
  }
  return Math.sqrt(sum / buf.length);
}

describe('Pro-NLE Phase 119 — Audio Multiband Stereo Dynamic De-Harsher & Resonance Suppressor Engine', () => {
  it('exposes 4 deeply frozen studio presets and prototype-safe preset lookup', () => {
    expect(AUDIO_DYNAMIC_RESONANCE_PRESETS).toHaveLength(4);
    expect(Object.isFrozen(AUDIO_DYNAMIC_RESONANCE_PRESETS)).toBe(true);
    expect(Object.isFrozen(AUDIO_DYNAMIC_RESONANCE_BAND_SPECS)).toBe(true);
    expect(Object.isFrozen(AUDIO_DYNAMIC_RESONANCE_PROCESSING_MODES)).toBe(true);
    expect(Object.isFrozen(AUDIO_DYNAMIC_RESONANCE_STEREO_LINK_MODES)).toBe(true);
    expect(AUDIO_DYNAMIC_RESONANCE_PRESET_MAP.size).toBe(4);

    for (const preset of AUDIO_DYNAMIC_RESONANCE_PRESETS) {
      expect(Object.isFrozen(preset)).toBe(true);
      expect(Object.isFrozen(preset.config)).toBe(true);
      expect(preset.description.length).toBeGreaterThan(30);
      expect(getAudioDynamicResonancePresetById(preset.id)).toBe(preset);
    }

    // Prototype pollution / unknown key safety
    expect(getAudioDynamicResonancePresetById('__proto__')).toBeNull();
    expect(getAudioDynamicResonancePresetById('constructor')).toBeNull();
    expect(getAudioDynamicResonancePresetById('toString')).toBeNull();
    expect(getAudioDynamicResonancePresetById('nonexistent-preset')).toBeNull();

    expect(getAudioDynamicResonanceModeLabel('soft')).toBe('Soft');
    expect(getAudioDynamicResonanceModeLabel('hard')).toBe('Hard');
    expect(getAudioDynamicResonanceStereoLinkLabel('linked')).toBe('Linked');
    expect(getAudioDynamicResonanceStereoLinkLabel('mid-side-delta')).toBe('M/S Delta');
  });

  it('strictly clamps finite bounds and rejects invalid enums in sanitizeAudioDynamicResonanceConfig', () => {
    const sanitized = sanitizeAudioDynamicResonanceConfig({
      enabled: true,
      processingMode: '__proto__' as unknown as 'soft',
      stereoLinkMode: 'constructor' as unknown as 'linked',
      stereoLinkPct: 999,
      boxinessSuppressionDb: -25,
      harshnessSuppressionDb: Number.NaN,
      sibilanceAirSuppressionDb: Number.POSITIVE_INFINITY,
      depthDb: 120,
      sharpnessQ: 0.1,
      attackMs: -5,
      releaseMs: 5000,
      deltaAudition: false,
      mixPct: 250,
    });

    expect(Object.isFrozen(sanitized)).toBe(true);
    expect(sanitized.processingMode).toBe('soft');
    expect(sanitized.stereoLinkMode).toBe('linked');
    expect(sanitized.stereoLinkPct).toBe(100);
    expect(sanitized.boxinessSuppressionDb).toBe(0);
    expect(sanitized.harshnessSuppressionDb).toBe(8.5);
    expect(sanitized.sibilanceAirSuppressionDb).toBe(5.5);
    expect(sanitized.depthDb).toBe(24);
    expect(sanitized.sharpnessQ).toBe(1);
    expect(sanitized.attackMs).toBe(0.5);
    expect(sanitized.releaseMs).toBe(400);
    expect(sanitized.mixPct).toBe(100);
  });

  it('performs exact bit-identical non-mutating bypass when disabled, mix is 0, or buffers are empty', () => {
    const { left, right } = createSineStereo(4200, 48000, 1024, 0.45, 0.35);
    const leftCopy = new Float32Array(left);
    const rightCopy = new Float32Array(right);

    const bypassResult = processAudioDynamicResonanceStereo(
      left,
      right,
      48000,
      createBypassAudioDynamicResonanceConfig(),
    );
    expect(bypassResult.bypassed).toBe(true);
    expect(bypassResult.left).toEqual(leftCopy);
    expect(bypassResult.right).toEqual(rightCopy);
    expect(left).toEqual(leftCopy);
    expect(right).toEqual(rightCopy);
    expect(bypassResult.metrics.averageTotalReductionDb).toBe(0);
    expect(Object.isFrozen(bypassResult)).toBe(true);
    expect(Object.isFrozen(bypassResult.metrics)).toBe(true);

    const emptyResult = processAudioDynamicResonanceStereo(
      new Float32Array(0),
      new Float32Array(0),
      48000,
      AUDIO_DYNAMIC_RESONANCE_PRESETS[0].config,
    );
    expect(emptyResult.bypassed).toBe(true);
    expect(emptyResult.left.length).toBe(0);
  });

  it('deterministically suppresses harsh 4.2 kHz resonance, supports delta audition, and keeps ceiling safe', () => {
    const sr = 48000;
    const len = 4096;
    const harshSignal = createSineStereo(4200, sr, len, 0.65, 0.65);
    const preset = getAudioDynamicResonancePresetById('harsh-dialogue-tamer')!;

    const run1 = processAudioDynamicResonanceStereo(harshSignal.left, harshSignal.right, sr, preset.config);
    const run2 = processAudioDynamicResonanceStereo(harshSignal.left, harshSignal.right, sr, preset.config);

    // Exact determinism
    expect(run1.left).toEqual(run2.left);
    expect(run1.right).toEqual(run2.right);
    expect(run1.metrics).toEqual(run2.metrics);

    // Measurable attenuation of harsh 4.2 kHz signal
    const inRms = computeRms(harshSignal.left);
    const outRms = computeRms(run1.left);
    expect(outRms).toBeLessThan(inRms * 0.85);
    expect(run1.metrics.bypassed).toBe(false);
    expect(run1.metrics.ceilingSafe).toBe(true);
    expect(run1.metrics.peakCeilingLinear).toBeLessThanOrEqual(0.99);
    expect(run1.metrics.averageTotalReductionDb).toBeGreaterThan(1.0);
    expect(run1.metrics.bandReductions[1].bandId).toBe('harshness');
    expect(run1.metrics.bandReductions[1].maxReductionDb).toBeGreaterThan(2.0);

    // Delta audition outputs isolated removed resonance energy
    const deltaRun = processAudioDynamicResonanceStereo(harshSignal.left, harshSignal.right, sr, {
      ...preset.config,
      deltaAudition: true,
    });
    expect(deltaRun.metrics.deltaAudition).toBe(true);
    expect(computeRms(deltaRun.left)).toBeGreaterThan(0.05);
  });

  it('distinguishes soft vs hard knee and linked vs mid-side-delta stereo modes', () => {
    const sr = 48000;
    const len = 4096;
    // Out-of-phase stereo 8.8 kHz sibilance/cymbal signal (pure Side energy)
    const sideBright = createSineStereo(8800, sr, len, 0.55, -0.55);
    const baseCfg = AUDIO_DYNAMIC_RESONANCE_PRESETS[2].config;

    const softRun = processAudioDynamicResonanceStereo(sideBright.left, sideBright.right, sr, {
      ...baseCfg,
      processingMode: 'soft',
    });
    const hardRun = processAudioDynamicResonanceStereo(sideBright.left, sideBright.right, sr, {
      ...baseCfg,
      processingMode: 'hard',
    });
    expect(softRun.metrics.averageTotalReductionDb).not.toBe(
      hardRun.metrics.averageTotalReductionDb,
    );

    const linkedRun = processAudioDynamicResonanceStereo(sideBright.left, sideBright.right, sr, {
      ...baseCfg,
      stereoLinkMode: 'linked',
      stereoLinkPct: 20,
    });
    const msRun = processAudioDynamicResonanceStereo(sideBright.left, sideBright.right, sr, {
      ...baseCfg,
      stereoLinkMode: 'mid-side-delta',
      stereoLinkPct: 20,
    });
    expect(linkedRun.left).not.toEqual(msRun.left);
  });

  it('analyzes dominant resonance bands, estimates smoothness metrics, and builds deeply frozen filterchains', () => {
    const sr = 48000;
    const len = 4096;
    const boxySignal = createSineStereo(1300, sr, len, 0.5, 0.5);
    const harshSignal = createSineStereo(4200, sr, len, 0.5, 0.5);
    const sibSignal = createSineStereo(8800, sr, len, 0.5, 0.5);

    const boxProfile = analyzeDynamicResonanceProfile(boxySignal.left, boxySignal.right, sr);
    const harshProfile = analyzeDynamicResonanceProfile(harshSignal.left, harshSignal.right, sr);
    const sibProfile = analyzeDynamicResonanceProfile(sibSignal.left, sibSignal.right, sr);

    expect(Object.isFrozen(boxProfile)).toBe(true);
    expect(Object.isFrozen(boxProfile.bands)).toBe(true);
    expect(boxProfile.dominantBandId).toBe('boxiness');
    expect(harshProfile.dominantBandId).toBe('harshness');
    expect(sibProfile.dominantBandId).toBe('sibilance-air');

    const metrics = estimateSpectralSmoothnessMetrics(
      harshSignal.left,
      harshSignal.right,
      sr,
      AUDIO_DYNAMIC_RESONANCE_PRESETS[0].config,
    );
    expect(Object.isFrozen(metrics)).toBe(true);
    expect(metrics.smoothnessScore).toBeGreaterThanOrEqual(0);
    expect(metrics.smoothnessScore).toBeLessThanOrEqual(100);

    // Filterchain export: bypass vs active vs delta
    const bypassChain = buildDynamicResonanceFilterChain(createBypassAudioDynamicResonanceConfig());
    expect(bypassChain.bypass).toBe(true);
    expect(bypassChain.ffmpegFiltergraph).toBe('anull');
    expect(Object.isFrozen(bypassChain)).toBe(true);
    expect(Object.isFrozen(bypassChain.webAudioNodes)).toBe(true);
    expect(Object.isFrozen(bypassChain.webAudioNodes[0])).toBe(true);

    const activeChain = buildDynamicResonanceFilterChain(AUDIO_DYNAMIC_RESONANCE_PRESETS[0].config);
    expect(activeChain.bypass).toBe(false);
    expect(activeChain.ffmpegFiltergraph).toContain('equalizer=f=1300');
    expect(activeChain.ffmpegFiltergraph).toContain('equalizer=f=4200');
    expect(activeChain.ffmpegFiltergraph).toContain('equalizer=f=8800');
    expect(activeChain.ffmpegFiltergraph).toContain('acompressor=');
    expect(activeChain.webAudioNodes).toHaveLength(3);
    expect(activeChain.webAudioNodes[1].targetGainDb).toBeLessThan(0);

    const deltaChain = buildDynamicResonanceFilterChain({
      ...AUDIO_DYNAMIC_RESONANCE_PRESETS[0].config,
      deltaAudition: true,
    });
    expect(deltaChain.ffmpegFiltergraph).toContain("weights='1 -1'");

    expect(summarizeAudioDynamicResonanceConfig(createBypassAudioDynamicResonanceConfig())).toBe(
      'Bypass (dry stereo)',
    );
    const activeSummary = summarizeAudioDynamicResonanceConfig({
      ...AUDIO_DYNAMIC_RESONANCE_PRESETS[0].config,
      deltaAudition: true,
    });
    expect(activeSummary).toContain('Soft · Linked 85%');
    expect(activeSummary).toContain('Harsh -9.5dB');
    expect(activeSummary).toContain('DELTA');
  });
});
