import { describe, expect, it } from 'vitest';
import {
  DEFAULT_VIDEO_CHROMATIC_ABERRATION_CONFIG,
  VIDEO_CHROMATIC_ABERRATION_PRESETS,
  VIDEO_CHROMATIC_ABERRATION_PRESET_MAP,
  analyzeVideoChromaticAberrationTelemetry,
  applyVideoChromaticAberrationToRgba,
  buildVideoChromaticAberrationFiltergraph,
  createBypassVideoChromaticAberrationConfig,
  getVideoChromaticAberrationPresetById,
  normalizeVideoChromaticAberrationConfig,
  normalizeVideoChromaticAberrationMode,
  summarizeVideoChromaticAberrationConfig,
} from '@/lib/videoChromaticAberrationEngine';

function createSyntheticTestFrame(width: number, height: number): Uint8ClampedArray {
  const rgba = new Uint8ClampedArray(width * height * 4);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const idx = (y * width + x) * 4;
      // High-contrast vertical & horizontal bars near edges and center
      const stripe = (x % 8 < 4) !== (y % 8 < 4);
      const val = stripe ? 230 : 30;
      rgba[idx] = val;
      rgba[idx + 1] = Math.round((x / Math.max(1, width - 1)) * 200 + 25);
      rgba[idx + 2] = 255 - val;
      rgba[idx + 3] = (x + y) % 2 === 0 ? 255 : 180;
    }
  }
  return rgba;
}

describe('videoChromaticAberrationEngine (Pro-NLE Phase 86)', () => {
  it('exposes 4 deeply frozen studio presets with prototype-safe ReadonlyMap lookup', () => {
    expect(VIDEO_CHROMATIC_ABERRATION_PRESETS).toHaveLength(4);
    expect(Object.isFrozen(VIDEO_CHROMATIC_ABERRATION_PRESETS)).toBe(true);
    expect(VIDEO_CHROMATIC_ABERRATION_PRESET_MAP.size).toBe(4);

    for (const preset of VIDEO_CHROMATIC_ABERRATION_PRESETS) {
      expect(Object.isFrozen(preset)).toBe(true);
      expect(Object.isFrozen(preset.config)).toBe(true);
      expect(getVideoChromaticAberrationPresetById(preset.id)).toBe(preset);
    }

    // Prototype pollution safety checks
    expect(getVideoChromaticAberrationPresetById('__proto__')).toBeUndefined();
    expect(getVideoChromaticAberrationPresetById('constructor')).toBeUndefined();
    expect(getVideoChromaticAberrationPresetById('toString')).toBeUndefined();
    expect(getVideoChromaticAberrationPresetById(null)).toBeUndefined();
  });

  it('clamps non-finite and out-of-range inputs and validates modes via switch', () => {
    expect(normalizeVideoChromaticAberrationMode('radial-lens-dispersion')).toBe(
      'radial-lens-dispersion',
    );
    expect(normalizeVideoChromaticAberrationMode('lateral-rgb-prism')).toBe('lateral-rgb-prism');
    expect(normalizeVideoChromaticAberrationMode('anamorphic-cyan-red')).toBe(
      'anamorphic-cyan-red',
    );
    expect(normalizeVideoChromaticAberrationMode('glitch-channel-offset')).toBe(
      'glitch-channel-offset',
    );
    expect(normalizeVideoChromaticAberrationMode('invalid-mode')).toBe('radial-lens-dispersion');

    const normalized = normalizeVideoChromaticAberrationConfig({
      enabled: true,
      mode: 'unknown' as never,
      redShiftPx: 999,
      blueShiftPx: -999,
      angleDeg: Number.NaN,
      radialFalloff: Infinity,
      edgeMask: -50,
      dispersionScale: 150,
      mix: 200,
    });

    expect(Object.isFrozen(normalized)).toBe(true);
    expect(normalized.mode).toBe('radial-lens-dispersion');
    expect(normalized.redShiftPx).toBe(24);
    expect(normalized.blueShiftPx).toBe(-24);
    expect(normalized.angleDeg).toBe(0);
    expect(normalized.radialFalloff).toBe(65);
    expect(normalized.edgeMask).toBe(0);
    expect(normalized.dispersionScale).toBe(100);
    expect(normalized.mix).toBe(100);
  });

  it('returns exact bit-identical copy on bypass and preserves green & alpha verbatim when active', () => {
    const width = 32;
    const height = 24;
    const source = createSyntheticTestFrame(width, height);
    const sourceSnapshot = new Uint8ClampedArray(source);

    const bypassConfig = createBypassVideoChromaticAberrationConfig();
    expect(bypassConfig).toBe(DEFAULT_VIDEO_CHROMATIC_ABERRATION_CONFIG);

    const bypassOut = applyVideoChromaticAberrationToRgba(source, width, height, bypassConfig);
    expect(bypassOut).not.toBe(source);
    expect(Array.from(bypassOut)).toEqual(Array.from(sourceSnapshot));

    const zeroMixOut = applyVideoChromaticAberrationToRgba(source, width, height, {
      enabled: true,
      mode: 'cyber-rgb-split' as never,
      redShiftPx: 12,
      blueShiftPx: -12,
      mix: 0,
    });
    expect(Array.from(zeroMixOut)).toEqual(Array.from(sourceSnapshot));

    // Active preset must not mutate source, must anchor G, and must preserve alpha verbatim
    const prismPreset = getVideoChromaticAberrationPresetById('prism-music-video');
    expect(prismPreset).toBeDefined();
    const activeOut = applyVideoChromaticAberrationToRgba(
      source,
      width,
      height,
      prismPreset?.config,
    );

    expect(Array.from(source)).toEqual(Array.from(sourceSnapshot));
    let rbChangedCount = 0;
    for (let i = 0; i < source.length; i += 4) {
      expect(activeOut[i + 1]).toBe(source[i + 1]); // Green anchored
      expect(activeOut[i + 3]).toBe(source[i + 3]); // Alpha verbatim
      if (activeOut[i] !== source[i] || activeOut[i + 2] !== source[i + 2]) {
        rbChangedCount += 1;
      }
    }
    expect(rbChangedCount).toBeGreaterThan(0);
  });

  it('protects center sharpness in radial-lens-dispersion mode and reports deterministic telemetry', () => {
    const width = 48;
    const height = 36;
    const source = createSyntheticTestFrame(width, height);

    const vintage = getVideoChromaticAberrationPresetById('subtle-vintage-lens')!;
    const vintageOut = applyVideoChromaticAberrationToRgba(source, width, height, vintage.config);
    const vintageTelemetry = analyzeVideoChromaticAberrationTelemetry(
      source,
      vintageOut,
      width,
      height,
      vintage.config,
    );

    expect(Object.isFrozen(vintageTelemetry)).toBe(true);
    expect(vintageTelemetry.centerSharpnessPreservationPct).toBe(100);
    expect(vintageTelemetry.meanRbFringeDelta).toBeGreaterThan(0);
    expect(vintageTelemetry.edgePeakSeparationPx).toBeGreaterThan(0);
    expect(vintageTelemetry.affectedPixelRatio).toBeGreaterThan(0);
    expect(vintageTelemetry.affectedPixelRatio).toBeLessThan(1);

    const cyber = getVideoChromaticAberrationPresetById('cyber-rgb-split')!;
    const cyberOut = applyVideoChromaticAberrationToRgba(source, width, height, cyber.config);
    const cyberTelemetry = analyzeVideoChromaticAberrationTelemetry(
      source,
      cyberOut,
      width,
      height,
      cyber.config,
    );

    expect(cyberTelemetry.meanRbFringeDelta).toBeGreaterThan(vintageTelemetry.meanRbFringeDelta);
    expect(cyberTelemetry.edgePeakSeparationPx).toBeGreaterThan(
      vintageTelemetry.edgePeakSeparationPx,
    );

    const bypassTelemetry = analyzeVideoChromaticAberrationTelemetry(source, source, width, height);
    expect(bypassTelemetry.meanRbFringeDelta).toBe(0);
    expect(bypassTelemetry.edgePeakSeparationPx).toBe(0);
    expect(bypassTelemetry.centerSharpnessPreservationPct).toBe(100);
    expect(bypassTelemetry.affectedPixelRatio).toBe(0);
  });

  it('builds deterministic FFmpeg filtergraphs (geq / rgbashift / null) and concise summaries', () => {
    expect(buildVideoChromaticAberrationFiltergraph(createBypassVideoChromaticAberrationConfig())).toBe(
      'null',
    );
    expect(summarizeVideoChromaticAberrationConfig(createBypassVideoChromaticAberrationConfig())).toBe(
      'Bypass (no chromatic aberration)',
    );

    const vintage = getVideoChromaticAberrationPresetById('subtle-vintage-lens')!;
    const vintageGraph = buildVideoChromaticAberrationFiltergraph(vintage.config);
    expect(vintageGraph).toContain('geq=');
    expect(vintageGraph).toContain("g='g(X,Y)'");
    expect(vintageGraph).toContain("a='alpha(X,Y)'");

    const anamorphic = getVideoChromaticAberrationPresetById('anamorphic-cinema-fringe')!;
    const anamorphicGraph = buildVideoChromaticAberrationFiltergraph(anamorphic.config);
    expect(anamorphicGraph).toContain('rgbashift=');
    expect(anamorphicGraph).toContain('edge=smear');

    const cyber = getVideoChromaticAberrationPresetById('cyber-rgb-split')!;
    const cyberSummary = summarizeVideoChromaticAberrationConfig(cyber.config);
    expect(cyberSummary).toContain('Glitch Channel Offset');
    expect(cyberSummary).toContain('R +14px / B -14px');
    expect(cyberSummary).toContain('Mix 100%');
  });
});
