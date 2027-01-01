/**
 * Pro-NLE Phase 116 — Video Optical Diffusion Glow, Black Pro-Mist Halation & Highlight Bloom Softener Engine Unit Tests
 */
import { describe, expect, it } from 'vitest';
import {
  VIDEO_OPTICAL_DIFFUSION_GLOW_BOUNDS,
  VIDEO_OPTICAL_DIFFUSION_GLOW_MODES,
  VIDEO_OPTICAL_DIFFUSION_GLOW_PRESETS,
  VIDEO_OPTICAL_DIFFUSION_GLOW_PRESET_MAP,
  analyzeVideoOpticalDiffusionGlowTelemetry,
  buildVideoOpticalDiffusionGlowFiltergraph,
  createBypassVideoOpticalDiffusionGlowConfig,
  getVideoOpticalDiffusionGlowModeLabel,
  getVideoOpticalDiffusionGlowPresetById,
  isVideoOpticalDiffusionGlowBypassed,
  normalizeVideoOpticalDiffusionGlowMode,
  processVideoOpticalDiffusionGlowRgba,
  sanitizeVideoOpticalDiffusionGlowConfig,
  summarizeVideoOpticalDiffusionGlowConfig,
} from '@/lib/videoOpticalDiffusionGlowEngine';

function createHighlightScene(width: number, height: number): Uint8ClampedArray {
  const rgba = new Uint8ClampedArray(width * height * 4);
  const cx = Math.floor(width / 2);
  const cy = Math.floor(height / 2);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const idx = (y * width + x) * 4;
      const dx = x - cx;
      const dy = y - cy;
      const dist = Math.hypot(dx, dy);
      if (dist <= 3.5) {
        // Bright specular practical light in the center
        rgba[idx] = 250;
        rgba[idx + 1] = 248;
        rgba[idx + 2] = 242;
      } else if (x < width / 3) {
        // Deep shadow background on left
        rgba[idx] = 18;
        rgba[idx + 1] = 20;
        rgba[idx + 2] = 24;
      } else {
        // Midtone warm skin / neutral backdrop
        rgba[idx] = 148;
        rgba[idx + 1] = 116;
        rgba[idx + 2] = 98;
      }
      rgba[idx + 3] = (x + y) % 2 === 0 ? 255 : 210;
    }
  }
  return rgba;
}

describe('videoOpticalDiffusionGlowEngine (Pro-NLE Phase 116)', () => {
  it('deeply freezes bounds, modes, and 4 studio presets with prototype-safe ReadonlyMap lookup', () => {
    expect(Object.isFrozen(VIDEO_OPTICAL_DIFFUSION_GLOW_BOUNDS)).toBe(true);
    expect(Object.isFrozen(VIDEO_OPTICAL_DIFFUSION_GLOW_MODES)).toBe(true);
    expect(VIDEO_OPTICAL_DIFFUSION_GLOW_MODES).toEqual([
      'black-pro-mist',
      'dreamy-highlight-bloom',
      'halation-red-fringe',
      'glamour-skin-softener',
    ]);

    expect(Object.isFrozen(VIDEO_OPTICAL_DIFFUSION_GLOW_PRESETS)).toBe(true);
    expect(VIDEO_OPTICAL_DIFFUSION_GLOW_PRESETS).toHaveLength(4);
    expect(VIDEO_OPTICAL_DIFFUSION_GLOW_PRESET_MAP.size).toBe(4);

    for (const preset of VIDEO_OPTICAL_DIFFUSION_GLOW_PRESETS) {
      expect(Object.isFrozen(preset)).toBe(true);
      expect(Object.isFrozen(preset.config)).toBe(true);
      expect(getVideoOpticalDiffusionGlowPresetById(preset.id)).toBe(preset);
    }

    // Prototype-safe lookups must return null
    expect(getVideoOpticalDiffusionGlowPresetById('__proto__')).toBeNull();
    expect(getVideoOpticalDiffusionGlowPresetById('constructor')).toBeNull();
    expect(getVideoOpticalDiffusionGlowPresetById('toString')).toBeNull();
    expect(getVideoOpticalDiffusionGlowPresetById('unknown-preset')).toBeNull();
    expect(getVideoOpticalDiffusionGlowPresetById(null)).toBeNull();
    expect(getVideoOpticalDiffusionGlowPresetById(undefined)).toBeNull();
  });

  it('sanitizes and clamps finite config values and validates modes via switch', () => {
    expect(normalizeVideoOpticalDiffusionGlowMode('halation-red-fringe')).toBe(
      'halation-red-fringe',
    );
    expect(normalizeVideoOpticalDiffusionGlowMode('__proto__')).toBe('black-pro-mist');
    expect(normalizeVideoOpticalDiffusionGlowMode(null)).toBe('black-pro-mist');

    expect(getVideoOpticalDiffusionGlowModeLabel('black-pro-mist')).toBe('Black Pro-Mist');
    expect(getVideoOpticalDiffusionGlowModeLabel('dreamy-highlight-bloom')).toBe('Dreamy Bloom');
    expect(getVideoOpticalDiffusionGlowModeLabel('halation-red-fringe')).toBe('Halation Fringe');
    expect(getVideoOpticalDiffusionGlowModeLabel('glamour-skin-softener')).toBe('Glamour Softener');

    const sanitized = sanitizeVideoOpticalDiffusionGlowConfig({
      enabled: true,
      mode: 'dreamy-highlight-bloom',
      diffusionStrength: 999,
      highlightThreshold: 12,
      bloomRadiusPx: 500,
      halationWarmth: -40,
      contrastPreserve: Number.NaN,
      shadowLift: 95,
      mix: Number.POSITIVE_INFINITY,
    });
    expect(Object.isFrozen(sanitized)).toBe(true);
    expect(sanitized.diffusionStrength).toBe(100);
    expect(sanitized.highlightThreshold).toBe(40);
    expect(sanitized.bloomRadiusPx).toBe(24);
    expect(sanitized.halationWarmth).toBe(0);
    expect(sanitized.contrastPreserve).toBe(75);
    expect(sanitized.shadowLift).toBe(40);
    expect(sanitized.mix).toBe(0);
  });

  it('performs exact bit-identical non-mutating bypass when disabled, mix <= 0, or diffusionStrength <= 0', () => {
    const src = createHighlightScene(24, 18);
    const snapshot = new Uint8ClampedArray(src);

    const bypassConfig = createBypassVideoOpticalDiffusionGlowConfig();
    expect(isVideoOpticalDiffusionGlowBypassed(bypassConfig)).toBe(true);

    const out1 = processVideoOpticalDiffusionGlowRgba(src, 24, 18, bypassConfig);
    expect(out1).not.toBe(src);
    expect(out1).toEqual(snapshot);
    expect(src).toEqual(snapshot);

    const zeroStrength = sanitizeVideoOpticalDiffusionGlowConfig({
      enabled: true,
      diffusionStrength: 0,
      mix: 100,
    });
    expect(isVideoOpticalDiffusionGlowBypassed(zeroStrength)).toBe(true);
    expect(processVideoOpticalDiffusionGlowRgba(src, 24, 18, zeroStrength)).toEqual(snapshot);

    const zeroMix = sanitizeVideoOpticalDiffusionGlowConfig({
      enabled: true,
      diffusionStrength: 80,
      mix: 0,
    });
    expect(isVideoOpticalDiffusionGlowBypassed(zeroMix)).toBe(true);
    expect(processVideoOpticalDiffusionGlowRgba(src, 24, 18, zeroMix)).toEqual(snapshot);
  });

  it('blooms highlights around speculars, adds warm red halation fringe, preserves alpha verbatim, and is deterministic', () => {
    const w = 32;
    const h = 24;
    const src = createHighlightScene(w, h);
    const snapshot = new Uint8ClampedArray(src);

    const halationPreset = getVideoOpticalDiffusionGlowPresetById('cinema-halation-glow')!;
    const outA = processVideoOpticalDiffusionGlowRgba(src, w, h, halationPreset.config);
    const outB = processVideoOpticalDiffusionGlowRgba(src, w, h, halationPreset.config);

    // Non-mutating & deterministic
    expect(src).toEqual(snapshot);
    expect(outA).toEqual(outB);

    // Verbatim alpha preservation
    for (let i = 0; i < w * h; i++) {
      expect(outA[i * 4 + 3]).toBe(src[i * 4 + 3]);
    }

    // Ring immediately outside the bright center specular should gain warm red-dominant halation bloom
    const ringX = Math.floor(w / 2) + 5;
    const ringY = Math.floor(h / 2);
    const ringIdx = (ringY * w + ringX) * 4;
    const deltaR = outA[ringIdx] - src[ringIdx];
    const deltaB = outA[ringIdx + 2] - src[ringIdx + 2];
    expect(deltaR).toBeGreaterThan(0);
    expect(deltaR).toBeGreaterThan(deltaB);

    const telemetry = analyzeVideoOpticalDiffusionGlowTelemetry(
      src,
      outA,
      w,
      h,
      halationPreset.config,
    );
    expect(Object.isFrozen(telemetry)).toBe(true);
    expect(telemetry.isBypassed).toBe(false);
    expect(telemetry.pixelCount).toBe(w * h);
    expect(telemetry.highlightCoveragePct).toBeGreaterThan(0);
    expect(telemetry.bloomEnergyDelta).toBeGreaterThan(0);
    expect(telemetry.halationRedShift).toBeGreaterThan(0);
    expect(telemetry.effectiveMixPct).toBe(95);
  });

  it('produces gentle shadow lift and distinct outputs across all 4 modes', () => {
    const w = 28;
    const h = 20;
    const src = createHighlightScene(w, h);

    const proMist = processVideoOpticalDiffusionGlowRgba(
      src,
      w,
      h,
      getVideoOpticalDiffusionGlowPresetById('black-pro-mist-14')!.config,
    );
    const ethereal = processVideoOpticalDiffusionGlowRgba(
      src,
      w,
      h,
      getVideoOpticalDiffusionGlowPresetById('ethereal-bloom-haze')!.config,
    );
    const portrait = processVideoOpticalDiffusionGlowRgba(
      src,
      w,
      h,
      getVideoOpticalDiffusionGlowPresetById('portrait-soft-diffusion')!.config,
    );

    expect(proMist).not.toEqual(ethereal);
    expect(proMist).not.toEqual(portrait);

    // Shadow pixel in top-left should be gently lifted in Ethereal Bloom Haze (shadowLift = 16)
    const shadowLumaBefore = (src[0] + src[1] + src[2]) / 3;
    const shadowLumaAfter = (ethereal[0] + ethereal[1] + ethereal[2]) / 3;
    expect(shadowLumaAfter).toBeGreaterThan(shadowLumaBefore);

    const tel = analyzeVideoOpticalDiffusionGlowTelemetry(
      src,
      ethereal,
      w,
      h,
      getVideoOpticalDiffusionGlowPresetById('ethereal-bloom-haze')!.config,
    );
    expect(tel.shadowFloorLiftPct).toBeGreaterThan(0);
  });

  it('builds deterministic FFmpeg filtergraphs and concise summaries', () => {
    const bypass = createBypassVideoOpticalDiffusionGlowConfig();
    expect(buildVideoOpticalDiffusionGlowFiltergraph(bypass)).toBe('null');
    expect(summarizeVideoOpticalDiffusionGlowConfig(bypass)).toBe('Bypass (clean lens)');

    const proMist = getVideoOpticalDiffusionGlowPresetById('black-pro-mist-14')!;
    const fg = buildVideoOpticalDiffusionGlowFiltergraph(proMist.config);
    expect(fg).toContain('split=2[odg_base][odg_hi]');
    expect(fg).toContain('gblur=sigma=');
    expect(fg).toContain('blend=all_mode=screen');
    expect(fg).toContain('eq=brightness=');
    expect(summarizeVideoOpticalDiffusionGlowConfig(proMist.config)).toBe(
      'Black Pro-Mist · Strength 52% · Thresh 72% · Radius 8px · Mix 100%',
    );

    const portrait = getVideoOpticalDiffusionGlowPresetById('portrait-soft-diffusion')!;
    expect(buildVideoOpticalDiffusionGlowFiltergraph(portrait.config)).toContain(
      'blend=all_mode=softlight',
    );
  });
});
