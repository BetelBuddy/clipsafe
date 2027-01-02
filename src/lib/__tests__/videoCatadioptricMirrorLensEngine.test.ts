import { describe, expect, it } from 'vitest';
import {
  VIDEO_CATADIOPTRIC_MIRROR_LENS_BOUNDS,
  VIDEO_CATADIOPTRIC_MIRROR_LENS_MODES,
  VIDEO_CATADIOPTRIC_MIRROR_LENS_PRESETS,
  VIDEO_CATADIOPTRIC_MIRROR_LENS_PRESET_MAP,
  analyzeVideoCatadioptricMirrorLensTelemetry,
  buildVideoCatadioptricMirrorLensFiltergraph,
  createBypassVideoCatadioptricMirrorLensConfig,
  getVideoCatadioptricMirrorLensModeLabel,
  getVideoCatadioptricMirrorLensPresetById,
  isVideoCatadioptricMirrorLensBypassed,
  processVideoCatadioptricMirrorLensRgba,
  sanitizeVideoCatadioptricMirrorLensConfig,
  sanitizeVideoCatadioptricMirrorLensMode,
  summarizeVideoCatadioptricMirrorLensConfig,
} from '@/lib/videoCatadioptricMirrorLensEngine';

function createSpecularHighlightTestFrame(width: number, height: number): Uint8ClampedArray {
  const buf = new Uint8ClampedArray(width * height * 4);
  const cx = Math.floor(width / 2);
  const cy = Math.floor(height / 2);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const idx = (y * width + x) * 4;
      const dx = x - cx;
      const dy = y - cy;
      if (dx * dx + dy * dy <= 2) {
        // Bright specular point source at frame center
        buf[idx] = 250;
        buf[idx + 1] = 242;
        buf[idx + 2] = 228;
      } else {
        // Mid-dark evening background
        buf[idx] = 42;
        buf[idx + 1] = 56;
        buf[idx + 2] = 84;
      }
      buf[idx + 3] = (x + y) % 4 === 0 ? 196 : 255;
    }
  }
  return buf;
}

describe('Pro-NLE Phase 146 — Video Optical Cinema Catadioptric Donut Bokeh, Mirror-Lens Vignette & Telephoto Compression Engine', () => {
  it('exposes deeply frozen bounds, 4 switch-validated modes, 4 studio presets, and prototype-safe ReadonlyMap lookup', () => {
    expect(Object.isFrozen(VIDEO_CATADIOPTRIC_MIRROR_LENS_BOUNDS)).toBe(true);
    expect(Object.isFrozen(VIDEO_CATADIOPTRIC_MIRROR_LENS_MODES)).toBe(true);
    expect(VIDEO_CATADIOPTRIC_MIRROR_LENS_MODES).toEqual([
      'reflex-500mm-donut',
      'macro-mirror-ring',
      'vintage-russian-mto',
      'cinema-telephoto-glow',
    ]);

    expect(VIDEO_CATADIOPTRIC_MIRROR_LENS_PRESETS).toHaveLength(4);
    expect(Object.isFrozen(VIDEO_CATADIOPTRIC_MIRROR_LENS_PRESETS)).toBe(true);
    expect(VIDEO_CATADIOPTRIC_MIRROR_LENS_PRESET_MAP.size).toBe(4);

    for (const preset of VIDEO_CATADIOPTRIC_MIRROR_LENS_PRESETS) {
      expect(Object.isFrozen(preset)).toBe(true);
      expect(Object.isFrozen(preset.config)).toBe(true);
      expect(preset.description.length).toBeGreaterThan(40);
      expect(getVideoCatadioptricMirrorLensPresetById(preset.id)).toBe(preset);
    }

    // Prototype-safe lookup rejects unknown and Object.prototype keys
    expect(getVideoCatadioptricMirrorLensPresetById('nonexistent-preset')).toBeNull();
    expect(getVideoCatadioptricMirrorLensPresetById('__proto__')).toBeNull();
    expect(getVideoCatadioptricMirrorLensPresetById('constructor')).toBeNull();
    expect(getVideoCatadioptricMirrorLensPresetById('toString')).toBeNull();
    expect(getVideoCatadioptricMirrorLensPresetById('prototype')).toBeNull();

    // Switch-validated mode sanitization and labels
    expect(sanitizeVideoCatadioptricMirrorLensMode('vintage-russian-mto')).toBe(
      'vintage-russian-mto',
    );
    expect(sanitizeVideoCatadioptricMirrorLensMode('__proto__')).toBe('reflex-500mm-donut');
    expect(getVideoCatadioptricMirrorLensModeLabel('reflex-500mm-donut')).toBe(
      'Reflex 500mm Donut',
    );
    expect(getVideoCatadioptricMirrorLensModeLabel('macro-mirror-ring')).toBe('Macro Mirror Ring');
    expect(getVideoCatadioptricMirrorLensModeLabel('vintage-russian-mto')).toBe(
      'Vintage Russian MTO',
    );
    expect(getVideoCatadioptricMirrorLensModeLabel('cinema-telephoto-glow')).toBe(
      'Cinema Telephoto Glow',
    );
  });

  it('sanitizes non-finite inputs with strict clamping and preserves exact bit-identical non-mutating bypass', () => {
    const sanitized = sanitizeVideoCatadioptricMirrorLensConfig({
      enabled: true,
      mode: 'invalid-mode' as never,
      donutRadiusPx: 99,
      obstructionRatio: 120,
      highlightThreshold: Number.NaN,
      vignetteStrength: 250,
      telephotoCompression: -40,
      flareBalance: Number.POSITIVE_INFINITY,
      mix: 180,
      showRingKernel: true,
    });
    expect(Object.isFrozen(sanitized)).toBe(true);
    expect(sanitized.mode).toBe('reflex-500mm-donut');
    expect(sanitized.donutRadiusPx).toBe(16);
    expect(sanitized.obstructionRatio).toBe(75);
    expect(sanitized.highlightThreshold).toBe(68);
    expect(sanitized.vignetteStrength).toBe(100);
    expect(sanitized.telephotoCompression).toBe(0);
    expect(sanitized.flareBalance).toBe(0);
    expect(sanitized.mix).toBe(100);
    expect(sanitized.showRingKernel).toBe(true);

    const bypass = createBypassVideoCatadioptricMirrorLensConfig();
    expect(isVideoCatadioptricMirrorLensBypassed(bypass)).toBe(true);

    const src = createSpecularHighlightTestFrame(24, 24);
    const snapshot = new Uint8ClampedArray(src);
    const outBypass = processVideoCatadioptricMirrorLensRgba(src, 24, 24, bypass);
    expect(outBypass).not.toBe(src);
    expect(outBypass).toEqual(snapshot);
    expect(src).toEqual(snapshot);

    // Mix === 0 also returns exact bit-identical bypass
    const outZeroMix = processVideoCatadioptricMirrorLensRgba(src, 24, 24, {
      enabled: true,
      mode: 'reflex-500mm-donut',
      donutRadiusPx: 8,
      mix: 0,
    });
    expect(outZeroMix).toEqual(snapshot);
  });

  it('applies deterministic annular donut bokeh & radial vignette across all 4 presets, supports diagnostic ring-kernel mode, and preserves alpha verbatim', () => {
    const src = createSpecularHighlightTestFrame(24, 24);
    const snapshot = new Uint8ClampedArray(src);

    const outputs = new Map<string, Uint8ClampedArray>();
    for (const preset of VIDEO_CATADIOPTRIC_MIRROR_LENS_PRESETS) {
      const first = processVideoCatadioptricMirrorLensRgba(src, 24, 24, preset.config);
      const second = processVideoCatadioptricMirrorLensRgba(src, 24, 24, preset.config);
      expect(first).toEqual(second);
      expect(src).toEqual(snapshot);
      for (let i = 0; i < first.length; i += 4) {
        expect(first[i]).toBeLessThanOrEqual(255);
        expect(first[i + 1]).toBeLessThanOrEqual(255);
        expect(first[i + 2]).toBeLessThanOrEqual(255);
        expect(first[i + 3]).toBe(src[i + 3]);
      }
      outputs.set(preset.id, first);
    }

    // Distinct presets produce distinct optical outputs
    expect(outputs.get('reflex-500mm-f8')).not.toEqual(outputs.get('vintage-mto-1000mm'));
    expect(outputs.get('macro-donut-sparkle')).not.toEqual(outputs.get('cinema-tele-mirror'));

    // Corner pixel is darkened by radial mirror-lens vignette relative to unprocessed dark background
    const mtoOut = outputs.get('vintage-mto-1000mm')!;
    expect(mtoOut[2]).toBeLessThan(src[2]);

    // Diagnostic showRingKernel renders monochrome (R === G === B) with brighter ring energy at radius ~6 px from center
    const ringDiag = processVideoCatadioptricMirrorLensRgba(src, 24, 24, {
      enabled: true,
      mode: 'reflex-500mm-donut',
      donutRadiusPx: 6,
      obstructionRatio: 55,
      highlightThreshold: 60,
      vignetteStrength: 0,
      mix: 100,
      showRingKernel: true,
    });
    const ringIdx = (12 * 24 + 18) * 4; // 6 px right of center (12, 12)
    expect(ringDiag[ringIdx]).toBe(ringDiag[ringIdx + 1]);
    expect(ringDiag[ringIdx + 1]).toBe(ringDiag[ringIdx + 2]);
    expect(ringDiag[ringIdx]).toBeGreaterThan(0);
    expect(ringDiag[ringIdx + 3]).toBe(src[ringIdx + 3]);
  });

  it('returns deeply frozen telemetry, bounded numeric FFmpeg filtergraph, and concise summary', () => {
    const bypass = createBypassVideoCatadioptricMirrorLensConfig();
    const bypassTelemetry = analyzeVideoCatadioptricMirrorLensTelemetry(bypass);
    expect(Object.isFrozen(bypassTelemetry)).toBe(true);
    expect(bypassTelemetry.bypassed).toBe(true);
    expect(bypassTelemetry.effectiveRingRadiusPx).toBe(0);
    expect(bypassTelemetry.vignetteStopLossEv).toBe(0);
    expect(buildVideoCatadioptricMirrorLensFiltergraph(bypass)).toBe('null');
    expect(summarizeVideoCatadioptricMirrorLensConfig(bypass)).toBe(
      'Bypass (catadioptric mirror lens off)',
    );

    const reflex = getVideoCatadioptricMirrorLensPresetById('reflex-500mm-f8');
    expect(reflex).not.toBeNull();
    const activeTelemetry = analyzeVideoCatadioptricMirrorLensTelemetry(reflex!.config);
    expect(Object.isFrozen(activeTelemetry)).toBe(true);
    expect(activeTelemetry.bypassed).toBe(false);
    expect(activeTelemetry.effectiveRingRadiusPx).toBeGreaterThan(5);
    expect(activeTelemetry.obstructionPct).toBe(52);
    expect(activeTelemetry.vignetteStopLossEv).toBeGreaterThan(0.5);
    expect(activeTelemetry.teleCompressionPct).toBeGreaterThan(40);
    expect(activeTelemetry.effectiveOpticalDrivePct).toBeGreaterThan(30);

    for (const preset of VIDEO_CATADIOPTRIC_MIRROR_LENS_PRESETS) {
      const fg = buildVideoCatadioptricMirrorLensFiltergraph(preset.config);
      expect(fg).toContain('gblur=sigma=');
      expect(fg).toContain('vignette=angle=');
      expect(fg).toContain('eq=contrast=');
      expect(fg).not.toMatch(/NaN|Infinity|undefined/);
    }

    const kernelFg = buildVideoCatadioptricMirrorLensFiltergraph({
      ...reflex!.config,
      showRingKernel: true,
    });
    expect(kernelFg).toContain('format=gray');
    expect(kernelFg).not.toMatch(/NaN|Infinity|undefined/);

    expect(summarizeVideoCatadioptricMirrorLensConfig(reflex!.config)).toBe(
      'Reflex 500mm Donut · Ring 6.5px · Obst 52% · Vig 46% · Mix 92%',
    );
    expect(
      summarizeVideoCatadioptricMirrorLensConfig({ ...reflex!.config, showRingKernel: true }),
    ).toBe('Reflex 500mm Donut · Ring 6.5px · Obst 52% · Vig 46% · Mix 92% · Ring Kernel');
  });
});
