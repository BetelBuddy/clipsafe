/**
 * Pro-NLE Phase 88: Unit tests for Pure Zero-Dep Video Shadow/Highlight Recovery,
 * Local Tone Compression & Midtone Contrast Engine.
 */
import { describe, expect, it } from 'vitest';
import {
  DEFAULT_VIDEO_SHADOW_HIGHLIGHT_RECOVERY_CONFIG,
  VIDEO_SHADOW_HIGHLIGHT_RECOVERY_PRESETS,
  VIDEO_SHADOW_HIGHLIGHT_RECOVERY_PRESET_MAP,
  analyzeVideoShadowHighlightRecoveryTelemetry,
  applyVideoShadowHighlightRecoveryToRgba,
  buildVideoShadowHighlightRecoveryFiltergraph,
  createBypassVideoShadowHighlightRecoveryConfig,
  getVideoShadowHighlightRecoveryModeLabel,
  getVideoShadowHighlightRecoveryPresetById,
  normalizeVideoShadowHighlightRecoveryMode,
  sanitizeVideoShadowHighlightRecoveryConfig,
  summarizeVideoShadowHighlightRecoveryConfig,
  type VideoShadowHighlightRecoveryMode,
} from '@/lib/videoShadowHighlightRecoveryEngine';

function createGradientAndHighContrastRgba(width: number, height: number): Uint8ClampedArray {
  const buf = new Uint8ClampedArray(width * height * 4);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const idx = (y * width + x) * 4;
      const frac = x / Math.max(1, width - 1);
      // Mix deep shadows, midtones, and bright highlights with colored channels and varied alpha
      const r = Math.round(12 + frac * 238);
      const g = Math.round(18 + frac * 224);
      const b = Math.round(28 + frac * 212);
      buf[idx] = r;
      buf[idx + 1] = g;
      buf[idx + 2] = b;
      buf[idx + 3] = y % 2 === 0 ? 255 : 192;
    }
  }
  return buf;
}

describe('Pro-NLE Phase 88 — Video Shadow/Highlight Recovery Engine', () => {
  it('deeply freezes defaults & 4 studio presets and provides prototype-safe ReadonlyMap lookup', () => {
    expect(Object.isFrozen(DEFAULT_VIDEO_SHADOW_HIGHLIGHT_RECOVERY_CONFIG)).toBe(true);
    expect(createBypassVideoShadowHighlightRecoveryConfig()).toBe(
      DEFAULT_VIDEO_SHADOW_HIGHLIGHT_RECOVERY_CONFIG,
    );

    expect(VIDEO_SHADOW_HIGHLIGHT_RECOVERY_PRESETS).toHaveLength(4);
    expect(Object.isFrozen(VIDEO_SHADOW_HIGHLIGHT_RECOVERY_PRESETS)).toBe(true);
    expect(VIDEO_SHADOW_HIGHLIGHT_RECOVERY_PRESET_MAP.size).toBe(4);

    const expectedIds = [
      'backlit-interview-rescue',
      'bright-sky-highlight-save',
      'cinematic-local-dynamic-range',
      'subtle-midtone-punch',
    ] as const;

    for (const id of expectedIds) {
      const preset = getVideoShadowHighlightRecoveryPresetById(id);
      expect(preset).toBeDefined();
      expect(Object.isFrozen(preset)).toBe(true);
      expect(Object.isFrozen(preset?.config)).toBe(true);
      expect(preset?.config.enabled).toBe(true);
    }

    // Prototype-pollution & invalid key safety
    expect(getVideoShadowHighlightRecoveryPresetById('__proto__')).toBeUndefined();
    expect(getVideoShadowHighlightRecoveryPresetById('constructor')).toBeUndefined();
    expect(getVideoShadowHighlightRecoveryPresetById('toString')).toBeUndefined();
    expect(getVideoShadowHighlightRecoveryPresetById(null)).toBeUndefined();
    expect(getVideoShadowHighlightRecoveryPresetById(42)).toBeUndefined();
  });

  it('sanitizes and clamps all config fields and validates all 4 operating modes via switch', () => {
    const modes: VideoShadowHighlightRecoveryMode[] = [
      'shadow-lift-rescue',
      'highlight-rolloff-protect',
      'hdr-local-tone-compress',
      'backlit-subject-balance',
    ];
    for (const mode of modes) {
      expect(normalizeVideoShadowHighlightRecoveryMode(mode)).toBe(mode);
      expect(getVideoShadowHighlightRecoveryModeLabel(mode).length).toBeGreaterThan(5);
    }
    expect(normalizeVideoShadowHighlightRecoveryMode('__proto__')).toBe('backlit-subject-balance');
    expect(normalizeVideoShadowHighlightRecoveryMode(undefined)).toBe('backlit-subject-balance');

    const sanitized = sanitizeVideoShadowHighlightRecoveryConfig({
      enabled: true,
      mode: 'unknown-mode' as VideoShadowHighlightRecoveryMode,
      shadows: 999,
      highlights: -999,
      midtoneContrast: 120,
      shadowPivot: 2,
      highlightPivot: 150,
      colorPreserve: Number.NaN,
      mix: Number.POSITIVE_INFINITY,
    });

    expect(Object.isFrozen(sanitized)).toBe(true);
    expect(sanitized.enabled).toBe(true);
    expect(sanitized.mode).toBe('backlit-subject-balance');
    expect(sanitized.shadows).toBe(100);
    expect(sanitized.highlights).toBe(-100);
    expect(sanitized.midtoneContrast).toBe(50);
    expect(sanitized.shadowPivot).toBe(15);
    expect(sanitized.highlightPivot).toBe(90);
    expect(sanitized.colorPreserve).toBe(75);
    expect(sanitized.mix).toBe(0);
  });

  it('guarantees exact bit-identical non-mutating bypass when disabled or mix === 0', () => {
    const width = 16;
    const height = 8;
    const source = createGradientAndHighContrastRgba(width, height);
    const snapshot = new Uint8ClampedArray(source);

    const disabledOut = applyVideoShadowHighlightRecoveryToRgba(source, width, height, {
      enabled: false,
      mode: 'backlit-subject-balance',
      shadows: 80,
      highlights: -80,
      midtoneContrast: 30,
      mix: 100,
    });
    expect(disabledOut).not.toBe(source);
    expect(Array.from(disabledOut)).toEqual(Array.from(snapshot));
    expect(Array.from(source)).toEqual(Array.from(snapshot));

    const zeroMixOut = applyVideoShadowHighlightRecoveryToRgba(source, width, height, {
      enabled: true,
      mode: 'hdr-local-tone-compress',
      shadows: 75,
      highlights: -75,
      midtoneContrast: 25,
      mix: 0,
    });
    expect(Array.from(zeroMixOut)).toEqual(Array.from(snapshot));
    expect(Array.from(source)).toEqual(Array.from(snapshot));
  });

  it('lifts dark shadows, recovers bright highlights, shapes midtone contrast, and preserves alpha verbatim', () => {
    const width = 8;
    const height = 4;

    // 1. Dark shadow frame: positive shadows lifts luminance
    const darkFrame = new Uint8ClampedArray(width * height * 4);
    for (let i = 0; i < darkFrame.length; i += 4) {
      darkFrame[i] = 36;
      darkFrame[i + 1] = 28;
      darkFrame[i + 2] = 22;
      darkFrame[i + 3] = 177;
    }
    const darkSnapshot = new Uint8ClampedArray(darkFrame);
    const lifted = applyVideoShadowHighlightRecoveryToRgba(darkFrame, width, height, {
      enabled: true,
      mode: 'shadow-lift-rescue',
      shadows: 75,
      highlights: 0,
      midtoneContrast: 0,
      shadowPivot: 40,
      highlightPivot: 75,
      colorPreserve: 85,
      mix: 100,
    });
    expect(Array.from(darkFrame)).toEqual(Array.from(darkSnapshot)); // non-mutating
    expect(lifted[0]).toBeGreaterThan(darkFrame[0]);
    expect(lifted[1]).toBeGreaterThan(darkFrame[1]);
    expect(lifted[2]).toBeGreaterThan(darkFrame[2]);
    // Warm R > G > B hue ratio preserved
    expect(lifted[0]).toBeGreaterThan(lifted[1]);
    expect(lifted[1]).toBeGreaterThan(lifted[2]);
    // Alpha preserved verbatim
    for (let i = 3; i < lifted.length; i += 4) {
      expect(lifted[i]).toBe(177);
    }

    const darkTelemetry = analyzeVideoShadowHighlightRecoveryTelemetry(
      darkFrame,
      lifted,
      width,
      height,
      { shadowPivot: 40, highlightPivot: 75 },
    );
    expect(Object.isFrozen(darkTelemetry)).toBe(true);
    expect(darkTelemetry.meanLuminanceDelta).toBeGreaterThan(5);
    expect(darkTelemetry.clippedBlackPct).toBe(0);

    // 2. Bright highlight frame: negative highlights compresses luminance downward
    const brightFrame = new Uint8ClampedArray(width * height * 4);
    for (let i = 0; i < brightFrame.length; i += 4) {
      brightFrame[i] = 240;
      brightFrame[i + 1] = 236;
      brightFrame[i + 2] = 228;
      brightFrame[i + 3] = 211;
    }
    const recovered = applyVideoShadowHighlightRecoveryToRgba(brightFrame, width, height, {
      enabled: true,
      mode: 'highlight-rolloff-protect',
      shadows: 0,
      highlights: -80,
      midtoneContrast: 0,
      shadowPivot: 30,
      highlightPivot: 60,
      colorPreserve: 85,
      mix: 100,
    });
    expect(recovered[0]).toBeLessThan(brightFrame[0]);
    expect(recovered[1]).toBeLessThan(brightFrame[1]);
    expect(recovered[2]).toBeLessThan(brightFrame[2]);
    for (let i = 3; i < recovered.length; i += 4) {
      expect(recovered[i]).toBe(211);
    }

    const brightTelemetry = analyzeVideoShadowHighlightRecoveryTelemetry(
      brightFrame,
      recovered,
      width,
      height,
      { shadowPivot: 30, highlightPivot: 60 },
    );
    expect(brightTelemetry.meanLuminanceDelta).toBeLessThan(-5);
    expect(brightTelemetry.highlightZonePct).toBeGreaterThan(0);

    // 3. Full gradient frame with preset: verify telemetry bounds & dynamicRangeSpread
    const grad = createGradientAndHighContrastRgba(16, 8);
    const preset = getVideoShadowHighlightRecoveryPresetById('cinematic-local-dynamic-range')!;
    const graded = applyVideoShadowHighlightRecoveryToRgba(grad, 16, 8, preset.config);
    const gradTelemetry = analyzeVideoShadowHighlightRecoveryTelemetry(
      grad,
      graded,
      16,
      8,
      preset.config,
    );
    expect(gradTelemetry.shadowZonePct).toBeGreaterThan(0);
    expect(gradTelemetry.highlightZonePct).toBeGreaterThan(0);
    expect(gradTelemetry.dynamicRangeSpread).toBeGreaterThan(100);
    expect(gradTelemetry.clippedWhitePct).toBeLessThanOrEqual(100);
    expect(gradTelemetry.clippedBlackPct).toBeLessThanOrEqual(100);
  });

  it('builds deterministic FFmpeg curves/eq filtergraphs and human-readable summaries', () => {
    expect(buildVideoShadowHighlightRecoveryFiltergraph(null)).toBe('null');
    expect(
      buildVideoShadowHighlightRecoveryFiltergraph(createBypassVideoShadowHighlightRecoveryConfig()),
    ).toBe('null');
    expect(
      summarizeVideoShadowHighlightRecoveryConfig(createBypassVideoShadowHighlightRecoveryConfig()),
    ).toBe('Bypass (no shadow/highlight recovery)');

    for (const preset of VIDEO_SHADOW_HIGHLIGHT_RECOVERY_PRESETS) {
      const fg1 = buildVideoShadowHighlightRecoveryFiltergraph(preset.config);
      const fg2 = buildVideoShadowHighlightRecoveryFiltergraph(preset.config);
      expect(fg1).toBe(fg2);
      expect(fg1).toContain("curves=m='");
      expect(fg1).toContain(',eq=contrast=');
      expect(fg1).toContain(':saturation=');

      const summary = summarizeVideoShadowHighlightRecoveryConfig(preset.config);
      expect(summary).toContain('Shadows');
      expect(summary).toContain('Highlights');
      expect(summary).toContain('Midtone');
      expect(summary).toContain('Mix');
    }
  });
});
