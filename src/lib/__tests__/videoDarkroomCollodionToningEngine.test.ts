import { describe, expect, it } from 'vitest';
import {
  VIDEO_DARKROOM_COLLODION_PROCESSES,
  VIDEO_DARKROOM_COLLODION_TONING_BOUNDS,
  VIDEO_DARKROOM_COLLODION_TONING_PRESETS,
  VIDEO_DARKROOM_COLLODION_TONING_PRESET_MAP,
  analyzeVideoDarkroomCollodionToningTelemetry,
  buildVideoDarkroomCollodionToningFiltergraph,
  createBypassVideoDarkroomCollodionToningConfig,
  getVideoDarkroomCollodionProcessLabel,
  getVideoDarkroomCollodionToningPresetById,
  isVideoDarkroomCollodionToningBypassed,
  processVideoDarkroomCollodionToningRgba,
  sanitizeVideoDarkroomCollodionProcess,
  sanitizeVideoDarkroomCollodionToningConfig,
  summarizeVideoDarkroomCollodionToningConfig,
} from '@/lib/videoDarkroomCollodionToningEngine';

function createTestFrame(width: number, height: number): Uint8ClampedArray {
  const buf = new Uint8ClampedArray(width * height * 4);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const idx = (y * width + x) * 4;
      buf[idx] = Math.round((x / Math.max(1, width - 1)) * 240);
      buf[idx + 1] = Math.round((y / Math.max(1, height - 1)) * 220);
      buf[idx + 2] = Math.round(((x + y) / Math.max(1, width + height - 2)) * 250);
      buf[idx + 3] = ((x + y) % 3 === 0 ? 128 : 255);
    }
  }
  return buf;
}

describe('Pro-NLE Phase 138 — Video Darkroom Collodion, Cyanotype & Silver-Gelatin Toning Engine', () => {
  it('exposes deeply frozen bounds, 4 processes, 4 studio presets, and prototype-safe ReadonlyMap lookup', () => {
    expect(Object.isFrozen(VIDEO_DARKROOM_COLLODION_TONING_BOUNDS)).toBe(true);
    expect(Object.isFrozen(VIDEO_DARKROOM_COLLODION_PROCESSES)).toBe(true);
    expect(VIDEO_DARKROOM_COLLODION_PROCESSES).toEqual([
      'wet-plate-collodion',
      'cyanotype-prussian',
      'selenium-silver-gelatin',
      'platinum-palladium',
    ]);

    expect(VIDEO_DARKROOM_COLLODION_TONING_PRESETS).toHaveLength(4);
    expect(Object.isFrozen(VIDEO_DARKROOM_COLLODION_TONING_PRESETS)).toBe(true);
    expect(VIDEO_DARKROOM_COLLODION_TONING_PRESET_MAP.size).toBe(4);

    for (const preset of VIDEO_DARKROOM_COLLODION_TONING_PRESETS) {
      expect(Object.isFrozen(preset)).toBe(true);
      expect(Object.isFrozen(preset.config)).toBe(true);
      expect(preset.description.length).toBeGreaterThan(30);
      expect(getVideoDarkroomCollodionToningPresetById(preset.id)).toBe(preset);
    }

    // Prototype-safe lookup rejects unknown and Object.prototype keys
    expect(getVideoDarkroomCollodionToningPresetById('nonexistent-preset')).toBeNull();
    expect(getVideoDarkroomCollodionToningPresetById('__proto__')).toBeNull();
    expect(getVideoDarkroomCollodionToningPresetById('constructor')).toBeNull();
    expect(getVideoDarkroomCollodionToningPresetById('toString')).toBeNull();
    expect(getVideoDarkroomCollodionToningPresetById('prototype')).toBeNull();

    // Switch-validated process sanitization and labels
    expect(sanitizeVideoDarkroomCollodionProcess('cyanotype-prussian')).toBe('cyanotype-prussian');
    expect(sanitizeVideoDarkroomCollodionProcess('__proto__')).toBe('wet-plate-collodion');
    expect(getVideoDarkroomCollodionProcessLabel('wet-plate-collodion')).toBe('Wet-Plate Collodion');
    expect(getVideoDarkroomCollodionProcessLabel('cyanotype-prussian')).toBe(
      'Cyanotype Prussian-Blue',
    );
    expect(getVideoDarkroomCollodionProcessLabel('selenium-silver-gelatin')).toBe(
      'Selenium Silver-Gelatin',
    );
    expect(getVideoDarkroomCollodionProcessLabel('platinum-palladium')).toBe('Platinum-Palladium');
  });

  it('sanitizes non-finite inputs with strict clamping and preserves exact bit-identical non-mutating bypass', () => {
    const sanitized = sanitizeVideoDarkroomCollodionToningConfig({
      enabled: true,
      process: 'invalid-process' as never,
      exposureEv: Number.NaN,
      chemicalContrast: 99,
      silverShoulder: -50,
      toningDensity: Infinity,
      paperBaseWarmth: -999,
      pourEdgeVignette: 500,
      emulsionGrain: -10,
      mix: 180,
    });
    expect(Object.isFrozen(sanitized)).toBe(true);
    expect(sanitized.process).toBe('wet-plate-collodion');
    expect(sanitized.exposureEv).toBe(0);
    expect(sanitized.chemicalContrast).toBe(2.2);
    expect(sanitized.silverShoulder).toBe(0);
    expect(sanitized.toningDensity).toBe(0);
    expect(sanitized.paperBaseWarmth).toBe(-50);
    expect(sanitized.pourEdgeVignette).toBe(100);
    expect(sanitized.emulsionGrain).toBe(0);
    expect(sanitized.mix).toBe(100);

    const bypass = createBypassVideoDarkroomCollodionToningConfig();
    expect(isVideoDarkroomCollodionToningBypassed(bypass)).toBe(true);

    const src = createTestFrame(16, 12);
    const snapshot = new Uint8ClampedArray(src);
    const outBypass = processVideoDarkroomCollodionToningRgba(src, 16, 12, bypass);
    expect(outBypass).not.toBe(src);
    expect(outBypass).toEqual(snapshot);
    expect(src).toEqual(snapshot);

    // Mix === 0 also produces exact bit-identical bypass
    const outZeroMix = processVideoDarkroomCollodionToningRgba(src, 16, 12, {
      enabled: true,
      process: 'cyanotype-prussian',
      toningDensity: 100,
      mix: 0,
    });
    expect(outZeroMix).toEqual(snapshot);
  });

  it('produces distinct, deterministic darkroom chemistry per process while preserving alpha verbatim', () => {
    const src = createTestFrame(24, 18);
    const snapshot = new Uint8ClampedArray(src);

    const outputs = new Map<string, Uint8ClampedArray>();
    for (const preset of VIDEO_DARKROOM_COLLODION_TONING_PRESETS) {
      const first = processVideoDarkroomCollodionToningRgba(src, 24, 18, preset.config);
      const second = processVideoDarkroomCollodionToningRgba(src, 24, 18, preset.config);
      // Determinism: zero Math.random()
      expect(first).toEqual(second);
      // Non-mutating source
      expect(src).toEqual(snapshot);
      // Verbatim alpha preservation
      for (let i = 3; i < first.length; i += 4) {
        expect(first[i]).toBe(src[i]);
      }
      outputs.set(preset.id, first);
    }

    // Wet-Plate Collodion orthochromatic check: pure blue renders brighter than pure red
    const redVsBlue = new Uint8ClampedArray([
      220, 20, 20, 255, // Red pixel
      20, 20, 220, 255, // Blue pixel
    ]);
    const orthoOut = processVideoDarkroomCollodionToningRgba(redVsBlue, 2, 1, {
      enabled: true,
      process: 'wet-plate-collodion',
      chemicalContrast: 1.0,
      toningDensity: 0,
      pourEdgeVignette: 0,
      emulsionGrain: 0,
      mix: 100,
    });
    expect(orthoOut[4]).toBeGreaterThan(orthoOut[0]);

    // Cyanotype Prussian-Blue check: midtone pixel has stronger blue channel than red
    const midGray = new Uint8ClampedArray([110, 110, 110, 200]);
    const cyanoOut = processVideoDarkroomCollodionToningRgba(midGray, 1, 1, {
      enabled: true,
      process: 'cyanotype-prussian',
      toningDensity: 95,
      mix: 100,
    });
    expect(cyanoOut[2]).toBeGreaterThan(cyanoOut[0]);
    expect(cyanoOut[3]).toBe(200);

    // Selenium Silver-Gelatin check: dark shadow has cool-plum R/B above G
    const darkShadow = new Uint8ClampedArray([22, 22, 22, 255]);
    const selOut = processVideoDarkroomCollodionToningRgba(darkShadow, 1, 1, {
      enabled: true,
      process: 'selenium-silver-gelatin',
      toningDensity: 90,
      mix: 100,
    });
    expect(selOut[2]).toBeGreaterThan(selOut[1]);

    // Platinum-Palladium check: warm ivory highlights have R > B
    const brightHighlight = new Uint8ClampedArray([240, 240, 240, 255]);
    const platOut = processVideoDarkroomCollodionToningRgba(brightHighlight, 1, 1, {
      enabled: true,
      process: 'platinum-palladium',
      toningDensity: 85,
      paperBaseWarmth: 30,
      mix: 100,
    });
    expect(platOut[0]).toBeGreaterThan(platOut[2]);

    // All 4 presets produce distinct frames
    expect(outputs.get('tintype-wet-plate-portrait')).not.toEqual(
      outputs.get('sunprint-cyanotype-prussian'),
    );
    expect(outputs.get('darkroom-selenium-silver')).not.toEqual(
      outputs.get('archival-platinum-palladium'),
    );
  });

  it('returns deeply frozen telemetry, bounded numeric FFmpeg filtergraph, and concise summary', () => {
    const bypass = createBypassVideoDarkroomCollodionToningConfig();
    const bypassTelemetry = analyzeVideoDarkroomCollodionToningTelemetry(bypass);
    expect(Object.isFrozen(bypassTelemetry)).toBe(true);
    expect(bypassTelemetry.bypassed).toBe(true);
    expect(bypassTelemetry.dMaxShadowPct).toBe(0);
    expect(buildVideoDarkroomCollodionToningFiltergraph(bypass)).toBe('null');
    expect(summarizeVideoDarkroomCollodionToningConfig(bypass)).toBe(
      'Bypass (darkroom collodion & toning off)',
    );

    const tintype = getVideoDarkroomCollodionToningPresetById('tintype-wet-plate-portrait');
    expect(tintype).not.toBeNull();
    const activeTelemetry = analyzeVideoDarkroomCollodionToningTelemetry(tintype!.config);
    expect(Object.isFrozen(activeTelemetry)).toBe(true);
    expect(activeTelemetry.bypassed).toBe(false);
    expect(activeTelemetry.dMaxShadowPct).toBeGreaterThan(0);
    expect(activeTelemetry.paperHighlightPct).toBeGreaterThan(0);
    expect(activeTelemetry.toningDepthPct).toBeGreaterThan(50);
    expect(activeTelemetry.pourEdgeAttenuationDb).toBeGreaterThan(0);
    expect(activeTelemetry.emulsionTextureIndex).toBeGreaterThan(0);

    for (const preset of VIDEO_DARKROOM_COLLODION_TONING_PRESETS) {
      const fg = buildVideoDarkroomCollodionToningFiltergraph(preset.config);
      expect(fg).toContain('eq=contrast=');
      expect(fg).toContain('colorbalance=rs=');
      expect(fg).toContain('vignette=angle=');
      expect(fg).toContain('noise=alls=');
      expect(fg).not.toMatch(/NaN|Infinity|undefined/);
    }

    expect(summarizeVideoDarkroomCollodionToningConfig(tintype!.config)).toBe(
      'Wet-Plate Collodion · EV +0.15 · Tone 78% · Pour 52% · Mix 94%',
    );
  });
});
