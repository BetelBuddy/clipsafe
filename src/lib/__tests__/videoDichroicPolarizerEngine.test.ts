import { describe, expect, it } from 'vitest';
import {
  VIDEO_DICHROIC_POLARIZER_BOUNDS,
  VIDEO_DICHROIC_POLARIZER_MODES,
  VIDEO_DICHROIC_POLARIZER_PRESETS,
  VIDEO_DICHROIC_POLARIZER_PRESET_MAP,
  analyzeVideoDichroicPolarizerTelemetry,
  buildVideoDichroicPolarizerFiltergraph,
  createBypassVideoDichroicPolarizerConfig,
  getVideoDichroicPolarizerModeLabel,
  getVideoDichroicPolarizerPresetById,
  isVideoDichroicPolarizerBypassed,
  processVideoDichroicPolarizerRgba,
  sanitizeVideoDichroicPolarizerConfig,
  sanitizeVideoDichroicPolarizerMode,
  summarizeVideoDichroicPolarizerConfig,
} from '@/lib/videoDichroicPolarizerEngine';

function createLandscapeTestFrame(width: number, height: number): Uint8ClampedArray {
  const buf = new Uint8ClampedArray(width * height * 4);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const idx = (y * width + x) * 4;
      if (y < height / 3) {
        // Sky-blue region
        buf[idx] = 110;
        buf[idx + 1] = 165;
        buf[idx + 2] = 235;
      } else if (y < (2 * height) / 3) {
        // Bright desaturated water glare region
        buf[idx] = 232;
        buf[idx + 1] = 236;
        buf[idx + 2] = 238;
      } else {
        // Foliage green region
        buf[idx] = 68;
        buf[idx + 1] = 154;
        buf[idx + 2] = 74;
      }
      buf[idx + 3] = (x + y) % 3 === 0 ? 128 : 255;
    }
  }
  return buf;
}

describe('Pro-NLE Phase 140 — Video Optical Dichroic Polarizer, Specular Glare Cut & Sky-Foliage Contrast Engine', () => {
  it('exposes deeply frozen bounds, 4 modes, 4 studio presets, and prototype-safe ReadonlyMap lookup', () => {
    expect(Object.isFrozen(VIDEO_DICHROIC_POLARIZER_BOUNDS)).toBe(true);
    expect(Object.isFrozen(VIDEO_DICHROIC_POLARIZER_MODES)).toBe(true);
    expect(VIDEO_DICHROIC_POLARIZER_MODES).toEqual([
      'circular-cpl',
      'linear-brewster',
      'warm-gold-n-blue',
      'foliage-enhancing',
    ]);

    expect(VIDEO_DICHROIC_POLARIZER_PRESETS).toHaveLength(4);
    expect(Object.isFrozen(VIDEO_DICHROIC_POLARIZER_PRESETS)).toBe(true);
    expect(VIDEO_DICHROIC_POLARIZER_PRESET_MAP.size).toBe(4);

    for (const preset of VIDEO_DICHROIC_POLARIZER_PRESETS) {
      expect(Object.isFrozen(preset)).toBe(true);
      expect(Object.isFrozen(preset.config)).toBe(true);
      expect(preset.description.length).toBeGreaterThan(30);
      expect(getVideoDichroicPolarizerPresetById(preset.id)).toBe(preset);
    }

    // Prototype-safe lookup rejects unknown and Object.prototype keys
    expect(getVideoDichroicPolarizerPresetById('nonexistent-preset')).toBeNull();
    expect(getVideoDichroicPolarizerPresetById('__proto__')).toBeNull();
    expect(getVideoDichroicPolarizerPresetById('constructor')).toBeNull();
    expect(getVideoDichroicPolarizerPresetById('toString')).toBeNull();
    expect(getVideoDichroicPolarizerPresetById('prototype')).toBeNull();

    // Switch-validated mode sanitization and labels
    expect(sanitizeVideoDichroicPolarizerMode('linear-brewster')).toBe('linear-brewster');
    expect(sanitizeVideoDichroicPolarizerMode('__proto__')).toBe('circular-cpl');
    expect(getVideoDichroicPolarizerModeLabel('circular-cpl')).toBe('Circular CPL');
    expect(getVideoDichroicPolarizerModeLabel('linear-brewster')).toBe('Linear Brewster');
    expect(getVideoDichroicPolarizerModeLabel('warm-gold-n-blue')).toBe('Warm Gold-N-Blue');
    expect(getVideoDichroicPolarizerModeLabel('foliage-enhancing')).toBe('Foliage Enhancing');
  });

  it('sanitizes non-finite inputs with strict clamping and preserves exact bit-identical non-mutating bypass', () => {
    const sanitized = sanitizeVideoDichroicPolarizerConfig({
      enabled: true,
      mode: 'invalid-mode' as never,
      rotationDeg: 999,
      glareCut: Number.NaN,
      skyDeepening: -50,
      foliageContrast: Infinity,
      opticalDensityEv: -99,
      highlightRolloff: 500,
      mix: 180,
    });
    expect(Object.isFrozen(sanitized)).toBe(true);
    expect(sanitized.mode).toBe('circular-cpl');
    expect(sanitized.rotationDeg).toBe(180);
    expect(sanitized.glareCut).toBe(0);
    expect(sanitized.skyDeepening).toBe(0);
    expect(sanitized.foliageContrast).toBe(0);
    expect(sanitized.opticalDensityEv).toBe(-2.5);
    expect(sanitized.highlightRolloff).toBe(100);
    expect(sanitized.mix).toBe(100);

    const bypass = createBypassVideoDichroicPolarizerConfig();
    expect(isVideoDichroicPolarizerBypassed(bypass)).toBe(true);

    const src = createLandscapeTestFrame(18, 12);
    const snapshot = new Uint8ClampedArray(src);
    const outBypass = processVideoDichroicPolarizerRgba(src, 18, 12, bypass);
    expect(outBypass).not.toBe(src);
    expect(outBypass).toEqual(snapshot);
    expect(src).toEqual(snapshot);

    // Mix === 0 also produces exact bit-identical bypass
    const outZeroMix = processVideoDichroicPolarizerRgba(src, 18, 12, {
      enabled: true,
      mode: 'linear-brewster',
      rotationDeg: 90,
      glareCut: 100,
      mix: 0,
    });
    expect(outZeroMix).toEqual(snapshot);
  });

  it('produces deterministic optical glare cut, Rayleigh sky deepening, and foliage separation while preserving alpha verbatim', () => {
    const src = createLandscapeTestFrame(18, 12);
    const snapshot = new Uint8ClampedArray(src);

    const outputs = new Map<string, Uint8ClampedArray>();
    for (const preset of VIDEO_DICHROIC_POLARIZER_PRESETS) {
      const first = processVideoDichroicPolarizerRgba(src, 18, 12, preset.config);
      const second = processVideoDichroicPolarizerRgba(src, 18, 12, preset.config);
      expect(first).toEqual(second);
      expect(src).toEqual(snapshot);
      for (let i = 3; i < first.length; i += 4) {
        expect(first[i]).toBe(src[i]);
      }
      outputs.set(preset.id, first);
    }

    // Specular glare cut: bright desaturated water glare pixel is attenuated more at 90° than 0°
    const glarePixel = new Uint8ClampedArray([235, 238, 240, 200]);
    const glare0 = processVideoDichroicPolarizerRgba(glarePixel, 1, 1, {
      enabled: true,
      mode: 'linear-brewster',
      rotationDeg: 0,
      glareCut: 90,
      mix: 100,
    });
    const glare90 = processVideoDichroicPolarizerRgba(glarePixel, 1, 1, {
      enabled: true,
      mode: 'linear-brewster',
      rotationDeg: 90,
      glareCut: 90,
      mix: 100,
    });
    expect(glare90[0]).toBeLessThan(glare0[0]);
    expect(glare90[0]).toBeLessThan(glarePixel[0]);
    expect(glare90[3]).toBe(200);

    // Rayleigh sky deepening: pale sky blue deepens (red/green drop relative to blue)
    const skyPixel = new Uint8ClampedArray([120, 170, 235, 255]);
    const skyOut = processVideoDichroicPolarizerRgba(skyPixel, 1, 1, {
      enabled: true,
      mode: 'circular-cpl',
      rotationDeg: 90,
      skyDeepening: 90,
      mix: 100,
    });
    expect(skyOut[0]).toBeLessThan(skyPixel[0]);
    expect(skyOut[2] - skyOut[0]).toBeGreaterThan(skyPixel[2] - skyPixel[0]);

    // Foliage chlorophyll contrast: strips blue sheen from green leaf pixels
    const leafPixel = new Uint8ClampedArray([70, 155, 80, 255]);
    const leafOut = processVideoDichroicPolarizerRgba(leafPixel, 1, 1, {
      enabled: true,
      mode: 'foliage-enhancing',
      rotationDeg: 90,
      foliageContrast: 90,
      mix: 100,
    });
    expect(leafOut[2]).toBeLessThan(leafPixel[2]);
    expect(leafOut[1] - leafOut[2]).toBeGreaterThan(leafPixel[1] - leafPixel[2]);

    // Presets produce distinct frames
    expect(outputs.get('coastal-water-glare-cut')).not.toEqual(outputs.get('alpine-rayleigh-sky'));
    expect(outputs.get('rainforest-chlorophyll')).not.toEqual(outputs.get('golden-hour-dichroic'));
  });

  it('returns deeply frozen telemetry, bounded numeric FFmpeg filtergraph, and concise summary', () => {
    const bypass = createBypassVideoDichroicPolarizerConfig();
    const bypassTelemetry = analyzeVideoDichroicPolarizerTelemetry(bypass);
    expect(Object.isFrozen(bypassTelemetry)).toBe(true);
    expect(bypassTelemetry.bypassed).toBe(true);
    expect(bypassTelemetry.polarizationEfficiencyPct).toBe(0);
    expect(buildVideoDichroicPolarizerFiltergraph(bypass)).toBe('null');
    expect(summarizeVideoDichroicPolarizerConfig(bypass)).toBe('Bypass (dichroic polarizer off)');

    const alpine = getVideoDichroicPolarizerPresetById('alpine-rayleigh-sky');
    expect(alpine).not.toBeNull();
    const activeTelemetry = analyzeVideoDichroicPolarizerTelemetry(alpine!.config);
    expect(Object.isFrozen(activeTelemetry)).toBe(true);
    expect(activeTelemetry.bypassed).toBe(false);
    expect(activeTelemetry.polarizationEfficiencyPct).toBeGreaterThan(70);
    expect(activeTelemetry.glareSuppressionDb).toBeGreaterThan(0);
    expect(activeTelemetry.skyDepthEv).toBeGreaterThan(0.5);
    expect(activeTelemetry.foliageSeparationPct).toBeGreaterThan(0);

    for (const preset of VIDEO_DICHROIC_POLARIZER_PRESETS) {
      const fg = buildVideoDichroicPolarizerFiltergraph(preset.config);
      expect(fg).toContain('eq=contrast=');
      expect(fg).toContain('colorbalance=rs=');
      expect(fg).not.toMatch(/NaN|Infinity|undefined/);
    }

    expect(summarizeVideoDichroicPolarizerConfig(alpine!.config)).toBe(
      'Circular CPL · 78° · Glare 52% · Sky 82% · Mix 90%',
    );
  });
});
