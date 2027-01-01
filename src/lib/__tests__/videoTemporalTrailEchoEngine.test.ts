/**
 * Pro-NLE Phase 96 — Unit Tests for Pure Zero-Dep Video Temporal Frame-Trail,
 * Optical Echo & Shutter-Angle Ghosting Engine (`src/lib/videoTemporalTrailEchoEngine.ts`)
 */
import { describe, expect, it } from 'vitest';
import {
  DEFAULT_VIDEO_TEMPORAL_TRAIL_ECHO_CONFIG,
  VIDEO_TEMPORAL_TRAIL_ECHO_LIMITS,
  VIDEO_TEMPORAL_TRAIL_ECHO_PRESETS,
  VIDEO_TEMPORAL_TRAIL_ECHO_PRESET_MAP,
  analyzeVideoTemporalTrailEchoTelemetry,
  buildVideoTemporalTrailEchoFiltergraph,
  createBypassVideoTemporalTrailEchoConfig,
  getVideoTemporalTrailEchoModeLabel,
  getVideoTemporalTrailEchoPresetById,
  normalizeVideoTemporalTrailEchoConfig,
  normalizeVideoTemporalTrailEchoMode,
  processVideoTemporalTrailEchoRgba,
  summarizeVideoTemporalTrailEchoConfig,
} from '@/lib/videoTemporalTrailEchoEngine';

function createSolidRgba(
  width: number,
  height: number,
  r: number,
  g: number,
  b: number,
  a: number,
): Uint8ClampedArray {
  const out = new Uint8ClampedArray(width * height * 4);
  for (let i = 0; i < out.length; i += 4) {
    out[i] = r;
    out[i + 1] = g;
    out[i + 2] = b;
    out[i + 3] = a;
  }
  return out;
}

describe('videoTemporalTrailEchoEngine (Pro-NLE Phase 96)', () => {
  it('exposes 4 deeply frozen studio presets backed by ReadonlyMap with prototype-safe lookup', () => {
    expect(VIDEO_TEMPORAL_TRAIL_ECHO_PRESETS).toHaveLength(4);
    expect(Object.isFrozen(VIDEO_TEMPORAL_TRAIL_ECHO_PRESETS)).toBe(true);
    expect(Object.isFrozen(VIDEO_TEMPORAL_TRAIL_ECHO_LIMITS)).toBe(true);
    expect(Object.isFrozen(DEFAULT_VIDEO_TEMPORAL_TRAIL_ECHO_CONFIG)).toBe(true);
    expect(VIDEO_TEMPORAL_TRAIL_ECHO_PRESET_MAP.size).toBe(4);

    for (const preset of VIDEO_TEMPORAL_TRAIL_ECHO_PRESETS) {
      expect(Object.isFrozen(preset)).toBe(true);
      expect(Object.isFrozen(preset.config)).toBe(true);
      expect(getVideoTemporalTrailEchoPresetById(preset.id)).toBe(preset);
    }

    expect(getVideoTemporalTrailEchoPresetById('wong-kar-wai-360-shutter')?.config.mode).toBe(
      'shutter-ghosting',
    );
    expect(getVideoTemporalTrailEchoPresetById('neon-light-trails')?.config.mode).toBe(
      'light-trail-max',
    );
    expect(getVideoTemporalTrailEchoPresetById('rgb-prism-time-echo')?.config.mode).toBe(
      'chromatic-rgb-lag',
    );
    expect(getVideoTemporalTrailEchoPresetById('dream-feedback-smear')?.config.mode).toBe(
      'feedback-echo-decay',
    );

    // Prototype-pollution & unknown keys must return null
    expect(getVideoTemporalTrailEchoPresetById('__proto__')).toBeNull();
    expect(getVideoTemporalTrailEchoPresetById('constructor')).toBeNull();
    expect(getVideoTemporalTrailEchoPresetById('toString')).toBeNull();
    expect(getVideoTemporalTrailEchoPresetById('nonexistent-preset')).toBeNull();
  });

  it('clamps finite config parameters and switch-validates temporal modes safely', () => {
    expect(normalizeVideoTemporalTrailEchoMode('shutter-ghosting')).toBe('shutter-ghosting');
    expect(normalizeVideoTemporalTrailEchoMode('light-trail-max')).toBe('light-trail-max');
    expect(normalizeVideoTemporalTrailEchoMode('chromatic-rgb-lag')).toBe('chromatic-rgb-lag');
    expect(normalizeVideoTemporalTrailEchoMode('feedback-echo-decay')).toBe('feedback-echo-decay');
    expect(normalizeVideoTemporalTrailEchoMode('__proto__')).toBe('shutter-ghosting');
    expect(normalizeVideoTemporalTrailEchoMode('invalid-mode', 'light-trail-max')).toBe(
      'light-trail-max',
    );

    const clampedHigh = normalizeVideoTemporalTrailEchoConfig({
      enabled: true,
      mode: 'chromatic-rgb-lag',
      trailFrames: 99,
      decay: 180,
      lumaThreshold: 240,
      chromaSpread: 500,
      mix: 300,
    });
    expect(clampedHigh.trailFrames).toBe(12);
    expect(clampedHigh.decay).toBe(95);
    expect(clampedHigh.lumaThreshold).toBe(100);
    expect(clampedHigh.chromaSpread).toBe(100);
    expect(clampedHigh.mix).toBe(100);
    expect(Object.isFrozen(clampedHigh)).toBe(true);

    const clampedLow = normalizeVideoTemporalTrailEchoConfig({
      enabled: true,
      mode: 'shutter-ghosting',
      trailFrames: -5,
      decay: -20,
      lumaThreshold: -10,
      chromaSpread: -50,
      mix: -10,
    });
    expect(clampedLow.trailFrames).toBe(1);
    expect(clampedLow.decay).toBe(0);
    expect(clampedLow.lumaThreshold).toBe(0);
    expect(clampedLow.chromaSpread).toBe(0);
    expect(clampedLow.mix).toBe(0);

    const nonFinite = normalizeVideoTemporalTrailEchoConfig({
      enabled: true,
      trailFrames: Number.NaN,
      decay: Number.POSITIVE_INFINITY,
      lumaThreshold: Number.NEGATIVE_INFINITY,
      chromaSpread: Number.NaN,
      mix: Number.NaN,
    });
    expect(nonFinite.trailFrames).toBe(DEFAULT_VIDEO_TEMPORAL_TRAIL_ECHO_CONFIG.trailFrames);
    expect(nonFinite.decay).toBe(DEFAULT_VIDEO_TEMPORAL_TRAIL_ECHO_CONFIG.decay);
    expect(nonFinite.lumaThreshold).toBe(DEFAULT_VIDEO_TEMPORAL_TRAIL_ECHO_CONFIG.lumaThreshold);
    expect(nonFinite.chromaSpread).toBe(DEFAULT_VIDEO_TEMPORAL_TRAIL_ECHO_CONFIG.chromaSpread);
    expect(nonFinite.mix).toBe(DEFAULT_VIDEO_TEMPORAL_TRAIL_ECHO_CONFIG.mix);
  });

  it('guarantees exact bit-identical non-mutating bypass and verbatim alpha preservation', () => {
    const current = createSolidRgba(4, 4, 40, 80, 120, 173);
    const previous = createSolidRgba(4, 4, 240, 200, 100, 255);
    const currentSnapshot = new Uint8ClampedArray(current);
    const previousSnapshot = new Uint8ClampedArray(previous);

    // 1. Bypass via disabled config
    const bypassDisabled = processVideoTemporalTrailEchoRgba(
      current,
      previous,
      4,
      4,
      createBypassVideoTemporalTrailEchoConfig(),
    );
    expect(bypassDisabled).not.toBe(current);
    expect(Array.from(bypassDisabled)).toEqual(Array.from(currentSnapshot));

    // 2. Bypass via mix === 0
    const bypassMixZero = processVideoTemporalTrailEchoRgba(current, previous, 4, 4, {
      enabled: true,
      mode: 'shutter-ghosting',
      trailFrames: 6,
      decay: 80,
      mix: 0,
    });
    expect(Array.from(bypassMixZero)).toEqual(Array.from(currentSnapshot));

    // 3. Bypass via null previous frame
    const bypassNullPrev = processVideoTemporalTrailEchoRgba(current, null, 4, 4, {
      enabled: true,
      mode: 'shutter-ghosting',
      trailFrames: 6,
      decay: 80,
      mix: 100,
    });
    expect(Array.from(bypassNullPrev)).toEqual(Array.from(currentSnapshot));

    // 4. Bypass via mismatched previous buffer length
    const shortPrev = new Uint8ClampedArray(8);
    const bypassMismatch = processVideoTemporalTrailEchoRgba(current, shortPrev, 4, 4, {
      enabled: true,
      mode: 'shutter-ghosting',
      trailFrames: 6,
      decay: 80,
      mix: 100,
    });
    expect(Array.from(bypassMismatch)).toEqual(Array.from(currentSnapshot));

    // Inputs never mutated
    expect(Array.from(current)).toEqual(Array.from(currentSnapshot));
    expect(Array.from(previous)).toEqual(Array.from(previousSnapshot));
  });

  it('produces deterministic distinct output across all 4 temporal modes while preserving alpha verbatim', () => {
    const current = createSolidRgba(4, 4, 20, 30, 40, 199);
    const previous = createSolidRgba(4, 4, 230, 210, 190, 255);
    const currentSnapshot = new Uint8ClampedArray(current);
    const previousSnapshot = new Uint8ClampedArray(previous);

    const shutter = processVideoTemporalTrailEchoRgba(current, previous, 4, 4, {
      enabled: true,
      mode: 'shutter-ghosting',
      trailFrames: 6,
      decay: 75,
      mix: 85,
    });
    // Repeat call is deterministic bit-for-bit
    const shutterRepeat = processVideoTemporalTrailEchoRgba(current, previous, 4, 4, {
      enabled: true,
      mode: 'shutter-ghosting',
      trailFrames: 6,
      decay: 75,
      mix: 85,
    });
    expect(Array.from(shutter)).toEqual(Array.from(shutterRepeat));
    expect(shutter[0]).toBeGreaterThan(current[0]);
    expect(shutter[3]).toBe(199);

    // light-trail-max: bright previous frame passes threshold, dark previous frame does not
    const lightBright = processVideoTemporalTrailEchoRgba(current, previous, 4, 4, {
      enabled: true,
      mode: 'light-trail-max',
      trailFrames: 8,
      decay: 85,
      lumaThreshold: 60,
      mix: 90,
    });
    expect(lightBright[0]).toBeGreaterThan(current[0]);
    expect(lightBright[3]).toBe(199);

    const darkPrev = createSolidRgba(4, 4, 30, 30, 30, 255);
    const lightDark = processVideoTemporalTrailEchoRgba(current, darkPrev, 4, 4, {
      enabled: true,
      mode: 'light-trail-max',
      trailFrames: 8,
      decay: 85,
      lumaThreshold: 60,
      mix: 90,
    });
    expect(lightDark[0]).toBe(current[0]);
    expect(lightDark[1]).toBe(current[1]);
    expect(lightDark[2]).toBe(current[2]);

    // chromatic-rgb-lag: Red trails more strongly than Blue when chromaSpread is high
    const neutralCurr = createSolidRgba(2, 2, 20, 20, 20, 211);
    const neutralPrev = createSolidRgba(2, 2, 220, 220, 220, 255);
    const chromaLag = processVideoTemporalTrailEchoRgba(neutralCurr, neutralPrev, 2, 2, {
      enabled: true,
      mode: 'chromatic-rgb-lag',
      trailFrames: 7,
      decay: 78,
      chromaSpread: 90,
      mix: 100,
    });
    expect(chromaLag[0]).toBeGreaterThan(chromaLag[1]);
    expect(chromaLag[1]).toBeGreaterThan(chromaLag[2]);
    expect(chromaLag[3]).toBe(211);

    // feedback-echo-decay
    const feedback = processVideoTemporalTrailEchoRgba(current, previous, 4, 4, {
      enabled: true,
      mode: 'feedback-echo-decay',
      trailFrames: 10,
      decay: 88,
      mix: 85,
    });
    expect(feedback[0]).toBeGreaterThan(current[0]);
    expect(feedback[3]).toBe(199);

    // Inputs never mutated
    expect(Array.from(current)).toEqual(Array.from(currentSnapshot));
    expect(Array.from(previous)).toEqual(Array.from(previousSnapshot));
  });

  it('computes deterministic telemetry, FFmpeg filtergraphs, mode labels, and human-readable summaries', () => {
    const current = createSolidRgba(4, 4, 20, 30, 40, 255);
    const previous = createSolidRgba(4, 4, 220, 210, 200, 255);

    const bypassTel = analyzeVideoTemporalTrailEchoTelemetry(
      current,
      previous,
      4,
      4,
      createBypassVideoTemporalTrailEchoConfig(),
    );
    expect(bypassTel.bypassed).toBe(true);
    expect(bypassTel.interFrameMotionDeltaPct).toBeGreaterThan(50);
    expect(bypassTel.activeTrailCoveragePct).toBe(0);
    expect(bypassTel.persistenceHalfLifeFrames).toBe(0);
    expect(bypassTel.virtualShutterAngleDeg).toBe(180);

    const preset = getVideoTemporalTrailEchoPresetById('wong-kar-wai-360-shutter');
    expect(preset).not.toBeNull();
    const activeTel = analyzeVideoTemporalTrailEchoTelemetry(
      current,
      previous,
      4,
      4,
      preset?.config,
    );
    expect(activeTel.bypassed).toBe(false);
    expect(activeTel.interFrameMotionDeltaPct).toBeGreaterThan(50);
    expect(activeTel.activeTrailCoveragePct).toBe(100);
    expect(activeTel.persistenceHalfLifeFrames).toBeGreaterThan(0);
    expect(activeTel.persistenceHalfLifeFrames).toBeLessThanOrEqual(6);
    expect(activeTel.virtualShutterAngleDeg).toBeGreaterThan(180);

    // FFmpeg filtergraphs
    expect(buildVideoTemporalTrailEchoFiltergraph(createBypassVideoTemporalTrailEchoConfig())).toBe(
      'null',
    );
    expect(
      buildVideoTemporalTrailEchoFiltergraph(
        getVideoTemporalTrailEchoPresetById('wong-kar-wai-360-shutter')?.config,
      ),
    ).toContain('tmix=frames=6');
    expect(
      buildVideoTemporalTrailEchoFiltergraph(
        getVideoTemporalTrailEchoPresetById('neon-light-trails')?.config,
      ),
    ).toContain('lagfun=decay=');
    expect(
      buildVideoTemporalTrailEchoFiltergraph(
        getVideoTemporalTrailEchoPresetById('neon-light-trails')?.config,
      ),
    ).toContain('tblend=all_mode=lighten');
    expect(
      buildVideoTemporalTrailEchoFiltergraph(
        getVideoTemporalTrailEchoPresetById('rgb-prism-time-echo')?.config,
      ),
    ).toContain('tblend=all_mode=average');
    expect(
      buildVideoTemporalTrailEchoFiltergraph(
        getVideoTemporalTrailEchoPresetById('dream-feedback-smear')?.config,
      ),
    ).toContain('tmix=frames=');

    // Mode labels & summaries
    expect(getVideoTemporalTrailEchoModeLabel('shutter-ghosting')).toBe('Shutter Ghosting');
    expect(getVideoTemporalTrailEchoModeLabel('light-trail-max')).toBe('Light Trail Max');
    expect(getVideoTemporalTrailEchoModeLabel('chromatic-rgb-lag')).toBe('Chromatic RGB Lag');
    expect(getVideoTemporalTrailEchoModeLabel('feedback-echo-decay')).toBe('Feedback Echo Decay');

    expect(summarizeVideoTemporalTrailEchoConfig(createBypassVideoTemporalTrailEchoConfig())).toBe(
      'Bypass (no temporal trail / echo)',
    );
    const summary = summarizeVideoTemporalTrailEchoConfig(preset?.config);
    expect(summary).toContain('Shutter Ghosting');
    expect(summary).toContain('6f trail');
    expect(summary).toContain('Decay 74%');
    expect(summary).toContain('Mix 82%');
  });
});
