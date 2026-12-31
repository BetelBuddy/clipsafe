import { describe, expect, it } from 'vitest';
import {
  AUDIO_TREMOLO_AUTO_PAN_PRESET_MAP,
  AUDIO_TREMOLO_AUTO_PAN_PRESETS,
  DEFAULT_AUDIO_TREMOLO_AUTO_PAN_CONFIG,
  analyzeAudioTremoloAutoPanTelemetry,
  buildAudioTremoloAutoPanFiltergraph,
  createBypassAudioTremoloAutoPanConfig,
  getAudioTremoloAutoPanModeLabel,
  getAudioTremoloAutoPanPresetById,
  normalizeAudioTremoloAutoPanMode,
  processAudioTremoloAutoPanStereo,
  sanitizeAudioTremoloAutoPanConfig,
  summarizeAudioTremoloAutoPanConfig,
} from '@/lib/audioTremoloAutoPanEngine';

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
    right[i] = Math.sin(2 * Math.PI * freqHz * t) * amplitude;
  }
  return { left, right };
}

describe('Pro-NLE Phase 93 — Pure Zero-Dep Audio Dynamic Tremolo, Auto-Pan & Rhythmic Stereo Gate Engine', () => {
  it('exposes 4 deeply frozen presets with prototype-safe ReadonlyMap lookup', () => {
    expect(AUDIO_TREMOLO_AUTO_PAN_PRESETS).toHaveLength(4);
    expect(Object.isFrozen(AUDIO_TREMOLO_AUTO_PAN_PRESETS)).toBe(true);
    expect(Object.isFrozen(DEFAULT_AUDIO_TREMOLO_AUTO_PAN_CONFIG)).toBe(true);
    expect(AUDIO_TREMOLO_AUTO_PAN_PRESET_MAP.size).toBe(4);

    for (const preset of AUDIO_TREMOLO_AUTO_PAN_PRESETS) {
      expect(Object.isFrozen(preset)).toBe(true);
      expect(Object.isFrozen(preset.config)).toBe(true);
      expect(getAudioTremoloAutoPanPresetById(preset.id)).toBe(preset);
    }

    // Prototype pollution / unknown key safety
    expect(getAudioTremoloAutoPanPresetById('__proto__')).toBeNull();
    expect(getAudioTremoloAutoPanPresetById('constructor')).toBeNull();
    expect(getAudioTremoloAutoPanPresetById('toString')).toBeNull();
    expect(getAudioTremoloAutoPanPresetById('hasOwnProperty')).toBeNull();
    expect(getAudioTremoloAutoPanPresetById('non-existent')).toBeNull();
    expect(getAudioTremoloAutoPanPresetById('')).toBeNull();
    expect(getAudioTremoloAutoPanPresetById(null)).toBeNull();
    expect(getAudioTremoloAutoPanPresetById(undefined)).toBeNull();
  });

  it('clamps non-finite and out-of-range config values and validates modes via switch', () => {
    expect(normalizeAudioTremoloAutoPanMode('sine-tremolo')).toBe('sine-tremolo');
    expect(normalizeAudioTremoloAutoPanMode('stereo-auto-pan')).toBe('stereo-auto-pan');
    expect(normalizeAudioTremoloAutoPanMode('trance-rhythmic-gate')).toBe('trance-rhythmic-gate');
    expect(normalizeAudioTremoloAutoPanMode('harmonic-dual-tremolo')).toBe(
      'harmonic-dual-tremolo',
    );
    expect(normalizeAudioTremoloAutoPanMode('__proto__')).toBe('sine-tremolo');

    expect(getAudioTremoloAutoPanModeLabel('sine-tremolo')).toBe('Sine Tremolo');
    expect(getAudioTremoloAutoPanModeLabel('stereo-auto-pan')).toBe('Stereo Auto-Pan');
    expect(getAudioTremoloAutoPanModeLabel('trance-rhythmic-gate')).toBe('Trance Rhythmic Gate');
    expect(getAudioTremoloAutoPanModeLabel('harmonic-dual-tremolo')).toBe(
      'Harmonic Dual Tremolo',
    );

    const clampedHigh = sanitizeAudioTremoloAutoPanConfig({
      enabled: true,
      mode: 'stereo-auto-pan',
      rateHz: 99,
      depth: 250,
      stereoPhaseDeg: 720,
      shape: 150,
      smoothingMs: 500,
      mix: 200,
    });
    expect(Object.isFrozen(clampedHigh)).toBe(true);
    expect(clampedHigh.rateHz).toBe(20);
    expect(clampedHigh.depth).toBe(100);
    expect(clampedHigh.stereoPhaseDeg).toBe(180);
    expect(clampedHigh.shape).toBe(100);
    expect(clampedHigh.smoothingMs).toBe(50);
    expect(clampedHigh.mix).toBe(100);

    const clampedLow = sanitizeAudioTremoloAutoPanConfig({
      enabled: true,
      rateHz: -5,
      depth: -10,
      stereoPhaseDeg: -90,
      shape: -1,
      smoothingMs: 0,
      mix: -20,
    });
    expect(clampedLow.rateHz).toBe(0.2);
    expect(clampedLow.depth).toBe(0);
    expect(clampedLow.stereoPhaseDeg).toBe(0);
    expect(clampedLow.shape).toBe(0);
    expect(clampedLow.smoothingMs).toBe(1);
    expect(clampedLow.mix).toBe(0);

    const nonFinite = sanitizeAudioTremoloAutoPanConfig({
      enabled: true,
      rateHz: Number.NaN,
      depth: Number.POSITIVE_INFINITY,
      stereoPhaseDeg: Number.NEGATIVE_INFINITY,
      shape: Number.NaN,
      smoothingMs: Number.POSITIVE_INFINITY,
      mix: Number.NaN,
    });
    expect(nonFinite.rateHz).toBe(DEFAULT_AUDIO_TREMOLO_AUTO_PAN_CONFIG.rateHz);
    expect(nonFinite.depth).toBe(DEFAULT_AUDIO_TREMOLO_AUTO_PAN_CONFIG.depth);
    expect(nonFinite.stereoPhaseDeg).toBe(DEFAULT_AUDIO_TREMOLO_AUTO_PAN_CONFIG.stereoPhaseDeg);
    expect(nonFinite.shape).toBe(DEFAULT_AUDIO_TREMOLO_AUTO_PAN_CONFIG.shape);
    expect(nonFinite.smoothingMs).toBe(DEFAULT_AUDIO_TREMOLO_AUTO_PAN_CONFIG.smoothingMs);
    expect(nonFinite.mix).toBe(DEFAULT_AUDIO_TREMOLO_AUTO_PAN_CONFIG.mix);
  });

  it('performs exact bit-identical non-mutating bypass when disabled or mix === 0', () => {
    const { left, right } = makeSineStereo(2048, 48000, 330, 0.45);
    const origLeft = new Float32Array(left);
    const origRight = new Float32Array(right);

    const bypassedDisabled = processAudioTremoloAutoPanStereo(
      left,
      right,
      48000,
      createBypassAudioTremoloAutoPanConfig(),
    );
    expect(bypassedDisabled.bypassed).toBe(true);
    expect(bypassedDisabled.telemetry.bypassed).toBe(true);
    expect(bypassedDisabled.left).not.toBe(left);
    expect(bypassedDisabled.right).not.toBe(right);
    expect(Array.from(bypassedDisabled.left)).toEqual(Array.from(origLeft));
    expect(Array.from(bypassedDisabled.right)).toEqual(Array.from(origRight));
    expect(Array.from(left)).toEqual(Array.from(origLeft));
    expect(Array.from(right)).toEqual(Array.from(origRight));

    const bypassedZeroMix = processAudioTremoloAutoPanStereo(left, right, 48000, {
      enabled: true,
      mode: 'trance-rhythmic-gate',
      rateHz: 8,
      depth: 95,
      mix: 0,
    });
    expect(bypassedZeroMix.bypassed).toBe(true);
    expect(Array.from(bypassedZeroMix.left)).toEqual(Array.from(origLeft));
    expect(Array.from(bypassedZeroMix.right)).toEqual(Array.from(origRight));
  });

  it('processes all 4 modes deterministically, enforces <= 0.99 soft ceiling, and preserves non-mutating inputs', () => {
    const { left, right } = makeSineStereo(4800, 48000, 440, 0.6);
    const snapshotL = new Float32Array(left);
    const snapshotR = new Float32Array(right);

    for (const preset of AUDIO_TREMOLO_AUTO_PAN_PRESETS) {
      const first = processAudioTremoloAutoPanStereo(left, right, 48000, preset.config);
      const second = processAudioTremoloAutoPanStereo(left, right, 48000, preset.config);

      expect(first.bypassed).toBe(false);
      expect(Object.isFrozen(first)).toBe(true);
      expect(Object.isFrozen(first.telemetry)).toBe(true);
      expect(first.telemetry.ceilingSafe).toBe(true);
      expect(first.telemetry.effectiveRateHz).toBe(preset.config.rateHz);
      expect(first.telemetry.modulationDepthPct).toBe(preset.config.depth);
      expect(first.telemetry.stereoPhaseDeg).toBe(preset.config.stereoPhaseDeg);

      // 100% deterministic output across identical runs
      expect(Array.from(first.left)).toEqual(Array.from(second.left));
      expect(Array.from(first.right)).toEqual(Array.from(second.right));

      // Active processing alters waveform
      let diffSum = 0;
      for (let i = 0; i < first.left.length; i += 1) {
        diffSum += Math.abs(first.left[i] - snapshotL[i]) + Math.abs(first.right[i] - snapshotR[i]);
      }
      expect(diffSum).toBeGreaterThan(1);
    }

    // Inputs strictly untouched
    expect(Array.from(left)).toEqual(Array.from(snapshotL));
    expect(Array.from(right)).toEqual(Array.from(snapshotR));

    // Hot input + NaN/Infinity safety & soft ceiling <= 0.99
    const hotL = new Float32Array(2048).fill(2.5);
    const hotR = new Float32Array(2048).fill(-2.5);
    hotL[10] = Number.NaN;
    hotR[20] = Number.POSITIVE_INFINITY;

    const hotOut = processAudioTremoloAutoPanStereo(hotL, hotR, 48000, {
      enabled: true,
      mode: 'harmonic-dual-tremolo',
      rateHz: 6,
      depth: 80,
      stereoPhaseDeg: 180,
      mix: 100,
    });
    expect(hotOut.telemetry.ceilingSafe).toBe(true);
    for (let i = 0; i < hotOut.left.length; i += 1) {
      expect(Number.isFinite(hotOut.left[i])).toBe(true);
      expect(Number.isFinite(hotOut.right[i])).toBe(true);
      expect(Math.abs(hotOut.left[i])).toBeLessThanOrEqual(0.99);
      expect(Math.abs(hotOut.right[i])).toBeLessThanOrEqual(0.99);
    }

    // Telemetry helper matches direct processing
    const directTelemetry = analyzeAudioTremoloAutoPanTelemetry(
      left,
      right,
      48000,
      AUDIO_TREMOLO_AUTO_PAN_PRESETS[1].config,
    );
    expect(Object.isFrozen(directTelemetry)).toBe(true);
    expect(directTelemetry.bypassed).toBe(false);
    expect(directTelemetry.ceilingSafe).toBe(true);
  });

  it('builds deterministic FFmpeg filtergraphs and human-readable summaries', () => {
    expect(buildAudioTremoloAutoPanFiltergraph(createBypassAudioTremoloAutoPanConfig())).toBe(
      'anull',
    );
    expect(summarizeAudioTremoloAutoPanConfig(createBypassAudioTremoloAutoPanConfig())).toBe(
      'Bypass (dry tremolo/auto-pan)',
    );

    const ampPreset = getAudioTremoloAutoPanPresetById('vintage-amp-tremolo');
    expect(ampPreset).not.toBeNull();
    const ampGraph = buildAudioTremoloAutoPanFiltergraph(ampPreset?.config);
    expect(ampGraph).toContain('tremolo=f=4.5:d=');
    expect(ampGraph).toContain('alimiter=limit=0.99:level=false');

    const autopanPreset = getAudioTremoloAutoPanPresetById('wide-stereo-autopan');
    expect(autopanPreset).not.toBeNull();
    const autopanGraph = buildAudioTremoloAutoPanFiltergraph(autopanPreset?.config);
    expect(autopanGraph).toContain('apulsator=mode=sine:hz=1.5');
    expect(autopanGraph).toContain('offset_r=0.5');
    expect(autopanGraph).toContain('alimiter=limit=0.99:level=false');

    const chopperPreset = getAudioTremoloAutoPanPresetById('synced-16th-chopper');
    expect(chopperPreset).not.toBeNull();
    const chopperGraph = buildAudioTremoloAutoPanFiltergraph(chopperPreset?.config);
    expect(chopperGraph).toContain('apulsator=mode=square:hz=8');
    expect(chopperGraph).toContain('offset_r=0.25');

    const summary = summarizeAudioTremoloAutoPanConfig(chopperPreset?.config);
    expect(summary).toContain('Trance Rhythmic Gate');
    expect(summary).toContain('8 Hz');
    expect(summary).toContain('Depth 95%');
    expect(summary).toContain('Phase 90°');
    expect(summary).toContain('Mix 85%');
  });
});
