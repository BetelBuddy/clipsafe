import { describe, expect, it } from 'vitest';
import {
  AUDIO_TAPE_DELAY_SPRING_COUNT,
  AUDIO_TAPE_DELAY_SPRING_MATRIX_HEAD_COUNT,
  AUDIO_TAPE_DELAY_SPRING_MATRIX_LIMITS,
  AUDIO_TAPE_DELAY_SPRING_MATRIX_MODES,
  AUDIO_TAPE_DELAY_SPRING_MATRIX_PRESETS,
  AUDIO_TAPE_DELAY_SPRING_MATRIX_PRESET_MAP,
  AUDIO_TAPE_DELAY_SYNC_DIVISIONS,
  analyzeAudioTapeDelaySpringMatrixTelemetry,
  buildAudioTapeDelaySpringMatrixFiltergraph,
  createBypassAudioTapeDelaySpringMatrixConfig,
  getAudioTapeDelaySpringMatrixModeLabel,
  getAudioTapeDelaySpringMatrixPresetById,
  getAudioTapeDelaySyncDivisionLabel,
  isAudioTapeDelaySpringMatrixBypassed,
  processAudioTapeDelaySpringMatrixStereo,
  resolveTapeDelayTimeMs,
  sanitizeAudioTapeDelaySpringMatrixConfig,
  sanitizeAudioTapeDelaySpringMatrixMode,
  sanitizeAudioTapeDelaySyncDivision,
  summarizeAudioTapeDelaySpringMatrixConfig,
} from '@/lib/audioTapeDelaySpringMatrixEngine';

function createTransientBurstBuffer(length: number, sampleRate: number) {
  const left = new Float32Array(length);
  const right = new Float32Array(length);
  for (let i = 0; i < length; i++) {
    const t = i / sampleRate;
    // Strong vocal/guitar transient burst in the first 120 ms, then silence to observe echoes & spring tail
    const env = i < sampleRate * 0.12 ? Math.exp(-t * 14) : 0;
    const sample =
      env * (0.55 * Math.sin(2 * Math.PI * 330 * t) + 0.3 * Math.sin(2 * Math.PI * 990 * t));
    left[i] = sample;
    right[i] = sample * 0.92;
  }
  return { left, right };
}

describe('Pro-NLE Phase 137 — Audio Broadcast Mastering Tape Delay Matrix, 3-Spring Tank Diffusion & M/S Echo Ducking Engine', () => {
  it('freezes all constants, modes, sync divisions, presets, and enforces prototype-safe ReadonlyMap lookup', () => {
    expect(AUDIO_TAPE_DELAY_SPRING_MATRIX_HEAD_COUNT).toBe(3);
    expect(AUDIO_TAPE_DELAY_SPRING_COUNT).toBe(3);
    expect(Object.isFrozen(AUDIO_TAPE_DELAY_SPRING_MATRIX_MODES)).toBe(true);
    expect(Object.isFrozen(AUDIO_TAPE_DELAY_SYNC_DIVISIONS)).toBe(true);
    expect(Object.isFrozen(AUDIO_TAPE_DELAY_SPRING_MATRIX_LIMITS)).toBe(true);
    expect(Object.isFrozen(AUDIO_TAPE_DELAY_SPRING_MATRIX_PRESETS)).toBe(true);

    expect(AUDIO_TAPE_DELAY_SPRING_MATRIX_MODES).toEqual([
      'multi-head-tape-matrix',
      'spring-tank-diffusion',
      'ms-ping-pong-ducking',
      'broadcast-dub-master',
    ]);
    expect(AUDIO_TAPE_DELAY_SYNC_DIVISIONS).toEqual([
      'quarter',
      'dotted-eighth',
      'triplet',
      'free-ms',
    ]);
    expect(AUDIO_TAPE_DELAY_SPRING_MATRIX_PRESETS).toHaveLength(4);
    expect(AUDIO_TAPE_DELAY_SPRING_MATRIX_PRESET_MAP.size).toBe(4);

    for (const preset of AUDIO_TAPE_DELAY_SPRING_MATRIX_PRESETS) {
      expect(Object.isFrozen(preset)).toBe(true);
      expect(Object.isFrozen(preset.config)).toBe(true);
      expect(getAudioTapeDelaySpringMatrixPresetById(preset.id)).toBe(preset);
    }

    // Prototype-pollution & unknown key guards
    expect(getAudioTapeDelaySpringMatrixPresetById('__proto__')).toBeNull();
    expect(getAudioTapeDelaySpringMatrixPresetById('constructor')).toBeNull();
    expect(getAudioTapeDelaySpringMatrixPresetById('toString')).toBeNull();
    expect(getAudioTapeDelaySpringMatrixPresetById('prototype')).toBeNull();
    expect(getAudioTapeDelaySpringMatrixPresetById('unknown-preset')).toBeNull();
    expect(getAudioTapeDelaySpringMatrixPresetById(null)).toBeNull();

    // Switch-validated mode & division sanitization + labels
    expect(sanitizeAudioTapeDelaySpringMatrixMode('broadcast-dub-master')).toBe(
      'broadcast-dub-master',
    );
    expect(sanitizeAudioTapeDelaySpringMatrixMode('__proto__')).toBe('multi-head-tape-matrix');
    expect(sanitizeAudioTapeDelaySyncDivision('triplet')).toBe('triplet');
    expect(sanitizeAudioTapeDelaySyncDivision('constructor')).toBe('dotted-eighth');

    expect(getAudioTapeDelaySpringMatrixModeLabel('multi-head-tape-matrix')).toBe(
      'Multi-Head Tape',
    );
    expect(getAudioTapeDelaySpringMatrixModeLabel('spring-tank-diffusion')).toBe('3-Spring Tank');
    expect(getAudioTapeDelaySpringMatrixModeLabel('ms-ping-pong-ducking')).toBe(
      'M/S Ping-Pong Duck',
    );
    expect(getAudioTapeDelaySpringMatrixModeLabel('broadcast-dub-master')).toBe('Broadcast Dub');

    expect(getAudioTapeDelaySyncDivisionLabel('quarter')).toBe('1/4 Note');
    expect(getAudioTapeDelaySyncDivisionLabel('dotted-eighth')).toBe('Dotted 1/8');
    expect(getAudioTapeDelaySyncDivisionLabel('triplet')).toBe('1/8 Triplet');
    expect(getAudioTapeDelaySyncDivisionLabel('free-ms')).toBe('Free ms');
  });

  it('sanitizes out-of-range/NaN/Infinity inputs, resolves tempo-synced delay ms, and preserves bit-identical non-mutating bypass', () => {
    const sanitized = sanitizeAudioTapeDelaySpringMatrixConfig({
      enabled: true,
      mode: 'invalid' as never,
      syncDivision: 'invalid' as never,
      tempoBpm: Number.POSITIVE_INFINITY,
      freeDelayMs: 99999,
      feedback: 2.5,
      wowFlutterDepth: -1,
      tapeSaturation: Number.NaN,
      hfRolloffHz: 50000,
      springMix: 3,
      springDwell: -2,
      duckingThresholdDb: 12,
      duckingReleaseMs: 5,
      stereoPingPongWidth: 8,
      dryWetMix: 1.8,
      outputTrimDb: 24,
    });

    expect(Object.isFrozen(sanitized)).toBe(true);
    expect(sanitized.mode).toBe('multi-head-tape-matrix');
    expect(sanitized.syncDivision).toBe('dotted-eighth');
    expect(sanitized.tempoBpm).toBe(120);
    expect(sanitized.freeDelayMs).toBe(1200);
    expect(sanitized.feedback).toBe(0.92);
    expect(sanitized.wowFlutterDepth).toBe(0);
    expect(sanitized.tapeSaturation).toBe(0.35);
    expect(sanitized.hfRolloffHz).toBe(16000);
    expect(sanitized.springMix).toBe(1);
    expect(sanitized.springDwell).toBe(0);
    expect(sanitized.duckingThresholdDb).toBe(0);
    expect(sanitized.duckingReleaseMs).toBe(30);
    expect(sanitized.stereoPingPongWidth).toBe(2);
    expect(sanitized.dryWetMix).toBe(1);
    expect(sanitized.outputTrimDb).toBe(6);

    // Tempo sync ms calculations at 120 BPM (quarter = 500ms, dotted-eighth = 375ms, triplet = 166.7ms)
    expect(
      resolveTapeDelayTimeMs(
        sanitizeAudioTapeDelaySpringMatrixConfig({ syncDivision: 'quarter', tempoBpm: 120 }),
      ),
    ).toBe(500);
    expect(
      resolveTapeDelayTimeMs(
        sanitizeAudioTapeDelaySpringMatrixConfig({ syncDivision: 'dotted-eighth', tempoBpm: 120 }),
      ),
    ).toBe(375);
    expect(
      resolveTapeDelayTimeMs(
        sanitizeAudioTapeDelaySpringMatrixConfig({ syncDivision: 'triplet', tempoBpm: 120 }),
      ),
    ).toBe(166.7);
    expect(
      resolveTapeDelayTimeMs(
        sanitizeAudioTapeDelaySpringMatrixConfig({ syncDivision: 'free-ms', freeDelayMs: 245 }),
      ),
    ).toBe(245);

    const bypass = createBypassAudioTapeDelaySpringMatrixConfig();
    expect(isAudioTapeDelaySpringMatrixBypassed(bypass)).toBe(true);
    expect(buildAudioTapeDelaySpringMatrixFiltergraph(bypass)).toBe('anull');
    expect(summarizeAudioTapeDelaySpringMatrixConfig(bypass)).toBe(
      'Bypass (tape delay & spring matrix off)',
    );

    const { left, right } = createTransientBurstBuffer(4096, 48000);
    const leftCopy = new Float32Array(left);
    const rightCopy = new Float32Array(right);

    const out = processAudioTapeDelaySpringMatrixStereo(left, right, 48000, bypass);
    expect(Object.isFrozen(out)).toBe(true);
    expect(out.bypassed).toBe(true);
    expect(out.left).not.toBe(left);
    expect(out.right).not.toBe(right);
    expect(out.left).toEqual(leftCopy);
    expect(out.right).toEqual(rightCopy);
    expect(left).toEqual(leftCopy);
    expect(right).toEqual(rightCopy);
  });

  it('produces deterministic multi-head tape echoes, 3-spring reverb tails, and M/S ducking within the 0.99 ceiling', () => {
    const sampleRate = 24000;
    const { left, right } = createTransientBurstBuffer(sampleRate, sampleRate);

    const dubPreset = getAudioTapeDelaySpringMatrixPresetById('dub-master-triplet-tank');
    expect(dubPreset).not.toBeNull();
    if (!dubPreset) return;

    const run1 = processAudioTapeDelaySpringMatrixStereo(left, right, sampleRate, dubPreset.config);
    const run2 = processAudioTapeDelaySpringMatrixStereo(left, right, sampleRate, dubPreset.config);

    expect(Object.isFrozen(run1)).toBe(true);
    expect(run1.bypassed).toBe(false);
    expect(run1.peakAbs).toBeGreaterThan(0.05);
    expect(run1.peakAbs).toBeLessThanOrEqual(0.99);
    expect(run1.maxDuckingReductionDb).toBeGreaterThan(0.5);

    // Deterministic output across identical runs
    expect(run1.left).toEqual(run2.left);
    expect(run1.right).toEqual(run2.right);

    // Verify wet echo & spring tail energy persists well after the 120 ms dry burst ends
    let tailEnergy = 0;
    for (let i = Math.round(sampleRate * 0.25); i < sampleRate; i++) {
      tailEnergy += run1.left[i] * run1.left[i] + run1.right[i] * run1.right[i];
    }
    expect(tailEnergy).toBeGreaterThan(0.01);
  });

  it('synthesizes bounded FFmpeg filtergraphs and accurate deterministic telemetry across all 4 studio presets', () => {
    for (const preset of AUDIO_TAPE_DELAY_SPRING_MATRIX_PRESETS) {
      const telemetry = analyzeAudioTapeDelaySpringMatrixTelemetry(preset.config);
      expect(Object.isFrozen(telemetry)).toBe(true);
      expect(telemetry.bypassed).toBe(false);
      expect(telemetry.effectiveDelayMs).toBeGreaterThanOrEqual(20);
      expect(telemetry.activeHeadCount).toBeGreaterThanOrEqual(1);
      expect(telemetry.springDecaySeconds).toBeGreaterThan(0.3);
      expect(telemetry.stereoWidthPct).toBeGreaterThan(0);

      const graph = buildAudioTapeDelaySpringMatrixFiltergraph(preset.config);
      expect(graph).toContain('aecho=');
      expect(graph).toContain('lowpass=f=');
      expect(graph).toContain('alimiter=limit=0.99');
      expect(graph).not.toContain('NaN');
      expect(graph).not.toContain('Infinity');

      const summary = summarizeAudioTapeDelaySpringMatrixConfig(preset.config);
      expect(summary).toContain('ms)');
      expect(summary).toContain('Mix ');
    }
  });
});
