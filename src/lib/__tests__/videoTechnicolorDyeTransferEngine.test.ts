/**
 * Pro-NLE Phase 122 — Video Film Print Halation, 3-Strip Technicolor Dye-Transfer & Cineon Log Shoulder Engine Tests
 */
import { describe, expect, it } from 'vitest';
import {
  VIDEO_TECHNICOLOR_DYE_TRANSFER_BOUNDS,
  VIDEO_TECHNICOLOR_DYE_TRANSFER_MODES,
  VIDEO_TECHNICOLOR_DYE_TRANSFER_PRESETS,
  VIDEO_TECHNICOLOR_DYE_TRANSFER_PRESET_MAP,
  analyzeVideoTechnicolorDyeTransferTelemetry,
  buildVideoTechnicolorDyeTransferFiltergraph,
  createBypassVideoTechnicolorDyeTransferConfig,
  getVideoTechnicolorDyeTransferModeLabel,
  getVideoTechnicolorDyeTransferPresetById,
  isVideoTechnicolorDyeTransferBypassed,
  normalizeVideoTechnicolorDyeTransferMode,
  processVideoTechnicolorDyeTransferRgba,
  sanitizeVideoTechnicolorDyeTransferConfig,
  summarizeVideoTechnicolorDyeTransferConfig,
} from '@/lib/videoTechnicolorDyeTransferEngine';

/**
 * Generates a synthetic film-grade test frame with dark shadows, saturated midtone color bars,
 * a bright white specular lamp core (for red-orange halation scatter verification), and varied alpha.
 */
function createPrintFilmTestFrame(width: number, height: number): Uint8ClampedArray {
  const rgba = new Uint8ClampedArray(width * height * 4);
  const cx = Math.floor(width * 0.5);
  const cy = Math.floor(height * 0.5);
  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      const idx = (y * width + x) * 4;
      const distSq = (x - cx) * (x - cx) + (y - cy) * (y - cy);
      if (distSq <= 9) {
        // Bright specular highlight core (triggers halation + Cineon shoulder)
        rgba[idx] = 250;
        rgba[idx + 1] = 248;
        rgba[idx + 2] = 242;
      } else if (x < Math.floor(width * 0.35)) {
        // Deep shadow & dark midtone ramp
        const ramp = Math.floor((y / height) * 70);
        rgba[idx] = 24 + ramp;
        rgba[idx + 1] = 32 + ramp;
        rgba[idx + 2] = 44 + ramp;
      } else if (x < Math.floor(width * 0.7)) {
        // Saturated crimson/emerald midtones (exercises 3-strip CMY dye matrix)
        const isTop = y < Math.floor(height * 0.5);
        rgba[idx] = isTop ? 195 : 55;
        rgba[idx + 1] = isTop ? 68 : 165;
        rgba[idx + 2] = isTop ? 74 : 92;
      } else {
        // Bright sky highlight gradient
        const hi = 185 + Math.floor((y / height) * 60);
        rgba[idx] = hi;
        rgba[idx + 1] = hi - 5;
        rgba[idx + 2] = Math.min(255, hi + 10);
      }
      rgba[idx + 3] = (x + y) % 2 === 0 ? 255 : 204;
    }
  }
  return rgba;
}

describe('Pro-NLE Phase 122 — Video Film Print Halation, 3-Strip Technicolor Dye-Transfer & Cineon Log Shoulder Engine', () => {
  it('deeply freezes bounds, modes, and all 4 studio presets with prototype-safe ReadonlyMap lookup', () => {
    expect(Object.isFrozen(VIDEO_TECHNICOLOR_DYE_TRANSFER_BOUNDS)).toBe(true);
    expect(Object.isFrozen(VIDEO_TECHNICOLOR_DYE_TRANSFER_BOUNDS.cyanDyeDensityPct)).toBe(true);
    expect(Object.isFrozen(VIDEO_TECHNICOLOR_DYE_TRANSFER_BOUNDS.halationRadiusPx)).toBe(true);
    expect(Object.isFrozen(VIDEO_TECHNICOLOR_DYE_TRANSFER_MODES)).toBe(true);
    expect(VIDEO_TECHNICOLOR_DYE_TRANSFER_MODES).toHaveLength(4);
    expect(Object.isFrozen(VIDEO_TECHNICOLOR_DYE_TRANSFER_PRESETS)).toBe(true);
    expect(VIDEO_TECHNICOLOR_DYE_TRANSFER_PRESETS).toHaveLength(4);
    expect(VIDEO_TECHNICOLOR_DYE_TRANSFER_PRESET_MAP.size).toBe(4);

    for (const preset of VIDEO_TECHNICOLOR_DYE_TRANSFER_PRESETS) {
      expect(Object.isFrozen(preset)).toBe(true);
      expect(Object.isFrozen(preset.config)).toBe(true);
      expect(preset.description.length).toBeGreaterThan(30);
      expect(getVideoTechnicolorDyeTransferPresetById(preset.id)).toBe(preset);
    }

    // Prototype pollution / unknown key safety
    expect(getVideoTechnicolorDyeTransferPresetById('__proto__')).toBeNull();
    expect(getVideoTechnicolorDyeTransferPresetById('constructor')).toBeNull();
    expect(getVideoTechnicolorDyeTransferPresetById('toString')).toBeNull();
    expect(getVideoTechnicolorDyeTransferPresetById('unknown-preset')).toBeNull();
    expect(getVideoTechnicolorDyeTransferPresetById(null)).toBeNull();
    expect(getVideoTechnicolorDyeTransferPresetById(undefined)).toBeNull();
  });

  it('sanitizes and clamps finite config values safely and validates modes via switch', () => {
    expect(normalizeVideoTechnicolorDyeTransferMode('2383-print-halation')).toBe(
      '2383-print-halation',
    );
    expect(normalizeVideoTechnicolorDyeTransferMode('3-strip-technicolor-ib')).toBe(
      '3-strip-technicolor-ib',
    );
    expect(normalizeVideoTechnicolorDyeTransferMode('cineon-soft-shoulder')).toBe(
      'cineon-soft-shoulder',
    );
    expect(normalizeVideoTechnicolorDyeTransferMode('bleach-bypass-noir')).toBe(
      'bleach-bypass-noir',
    );
    expect(normalizeVideoTechnicolorDyeTransferMode('__proto__')).toBe('2383-print-halation');
    expect(getVideoTechnicolorDyeTransferModeLabel('3-strip-technicolor-ib')).toBe(
      '3-Strip Technicolor IB',
    );

    const sanitized = sanitizeVideoTechnicolorDyeTransferConfig({
      enabled: true,
      mode: 'invalid' as never,
      cyanDyeDensityPct: 250,
      magentaDyeDensityPct: -12,
      yellowDyeDensityPct: Number.NaN,
      bleachBypassSilverPct: Number.POSITIVE_INFINITY,
      shadowHighlightSplitPct: -999,
      opticalSatRolloffPct: 180,
      cineonBlackPoint: 400,
      cineonWhitePoint: 100,
      filmGamma: 9.5,
      shoulderKneeSoftnessPct: -10,
      halationThresholdPct: 12,
      halationRadiusPx: 99,
      halationIntensityPct: 140,
      mixPct: 200,
    });

    expect(Object.isFrozen(sanitized)).toBe(true);
    expect(sanitized.mode).toBe('2383-print-halation');
    expect(sanitized.cyanDyeDensityPct).toBe(100);
    expect(sanitized.magentaDyeDensityPct).toBe(0);
    expect(sanitized.yellowDyeDensityPct).toBe(0);
    expect(sanitized.bleachBypassSilverPct).toBe(0);
    expect(sanitized.shadowHighlightSplitPct).toBe(-100);
    expect(sanitized.opticalSatRolloffPct).toBe(100);
    expect(sanitized.cineonBlackPoint).toBe(150);
    expect(sanitized.cineonWhitePoint).toBe(500);
    expect(sanitized.filmGamma).toBe(2.4);
    expect(sanitized.shoulderKneeSoftnessPct).toBe(0);
    expect(sanitized.halationThresholdPct).toBe(40);
    expect(sanitized.halationRadiusPx).toBe(16);
    expect(sanitized.halationIntensityPct).toBe(100);
    expect(sanitized.mixPct).toBe(100);
  });

  it('returns exact bit-identical non-mutating output on bypass and preserves alpha verbatim', () => {
    const src = createPrintFilmTestFrame(24, 24);
    const snapshot = new Uint8ClampedArray(src);

    const bypassCfg = createBypassVideoTechnicolorDyeTransferConfig();
    expect(isVideoTechnicolorDyeTransferBypassed(bypassCfg)).toBe(true);
    expect(
      isVideoTechnicolorDyeTransferBypassed({
        enabled: true,
        mixPct: 0,
        cyanDyeDensityPct: 60,
      }),
    ).toBe(true);

    const outBypass = processVideoTechnicolorDyeTransferRgba(src, 24, 24, bypassCfg);
    expect(outBypass).not.toBe(src);
    expect(outBypass).toEqual(snapshot);
    expect(src).toEqual(snapshot);

    // Active preset run preserves alpha verbatim and never mutates input
    const printPreset = getVideoTechnicolorDyeTransferPresetById('2383-print-halation')!;
    const outActive = processVideoTechnicolorDyeTransferRgba(src, 24, 24, printPreset.config);
    expect(src).toEqual(snapshot);
    for (let i = 3; i < src.length; i += 4) {
      expect(outActive[i]).toBe(src[i]);
    }
  });

  it('is 100% deterministic and applies red-orange halation bloom around bright highlights', () => {
    const src = createPrintFilmTestFrame(28, 28);
    const halationOnly = sanitizeVideoTechnicolorDyeTransferConfig({
      enabled: true,
      mode: '2383-print-halation',
      cyanDyeDensityPct: 0,
      magentaDyeDensityPct: 0,
      yellowDyeDensityPct: 0,
      bleachBypassSilverPct: 0,
      shadowHighlightSplitPct: 0,
      opticalSatRolloffPct: 0,
      cineonBlackPoint: 95,
      cineonWhitePoint: 685,
      filmGamma: 1.0,
      shoulderKneeSoftnessPct: 0,
      halationThresholdPct: 75,
      halationRadiusPx: 5,
      halationIntensityPct: 85,
      mixPct: 100,
    });

    const run1 = processVideoTechnicolorDyeTransferRgba(src, 28, 28, halationOnly);
    const run2 = processVideoTechnicolorDyeTransferRgba(src, 28, 28, halationOnly);
    expect(run1).toEqual(run2);

    // Pixel immediately adjacent to bright specular core (cx + 4, cy) must gain warm red > blue halation
    const haloIdx = (14 * 28 + 18) * 4;
    const redDelta = run1[haloIdx] - src[haloIdx];
    const blueDelta = run1[haloIdx + 2] - src[haloIdx + 2];
    expect(redDelta).toBeGreaterThan(0);
    expect(redDelta).toBeGreaterThan(blueDelta);
  });

  it('applies 3-strip Technicolor dye matrix shift, Cineon shoulder compression, and Bleach Bypass silver retention', () => {
    const src = createPrintFilmTestFrame(28, 28);

    const techPreset = getVideoTechnicolorDyeTransferPresetById('3-strip-technicolor-ib')!;
    const techTel = analyzeVideoTechnicolorDyeTransferTelemetry(src, 28, 28, techPreset.config);
    expect(Object.isFrozen(techTel)).toBe(true);
    expect(techTel.isBypassed).toBe(false);
    expect(techTel.dyeMatrixShiftDelta).toBeGreaterThan(0);

    const cineonPreset = getVideoTechnicolorDyeTransferPresetById('cineon-soft-shoulder')!;
    const cineonTel = analyzeVideoTechnicolorDyeTransferTelemetry(src, 28, 28, cineonPreset.config);
    expect(cineonTel.highlightCompressionPct).toBeGreaterThan(0);

    const noirPreset = getVideoTechnicolorDyeTransferPresetById('bleach-bypass-noir')!;
    const noirTel = analyzeVideoTechnicolorDyeTransferTelemetry(src, 28, 28, noirPreset.config);
    expect(noirTel.silverRetentionPct).toBe(68);
    expect(noirTel.halationCoveragePct).toBeGreaterThan(0);
  });

  it('builds safe FFmpeg filtergraphs and concise summaries across bypass and all 4 studio presets', () => {
    const bypass = createBypassVideoTechnicolorDyeTransferConfig();
    expect(buildVideoTechnicolorDyeTransferFiltergraph(bypass)).toBe('null');
    expect(summarizeVideoTechnicolorDyeTransferConfig(bypass)).toBe('Bypass (linear print)');

    const noHalationCfg = sanitizeVideoTechnicolorDyeTransferConfig({
      enabled: true,
      mode: '3-strip-technicolor-ib',
      cyanDyeDensityPct: 50,
      halationIntensityPct: 0,
      mixPct: 100,
    });
    const noHalFg = buildVideoTechnicolorDyeTransferFiltergraph(noHalationCfg);
    expect(noHalFg).toContain('eq=');
    expect(noHalFg).toContain('colorchannelmixer=');
    expect(noHalFg).toContain('curves=');
    expect(noHalFg).not.toContain('gblur=');
    expect(noHalFg).not.toMatch(/[`$<>|&]/);

    for (const preset of VIDEO_TECHNICOLOR_DYE_TRANSFER_PRESETS) {
      const fg = buildVideoTechnicolorDyeTransferFiltergraph(preset.config);
      expect(fg).not.toBe('null');
      expect(fg).toContain('eq=');
      expect(fg).toContain('colorchannelmixer=');
      expect(fg).toContain('curves=');
      expect(fg).toContain('gblur=');
      expect(fg).toContain('blend=');
      expect(fg).not.toMatch(/[`$<>|&]/);

      const summary = summarizeVideoTechnicolorDyeTransferConfig(preset.config);
      expect(summary).toContain(getVideoTechnicolorDyeTransferModeLabel(preset.config.mode));
      expect(summary).toContain(`Mix ${Math.round(preset.config.mixPct)}%`);
    }
  });

  it('handles empty or mismatched RGBA buffers gracefully without throwing', () => {
    const empty = new Uint8ClampedArray(0);
    const preset = getVideoTechnicolorDyeTransferPresetById('2383-print-halation')!;
    expect(processVideoTechnicolorDyeTransferRgba(empty, 0, 0, preset.config)).toEqual(empty);
    const tel = analyzeVideoTechnicolorDyeTransferTelemetry(empty, 0, 0, preset.config);
    expect(tel.pixelCount).toBe(0);
    expect(tel.meanLumaBefore).toBe(0);
    expect(tel.meanLumaAfter).toBe(0);
  });
});
