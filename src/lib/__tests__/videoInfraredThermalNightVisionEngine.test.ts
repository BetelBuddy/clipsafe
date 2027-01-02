import { describe, expect, it } from 'vitest';
import {
  VIDEO_INFRARED_THERMAL_NIGHT_VISION_BOUNDS,
  VIDEO_INFRARED_THERMAL_NIGHT_VISION_MODES,
  VIDEO_INFRARED_THERMAL_NIGHT_VISION_PRESETS,
  VIDEO_INFRARED_THERMAL_NIGHT_VISION_PRESET_MAP,
  analyzeVideoInfraredThermalNightVisionTelemetry,
  buildVideoInfraredThermalNightVisionFiltergraph,
  createBypassVideoInfraredThermalNightVisionConfig,
  getVideoInfraredThermalNightVisionModeLabel,
  getVideoInfraredThermalNightVisionPresetById,
  isVideoInfraredThermalNightVisionBypassed,
  processVideoInfraredThermalNightVisionRgba,
  sanitizeVideoInfraredThermalNightVisionConfig,
  sanitizeVideoInfraredThermalNightVisionMode,
  summarizeVideoInfraredThermalNightVisionConfig,
} from '@/lib/videoInfraredThermalNightVisionEngine';

function createGradientRgba(width: number, height: number): Uint8ClampedArray {
  const buf = new Uint8ClampedArray(width * height * 4);
  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      const idx = (y * width + x) * 4;
      buf[idx] = Math.round((x / Math.max(1, width - 1)) * 255);
      buf[idx + 1] = Math.round((y / Math.max(1, height - 1)) * 255);
      buf[idx + 2] = Math.round(((x + y) / Math.max(1, width + height - 2)) * 180);
      buf[idx + 3] = (x + y) % 2 === 0 ? 255 : 197;
    }
  }
  return buf;
}

describe('Pro-NLE Phase 136 — Video Infrared Thermal, Night-Vision Phosphor & Dual-Band Matte Engine', () => {
  it('freezes constants/presets deeply and enforces prototype-safe ReadonlyMap preset lookup', () => {
    expect(Object.isFrozen(VIDEO_INFRARED_THERMAL_NIGHT_VISION_BOUNDS)).toBe(true);
    expect(Object.isFrozen(VIDEO_INFRARED_THERMAL_NIGHT_VISION_MODES)).toBe(true);
    expect(VIDEO_INFRARED_THERMAL_NIGHT_VISION_MODES).toHaveLength(4);
    expect(Object.isFrozen(VIDEO_INFRARED_THERMAL_NIGHT_VISION_PRESETS)).toBe(true);
    expect(VIDEO_INFRARED_THERMAL_NIGHT_VISION_PRESETS).toHaveLength(4);
    expect(VIDEO_INFRARED_THERMAL_NIGHT_VISION_PRESET_MAP.size).toBe(4);

    for (const preset of VIDEO_INFRARED_THERMAL_NIGHT_VISION_PRESETS) {
      expect(Object.isFrozen(preset)).toBe(true);
      expect(Object.isFrozen(preset.config)).toBe(true);
      expect(preset.description.length).toBeGreaterThan(40);
      expect(getVideoInfraredThermalNightVisionPresetById(preset.id)).toBe(preset);
    }

    // Prototype-safe lookups must return null
    expect(getVideoInfraredThermalNightVisionPresetById('__proto__')).toBeNull();
    expect(getVideoInfraredThermalNightVisionPresetById('constructor')).toBeNull();
    expect(getVideoInfraredThermalNightVisionPresetById('toString')).toBeNull();
    expect(getVideoInfraredThermalNightVisionPresetById('prototype')).toBeNull();
    expect(getVideoInfraredThermalNightVisionPresetById('unknown-preset')).toBeNull();
    expect(getVideoInfraredThermalNightVisionPresetById(42)).toBeNull();

    // Switch-validated operating modes & labels
    expect(sanitizeVideoInfraredThermalNightVisionMode('__proto__')).toBe('ironbow-thermal');
    for (const mode of VIDEO_INFRARED_THERMAL_NIGHT_VISION_MODES) {
      expect(sanitizeVideoInfraredThermalNightVisionMode(mode)).toBe(mode);
      expect(getVideoInfraredThermalNightVisionModeLabel(mode).length).toBeGreaterThan(5);
    }
  });

  it('clamps non-finite and out-of-range parameters safely and returns exact bit-identical non-mutating bypass', () => {
    const sanitized = sanitizeVideoInfraredThermalNightVisionConfig({
      enabled: true,
      mode: 'p43-green-phosphor-nvg',
      thermalGain: Number.NaN,
      temperatureOffset: -999,
      phosphorBloom: 250,
      tubeVignette: -40,
      scanlineNoise: Number.POSITIVE_INFINITY,
      matteThreshold: 2,
      dualBandContrast: 99,
      mix: 150,
    });
    expect(Object.isFrozen(sanitized)).toBe(true);
    expect(sanitized.thermalGain).toBe(VIDEO_INFRARED_THERMAL_NIGHT_VISION_BOUNDS.thermalGain.defaultValue);
    expect(sanitized.temperatureOffset).toBe(-50);
    expect(sanitized.phosphorBloom).toBe(100);
    expect(sanitized.tubeVignette).toBe(0);
    expect(sanitized.scanlineNoise).toBe(VIDEO_INFRARED_THERMAL_NIGHT_VISION_BOUNDS.scanlineNoise.defaultValue);
    expect(sanitized.matteThreshold).toBe(10);
    expect(sanitized.dualBandContrast).toBe(2.5);
    expect(sanitized.mix).toBe(100);

    const bypass = createBypassVideoInfraredThermalNightVisionConfig();
    expect(isVideoInfraredThermalNightVisionBypassed(bypass)).toBe(true);
    expect(buildVideoInfraredThermalNightVisionFiltergraph(bypass)).toBe('null');
    expect(summarizeVideoInfraredThermalNightVisionConfig(bypass)).toBe(
      'Bypass (infrared thermal & NVG off)',
    );

    const src = createGradientRgba(16, 12);
    const snapshot = new Uint8ClampedArray(src);
    const outBypass = processVideoInfraredThermalNightVisionRgba(src, 16, 12, bypass);
    expect(outBypass).not.toBe(src);
    expect(Array.from(outBypass)).toEqual(Array.from(snapshot));
    expect(Array.from(src)).toEqual(Array.from(snapshot));

    const zeroMix = sanitizeVideoInfraredThermalNightVisionConfig({
      ...VIDEO_INFRARED_THERMAL_NIGHT_VISION_PRESETS[0].config,
      mix: 0,
    });
    expect(isVideoInfraredThermalNightVisionBypassed(zeroMix)).toBe(true);
    const outZeroMix = processVideoInfraredThermalNightVisionRgba(src, 16, 12, zeroMix);
    expect(Array.from(outZeroMix)).toEqual(Array.from(snapshot));
  });

  it('produces deterministic, distinct RGBA output across all 4 modes while preserving alpha verbatim', () => {
    const src = createGradientRgba(24, 16);
    const snapshot = new Uint8ClampedArray(src);
    const outputs = new Map<string, Uint8ClampedArray>();

    for (const preset of VIDEO_INFRARED_THERMAL_NIGHT_VISION_PRESETS) {
      const pass1 = processVideoInfraredThermalNightVisionRgba(src, 24, 16, preset.config);
      const pass2 = processVideoInfraredThermalNightVisionRgba(src, 24, 16, preset.config);
      // Determinism
      expect(Array.from(pass1)).toEqual(Array.from(pass2));
      // Non-mutating source
      expect(Array.from(src)).toEqual(Array.from(snapshot));
      // Alpha verbatim preservation
      for (let i = 3; i < src.length; i += 4) {
        expect(pass1[i]).toBe(src[i]);
      }
      // Must differ from input
      let diff = 0;
      for (let i = 0; i < src.length; i += 4) {
        diff += Math.abs(pass1[i] - src[i]) + Math.abs(pass1[i + 1] - src[i + 1]) + Math.abs(pass1[i + 2] - src[i + 2]);
      }
      expect(diff).toBeGreaterThan(2000);
      outputs.set(preset.config.mode, pass1);
    }

    // P43 Green Phosphor NVG must strongly emphasize green channel over red and blue
    const nvg = outputs.get('p43-green-phosphor-nvg')!;
    let sumR = 0;
    let sumG = 0;
    let sumB = 0;
    for (let i = 0; i < nvg.length; i += 4) {
      sumR += nvg[i];
      sumG += nvg[i + 1];
      sumB += nvg[i + 2];
    }
    expect(sumG).toBeGreaterThan(sumR * 2);
    expect(sumG).toBeGreaterThan(sumB * 1.8);

    // Distinct outputs between Ironbow Thermal and Dual-Band Spectral Matte
    expect(Array.from(outputs.get('ironbow-thermal')!)).not.toEqual(
      Array.from(outputs.get('dual-band-spectral-matte')!),
    );
  });

  it('computes deeply frozen deterministic telemetry and safe bounded FFmpeg filtergraphs', () => {
    const src = createGradientRgba(16, 12);
    const bypassTelemetry = analyzeVideoInfraredThermalNightVisionTelemetry(
      createBypassVideoInfraredThermalNightVisionConfig(),
      src,
    );
    expect(Object.isFrozen(bypassTelemetry)).toBe(true);
    expect(bypassTelemetry.bypassed).toBe(true);
    expect(bypassTelemetry.hotspotPixelPct).toBe(0);

    for (const preset of VIDEO_INFRARED_THERMAL_NIGHT_VISION_PRESETS) {
      const telemetryAnalytical = analyzeVideoInfraredThermalNightVisionTelemetry(preset.config);
      const telemetrySampled = analyzeVideoInfraredThermalNightVisionTelemetry(preset.config, src);
      expect(Object.isFrozen(telemetryAnalytical)).toBe(true);
      expect(Object.isFrozen(telemetrySampled)).toBe(true);
      expect(telemetrySampled.bypassed).toBe(false);
      expect(telemetrySampled.averageThermalIndex).toBeGreaterThan(0);
      expect(telemetrySampled.averageThermalIndex).toBeLessThanOrEqual(100);
      expect(telemetrySampled.phosphorGlowEnergyPct).toBeGreaterThan(0);
      expect(telemetrySampled.tubeVignetteAttenuationDb).toBeLessThan(0);

      const fg = buildVideoInfraredThermalNightVisionFiltergraph(preset.config);
      expect(fg).not.toBe('null');
      expect(fg).toContain('eq=contrast=');
      // Zero shell injection characters
      expect(fg).not.toMatch(/[;|$`\\"'<>]/);

      const summary = summarizeVideoInfraredThermalNightVisionConfig(preset.config);
      expect(summary).toContain(getVideoInfraredThermalNightVisionModeLabel(preset.config.mode));
      expect(summary).toContain('Mix');
    }
  });
});
