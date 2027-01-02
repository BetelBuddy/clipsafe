import { describe, expect, it } from 'vitest';
import {
  VIDEO_BICOLOR_GEL_LIGHTING_BOUNDS,
  VIDEO_BICOLOR_GEL_LIGHTING_MODES,
  VIDEO_BICOLOR_GEL_LIGHTING_PRESETS,
  VIDEO_BICOLOR_GEL_LIGHTING_PRESET_MAP,
  analyzeVideoBiColorGelLightingTelemetry,
  buildVideoBiColorGelLightingFiltergraph,
  createBypassVideoBiColorGelLightingConfig,
  getVideoBiColorGelLightingModeLabel,
  getVideoBiColorGelLightingPresetById,
  isVideoBiColorGelLightingBypassed,
  processVideoBiColorGelLightingRgba,
  sanitizeVideoBiColorGelLightingConfig,
  sanitizeVideoBiColorGelLightingMode,
  summarizeVideoBiColorGelLightingConfig,
} from '@/lib/videoBiColorGelLightingEngine';

function createCinemaPortraitTestFrame(width: number, height: number): Uint8ClampedArray {
  const buf = new Uint8ClampedArray(width * height * 4);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const idx = (y * width + x) * 4;
      if (y < height / 4) {
        // Deep shadow / night backdrop
        buf[idx] = 6;
        buf[idx + 1] = 8;
        buf[idx + 2] = 10;
      } else if (y < (3 * height) / 4) {
        // Midtone neutral studio subject across left & right sides
        buf[idx] = 132;
        buf[idx + 1] = 128;
        buf[idx + 2] = 124;
      } else {
        // Bright specular highlight region
        buf[idx] = 242;
        buf[idx + 1] = 238;
        buf[idx + 2] = 234;
      }
      buf[idx + 3] = (x + y) % 3 === 0 ? 180 : 255;
    }
  }
  return buf;
}

describe('Pro-NLE Phase 142 — Video Optical Bi-Color Gel, Split-Key Cinema Lighting & Color-Contrast Engine', () => {
  it('exposes deeply frozen bounds, 4 switch-validated modes, 4 studio presets, and prototype-safe ReadonlyMap lookup', () => {
    expect(Object.isFrozen(VIDEO_BICOLOR_GEL_LIGHTING_BOUNDS)).toBe(true);
    expect(Object.isFrozen(VIDEO_BICOLOR_GEL_LIGHTING_MODES)).toBe(true);
    expect(VIDEO_BICOLOR_GEL_LIGHTING_MODES).toEqual([
      'split-key-rim',
      'neon-cyber-duotone',
      'warm-key-cool-fill',
      'cinematic-cross-gel',
    ]);

    expect(VIDEO_BICOLOR_GEL_LIGHTING_PRESETS).toHaveLength(4);
    expect(Object.isFrozen(VIDEO_BICOLOR_GEL_LIGHTING_PRESETS)).toBe(true);
    expect(VIDEO_BICOLOR_GEL_LIGHTING_PRESET_MAP.size).toBe(4);

    for (const preset of VIDEO_BICOLOR_GEL_LIGHTING_PRESETS) {
      expect(Object.isFrozen(preset)).toBe(true);
      expect(Object.isFrozen(preset.config)).toBe(true);
      expect(preset.description.length).toBeGreaterThan(40);
      expect(getVideoBiColorGelLightingPresetById(preset.id)).toBe(preset);
    }

    // Prototype-safe lookup rejects unknown and Object.prototype keys
    expect(getVideoBiColorGelLightingPresetById('nonexistent-preset')).toBeNull();
    expect(getVideoBiColorGelLightingPresetById('__proto__')).toBeNull();
    expect(getVideoBiColorGelLightingPresetById('constructor')).toBeNull();
    expect(getVideoBiColorGelLightingPresetById('toString')).toBeNull();
    expect(getVideoBiColorGelLightingPresetById('prototype')).toBeNull();

    // Switch-validated mode sanitization and labels
    expect(sanitizeVideoBiColorGelLightingMode('neon-cyber-duotone')).toBe('neon-cyber-duotone');
    expect(sanitizeVideoBiColorGelLightingMode('__proto__')).toBe('split-key-rim');
    expect(getVideoBiColorGelLightingModeLabel('split-key-rim')).toBe('Split-Key Rim');
    expect(getVideoBiColorGelLightingModeLabel('neon-cyber-duotone')).toBe('Neon Cyber Duotone');
    expect(getVideoBiColorGelLightingModeLabel('warm-key-cool-fill')).toBe('Warm Key / Cool Fill');
    expect(getVideoBiColorGelLightingModeLabel('cinematic-cross-gel')).toBe('Cinematic Cross-Gel');
  });

  it('sanitizes non-finite inputs with strict clamping and preserves exact bit-identical non-mutating bypass', () => {
    const sanitized = sanitizeVideoBiColorGelLightingConfig({
      enabled: true,
      mode: 'invalid-mode' as never,
      splitAngleDeg: 999,
      splitFeather: -10,
      keyHueDeg: Number.NaN,
      keySaturation: 250,
      keyIntensity: Infinity,
      fillHueDeg: -40,
      fillSaturation: Number.NEGATIVE_INFINITY,
      fillIntensity: 140,
      highlightProtection: 200,
      mix: 180,
    });
    expect(Object.isFrozen(sanitized)).toBe(true);
    expect(sanitized.mode).toBe('split-key-rim');
    expect(sanitized.splitAngleDeg).toBe(360);
    expect(sanitized.splitFeather).toBe(5);
    expect(sanitized.keyHueDeg).toBe(34);
    expect(sanitized.keySaturation).toBe(100);
    expect(sanitized.keyIntensity).toBe(0);
    expect(sanitized.fillHueDeg).toBe(0);
    expect(sanitized.fillSaturation).toBe(72);
    expect(sanitized.fillIntensity).toBe(100);
    expect(sanitized.highlightProtection).toBe(100);
    expect(sanitized.mix).toBe(100);

    const bypass = createBypassVideoBiColorGelLightingConfig();
    expect(isVideoBiColorGelLightingBypassed(bypass)).toBe(true);

    const src = createCinemaPortraitTestFrame(16, 12);
    const snapshot = new Uint8ClampedArray(src);
    const outBypass = processVideoBiColorGelLightingRgba(src, 16, 12, bypass);
    expect(outBypass).not.toBe(src);
    expect(outBypass).toEqual(snapshot);
    expect(src).toEqual(snapshot);

    // Mix === 0 also returns exact bit-identical bypass
    const outZeroMix = processVideoBiColorGelLightingRgba(src, 16, 12, {
      enabled: true,
      mode: 'neon-cyber-duotone',
      keyIntensity: 90,
      fillIntensity: 90,
      mix: 0,
    });
    expect(outZeroMix).toEqual(snapshot);
  });

  it('applies deterministic spatial split-key gel contrast, protects deep blacks & highlights <= 255, and preserves alpha verbatim', () => {
    const src = createCinemaPortraitTestFrame(16, 12);
    const snapshot = new Uint8ClampedArray(src);

    const outputs = new Map<string, Uint8ClampedArray>();
    for (const preset of VIDEO_BICOLOR_GEL_LIGHTING_PRESETS) {
      const first = processVideoBiColorGelLightingRgba(src, 16, 12, preset.config);
      const second = processVideoBiColorGelLightingRgba(src, 16, 12, preset.config);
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

    // Spatial directional split at 0° (right side = warm amber key, left side = cool cyan fill)
    const splitOut = processVideoBiColorGelLightingRgba(src, 16, 12, {
      enabled: true,
      mode: 'split-key-rim',
      splitAngleDeg: 0,
      splitFeather: 20,
      keyHueDeg: 30, // warm amber (R > B)
      keySaturation: 95,
      keyIntensity: 90,
      fillHueDeg: 200, // cool cyan (B > R)
      fillSaturation: 95,
      fillIntensity: 90,
      highlightProtection: 60,
      mix: 100,
    });

    // Midtone row y = 6: left pixel x = 1 (fill side) should be cooler (B > R), right pixel x = 14 (key side) warmer (R > B)
    const leftIdx = (6 * 16 + 1) * 4;
    const rightIdx = (6 * 16 + 14) * 4;
    expect(splitOut[rightIdx] - splitOut[rightIdx + 2]).toBeGreaterThan(
      splitOut[leftIdx] - splitOut[leftIdx + 2],
    );
    expect(splitOut[rightIdx]).toBeGreaterThan(splitOut[rightIdx + 2]);
    expect(splitOut[leftIdx + 2]).toBeGreaterThan(splitOut[leftIdx]);

    // Deep-black protection: dark shadow pixel (row 0) stays deep black without milky wash
    const darkIdx = (0 * 16 + 8) * 4;
    expect(splitOut[darkIdx]).toBeLessThan(20);
    expect(splitOut[darkIdx + 1]).toBeLessThan(20);
    expect(splitOut[darkIdx + 2]).toBeLessThan(20);

    // Distinct studio presets produce distinct visual frames
    expect(outputs.get('blade-teal-amber-key')).not.toEqual(outputs.get('neon-magenta-cyan-rim'));
    expect(outputs.get('tungsten-daylight-cross')).not.toEqual(
      outputs.get('soft-editorial-duotone'),
    );
  });

  it('returns deeply frozen telemetry, bounded numeric FFmpeg filtergraph, and concise summary', () => {
    const bypass = createBypassVideoBiColorGelLightingConfig();
    const bypassTelemetry = analyzeVideoBiColorGelLightingTelemetry(bypass);
    expect(Object.isFrozen(bypassTelemetry)).toBe(true);
    expect(bypassTelemetry.bypassed).toBe(true);
    expect(bypassTelemetry.colorContrastDeg).toBe(0);
    expect(buildVideoBiColorGelLightingFiltergraph(bypass)).toBe('null');
    expect(summarizeVideoBiColorGelLightingConfig(bypass)).toBe(
      'Bypass (bi-color gel lighting off)',
    );

    const blade = getVideoBiColorGelLightingPresetById('blade-teal-amber-key');
    expect(blade).not.toBeNull();
    const activeTelemetry = analyzeVideoBiColorGelLightingTelemetry(blade!.config);
    expect(Object.isFrozen(activeTelemetry)).toBe(true);
    expect(activeTelemetry.bypassed).toBe(false);
    expect(activeTelemetry.colorContrastDeg).toBe(160);
    expect(activeTelemetry.keyToFillRatioDb).toBeGreaterThan(0);
    expect(activeTelemetry.crossoverSoftnessPct).toBe(42);
    expect(activeTelemetry.highlightGuardPct).toBe(65);
    expect(activeTelemetry.effectiveGelDrivePct).toBeGreaterThan(50);

    for (const preset of VIDEO_BICOLOR_GEL_LIGHTING_PRESETS) {
      const fg = buildVideoBiColorGelLightingFiltergraph(preset.config);
      expect(fg).toContain('colorbalance=rs=');
      expect(fg).toContain('eq=contrast=');
      expect(fg).not.toMatch(/NaN|Infinity|undefined/);
    }

    expect(summarizeVideoBiColorGelLightingConfig(blade!.config)).toBe(
      'Split-Key Rim · 35° · Key 32°/76% · Fill 192°/68% · Mix 92%',
    );
  });
});
