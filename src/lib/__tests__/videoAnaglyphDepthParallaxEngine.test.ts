import { describe, expect, it } from 'vitest';
import {
  VIDEO_ANAGLYPH_DEPTH_PARALLAX_BOUNDS,
  VIDEO_ANAGLYPH_DEPTH_PARALLAX_MODES,
  VIDEO_ANAGLYPH_DEPTH_PARALLAX_PRESETS,
  VIDEO_ANAGLYPH_DEPTH_PARALLAX_PRESET_MAP,
  analyzeVideoAnaglyphDepthParallaxTelemetry,
  buildVideoAnaglyphDepthParallaxFiltergraph,
  createBypassVideoAnaglyphDepthParallaxConfig,
  getVideoAnaglyphDepthParallaxModeLabel,
  getVideoAnaglyphDepthParallaxPresetById,
  isVideoAnaglyphDepthParallaxBypassed,
  processVideoAnaglyphDepthParallaxRgba,
  sanitizeVideoAnaglyphDepthParallaxConfig,
  sanitizeVideoAnaglyphDepthParallaxMode,
  summarizeVideoAnaglyphDepthParallaxConfig,
} from '@/lib/videoAnaglyphDepthParallaxEngine';

function createStereoDepthTestFrame(width: number, height: number): Uint8ClampedArray {
  const buf = new Uint8ClampedArray(width * height * 4);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const idx = (y * width + x) * 4;
      const inCenterBar = x >= Math.floor(width / 3) && x < Math.floor((2 * width) / 3);
      if (inCenterBar && y >= Math.floor(height / 3)) {
        // Bright foreground subject with distinct warm color
        buf[idx] = 220;
        buf[idx + 1] = 175;
        buf[idx + 2] = 110;
      } else {
        // Darker cool background
        buf[idx] = 35;
        buf[idx + 1] = 55;
        buf[idx + 2] = 90;
      }
      buf[idx + 3] = (x + y) % 4 === 0 ? 192 : 255;
    }
  }
  return buf;
}

describe('Pro-NLE Phase 144 — Video Optical Stereo Anaglyph 3D Depth, Parallax Convergence & Lenticular Relief Engine', () => {
  it('exposes deeply frozen bounds, 4 switch-validated modes, 4 studio presets, and prototype-safe ReadonlyMap lookup', () => {
    expect(Object.isFrozen(VIDEO_ANAGLYPH_DEPTH_PARALLAX_BOUNDS)).toBe(true);
    expect(Object.isFrozen(VIDEO_ANAGLYPH_DEPTH_PARALLAX_MODES)).toBe(true);
    expect(VIDEO_ANAGLYPH_DEPTH_PARALLAX_MODES).toEqual([
      'dubois-red-cyan',
      'half-color-anaglyph',
      'colorcode-amber-blue',
      'lenticular-parallax-relief',
    ]);

    expect(VIDEO_ANAGLYPH_DEPTH_PARALLAX_PRESETS).toHaveLength(4);
    expect(Object.isFrozen(VIDEO_ANAGLYPH_DEPTH_PARALLAX_PRESETS)).toBe(true);
    expect(VIDEO_ANAGLYPH_DEPTH_PARALLAX_PRESET_MAP.size).toBe(4);

    for (const preset of VIDEO_ANAGLYPH_DEPTH_PARALLAX_PRESETS) {
      expect(Object.isFrozen(preset)).toBe(true);
      expect(Object.isFrozen(preset.config)).toBe(true);
      expect(preset.description.length).toBeGreaterThan(40);
      expect(getVideoAnaglyphDepthParallaxPresetById(preset.id)).toBe(preset);
    }

    // Prototype-safe lookup rejects unknown and Object.prototype keys
    expect(getVideoAnaglyphDepthParallaxPresetById('nonexistent-preset')).toBeNull();
    expect(getVideoAnaglyphDepthParallaxPresetById('__proto__')).toBeNull();
    expect(getVideoAnaglyphDepthParallaxPresetById('constructor')).toBeNull();
    expect(getVideoAnaglyphDepthParallaxPresetById('toString')).toBeNull();
    expect(getVideoAnaglyphDepthParallaxPresetById('prototype')).toBeNull();

    // Switch-validated mode sanitization and labels
    expect(sanitizeVideoAnaglyphDepthParallaxMode('colorcode-amber-blue')).toBe(
      'colorcode-amber-blue',
    );
    expect(sanitizeVideoAnaglyphDepthParallaxMode('__proto__')).toBe('dubois-red-cyan');
    expect(getVideoAnaglyphDepthParallaxModeLabel('dubois-red-cyan')).toBe('Dubois Red-Cyan');
    expect(getVideoAnaglyphDepthParallaxModeLabel('half-color-anaglyph')).toBe(
      'Half-Color Anaglyph',
    );
    expect(getVideoAnaglyphDepthParallaxModeLabel('colorcode-amber-blue')).toBe(
      'ColorCode Amber-Blue',
    );
    expect(getVideoAnaglyphDepthParallaxModeLabel('lenticular-parallax-relief')).toBe(
      'Lenticular Relief',
    );
  });

  it('sanitizes non-finite inputs with strict clamping and preserves exact bit-identical non-mutating bypass', () => {
    const sanitized = sanitizeVideoAnaglyphDepthParallaxConfig({
      enabled: true,
      mode: 'invalid-mode' as never,
      parallaxPx: 99,
      convergencePlane: -20,
      depthContrast: Number.NaN,
      ghostSuppression: 250,
      chromaticBalance: -999,
      edgeSafetyCrop: Number.POSITIVE_INFINITY,
      mix: 180,
      showDepthMap: true,
    });
    expect(Object.isFrozen(sanitized)).toBe(true);
    expect(sanitized.mode).toBe('dubois-red-cyan');
    expect(sanitized.parallaxPx).toBe(24);
    expect(sanitized.convergencePlane).toBe(0);
    expect(sanitized.depthContrast).toBe(55);
    expect(sanitized.ghostSuppression).toBe(100);
    expect(sanitized.chromaticBalance).toBe(-50);
    expect(sanitized.edgeSafetyCrop).toBe(50);
    expect(sanitized.mix).toBe(100);
    expect(sanitized.showDepthMap).toBe(true);

    const bypass = createBypassVideoAnaglyphDepthParallaxConfig();
    expect(isVideoAnaglyphDepthParallaxBypassed(bypass)).toBe(true);

    const src = createStereoDepthTestFrame(24, 12);
    const snapshot = new Uint8ClampedArray(src);
    const outBypass = processVideoAnaglyphDepthParallaxRgba(src, 24, 12, bypass);
    expect(outBypass).not.toBe(src);
    expect(outBypass).toEqual(snapshot);
    expect(src).toEqual(snapshot);

    // Mix === 0 also returns exact bit-identical bypass
    const outZeroMix = processVideoAnaglyphDepthParallaxRgba(src, 24, 12, {
      enabled: true,
      mode: 'dubois-red-cyan',
      parallaxPx: 12,
      mix: 0,
    });
    expect(outZeroMix).toEqual(snapshot);
  });

  it('applies deterministic stereo parallax across all 4 presets, supports diagnostic depth-map mode, and preserves alpha verbatim', () => {
    const src = createStereoDepthTestFrame(24, 12);
    const snapshot = new Uint8ClampedArray(src);

    const outputs = new Map<string, Uint8ClampedArray>();
    for (const preset of VIDEO_ANAGLYPH_DEPTH_PARALLAX_PRESETS) {
      const first = processVideoAnaglyphDepthParallaxRgba(src, 24, 12, preset.config);
      const second = processVideoAnaglyphDepthParallaxRgba(src, 24, 12, preset.config);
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

    // Distinct presets produce distinct stereo outputs
    expect(outputs.get('cinema-dubois-3d')).not.toEqual(outputs.get('retro-red-cyan-pop'));
    expect(outputs.get('amber-blue-colorcode')).not.toEqual(
      outputs.get('subtle-lenticular-depth'),
    );

    // Diagnostic showDepthMap renders monochrome depth (R === G === B) where bright foreground > dark background
    const depthMapOut = processVideoAnaglyphDepthParallaxRgba(src, 24, 12, {
      enabled: true,
      mode: 'dubois-red-cyan',
      parallaxPx: 10,
      depthContrast: 70,
      mix: 100,
      showDepthMap: true,
    });
    const fgIdx = (8 * 24 + 12) * 4;
    const bgIdx = (1 * 24 + 2) * 4;
    expect(depthMapOut[fgIdx]).toBe(depthMapOut[fgIdx + 1]);
    expect(depthMapOut[fgIdx + 1]).toBe(depthMapOut[fgIdx + 2]);
    expect(depthMapOut[fgIdx]).toBeGreaterThan(depthMapOut[bgIdx]);
    expect(depthMapOut[fgIdx + 3]).toBe(src[fgIdx + 3]);
  });

  it('returns deeply frozen telemetry, bounded numeric FFmpeg filtergraph, and concise summary', () => {
    const bypass = createBypassVideoAnaglyphDepthParallaxConfig();
    const bypassTelemetry = analyzeVideoAnaglyphDepthParallaxTelemetry(bypass);
    expect(Object.isFrozen(bypassTelemetry)).toBe(true);
    expect(bypassTelemetry.bypassed).toBe(true);
    expect(bypassTelemetry.maxDisparityPx).toBe(0);
    expect(buildVideoAnaglyphDepthParallaxFiltergraph(bypass)).toBe('null');
    expect(summarizeVideoAnaglyphDepthParallaxConfig(bypass)).toBe(
      'Bypass (anaglyph 3D depth off)',
    );

    const dubois = getVideoAnaglyphDepthParallaxPresetById('cinema-dubois-3d');
    expect(dubois).not.toBeNull();
    const activeTelemetry = analyzeVideoAnaglyphDepthParallaxTelemetry(dubois!.config);
    expect(Object.isFrozen(activeTelemetry)).toBe(true);
    expect(activeTelemetry.bypassed).toBe(false);
    expect(activeTelemetry.maxDisparityPx).toBe(8);
    expect(activeTelemetry.zeroParallaxPlanePct).toBe(50);
    expect(activeTelemetry.ghostMarginDb).toBeGreaterThan(15);
    expect(activeTelemetry.stereoWindowPct).toBeGreaterThanOrEqual(80);
    expect(activeTelemetry.effectiveDepthDrivePct).toBeGreaterThan(30);

    for (const preset of VIDEO_ANAGLYPH_DEPTH_PARALLAX_PRESETS) {
      const fg = buildVideoAnaglyphDepthParallaxFiltergraph(preset.config);
      expect(fg).toContain('rgbashift=');
      expect(fg).toContain('eq=contrast=');
      expect(fg).not.toMatch(/NaN|Infinity|undefined/);
    }

    const depthFg = buildVideoAnaglyphDepthParallaxFiltergraph({
      ...dubois!.config,
      showDepthMap: true,
    });
    expect(depthFg).toContain('format=gray');
    expect(depthFg).not.toMatch(/NaN|Infinity|undefined/);

    expect(summarizeVideoAnaglyphDepthParallaxConfig(dubois!.config)).toBe(
      'Dubois Red-Cyan · 8px · Plane 50% · Ghost 78% · Mix 100%',
    );
    expect(
      summarizeVideoAnaglyphDepthParallaxConfig({ ...dubois!.config, showDepthMap: true }),
    ).toBe('Dubois Red-Cyan · 8px · Plane 50% · Ghost 78% · Mix 100% · Depth Map');
  });
});
