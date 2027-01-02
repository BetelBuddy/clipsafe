/**
 * Pro-NLE Phase 106 — Pure Zero-Dep Video Cinematic Film Gate Weave,
 * Frame Jitter & Organic Projector Flicker Engine Tests
 */
import { describe, expect, it } from 'vitest';
import {
  DEFAULT_VIDEO_FILM_GATE_WEAVE_FLICKER_CONFIG,
  VIDEO_FILM_GATE_WEAVE_FLICKER_LIMITS,
  VIDEO_FILM_GATE_WEAVE_FLICKER_PRESETS,
  VIDEO_FILM_GATE_WEAVE_FLICKER_PRESET_MAP,
  analyzeVideoFilmGateWeaveFlickerTelemetry,
  buildVideoFilmGateWeaveFlickerFiltergraph,
  createBypassVideoFilmGateWeaveFlickerConfig,
  evaluateVideoFilmGateWeaveFrameState,
  getVideoFilmGateWeaveFlickerModeLabel,
  getVideoFilmGateWeaveFlickerPresetById,
  normalizeVideoFilmGateWeaveFlickerMode,
  processVideoFilmGateWeaveFlickerRgba,
  sanitizeVideoFilmGateWeaveFlickerConfig,
  summarizeVideoFilmGateWeaveFlickerConfig,
  type VideoFilmGateWeaveFlickerMode,
} from '@/lib/videoFilmGateWeaveFlickerEngine';

function createGradientFrame(width: number, height: number): Uint8ClampedArray {
  const buf = new Uint8ClampedArray(width * height * 4);
  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      const idx = (y * width + x) * 4;
      buf[idx] = Math.round((x / Math.max(1, width - 1)) * 220) + 15;
      buf[idx + 1] = Math.round((y / Math.max(1, height - 1)) * 200) + 20;
      buf[idx + 2] = ((x * 7 + y * 11) % 180) + 35;
      buf[idx + 3] = ((x * 13 + y * 29) & 0xff) | 0;
    }
  }
  return buf;
}

function createUniformFrame(
  width: number,
  height: number,
  r = 140,
  g = 140,
  b = 140,
  a = 205,
): Uint8ClampedArray {
  const buf = new Uint8ClampedArray(width * height * 4);
  for (let i = 0; i < width * height; i += 1) {
    const idx = i * 4;
    buf[idx] = r;
    buf[idx + 1] = g;
    buf[idx + 2] = b;
    buf[idx + 3] = a;
  }
  return buf;
}

describe('Pro-NLE Phase 106 — Video Film Gate Weave, Frame Jitter & Organic Projector Flicker Engine', () => {
  it('exports deeply frozen limits, defaults, 4 studio presets, ReadonlyMap, and prototype-safe lookup', () => {
    expect(Object.isFrozen(VIDEO_FILM_GATE_WEAVE_FLICKER_LIMITS)).toBe(true);
    expect(Object.isFrozen(DEFAULT_VIDEO_FILM_GATE_WEAVE_FLICKER_CONFIG)).toBe(true);
    expect(Object.isFrozen(VIDEO_FILM_GATE_WEAVE_FLICKER_PRESETS)).toBe(true);
    expect(VIDEO_FILM_GATE_WEAVE_FLICKER_PRESETS).toHaveLength(4);
    expect(VIDEO_FILM_GATE_WEAVE_FLICKER_PRESET_MAP.size).toBe(4);

    const expectedIds = [
      'super8-home-projector',
      '16mm-indie-cinema',
      '35mm-studio-gate',
      'damaged-archival-reel',
    ];
    expect(VIDEO_FILM_GATE_WEAVE_FLICKER_PRESETS.map((p) => p.id)).toEqual(expectedIds);

    for (const preset of VIDEO_FILM_GATE_WEAVE_FLICKER_PRESETS) {
      expect(Object.isFrozen(preset)).toBe(true);
      expect(Object.isFrozen(preset.config)).toBe(true);
      expect(preset.description.length).toBeGreaterThan(20);
      expect(getVideoFilmGateWeaveFlickerPresetById(preset.id)).toBe(preset);
      expect(VIDEO_FILM_GATE_WEAVE_FLICKER_PRESET_MAP.get(preset.id)).toBe(preset);
    }

    // Prototype-safe lookup rejects unknown and Object.prototype keys
    expect(getVideoFilmGateWeaveFlickerPresetById('__proto__')).toBeNull();
    expect(getVideoFilmGateWeaveFlickerPresetById('constructor')).toBeNull();
    expect(getVideoFilmGateWeaveFlickerPresetById('toString')).toBeNull();
    expect(getVideoFilmGateWeaveFlickerPresetById('nonexistent')).toBeNull();
    expect(getVideoFilmGateWeaveFlickerPresetById('')).toBeNull();
    expect(getVideoFilmGateWeaveFlickerPresetById(null)).toBeNull();
    expect(getVideoFilmGateWeaveFlickerPresetById(undefined)).toBeNull();
  });

  it('validates all 4 modes via switch and clamps finite config values safely', () => {
    const modes: VideoFilmGateWeaveFlickerMode[] = [
      'super8-gate-weave',
      '16mm-projector-flicker',
      '35mm-subtle-breathe',
      'archival-reel-jitter',
    ];
    for (const mode of modes) {
      expect(normalizeVideoFilmGateWeaveFlickerMode(mode)).toBe(mode);
      expect(getVideoFilmGateWeaveFlickerModeLabel(mode).length).toBeGreaterThan(5);
    }
    expect(normalizeVideoFilmGateWeaveFlickerMode('unknown')).toBe('16mm-projector-flicker');
    expect(normalizeVideoFilmGateWeaveFlickerMode('__proto__')).toBe('16mm-projector-flicker');

    const clampedHigh = sanitizeVideoFilmGateWeaveFlickerConfig({
      enabled: true,
      mode: 'archival-reel-jitter',
      weaveAmplitudePx: 999,
      rotationJitterDeg: 99,
      flickerDepth: 250,
      edgeOverscan: 50,
      frameIndex: 9999999,
      mix: 250,
    });
    expect(Object.isFrozen(clampedHigh)).toBe(true);
    expect(clampedHigh.weaveAmplitudePx).toBe(16);
    expect(clampedHigh.rotationJitterDeg).toBe(2);
    expect(clampedHigh.flickerDepth).toBe(40);
    expect(clampedHigh.edgeOverscan).toBe(10);
    expect(clampedHigh.frameIndex).toBe(1000000);
    expect(clampedHigh.mix).toBe(100);

    const clampedLow = sanitizeVideoFilmGateWeaveFlickerConfig({
      enabled: true,
      mode: 'super8-gate-weave',
      weaveAmplitudePx: -10,
      rotationJitterDeg: -5,
      flickerDepth: -20,
      edgeOverscan: -4,
      frameIndex: -15.7,
      mix: -50,
    });
    expect(clampedLow.weaveAmplitudePx).toBe(0);
    expect(clampedLow.rotationJitterDeg).toBe(0);
    expect(clampedLow.flickerDepth).toBe(0);
    expect(clampedLow.edgeOverscan).toBe(0);
    expect(clampedLow.frameIndex).toBe(0);
    expect(clampedLow.mix).toBe(0);

    const nonFinite = sanitizeVideoFilmGateWeaveFlickerConfig({
      enabled: true,
      weaveAmplitudePx: Number.NaN,
      rotationJitterDeg: Number.POSITIVE_INFINITY,
      flickerDepth: Number.NEGATIVE_INFINITY,
      edgeOverscan: Number.NaN,
      frameIndex: 42.6,
      mix: Number.NaN,
    });
    expect(nonFinite.weaveAmplitudePx).toBe(0);
    expect(nonFinite.rotationJitterDeg).toBe(0);
    expect(nonFinite.flickerDepth).toBe(0);
    expect(nonFinite.edgeOverscan).toBe(0);
    expect(nonFinite.frameIndex).toBe(43);
    expect(nonFinite.mix).toBe(0);
  });

  it('produces exact bit-identical non-mutating bypass when disabled or mix is 0', () => {
    const src = createGradientFrame(24, 18);
    const snapshot = new Uint8ClampedArray(src);

    const bypass1 = processVideoFilmGateWeaveFlickerRgba(
      src,
      24,
      18,
      createBypassVideoFilmGateWeaveFlickerConfig(),
    );
    expect(bypass1).not.toBe(src);
    expect(bypass1).toEqual(snapshot);
    expect(src).toEqual(snapshot);

    const bypass2 = processVideoFilmGateWeaveFlickerRgba(src, 24, 18, {
      enabled: true,
      mode: 'archival-reel-jitter',
      weaveAmplitudePx: 12,
      rotationJitterDeg: 1.5,
      flickerDepth: 35,
      edgeOverscan: 8,
      frameIndex: 19,
      mix: 0,
    });
    expect(bypass2).not.toBe(src);
    expect(bypass2).toEqual(snapshot);
  });

  it('computes deterministic frame-seeded weave, rotation, and flicker that varies across frame indices', () => {
    const cfgA = {
      enabled: true,
      mode: 'super8-gate-weave' as const,
      weaveAmplitudePx: 6,
      rotationJitterDeg: 0.8,
      flickerDepth: 20,
      edgeOverscan: 4,
      frameIndex: 15,
      mix: 100,
    };
    const stateA1 = evaluateVideoFilmGateWeaveFrameState(cfgA);
    const stateA2 = evaluateVideoFilmGateWeaveFrameState(cfgA);
    expect(Object.isFrozen(stateA1)).toBe(true);
    expect(stateA1).toEqual(stateA2);

    const stateB = evaluateVideoFilmGateWeaveFrameState({ ...cfgA, frameIndex: 16 });
    expect(stateB.dxPx).not.toBe(stateA1.dxPx);
    expect(stateB.dyPx).not.toBe(stateA1.dyPx);
    expect(stateB.flickerGain).not.toBe(stateA1.flickerGain);
    expect(stateA1.overscanScale).toBe(1.04);
    expect(stateA1.flickerGain).toBeGreaterThanOrEqual(0.55);
    expect(stateA1.flickerGain).toBeLessThanOrEqual(1.45);
  });

  it('applies overscan, bilinear weave/rotation, and luminance flicker while preserving alpha verbatim and not mutating source', () => {
    const src = createGradientFrame(32, 24);
    const snapshot = new Uint8ClampedArray(src);
    const preset = getVideoFilmGateWeaveFlickerPresetById('damaged-archival-reel');
    expect(preset).not.toBeNull();

    const out1 = processVideoFilmGateWeaveFlickerRgba(src, 32, 24, preset?.config);
    const out2 = processVideoFilmGateWeaveFlickerRgba(src, 32, 24, preset?.config);

    // Non-mutating & deterministic
    expect(src).toEqual(snapshot);
    expect(out1).toEqual(out2);

    // Visually distinct RGB pixels
    let rgbDiffCount = 0;
    for (let i = 0; i < 32 * 24; i += 1) {
      const idx = i * 4;
      if (out1[idx] !== src[idx] || out1[idx + 1] !== src[idx + 1] || out1[idx + 2] !== src[idx + 2]) {
        rgbDiffCount += 1;
      }
      // Alpha preserved verbatim
      expect(out1[idx + 3]).toBe(src[idx + 3]);
    }
    expect(rgbDiffCount).toBeGreaterThan(200);

    // Flicker-only on uniform frame modulates RGB cleanly without changing alpha
    const uniform = createUniformFrame(16, 16, 128, 128, 128, 177);
    const flickered = processVideoFilmGateWeaveFlickerRgba(uniform, 16, 16, {
      enabled: true,
      mode: '16mm-projector-flicker',
      weaveAmplitudePx: 0,
      rotationJitterDeg: 0,
      flickerDepth: 35,
      edgeOverscan: 0,
      frameIndex: 5,
      mix: 100,
    });
    expect(flickered[0]).not.toBe(128);
    expect(flickered[3]).toBe(177);
  });

  it('produces deterministic telemetry, valid FFmpeg filtergraphs, and readable summaries', () => {
    const src = createGradientFrame(24, 16);

    const bypassTel = analyzeVideoFilmGateWeaveFlickerTelemetry(
      src,
      24,
      16,
      createBypassVideoFilmGateWeaveFlickerConfig(),
    );
    expect(Object.isFrozen(bypassTel)).toBe(true);
    expect(bypassTel.bypassed).toBe(true);
    expect(bypassTel.flickerGain).toBe(1);
    expect(bypassTel.meanLumaDelta).toBe(0);
    expect(buildVideoFilmGateWeaveFlickerFiltergraph(createBypassVideoFilmGateWeaveFlickerConfig())).toBe(
      'null',
    );
    expect(summarizeVideoFilmGateWeaveFlickerConfig(createBypassVideoFilmGateWeaveFlickerConfig())).toBe(
      'Bypass (locked film gate)',
    );

    const super8 = getVideoFilmGateWeaveFlickerPresetById('super8-home-projector');
    expect(super8).not.toBeNull();
    const activeTel = analyzeVideoFilmGateWeaveFlickerTelemetry(src, 24, 16, super8?.config);
    expect(activeTel.bypassed).toBe(false);
    expect(activeTel.mode).toBe('super8-gate-weave');
    expect(activeTel.frameIndex).toBe(12);
    expect(activeTel.overscanScale).toBe(1.035);
    expect(activeTel.meanLumaDelta).toBeGreaterThan(0);

    const fg = buildVideoFilmGateWeaveFlickerFiltergraph(super8?.config);
    expect(fg).toContain('scale=iw*');
    expect(fg).toContain('rotate=');
    expect(fg).toContain('crop=w=iw/');
    expect(fg).toContain('eq=brightness=');

    const summary = summarizeVideoFilmGateWeaveFlickerConfig(super8?.config);
    expect(summary).toContain('Super 8 Gate Weave');
    expect(summary).toContain('Weave 4.5px');
    expect(summary).toContain('Flicker 16%');
    expect(summary).toContain('Mix 85%');
  });
});
