/**
 * Pro-NLE Phase 112 — Pure Zero-Dep Video Anamorphic De-Squeeze, Cinema Aspect Framing
 * & Letterbox Matte Engine unit tests.
 */
import { describe, expect, it } from 'vitest';
import {
  DEFAULT_VIDEO_ANAMORPHIC_DESQUEEZE_MATTE_CONFIG,
  VIDEO_ANAMORPHIC_DESQUEEZE_MATTE_LIMITS,
  VIDEO_ANAMORPHIC_DESQUEEZE_MATTE_PRESETS,
  VIDEO_ANAMORPHIC_DESQUEEZE_MATTE_PRESET_MAP,
  analyzeVideoAnamorphicDesqueezeMatteTelemetry,
  buildVideoAnamorphicDesqueezeMatteFiltergraph,
  createBypassVideoAnamorphicDesqueezeMatteConfig,
  getVideoAnamorphicDesqueezeMatteModeLabel,
  getVideoAnamorphicDesqueezeMattePresetById,
  isVideoAnamorphicDesqueezeMatteBypassed,
  normalizeVideoAnamorphicDesqueezeMatteMode,
  processVideoAnamorphicDesqueezeMatteRgba,
  sanitizeVideoAnamorphicDesqueezeMatteConfig,
  summarizeVideoAnamorphicDesqueezeMatteConfig,
} from '@/lib/videoAnamorphicDesqueezeMatteEngine';

function createGradientAlphaFrame(width: number, height: number): Uint8ClampedArray {
  const buf = new Uint8ClampedArray(width * height * 4);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const idx = (y * width + x) * 4;
      buf[idx] = Math.round((x / Math.max(1, width - 1)) * 220 + 20);
      buf[idx + 1] = Math.round((y / Math.max(1, height - 1)) * 200 + 30);
      buf[idx + 2] = 140;
      buf[idx + 3] = ((x * 7 + y * 13) % 200) + 55;
    }
  }
  return buf;
}

describe('Pro-NLE Phase 112 — videoAnamorphicDesqueezeMatteEngine', () => {
  it('freezes presets, defaults, and limits deeply and provides prototype-safe ReadonlyMap lookup', () => {
    expect(Object.isFrozen(DEFAULT_VIDEO_ANAMORPHIC_DESQUEEZE_MATTE_CONFIG)).toBe(true);
    expect(Object.isFrozen(VIDEO_ANAMORPHIC_DESQUEEZE_MATTE_LIMITS)).toBe(true);
    expect(Object.isFrozen(VIDEO_ANAMORPHIC_DESQUEEZE_MATTE_PRESETS)).toBe(true);
    expect(VIDEO_ANAMORPHIC_DESQUEEZE_MATTE_PRESETS).toHaveLength(4);
    expect(VIDEO_ANAMORPHIC_DESQUEEZE_MATTE_PRESET_MAP.size).toBe(4);

    for (const preset of VIDEO_ANAMORPHIC_DESQUEEZE_MATTE_PRESETS) {
      expect(Object.isFrozen(preset)).toBe(true);
      expect(Object.isFrozen(preset.config)).toBe(true);
      expect(preset.description.length).toBeGreaterThan(20);
      expect(getVideoAnamorphicDesqueezeMattePresetById(preset.id)).toBe(preset);
    }

    // Prototype-safe lookup
    expect(getVideoAnamorphicDesqueezeMattePresetById('__proto__')).toBeNull();
    expect(getVideoAnamorphicDesqueezeMattePresetById('constructor')).toBeNull();
    expect(getVideoAnamorphicDesqueezeMattePresetById('toString')).toBeNull();
    expect(getVideoAnamorphicDesqueezeMattePresetById('unknown-preset')).toBeNull();
    expect(getVideoAnamorphicDesqueezeMattePresetById(null)).toBeNull();
    expect(getVideoAnamorphicDesqueezeMattePresetById(42)).toBeNull();
  });

  it('validates modes via switch and clamps non-finite / out-of-range config values cleanly', () => {
    expect(normalizeVideoAnamorphicDesqueezeMatteMode('anamorphic-133x')).toBe('anamorphic-133x');
    expect(normalizeVideoAnamorphicDesqueezeMatteMode('anamorphic-15x')).toBe('anamorphic-15x');
    expect(normalizeVideoAnamorphicDesqueezeMatteMode('anamorphic-2x-scope')).toBe(
      'anamorphic-2x-scope',
    );
    expect(normalizeVideoAnamorphicDesqueezeMatteMode('cinema-matte-crop')).toBe(
      'cinema-matte-crop',
    );
    expect(normalizeVideoAnamorphicDesqueezeMatteMode('__proto__')).toBe('anamorphic-133x');
    expect(normalizeVideoAnamorphicDesqueezeMatteMode('invalid', 'cinema-matte-crop')).toBe(
      'cinema-matte-crop',
    );

    expect(getVideoAnamorphicDesqueezeMatteModeLabel('anamorphic-133x')).toBe('1.33x Anamorphic');
    expect(getVideoAnamorphicDesqueezeMatteModeLabel('anamorphic-15x')).toBe('1.5x Anamorphic');
    expect(getVideoAnamorphicDesqueezeMatteModeLabel('anamorphic-2x-scope')).toBe('2.0x Scope');
    expect(getVideoAnamorphicDesqueezeMatteModeLabel('cinema-matte-crop')).toBe(
      'Cinema Matte Crop',
    );

    const sanitized = sanitizeVideoAnamorphicDesqueezeMatteConfig({
      enabled: true,
      mode: 'invalid' as never,
      squeezeRatio: 9.99,
      targetAspect: 0.5,
      panX: -999,
      panY: 999,
      matteOpacity: Number.NaN,
      matteSoftnessPx: 99.7,
      showSafeGuides: true,
      mix: 250,
    });

    expect(Object.isFrozen(sanitized)).toBe(true);
    expect(sanitized.enabled).toBe(true);
    expect(sanitized.mode).toBe('anamorphic-133x');
    expect(sanitized.squeezeRatio).toBe(2.2);
    expect(sanitized.targetAspect).toBe(1.33);
    expect(sanitized.panX).toBe(-50);
    expect(sanitized.panY).toBe(50);
    expect(sanitized.matteOpacity).toBe(100);
    expect(sanitized.matteSoftnessPx).toBe(16);
    expect(sanitized.showSafeGuides).toBe(true);
    expect(sanitized.mix).toBe(100);
  });

  it('returns an exact bit-identical non-mutating copy on bypass', () => {
    const src = createGradientAlphaFrame(32, 18);
    const snapshot = new Uint8ClampedArray(src);

    const bypassCfg = createBypassVideoAnamorphicDesqueezeMatteConfig();
    expect(isVideoAnamorphicDesqueezeMatteBypassed(bypassCfg)).toBe(true);

    const outDisabled = processVideoAnamorphicDesqueezeMatteRgba(src, 32, 18, bypassCfg);
    expect(outDisabled).not.toBe(src);
    expect(Array.from(outDisabled)).toEqual(Array.from(snapshot));
    expect(Array.from(src)).toEqual(Array.from(snapshot));

    const outZeroMix = processVideoAnamorphicDesqueezeMatteRgba(src, 32, 18, {
      enabled: true,
      mode: 'anamorphic-2x-scope',
      squeezeRatio: 2.0,
      targetAspect: 2.39,
      mix: 0,
    });
    expect(Array.from(outZeroMix)).toEqual(Array.from(snapshot));
  });

  it('performs bilinear horizontal de-squeeze, letterbox/pillarbox matte bars, safe guides, and verbatim alpha preservation', () => {
    const width = 64;
    const height = 36; // 16:9 (1.778)
    const src = createGradientAlphaFrame(width, height);
    const srcCopy = new Uint8ClampedArray(src);

    // 2.0x CinemaScope into 2.39:1 letterbox with hard 100% matte bars
    const scopeOut = processVideoAnamorphicDesqueezeMatteRgba(src, width, height, {
      enabled: true,
      mode: 'anamorphic-2x-scope',
      squeezeRatio: 2.0,
      targetAspect: 2.39,
      panX: 0,
      panY: 0,
      matteOpacity: 100,
      matteSoftnessPx: 0,
      showSafeGuides: false,
      mix: 100,
    });

    // Source buffer is never mutated
    expect(Array.from(src)).toEqual(Array.from(srcCopy));

    // Verbatim alpha preservation on every pixel
    for (let i = 3; i < src.length; i += 4) {
      expect(scopeOut[i]).toBe(src[i]);
    }

    // Top & bottom letterbox matte rows must be dark (0,0,0)
    expect(scopeOut[0]).toBe(0);
    expect(scopeOut[1]).toBe(0);
    expect(scopeOut[2]).toBe(0);
    const bottomRowIdx = ((height - 1) * width + 10) * 4;
    expect(scopeOut[bottomRowIdx]).toBe(0);
    expect(scopeOut[bottomRowIdx + 1]).toBe(0);
    expect(scopeOut[bottomRowIdx + 2]).toBe(0);

    // Center active frame must retain visible image energy
    const centerIdx = (Math.floor(height / 2) * width + Math.floor(width / 2)) * 4;
    expect(scopeOut[centerIdx]).toBeGreaterThan(50);

    // Pillarbox framing (1.33:1 inside 16:9) darkens left & right edges
    const pillarOut = processVideoAnamorphicDesqueezeMatteRgba(src, width, height, {
      enabled: true,
      mode: 'cinema-matte-crop',
      squeezeRatio: 1.0,
      targetAspect: 1.33,
      matteOpacity: 100,
      matteSoftnessPx: 0,
      mix: 100,
    });
    const leftEdgeIdx = (Math.floor(height / 2) * width + 0) * 4;
    const rightEdgeIdx = (Math.floor(height / 2) * width + (width - 1)) * 4;
    expect(pillarOut[leftEdgeIdx]).toBe(0);
    expect(pillarOut[rightEdgeIdx]).toBe(0);

    // Safe guides alter center reticle pixel when enabled
    const withGuides = processVideoAnamorphicDesqueezeMatteRgba(src, width, height, {
      enabled: true,
      mode: 'anamorphic-15x',
      squeezeRatio: 1.5,
      targetAspect: 1.9,
      matteOpacity: 82,
      matteSoftnessPx: 4,
      showSafeGuides: true,
      mix: 100,
    });
    const withoutGuides = processVideoAnamorphicDesqueezeMatteRgba(src, width, height, {
      enabled: true,
      mode: 'anamorphic-15x',
      squeezeRatio: 1.5,
      targetAspect: 1.9,
      matteOpacity: 82,
      matteSoftnessPx: 4,
      showSafeGuides: false,
      mix: 100,
    });
    expect(withGuides[centerIdx]).not.toBe(withoutGuides[centerIdx]);
  });

  it('produces deterministic telemetry, FFmpeg filtergraph, and summary readouts', () => {
    const bypassTelemetry = analyzeVideoAnamorphicDesqueezeMatteTelemetry(
      1920,
      1080,
      createBypassVideoAnamorphicDesqueezeMatteConfig(),
    );
    expect(Object.isFrozen(bypassTelemetry)).toBe(true);
    expect(bypassTelemetry.bypassed).toBe(true);
    expect(bypassTelemetry.matteCoveragePct).toBe(0);
    expect(bypassTelemetry.letterboxOrientation).toBe('none');
    expect(
      buildVideoAnamorphicDesqueezeMatteFiltergraph(
        createBypassVideoAnamorphicDesqueezeMatteConfig(),
      ),
    ).toBe('null');
    expect(
      summarizeVideoAnamorphicDesqueezeMatteConfig(
        createBypassVideoAnamorphicDesqueezeMatteConfig(),
      ),
    ).toBe('Bypass (native frame aspect)');

    const atlasPreset = getVideoAnamorphicDesqueezeMattePresetById('atlas-2x-cinemascope')!;
    const atlasTelemetry = analyzeVideoAnamorphicDesqueezeMatteTelemetry(
      1920,
      1080,
      atlasPreset.config,
    );
    expect(atlasTelemetry.bypassed).toBe(false);
    expect(atlasTelemetry.effectiveSqueezeRatio).toBe(2);
    expect(atlasTelemetry.letterboxOrientation).toBe('letterbox');
    expect(atlasTelemetry.matteCoveragePct).toBeGreaterThan(20);
    expect(atlasTelemetry.activeHeightPct).toBeLessThan(80);

    const atlasFg = buildVideoAnamorphicDesqueezeMatteFiltergraph(atlasPreset.config);
    expect(atlasFg).toContain('scale=');
    expect(atlasFg).toContain('crop=');
    expect(atlasFg).toContain('pad=');
    expect(atlasFg).not.toContain('drawbox=');

    const imaxPreset = getVideoAnamorphicDesqueezeMattePresetById('imax-190-framing-guide')!;
    const imaxFg = buildVideoAnamorphicDesqueezeMatteFiltergraph(imaxPreset.config);
    expect(imaxFg).toContain('scale=');
    expect(imaxFg).toContain('drawbox=');

    const summary = summarizeVideoAnamorphicDesqueezeMatteConfig(atlasPreset.config);
    expect(summary).toBe('2.0x Scope · 2.00x → 2.39:1 · Matte 100% · Guides Off · Mix 100%');
  });
});
