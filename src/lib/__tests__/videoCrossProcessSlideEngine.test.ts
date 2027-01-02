import { describe, expect, it } from 'vitest';
import {
  VIDEO_CROSS_PROCESS_SLIDE_BOUNDS,
  VIDEO_CROSS_PROCESS_SLIDE_MODES,
  VIDEO_CROSS_PROCESS_SLIDE_PRESETS,
  VIDEO_CROSS_PROCESS_SLIDE_PRESET_MAP,
  analyzeCrossProcessSlideTelemetry,
  applyCrossProcessSlideToRgba,
  buildCrossProcessSlideFiltergraph,
  createBypassVideoCrossProcessSlideConfig,
  getVideoCrossProcessSlideModeLabel,
  getVideoCrossProcessSlidePresetById,
  isVideoCrossProcessSlideActive,
  normalizeVideoCrossProcessSlideMode,
  sanitizeVideoCrossProcessSlideConfig,
  summarizeVideoCrossProcessSlideConfig,
} from '@/lib/videoCrossProcessSlideEngine';

function createGradientTestFrame(width: number, height: number): Uint8ClampedArray {
  const buf = new Uint8ClampedArray(width * height * 4);
  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      const idx = (y * width + x) * 4;
      const fx = width > 1 ? x / (width - 1) : 0.5;
      const fy = height > 1 ? y / (height - 1) : 0.5;
      buf[idx] = Math.round((0.12 + 0.84 * fx) * 255);
      buf[idx + 1] = Math.round((0.1 + 0.78 * (0.5 * fx + 0.5 * fy)) * 255);
      buf[idx + 2] = Math.round((0.14 + 0.8 * (1 - 0.35 * fy) * fx) * 255);
      buf[idx + 3] = 200 + ((x + y) % 55);
    }
  }
  return buf;
}

describe('Pro-NLE Phase 114 — videoCrossProcessSlideEngine', () => {
  it('exposes deeply frozen bounds, modes, presets, and prototype-safe ReadonlyMap lookup', () => {
    expect(Object.isFrozen(VIDEO_CROSS_PROCESS_SLIDE_BOUNDS)).toBe(true);
    expect(Object.isFrozen(VIDEO_CROSS_PROCESS_SLIDE_BOUNDS.bleachStrength)).toBe(true);
    expect(Object.isFrozen(VIDEO_CROSS_PROCESS_SLIDE_MODES)).toBe(true);
    expect(VIDEO_CROSS_PROCESS_SLIDE_MODES).toHaveLength(4);
    expect(Object.isFrozen(VIDEO_CROSS_PROCESS_SLIDE_PRESETS)).toBe(true);
    expect(VIDEO_CROSS_PROCESS_SLIDE_PRESETS).toHaveLength(4);
    expect(VIDEO_CROSS_PROCESS_SLIDE_PRESET_MAP.size).toBe(4);

    for (const preset of VIDEO_CROSS_PROCESS_SLIDE_PRESETS) {
      expect(Object.isFrozen(preset)).toBe(true);
      expect(Object.isFrozen(preset.config)).toBe(true);
      expect(preset.description.length).toBeGreaterThan(20);
      expect(getVideoCrossProcessSlidePresetById(preset.id)).toBe(preset);
    }

    // Prototype pollution safety: prototype keys and unknown IDs must return null
    expect(getVideoCrossProcessSlidePresetById('__proto__')).toBeNull();
    expect(getVideoCrossProcessSlidePresetById('constructor')).toBeNull();
    expect(getVideoCrossProcessSlidePresetById('toString')).toBeNull();
    expect(getVideoCrossProcessSlidePresetById('unknown-preset')).toBeNull();
    expect(getVideoCrossProcessSlidePresetById(null)).toBeNull();
    expect(getVideoCrossProcessSlidePresetById(42)).toBeNull();
  });

  it('sanitizes NaN, Infinity, and out-of-range inputs cleanly with zero NaN/Infinity leaks', () => {
    const sanitized = sanitizeVideoCrossProcessSlideConfig({
      enabled: true,
      mode: '__proto__' as never,
      bleachStrength: Number.NaN,
      shadowSilverDensity: Number.POSITIVE_INFINITY,
      crossProcessShift: -500,
      emulsionSaturation: 9999,
      splitBalance: Number.NEGATIVE_INFINITY,
      highlightRolloff: 180,
      mix: 250,
    });

    expect(Object.isFrozen(sanitized)).toBe(true);
    expect(sanitized.mode).toBe('bleach-bypass');
    expect(sanitized.bleachStrength).toBe(0);
    expect(sanitized.shadowSilverDensity).toBe(35);
    expect(sanitized.crossProcessShift).toBe(0);
    expect(sanitized.emulsionSaturation).toBe(200);
    expect(sanitized.splitBalance).toBe(0);
    expect(sanitized.highlightRolloff).toBe(100);
    expect(sanitized.mix).toBe(100);

    expect(normalizeVideoCrossProcessSlideMode('e6-to-c41')).toBe('e6-to-c41');
    expect(normalizeVideoCrossProcessSlideMode('invalid')).toBe('bleach-bypass');
    expect(getVideoCrossProcessSlideModeLabel('bleach-bypass')).toBe('Bleach Bypass');
    expect(getVideoCrossProcessSlideModeLabel('e6-to-c41')).toBe('E-6 → C-41 Slide');
    expect(getVideoCrossProcessSlideModeLabel('c41-to-e6')).toBe('C-41 → E-6 Print');
    expect(getVideoCrossProcessSlideModeLabel('vintage-slide')).toBe('Vintage Slide');
  });

  it('returns an exact bit-identical non-mutating copy on bypass and preserves alpha', () => {
    const frame = createGradientTestFrame(16, 12);
    const snapshot = new Uint8ClampedArray(frame);
    const bypass = createBypassVideoCrossProcessSlideConfig();

    expect(isVideoCrossProcessSlideActive(bypass)).toBe(false);
    expect(summarizeVideoCrossProcessSlideConfig(bypass)).toBe('Bypass (original film stock)');
    expect(buildCrossProcessSlideFiltergraph(bypass)).toBe('null');

    const out = applyCrossProcessSlideToRgba(frame, 16, 12, bypass);
    expect(out).not.toBe(frame);
    expect(out).toEqual(snapshot);
    expect(frame).toEqual(snapshot);

    // Enabled with mix=0 must also bypass identically
    const outZeroMix = applyCrossProcessSlideToRgba(frame, 16, 12, {
      enabled: true,
      mode: 'e6-to-c41',
      crossProcessShift: 90,
      mix: 0,
    });
    expect(outZeroMix).toEqual(snapshot);

    // Safe handling of invalid/zero dimensions
    const emptyOut = applyCrossProcessSlideToRgba(frame, 0, Number.NaN, {
      enabled: true,
      mix: 100,
    });
    expect(emptyOut).toEqual(snapshot);
  });

  it('applies deterministic silver-retention bleach-bypass contrast & desaturation while preserving alpha', () => {
    const frame = createGradientTestFrame(24, 16);
    const snapshot = new Uint8ClampedArray(frame);
    const noir = getVideoCrossProcessSlidePresetById('bleach-bypass-noir');
    expect(noir).not.toBeNull();

    const out1 = applyCrossProcessSlideToRgba(frame, 24, 16, noir!.config);
    const out2 = applyCrossProcessSlideToRgba(frame, 24, 16, noir!.config);
    expect(out1).toEqual(out2);
    expect(frame).toEqual(snapshot); // Non-mutating

    // Alpha preserved verbatim & RGB strictly clamped [0, 255]
    for (let i = 0; i < frame.length; i += 4) {
      expect(out1[i]).toBeGreaterThanOrEqual(0);
      expect(out1[i]).toBeLessThanOrEqual(255);
      expect(out1[i + 1]).toBeGreaterThanOrEqual(0);
      expect(out1[i + 1]).toBeLessThanOrEqual(255);
      expect(out1[i + 2]).toBeGreaterThanOrEqual(0);
      expect(out1[i + 2]).toBeLessThanOrEqual(255);
      expect(out1[i + 3]).toBe(frame[i + 3]);
    }

    const telemetry = analyzeCrossProcessSlideTelemetry(frame, 24, 16, noir!.config);
    expect(Object.isFrozen(telemetry)).toBe(true);
    expect(telemetry.isBypassed).toBe(false);
    expect(telemetry.mode).toBe('bleach-bypass');
    expect(telemetry.pixelCount).toBe(24 * 16);
    expect(telemetry.contrastStdAfter).toBeGreaterThan(telemetry.contrastStdBefore);
    expect(telemetry.meanSaturationAfter).toBeLessThan(telemetry.meanSaturationBefore);
    expect(telemetry.highlightRolloffCompressionPct).toBeGreaterThan(0);
  });

  it('produces distinct E-6→C-41 cyan/green shadows + warm highlights vs C-41→E-6 inverted casts and vintage slide saturation', () => {
    const frame = createGradientTestFrame(24, 16);
    const e6 = getVideoCrossProcessSlidePresetById('e6-to-c41-slide')!;
    const c41 = getVideoCrossProcessSlidePresetById('c41-to-e6-print')!;
    const kodachrome = getVideoCrossProcessSlidePresetById('vintage-kodachrome-punch')!;

    const telE6 = analyzeCrossProcessSlideTelemetry(frame, 24, 16, e6.config);
    const telC41 = analyzeCrossProcessSlideTelemetry(frame, 24, 16, c41.config);
    const telKoda = analyzeCrossProcessSlideTelemetry(frame, 24, 16, kodachrome.config);

    // E-6 -> C-41 pushes shadows toward cyan/green and highlights warmer
    expect(telE6.shadowCyanGreenShift).toBeGreaterThan(0);
    expect(telE6.highlightWarmMagentaShift).toBeGreaterThan(0);

    // C-41 -> E-6 reverses the chromatic tilt relative to E-6 -> C-41
    expect(telC41.shadowCyanGreenShift).toBeLessThan(telE6.shadowCyanGreenShift);
    expect(telC41.highlightWarmMagentaShift).toBeLessThan(telE6.highlightWarmMagentaShift);

    // Vintage Kodachrome boosts emulsion saturation with highlight shoulder compression
    expect(telKoda.meanSaturationAfter).toBeGreaterThan(telKoda.meanSaturationBefore);
    expect(telKoda.highlightRolloffCompressionPct).toBeGreaterThan(0);

    // Partial mix stays strictly between dry and full wet
    const halfMixOut = applyCrossProcessSlideToRgba(frame, 24, 16, {
      ...e6.config,
      mix: 50,
    });
    const fullWetOut = applyCrossProcessSlideToRgba(frame, 24, 16, {
      ...e6.config,
      mix: 100,
    });
    let diffHalf = 0;
    let diffFull = 0;
    for (let i = 0; i < frame.length; i += 4) {
      diffHalf += Math.abs(halfMixOut[i] - frame[i]);
      diffFull += Math.abs(fullWetOut[i] - frame[i]);
    }
    expect(diffHalf).toBeGreaterThan(0);
    expect(diffHalf).toBeLessThan(diffFull);
  });

  it('builds deterministic finite FFmpeg filtergraphs and concise summaries for all presets', () => {
    for (const preset of VIDEO_CROSS_PROCESS_SLIDE_PRESETS) {
      const fg = buildCrossProcessSlideFiltergraph(preset.config);
      expect(fg).not.toBe('null');
      expect(fg).toContain('eq=contrast=');
      expect(fg).toContain('colorbalance=');
      expect(fg).toContain('curves=master=');
      expect(fg).not.toContain('NaN');
      expect(fg).not.toContain('Infinity');

      const summary = summarizeVideoCrossProcessSlideConfig(preset.config);
      expect(summary).toContain(getVideoCrossProcessSlideModeLabel(preset.config.mode));
      expect(summary).toContain(`Mix ${Math.round(preset.config.mix)}%`);
    }

    const emptyTel = analyzeCrossProcessSlideTelemetry(new Uint8ClampedArray(0), 0, 0, null);
    expect(emptyTel.pixelCount).toBe(0);
    expect(emptyTel.isBypassed).toBe(true);
  });
});
