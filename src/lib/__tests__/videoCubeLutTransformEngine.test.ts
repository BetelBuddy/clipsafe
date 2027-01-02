/**
 * Pro-NLE Phase 94 — Unit tests for pure zero-dependency Video 3D LUT (.cube) Parser
 * & Tetrahedral / Trilinear Color-Space Transform Engine.
 */
import { describe, expect, it } from 'vitest';
import {
  CUBE_LUT_MAX_TEXT_BYTES,
  VIDEO_CUBE_LUT_TRANSFORM_PRESETS,
  VIDEO_CUBE_LUT_TRANSFORM_PRESET_MAP,
  analyzeVideoCubeLutTelemetry,
  buildAnalytical3dLut,
  buildVideoCubeLutFiltergraph,
  createBypassVideoCubeLutTransformConfig,
  getVideoCubeLutTransformPresetById,
  parseCubeLutText,
  processVideoCubeLutTransformRgba,
  sampleCubeLut3d,
  sanitizeVideoCubeLutTransformConfig,
  summarizeVideoCubeLutTransformConfig,
} from '@/lib/videoCubeLutTransformEngine';

function makeIdentityCubeText(size = 2): string {
  const lines = [
    '# Identity 3D LUT test fixture',
    'TITLE "Identity Test LUT"',
    `LUT_3D_SIZE ${size}`,
    'DOMAIN_MIN 0.0 0.0 0.0',
    'DOMAIN_MAX 1.0 1.0 1.0',
  ];
  const denom = size - 1;
  for (let b = 0; b < size; b += 1) {
    for (let g = 0; g < size; g += 1) {
      for (let r = 0; r < size; r += 1) {
        lines.push(`${(r / denom).toFixed(4)} ${(g / denom).toFixed(4)} ${(b / denom).toFixed(4)}`);
      }
    }
  }
  return lines.join('\n');
}

function makeTestRgba(width = 8, height = 8): Uint8ClampedArray {
  const buf = new Uint8ClampedArray(width * height * 4);
  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      const idx = (y * width + x) * 4;
      buf[idx] = Math.round((x / Math.max(1, width - 1)) * 220 + 18);
      buf[idx + 1] = Math.round((y / Math.max(1, height - 1)) * 200 + 24);
      buf[idx + 2] = Math.round((((x + y) % width) / Math.max(1, width - 1)) * 210 + 20);
      buf[idx + 3] = ((x + y) % 3) * 80 + 75;
    }
  }
  return buf;
}

describe('videoCubeLutTransformEngine (Pro-NLE Phase 94)', () => {
  it('freezes all 4 studio presets deeply and resolves prototype-safe ReadonlyMap lookups', () => {
    expect(VIDEO_CUBE_LUT_TRANSFORM_PRESETS).toHaveLength(4);
    expect(Object.isFrozen(VIDEO_CUBE_LUT_TRANSFORM_PRESETS)).toBe(true);
    expect(VIDEO_CUBE_LUT_TRANSFORM_PRESET_MAP.size).toBe(4);

    for (const preset of VIDEO_CUBE_LUT_TRANSFORM_PRESETS) {
      expect(Object.isFrozen(preset)).toBe(true);
      expect(Object.isFrozen(preset.config)).toBe(true);
      expect(getVideoCubeLutTransformPresetById(preset.id)).toBe(preset);
    }

    // Prototype pollution / unknown key safety
    expect(getVideoCubeLutTransformPresetById('__proto__')).toBeNull();
    expect(getVideoCubeLutTransformPresetById('constructor')).toBeNull();
    expect(getVideoCubeLutTransformPresetById('toString')).toBeNull();
    expect(getVideoCubeLutTransformPresetById('nonexistent-preset')).toBeNull();
  });

  it('clamps non-finite and out-of-range config values deterministically', () => {
    const sanitized = sanitizeVideoCubeLutTransformConfig({
      enabled: true,
      mode: 'unknown-mode' as never,
      interpolation: 'cubic' as never,
      intensity: 999,
      highlightRolloff: -12,
      shadowLift: -999,
      saturation: Number.NaN,
      mix: Number.POSITIVE_INFINITY,
    });

    expect(Object.isFrozen(sanitized)).toBe(true);
    expect(sanitized.enabled).toBe(true);
    expect(sanitized.mode).toBe('kodak-2383-d65');
    expect(sanitized.interpolation).toBe('tetrahedral');
    expect(sanitized.intensity).toBe(100);
    expect(sanitized.highlightRolloff).toBe(0);
    expect(sanitized.shadowLift).toBe(-50);
    expect(sanitized.saturation).toBe(100);
    expect(sanitized.mix).toBe(0);
  });

  it('safely parses valid .cube 3D LUTs and rejects malformed or oversized payloads', () => {
    const parsed = parseCubeLutText(makeIdentityCubeText(3));
    expect(parsed.ok).toBe(true);
    if (parsed.ok) {
      expect(parsed.lut.title).toBe('Identity Test LUT');
      expect(parsed.lut.size).toBe(3);
      expect(parsed.lut.table.length).toBe(3 * 3 * 3 * 3);
      expect(Object.isFrozen(parsed.lut)).toBe(true);
      expect(Object.isFrozen(parsed.lut.domainMin)).toBe(true);
      expect(Object.isFrozen(parsed.lut.domainMax)).toBe(true);

      // Identity LUT should preserve arbitrary RGB samples in both tetrahedral & trilinear modes
      const [tr, tg, tb] = sampleCubeLut3d(parsed.lut, 0.37, 0.62, 0.81, 'tetrahedral');
      const [lr, lg, lb] = sampleCubeLut3d(parsed.lut, 0.37, 0.62, 0.81, 'trilinear');
      expect(tr).toBeCloseTo(0.37, 3);
      expect(tg).toBeCloseTo(0.62, 3);
      expect(tb).toBeCloseTo(0.81, 3);
      expect(lr).toBeCloseTo(0.37, 3);
      expect(lg).toBeCloseTo(0.62, 3);
      expect(lb).toBeCloseTo(0.81, 3);
    }

    // Invalid / oversized / DoS cases
    expect(parseCubeLutText('').ok).toBe(false);
    expect(parseCubeLutText('LUT_1D_SIZE 32\n0 0 0').ok).toBe(false);
    expect(parseCubeLutText('LUT_3D_SIZE 65\n0 0 0').ok).toBe(false);
    expect(parseCubeLutText('LUT_3D_SIZE 2\n0 0 0\n1 1 1').ok).toBe(false);
    expect(
      parseCubeLutText('LUT_3D_SIZE 2\nDOMAIN_MIN 1 1 1\nDOMAIN_MAX 0 0 0\n').ok,
    ).toBe(false);
    const oversized = 'A'.repeat(CUBE_LUT_MAX_TEXT_BYTES + 16);
    expect(parseCubeLutText(oversized).ok).toBe(false);
  });

  it('preserves exact bit-identical bypass and verbatim alpha while applying distinct analytical 3D LUTs', () => {
    const src = makeTestRgba(8, 8);
    const snapshot = new Uint8ClampedArray(src);

    // Bypass when disabled, intensity === 0, or mix === 0
    const bypassDisabled = processVideoCubeLutTransformRgba(
      src,
      8,
      8,
      createBypassVideoCubeLutTransformConfig(),
    );
    expect(Array.from(bypassDisabled)).toEqual(Array.from(snapshot));
    expect(Array.from(src)).toEqual(Array.from(snapshot));

    const bypassZeroIntensity = processVideoCubeLutTransformRgba(src, 8, 8, {
      enabled: true,
      mode: 'kodak-2383-d65',
      intensity: 0,
      mix: 100,
    });
    expect(Array.from(bypassZeroIntensity)).toEqual(Array.from(snapshot));

    // Active Kodak 2383 tetrahedral grade
    const cinemaPreset = getVideoCubeLutTransformPresetById('cinema-2383-print')!;
    const graded = processVideoCubeLutTransformRgba(src, 8, 8, cinemaPreset.config);
    expect(Array.from(src)).toEqual(Array.from(snapshot)); // non-mutating
    expect(Array.from(graded)).not.toEqual(Array.from(snapshot));

    // Alpha verbatim
    for (let i = 3; i < src.length; i += 4) {
      expect(graded[i]).toBe(src[i]);
    }

    // All 4 analytical 3D LUTs build valid lattices and produce distinct outputs
    const lut2383 = buildAnalytical3dLut('kodak-2383-d65', 9);
    const lutFuji = buildAnalytical3dLut('fuji-3513-print', 9);
    const lutLogC = buildAnalytical3dLut('alexa-logc-rec709', 9);
    const lutNoir = buildAnalytical3dLut('noir-silver-cube', 9);
    expect(lut2383.table.length).toBe(9 * 9 * 9 * 3);
    expect(sampleCubeLut3d(lut2383, 0.5, 0.5, 0.5, 'tetrahedral')).not.toEqual(
      sampleCubeLut3d(lutFuji, 0.5, 0.5, 0.5, 'tetrahedral'),
    );
    expect(sampleCubeLut3d(lutLogC, 0.4, 0.4, 0.4, 'tetrahedral')).not.toEqual(
      sampleCubeLut3d(lutNoir, 0.4, 0.4, 0.4, 'trilinear'),
    );
  });

  it('produces deterministic telemetry, FFmpeg filtergraphs, and status summaries', () => {
    const src = makeTestRgba(8, 8);
    const logcPreset = getVideoCubeLutTransformPresetById('logc-neutral-rec709')!;
    const graded = processVideoCubeLutTransformRgba(src, 8, 8, logcPreset.config);

    const telemetry = analyzeVideoCubeLutTelemetry(src, graded, 8, 8, logcPreset.config);
    expect(Object.isFrozen(telemetry)).toBe(true);
    expect(telemetry.lutSize).toBe(17);
    expect(telemetry.interpolation).toBe('tetrahedral');
    expect(Number.isFinite(telemetry.meanLumaDelta)).toBe(true);
    expect(Number.isFinite(telemetry.meanChromaDeltaPct)).toBe(true);
    expect(['safe', 'highlight-watch', 'shadow-watch', 'clipping-risk']).toContain(
      telemetry.gamutGuardStatus,
    );

    // Filtergraph on bypass vs analytical vs custom .cube file
    expect(buildVideoCubeLutFiltergraph(createBypassVideoCubeLutTransformConfig())).toBe('null');
    const analyticalFg = buildVideoCubeLutFiltergraph(logcPreset.config);
    expect(analyticalFg).toContain('curves=');
    expect(analyticalFg).toContain('eq=');

    const customFg = buildVideoCubeLutFiltergraph(logcPreset.config, 'custom.cube');
    expect(customFg).toContain('lut3d=file=custom.cube:interp=tetrahedral');
    expect(customFg).toContain('eq=');

    // Unsafe path rejected and falls back to analytical curves
    const unsafeFg = buildVideoCubeLutFiltergraph(logcPreset.config, '../evil;rm -rf /');
    expect(unsafeFg).not.toContain('lut3d=');
    expect(unsafeFg).toContain('curves=');

    // Summaries
    expect(summarizeVideoCubeLutTransformConfig(createBypassVideoCubeLutTransformConfig())).toBe(
      'Bypass (no 3D LUT transform)',
    );
    const summary = summarizeVideoCubeLutTransformConfig(logcPreset.config);
    expect(summary).toContain('Alexa LogC → Rec.709');
    expect(summary).toContain('Tetrahedral');
    expect(summary).toContain('Intensity 100%');
  });
});
