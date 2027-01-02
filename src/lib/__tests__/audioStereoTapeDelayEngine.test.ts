/**
 * Pro-NLE Phase 87 — Unit Tests for Audio Stereo Delay, Ping-Pong Echo &
 * Tape Feedback Engine.
 */
import { describe, expect, it } from 'vitest';
import {
  AUDIO_STEREO_TAPE_DELAY_PRESETS,
  AUDIO_STEREO_TAPE_DELAY_PRESET_MAP,
  DEFAULT_AUDIO_STEREO_TAPE_DELAY_CONFIG,
  analyzeAudioStereoTapeDelayTelemetry,
  buildAudioStereoTapeDelayFiltergraph,
  createBypassAudioStereoTapeDelayConfig,
  getAudioStereoTapeDelayPresetById,
  normalizeAudioStereoTapeDelayMode,
  processAudioStereoTapeDelay,
  sanitizeAudioStereoTapeDelayConfig,
  summarizeAudioStereoTapeDelayConfig,
} from '@/lib/audioStereoTapeDelayEngine';

function createImpulseBuffer(length: number, amplitude = 0.6): Float32Array {
  const out = new Float32Array(length);
  for (let i = 0; i < Math.min(32, length); i += 1) {
    out[i] = amplitude * Math.sin((Math.PI * i) / 32);
  }
  return out;
}

function createTestSine(
  freqHz: number,
  sampleRate: number,
  length: number,
  amplitude = 0.25,
): Float32Array {
  const out = new Float32Array(length);
  for (let i = 0; i < length; i += 1) {
    out[i] = amplitude * Math.sin((2 * Math.PI * freqHz * i) / sampleRate);
  }
  return out;
}

function measureRangeEnergy(buf: Float32Array, start: number, end: number): number {
  let sumSq = 0;
  const clampedStart = Math.max(0, start);
  const clampedEnd = Math.min(buf.length, end);
  for (let i = clampedStart; i < clampedEnd; i += 1) {
    sumSq += buf[i] * buf[i];
  }
  return Math.sqrt(sumSq / Math.max(1, clampedEnd - clampedStart));
}

describe('Pro-NLE Phase 87 — Audio Stereo Delay, Ping-Pong Echo & Tape Feedback Engine', () => {
  it('deeply freezes defaults and all 4 studio presets and enforces prototype-safe ReadonlyMap lookup', () => {
    expect(Object.isFrozen(DEFAULT_AUDIO_STEREO_TAPE_DELAY_CONFIG)).toBe(true);
    expect(Object.isFrozen(AUDIO_STEREO_TAPE_DELAY_PRESETS)).toBe(true);
    expect(AUDIO_STEREO_TAPE_DELAY_PRESETS).toHaveLength(4);
    expect(AUDIO_STEREO_TAPE_DELAY_PRESET_MAP.size).toBe(4);

    const expectedIds = [
      'slapback-vocal-booth',
      'wide-ping-pong-echo',
      'warm-tape-space-echo',
      'cinematic-dub-trails',
    ];
    expect(AUDIO_STEREO_TAPE_DELAY_PRESETS.map((p) => p.id)).toEqual(expectedIds);

    for (const preset of AUDIO_STEREO_TAPE_DELAY_PRESETS) {
      expect(Object.isFrozen(preset)).toBe(true);
      expect(Object.isFrozen(preset.config)).toBe(true);
      expect(getAudioStereoTapeDelayPresetById(preset.id)).toBe(preset);
    }

    // Prototype-pollution & unknown keys must safely return undefined
    expect(getAudioStereoTapeDelayPresetById('__proto__')).toBeUndefined();
    expect(getAudioStereoTapeDelayPresetById('constructor')).toBeUndefined();
    expect(getAudioStereoTapeDelayPresetById('toString')).toBeUndefined();
    expect(getAudioStereoTapeDelayPresetById('non-existent')).toBeUndefined();
  });

  it('clamps out-of-range and non-finite config values and switch-validates all 4 modes', () => {
    expect(normalizeAudioStereoTapeDelayMode('stereo-dual-delay')).toBe('stereo-dual-delay');
    expect(normalizeAudioStereoTapeDelayMode('ping-pong-echo')).toBe('ping-pong-echo');
    expect(normalizeAudioStereoTapeDelayMode('vintage-tape-echo')).toBe('vintage-tape-echo');
    expect(normalizeAudioStereoTapeDelayMode('slapback-dialogue-double')).toBe(
      'slapback-dialogue-double',
    );
    expect(normalizeAudioStereoTapeDelayMode('__proto__')).toBe('stereo-dual-delay');

    const sanitized = sanitizeAudioStereoTapeDelayConfig({
      enabled: true,
      mode: 'unknown-mode' as never,
      leftDelayMs: 1,
      rightDelayMs: 9999,
      feedback: 150,
      highCutHz: 50000,
      lowCutHz: 5,
      tapeFlutter: -20,
      stereoSpread: 500,
      mix: Number.NaN,
    });

    expect(Object.isFrozen(sanitized)).toBe(true);
    expect(sanitized.mode).toBe('stereo-dual-delay');
    expect(sanitized.leftDelayMs).toBe(10);
    expect(sanitized.rightDelayMs).toBe(1200);
    expect(sanitized.feedback).toBe(85);
    expect(sanitized.highCutHz).toBe(16000);
    expect(sanitized.lowCutHz).toBe(40);
    expect(sanitized.tapeFlutter).toBe(0);
    expect(sanitized.stereoSpread).toBe(100);
    expect(sanitized.mix).toBe(0);
  });

  it('returns exact bit-identical non-mutated bypass copy when disabled or mix === 0', () => {
    const left = createTestSine(440, 48000, 1024, 0.35);
    const right = createTestSine(660, 48000, 1024, 0.25);
    const leftSnap = new Float32Array(left);
    const rightSnap = new Float32Array(right);

    const bypassRes = processAudioStereoTapeDelay(
      [left, right],
      48000,
      createBypassAudioStereoTapeDelayConfig(),
    );

    expect(bypassRes.bypassed).toBe(true);
    expect(bypassRes.telemetry.bypassed).toBe(true);
    expect(bypassRes.channels[0]).not.toBe(left);
    expect(Array.from(bypassRes.channels[0])).toEqual(Array.from(leftSnap));
    expect(Array.from(bypassRes.channels[1])).toEqual(Array.from(rightSnap));
    expect(Array.from(left)).toEqual(Array.from(leftSnap));
    expect(Array.from(right)).toEqual(Array.from(rightSnap));

    const zeroMixRes = processAudioStereoTapeDelay([left, right], 48000, {
      enabled: true,
      mode: 'ping-pong-echo',
      feedback: 65,
      mix: 0,
    });
    expect(zeroMixRes.bypassed).toBe(true);
    expect(Array.from(zeroMixRes.channels[0])).toEqual(Array.from(leftSnap));
    expect(Array.from(zeroMixRes.channels[1])).toEqual(Array.from(rightSnap));
  });

  it('generates cross-channel ping-pong echoes, tape flutter trails, and obeys Float32 soft ceiling <= 0.99', () => {
    const sr = 16000;
    const len = 4800; // 300 ms
    const impulseL = createImpulseBuffer(len, 0.7);
    const impulseR = createImpulseBuffer(len, 0.7);

    // Ping-pong echo: L=40ms (640 samples), R=60ms (960 samples)
    const ppRes = processAudioStereoTapeDelay([impulseL, impulseR], sr, {
      enabled: true,
      mode: 'ping-pong-echo',
      leftDelayMs: 40,
      rightDelayMs: 60,
      feedback: 55,
      highCutHz: 6000,
      lowCutHz: 150,
      tapeFlutter: 0,
      stereoSpread: 90,
      mix: 60,
    });

    expect(ppRes.bypassed).toBe(false);
    // First bounce arrives around 40ms (sample ~640) stronger on Left
    const firstTapL = measureRangeEnergy(ppRes.channels[0], 620, 720);
    const firstTapR = measureRangeEnergy(ppRes.channels[1], 620, 720);
    expect(firstTapL).toBeGreaterThan(0.02);
    expect(firstTapL).toBeGreaterThan(firstTapR * 1.5);

    // Second bounce crosses into Right around 40 + 60 = 100ms (sample ~1600)
    const secondTapR = measureRangeEnergy(ppRes.channels[1], 1560, 1700);
    expect(secondTapR).toBeGreaterThan(0.01);
    expect(ppRes.telemetry.stereoWidthDelta).toBeGreaterThan(0);
    expect(ppRes.telemetry.estimatedTailDecayMs).toBeGreaterThan(100);

    // Vintage tape echo on hot stereo input must stay finite and <= 0.99
    const hotL = createTestSine(330, sr, 2400, 0.95);
    const hotR = createTestSine(440, sr, 2400, 0.95);
    const tapeRes = processAudioStereoTapeDelay([hotL, hotR], sr, {
      enabled: true,
      mode: 'vintage-tape-echo',
      leftDelayMs: 30,
      rightDelayMs: 45,
      feedback: 85,
      highCutHz: 3200,
      lowCutHz: 200,
      tapeFlutter: 75,
      stereoSpread: 80,
      mix: 80,
    });

    for (const ch of tapeRes.channels) {
      for (let i = 0; i < ch.length; i += 1) {
        expect(Number.isFinite(ch[i])).toBe(true);
        expect(Math.abs(ch[i])).toBeLessThanOrEqual(0.99);
      }
    }
    expect(tapeRes.telemetry.peakCeilingHeadroomDb).toBeGreaterThanOrEqual(0);
  });

  it('produces deterministic telemetry, FFmpeg filtergraphs, and human-readable summaries', () => {
    expect(
      buildAudioStereoTapeDelayFiltergraph(createBypassAudioStereoTapeDelayConfig()),
    ).toBe('anull');
    expect(
      summarizeAudioStereoTapeDelayConfig(createBypassAudioStereoTapeDelayConfig()),
    ).toBe('Bypass (dry stereo delay)');

    const preset = getAudioStereoTapeDelayPresetById('warm-tape-space-echo');
    expect(preset).toBeDefined();

    const fg = buildAudioStereoTapeDelayFiltergraph(preset?.config);
    expect(fg).toContain('highpass=f=240');
    expect(fg).toContain('lowpass=f=3400');
    expect(fg).toContain('aecho=');
    expect(fg).toContain('340|365');
    expect(fg).toContain('alimiter=limit=0.99:level=false');

    const summary = summarizeAudioStereoTapeDelayConfig(preset?.config);
    expect(summary).toContain('Vintage Tape Echo');
    expect(summary).toContain('L 340 ms / R 365 ms');
    expect(summary).toContain('FB 54%');
    expect(summary).toContain('Flutter 62%');
    expect(summary).toContain('Mix 44%');

    const stereoL = createTestSine(500, 48000, 1024, 0.25);
    const stereoR = createTestSine(500, 48000, 1024, 0.25);
    const t1 = analyzeAudioStereoTapeDelayTelemetry(
      [stereoL, stereoR],
      [stereoL, stereoR],
      48000,
      preset?.config,
    );
    const t2 = analyzeAudioStereoTapeDelayTelemetry(
      [stereoL, stereoR],
      [stereoL, stereoR],
      48000,
      preset?.config,
    );
    expect(Object.isFrozen(t1)).toBe(true);
    expect(t1).toEqual(t2);
    expect(t1.activeModeSummary).toContain('Vintage Tape Echo');
  });
});
