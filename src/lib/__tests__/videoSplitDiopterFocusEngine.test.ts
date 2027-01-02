/**
 * Pro-NLE Phase 124 — Video Optical Split-Field Diopter, Tilt-Plane Focus Blur
 * & Anamorphic Edge Bokeh Engine Unit Tests
 */
import { describe, expect, it } from 'vitest';
import {
  VIDEO_SPLIT_DIOPTER_BOUNDS,
  VIDEO_SPLIT_DIOPTER_MODES,
  VIDEO_SPLIT_DIOPTER_PRESETS,
  VIDEO_SPLIT_DIOPTER_PRESET_MAP,
  analyzeVideoSplitDiopterTelemetry,
  applyVideoSplitDiopterFocusToRgba,
  buildVideoSplitDiopterFilterGraph,
  createBypassVideoSplitDiopterConfig,
  getVideoSplitDiopterModeLabel,
  getVideoSplitDiopterPresetById,
  isVideoSplitDiopterBypassed,
  normalizeVideoSplitDiopterMode,
  sanitizeVideoSplitDiopterConfig,
  summarizeVideoSplitDiopterConfig,
  updateVideoSplitDiopterConfig,
} from '@/lib/videoSplitDiopterFocusEngine';

function createSyntheticTestFrame(width: number, height: number): Uint8ClampedArray {
  const rgba = new Uint8ClampedArray(width * height * 4);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const idx = (y * width + x) * 4;
      const checker = ((x >> 1) + (y >> 1)) % 2 === 0;
      // Sharp checkerboard texture with bright specular highlight patch near edges
      const isHighlight = x >= width - 4 && y <= 4;
      rgba[idx] = isHighlight ? 250 : checker ? 220 : 35;
      rgba[idx + 1] = isHighlight ? 245 : checker ? 180 : 50;
      rgba[idx + 2] = isHighlight ? 235 : checker ? 140 : 85;
      rgba[idx + 3] = 200 + ((x + y) % 55);
    }
  }
  return rgba;
}

describe('Phase 124 — videoSplitDiopterFocusEngine', () => {
  it('deeply freezes bounds, modes, presets, preset map, and rejects unknown or prototype keys', () => {
    expect(Object.isFrozen(VIDEO_SPLIT_DIOPTER_BOUNDS)).toBe(true);
    expect(Object.isFrozen(VIDEO_SPLIT_DIOPTER_BOUNDS.nearDiopterPower)).toBe(true);
    expect(Object.isFrozen(VIDEO_SPLIT_DIOPTER_MODES)).toBe(true);
    expect(VIDEO_SPLIT_DIOPTER_MODES).toHaveLength(4);
    expect(Object.isFrozen(VIDEO_SPLIT_DIOPTER_PRESETS)).toBe(true);
    expect(VIDEO_SPLIT_DIOPTER_PRESETS).toHaveLength(4);
    expect(Object.isFrozen(VIDEO_SPLIT_DIOPTER_PRESET_MAP)).toBe(true);

    for (const preset of VIDEO_SPLIT_DIOPTER_PRESETS) {
      expect(Object.isFrozen(preset)).toBe(true);
      expect(Object.isFrozen(preset.config)).toBe(true);
      expect(getVideoSplitDiopterPresetById(preset.id)).toBe(preset);
    }

    expect(getVideoSplitDiopterPresetById('')).toBeNull();
    expect(getVideoSplitDiopterPresetById('non-existent')).toBeNull();
    expect(getVideoSplitDiopterPresetById('__proto__')).toBeNull();
    expect(getVideoSplitDiopterPresetById('constructor')).toBeNull();
    expect(getVideoSplitDiopterPresetById('toString')).toBeNull();
  });

  it('sanitizes out-of-range/non-finite inputs and provides immutable updateVideoSplitDiopterConfig helper', () => {
    const sanitized = sanitizeVideoSplitDiopterConfig({
      enabled: true,
      mode: 'invalid-mode' as never,
      splitPositionPct: 999,
      splitAngleDeg: -500,
      seamFeatherPct: Number.NaN,
      nearDiopterPower: 12.5,
      farFocusRetentionPct: -40,
      focalBandCenterPct: 2,
      tiltAngleDeg: 180,
      falloffGradientPct: Number.POSITIVE_INFINITY,
      aspectRatio: 5.5,
      catsEyeIntensity: 250,
      highlightBloom: -15,
      mixPct: 140,
    });

    expect(Object.isFrozen(sanitized)).toBe(true);
    expect(sanitized.mode).toBe('split-diopter');
    expect(sanitized.splitPositionPct).toBe(90);
    expect(sanitized.splitAngleDeg).toBe(-90);
    expect(sanitized.seamFeatherPct).toBe(12);
    expect(sanitized.nearDiopterPower).toBe(4);
    expect(sanitized.farFocusRetentionPct).toBe(0);
    expect(sanitized.focalBandCenterPct).toBe(10);
    expect(sanitized.tiltAngleDeg).toBe(45);
    expect(sanitized.falloffGradientPct).toBe(40);
    expect(sanitized.aspectRatio).toBe(2.4);
    expect(sanitized.catsEyeIntensity).toBe(100);
    expect(sanitized.highlightBloom).toBe(0);
    expect(sanitized.mixPct).toBe(100);

    const updated = updateVideoSplitDiopterConfig(sanitized, {
      mode: 'anamorphic-edge-bokeh',
      aspectRatio: 2.0,
    });
    expect(Object.isFrozen(updated)).toBe(true);
    expect(updated).not.toBe(sanitized);
    expect(updated.mode).toBe('anamorphic-edge-bokeh');
    expect(updated.aspectRatio).toBe(2.0);
    expect(sanitized.mode).toBe('split-diopter');
    expect(normalizeVideoSplitDiopterMode('tilt-plane-scheimpflug')).toBe(
      'tilt-plane-scheimpflug',
    );
    expect(getVideoSplitDiopterModeLabel('dual-subject-diopter')).toBe('Dual-Subject Diopter');
  });

  it('performs exact bit-identical non-mutating bypass when disabled or mixPct is 0', () => {
    const width = 16;
    const height = 12;
    const src = createSyntheticTestFrame(width, height);
    const snapshot = new Uint8ClampedArray(src);
    const bypass = createBypassVideoSplitDiopterConfig();

    expect(isVideoSplitDiopterBypassed(bypass)).toBe(true);
    expect(buildVideoSplitDiopterFilterGraph(bypass)).toBe('null');
    expect(summarizeVideoSplitDiopterConfig(bypass)).toBe('Bypass (planar focus)');

    const out = applyVideoSplitDiopterFocusToRgba(src, width, height, bypass);
    expect(out).not.toBe(src);
    expect(Array.from(out)).toEqual(Array.from(snapshot));
    expect(Array.from(src)).toEqual(Array.from(snapshot));

    const telemetry = analyzeVideoSplitDiopterTelemetry(src, width, height, bypass);
    expect(Object.isFrozen(telemetry)).toBe(true);
    expect(telemetry.isBypassed).toBe(true);
    expect(telemetry.effectiveDiopterPower).toBe(0);
    expect(telemetry.seamFeatherPx).toBe(0);
    expect(telemetry.bokehSqueezeRatio).toBe(1.0);
    expect(telemetry.blurKernelLoad).toBe(0);
    expect(telemetry.meanLumaBefore).toBe(telemetry.meanLumaAfter);
  });

  it('deterministically processes RGBA frames across all 4 presets while preserving alpha verbatim and never mutating input', () => {
    const width = 20;
    const height = 14;
    const src = createSyntheticTestFrame(width, height);
    const snapshot = new Uint8ClampedArray(src);

    for (const preset of VIDEO_SPLIT_DIOPTER_PRESETS) {
      const outA = applyVideoSplitDiopterFocusToRgba(src, width, height, preset.config);
      const outB = applyVideoSplitDiopterFocusToRgba(src, width, height, preset.config);

      // Deterministic identical output
      expect(Array.from(outA)).toEqual(Array.from(outB));
      // Source never mutated
      expect(Array.from(src)).toEqual(Array.from(snapshot));

      // Verbatim alpha preservation & visible RGB modification
      let rgbDiffs = 0;
      for (let i = 0; i < width * height; i++) {
        const idx = i * 4;
        expect(outA[idx + 3]).toBe(src[idx + 3]);
        if (
          outA[idx] !== src[idx] ||
          outA[idx + 1] !== src[idx + 1] ||
          outA[idx + 2] !== src[idx + 2]
        ) {
          rgbDiffs++;
        }
      }
      expect(rgbDiffs).toBeGreaterThan(0);

      const telemetry = analyzeVideoSplitDiopterTelemetry(src, width, height, preset.config);
      expect(Object.isFrozen(telemetry)).toBe(true);
      expect(telemetry.isBypassed).toBe(false);
      expect(telemetry.pixelCount).toBe(width * height);
      expect(telemetry.effectiveDiopterPower).toBeGreaterThan(0);
      expect(telemetry.seamFeatherPx).toBeGreaterThan(0);
      expect(telemetry.bokehSqueezeRatio).toBeGreaterThanOrEqual(1.0);
      expect(telemetry.blurKernelLoad).toBeGreaterThan(0);
      expect(telemetry.affectedPixelPct).toBeGreaterThan(0);
    }
  });

  it('builds safe bounded numeric FFmpeg filtergraphs and concise summaries for active presets', () => {
    const depalma = getVideoSplitDiopterPresetById('depalma-split-diopter-thriller');
    const anamorphic = getVideoSplitDiopterPresetById('anamorphic-2x-edge-bokeh');
    expect(depalma).not.toBeNull();
    expect(anamorphic).not.toBeNull();

    const depalmaGraph = buildVideoSplitDiopterFilterGraph(depalma!.config);
    expect(depalmaGraph).toContain('gblur=sigma=');
    expect(depalmaGraph).toContain('vignette=angle=');
    expect(depalmaGraph).toContain('eq=brightness=');
    expect(depalmaGraph).not.toMatch(/[;`$()|]/);

    const anamorphicGraph = buildVideoSplitDiopterFilterGraph(anamorphic!.config);
    expect(anamorphicGraph).toContain('gblur=sigma=');
    expect(anamorphicGraph).toContain('sigmaV=');

    const summary = summarizeVideoSplitDiopterConfig(depalma!.config);
    expect(summary).toContain('Split-Field Diopter');
    expect(summary).toContain('+2.5D');
    expect(summary).toContain('Split 48% (12% seam)');
    expect(summary).toContain('1.35x bokeh');
    expect(summary).toContain('Mix 94%');
  });

  it('handles invalid dimensions safely without throwing', () => {
    const empty = new Uint8ClampedArray(0);
    const preset = VIDEO_SPLIT_DIOPTER_PRESETS[0];
    const out = applyVideoSplitDiopterFocusToRgba(empty, 0, 0, preset.config);
    expect(out.length).toBe(0);

    const telemetry = analyzeVideoSplitDiopterTelemetry(empty, -4, 10, preset.config);
    expect(telemetry.isBypassed).toBe(true);
    expect(telemetry.pixelCount).toBe(0);
  });
});
