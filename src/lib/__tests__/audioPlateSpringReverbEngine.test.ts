import { describe, expect, it } from 'vitest';
import {
  AUDIO_PLATE_SPRING_REVERB_PRESETS,
  AUDIO_PLATE_SPRING_REVERB_PRESET_MAP,
  AUDIO_PLATE_SPRING_REVERB_TOPOLOGIES,
  DEFAULT_AUDIO_PLATE_SPRING_REVERB_CONFIG,
  analyzeAudioPlateSpringReverbTelemetry,
  buildAudioPlateSpringReverbFiltergraph,
  buildAudioPlateSpringReverbWebAudioDescriptor,
  createBypassAudioPlateSpringReverbConfig,
  getAudioPlateSpringReverbPresetById,
  getAudioPlateSpringReverbTopologyLabel,
  processAudioPlateSpringReverbStereo,
  sanitizeAudioPlateSpringReverbConfig,
  summarizeAudioPlateSpringReverbConfig,
} from '@/lib/audioPlateSpringReverbEngine';

function createImpulseSignal(length: number, impulseLen = 256, amp = 0.6): Float32Array {
  const buf = new Float32Array(length);
  for (let i = 0; i < Math.min(length, impulseLen); i++) {
    buf[i] = amp * Math.sin((2 * Math.PI * 440 * i) / 48000);
  }
  return buf;
}

describe('Pro-NLE Phase 117 — Audio Stereo Vintage Plate & Spring Reverb Engine', () => {
  it('exposes deeply frozen defaults, 4 topologies, 4 studio presets, and prototype-safe ReadonlyMap lookup', () => {
    expect(Object.isFrozen(DEFAULT_AUDIO_PLATE_SPRING_REVERB_CONFIG)).toBe(true);
    expect(Object.isFrozen(AUDIO_PLATE_SPRING_REVERB_TOPOLOGIES)).toBe(true);
    expect(AUDIO_PLATE_SPRING_REVERB_TOPOLOGIES).toEqual([
      'emt-140',
      'gold-foil',
      'tank-spring',
      'twin-spring',
    ]);
    expect(Object.isFrozen(AUDIO_PLATE_SPRING_REVERB_PRESETS)).toBe(true);
    expect(AUDIO_PLATE_SPRING_REVERB_PRESETS).toHaveLength(4);
    expect(AUDIO_PLATE_SPRING_REVERB_PRESET_MAP.size).toBe(4);

    for (const preset of AUDIO_PLATE_SPRING_REVERB_PRESETS) {
      expect(Object.isFrozen(preset)).toBe(true);
      expect(Object.isFrozen(preset.config)).toBe(true);
      expect(preset.description.length).toBeGreaterThan(30);
      expect(getAudioPlateSpringReverbPresetById(preset.id)).toBe(preset);
    }

    for (const topo of AUDIO_PLATE_SPRING_REVERB_TOPOLOGIES) {
      expect(getAudioPlateSpringReverbTopologyLabel(topo).length).toBeGreaterThan(4);
    }

    // Prototype pollution safety
    expect(getAudioPlateSpringReverbPresetById('__proto__')).toBeNull();
    expect(getAudioPlateSpringReverbPresetById('constructor')).toBeNull();
    expect(getAudioPlateSpringReverbPresetById('toString')).toBeNull();
    expect(getAudioPlateSpringReverbPresetById('unknown-preset')).toBeNull();
    expect(getAudioPlateSpringReverbPresetById(null)).toBeNull();
  });

  it('clamps and normalizes out-of-range, NaN, and invalid topology inputs deterministically', () => {
    const sanitized = sanitizeAudioPlateSpringReverbConfig({
      enabled: true,
      topology: '__proto__' as never,
      preDelayMs: 999,
      decaySeconds: -5,
      hfDampingHz: 99999,
      lowCutHz: 5,
      stereoWidthPct: 400,
      wetDryMixPct: Number.NaN,
      tailDuckingDb: 50,
      duckingReleaseMs: 10,
    });

    expect(Object.isFrozen(sanitized)).toBe(true);
    expect(sanitized.topology).toBe('emt-140');
    expect(sanitized.preDelayMs).toBe(250);
    expect(sanitized.decaySeconds).toBe(0.2);
    expect(sanitized.hfDampingHz).toBe(16000);
    expect(sanitized.lowCutHz).toBe(40);
    expect(sanitized.stereoWidthPct).toBe(200);
    expect(sanitized.wetDryMixPct).toBe(DEFAULT_AUDIO_PLATE_SPRING_REVERB_CONFIG.wetDryMixPct);
    expect(sanitized.tailDuckingDb).toBe(24);
    expect(sanitized.duckingReleaseMs).toBe(40);
  });

  it('preserves exact bit-identical non-mutating bypass when disabled, wetDryMixPct is 0, or buffers are empty', () => {
    const left = createImpulseSignal(1024, 256, 0.5);
    const right = createImpulseSignal(1024, 256, 0.4);
    const leftSnap = new Float32Array(left);
    const rightSnap = new Float32Array(right);

    const bypassRes = processAudioPlateSpringReverbStereo(
      left,
      right,
      48000,
      createBypassAudioPlateSpringReverbConfig(),
    );
    expect(bypassRes.bypassed).toBe(true);
    expect(bypassRes.telemetry.bypassed).toBe(true);
    expect(Array.from(bypassRes.left)).toEqual(Array.from(leftSnap));
    expect(Array.from(bypassRes.right)).toEqual(Array.from(rightSnap));
    expect(Array.from(left)).toEqual(Array.from(leftSnap));
    expect(Array.from(right)).toEqual(Array.from(rightSnap));

    const zeroMixRes = processAudioPlateSpringReverbStereo(left, right, 48000, {
      enabled: true,
      wetDryMixPct: 0,
    });
    expect(zeroMixRes.bypassed).toBe(true);
    expect(Array.from(zeroMixRes.left)).toEqual(Array.from(leftSnap));

    const emptyRes = processAudioPlateSpringReverbStereo(
      new Float32Array(0),
      new Float32Array(0),
      48000,
      { enabled: true, wetDryMixPct: 40 },
    );
    expect(emptyRes.bypassed).toBe(true);
    expect(emptyRes.left.length).toBe(0);
  });

  it('generates deterministic stereo reverb tails across all 4 topologies while keeping soft-knee ceiling <= 0.99', () => {
    const left = createImpulseSignal(8192, 512, 0.85);
    const right = createImpulseSignal(8192, 512, 0.75);

    for (const topology of AUDIO_PLATE_SPRING_REVERB_TOPOLOGIES) {
      const cfg = {
        enabled: true,
        topology,
        preDelayMs: 15,
        decaySeconds: 2.0,
        hfDampingHz: 6000,
        lowCutHz: 150,
        stereoWidthPct: 140,
        wetDryMixPct: 45,
        tailDuckingDb: 0,
        duckingReleaseMs: 200,
      };
      const resA = processAudioPlateSpringReverbStereo(left, right, 48000, cfg);
      const resB = processAudioPlateSpringReverbStereo(left, right, 48000, cfg);

      expect(resA.bypassed).toBe(false);
      expect(resA.telemetry.ceilingSafe).toBe(true);
      expect(resA.telemetry.peakCeilingLinear).toBeLessThanOrEqual(0.99);
      expect(resA.telemetry.estimatedRt60Seconds).toBeGreaterThan(1.5);
      expect(resA.telemetry.highFreqRt60Seconds).toBeGreaterThan(0.1);
      expect(resA.telemetry.activeTopology).toBe(topology);

      // Tail energy exists well after the 512-sample impulse stops
      let tailEnergy = 0;
      for (let i = 2000; i < 8192; i++) {
        tailEnergy += resA.left[i] * resA.left[i] + resA.right[i] * resA.right[i];
      }
      expect(tailEnergy).toBeGreaterThan(1e-4);

      // 100% deterministic
      expect(Array.from(resA.left)).toEqual(Array.from(resB.left));
      expect(Array.from(resA.right)).toEqual(Array.from(resB.right));
    }
  });

  it('applies dialogue-aware tail ducking when dry speech is active and records gain reduction telemetry', () => {
    const length = 8192;
    const left = new Float32Array(length);
    const right = new Float32Array(length);
    // Loud speech burst for first 4096 samples, then silence for tail bloom
    for (let i = 0; i < 4096; i++) {
      const s = 0.55 * Math.sin((2 * Math.PI * 320 * i) / 48000);
      left[i] = s;
      right[i] = s;
    }

    const unducked = processAudioPlateSpringReverbStereo(left, right, 48000, {
      enabled: true,
      topology: 'twin-spring',
      preDelayMs: 10,
      decaySeconds: 2.2,
      wetDryMixPct: 100,
      tailDuckingDb: 0,
      duckingReleaseMs: 180,
    });
    const ducked = processAudioPlateSpringReverbStereo(left, right, 48000, {
      enabled: true,
      topology: 'twin-spring',
      preDelayMs: 10,
      decaySeconds: 2.2,
      wetDryMixPct: 100,
      tailDuckingDb: 18,
      duckingReleaseMs: 180,
    });

    expect(unducked.telemetry.maxDuckingGainReductionDb).toBe(0);
    expect(ducked.telemetry.maxDuckingGainReductionDb).toBeGreaterThan(6);

    // During active speech (samples 1500..4000), ducked wet output must have lower energy than unducked
    let unduckedSpeechWet = 0;
    let duckedSpeechWet = 0;
    for (let i = 1500; i < 4000; i++) {
      unduckedSpeechWet += unducked.left[i] * unducked.left[i];
      duckedSpeechWet += ducked.left[i] * ducked.left[i];
    }
    expect(duckedSpeechWet).toBeLessThan(unduckedSpeechWet * 0.5);
  });

  it('builds deeply frozen Web Audio preview descriptors and safe FFmpeg filtergraphs', () => {
    expect(buildAudioPlateSpringReverbFiltergraph(createBypassAudioPlateSpringReverbConfig())).toBe(
      'anull',
    );
    expect(summarizeAudioPlateSpringReverbConfig(createBypassAudioPlateSpringReverbConfig())).toBe(
      'Bypass (dry stereo)',
    );

    const vocalPreset = getAudioPlateSpringReverbPresetById('vocal-emt140-plate');
    expect(vocalPreset).not.toBeNull();

    const descriptor = buildAudioPlateSpringReverbWebAudioDescriptor(vocalPreset!.config);
    expect(Object.isFrozen(descriptor)).toBe(true);
    expect(Object.isFrozen(descriptor.lowCutFilter)).toBe(true);
    expect(Object.isFrozen(descriptor.hfDampingFilter)).toBe(true);
    expect(Object.isFrozen(descriptor.earlyReflectionTaps)).toBe(true);
    expect(Object.isFrozen(descriptor.tailDucking)).toBe(true);
    expect(descriptor.bypass).toBe(false);
    expect(descriptor.topology).toBe('emt-140');
    expect(descriptor.lowCutFilter.frequencyHz).toBe(180);
    expect(descriptor.hfDampingFilter.frequencyHz).toBe(6500);
    expect(descriptor.tailDucking.enabled).toBe(true);
    expect(descriptor.earlyReflectionTaps).toHaveLength(3);

    const duckedGraph = buildAudioPlateSpringReverbFiltergraph(vocalPreset!.config);
    expect(duckedGraph).toContain('highpass=f=180:poles=2');
    expect(duckedGraph).toContain('lowpass=f=6500:poles=1');
    expect(duckedGraph).toContain('aecho=');
    expect(duckedGraph).toContain('extrastereo=');
    expect(duckedGraph).toContain('afade=');
    expect(duckedGraph).toContain('sidechaincompress=');
    expect(duckedGraph).toContain('amix=');
    // Zero unsafe shell characters
    expect(duckedGraph).not.toMatch(/[`$"'\\<>]/);

    const noDuckGraph = buildAudioPlateSpringReverbFiltergraph({
      ...vocalPreset!.config,
      tailDuckingDb: 0,
    });
    expect(noDuckGraph).not.toContain('sidechaincompress');
    expect(noDuckGraph).toContain('amix=');

    const telemetry = analyzeAudioPlateSpringReverbTelemetry(vocalPreset!.config, 48000);
    expect(Object.isFrozen(telemetry)).toBe(true);
    expect(telemetry.preDelaySamples).toBe(Math.round((28 / 1000) * 48000));

    const summary = summarizeAudioPlateSpringReverbConfig(vocalPreset!.config);
    expect(summary).toContain('EMT-140 Steel Plate');
    expect(summary).toContain('Pre 28ms');
    expect(summary).toContain('Decay 1.8s');
    expect(summary).toContain('Damp 6.5kHz');
    expect(summary).toContain('HPF 180Hz');
    expect(summary).toContain('Duck -8.0dB/220ms');
    expect(summary).toContain('Mix 26%');
  });
});
