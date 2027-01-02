/**
 * Pro-NLE Phase 92 — Unit tests for pure zero-dependency Video Split-Tone,
 * Dual-Curve Color Balance & Film Bleach-Bypass Engine (`src/lib/videoSplitToneBleachEngine.ts`).
 */
import { describe, expect, it } from 'vitest';
import {
  DEFAULT_VIDEO_SPLIT_TONE_BLEACH_CONFIG,
  VIDEO_SPLIT_TONE_BLEACH_PRESETS,
  VIDEO_SPLIT_TONE_BLEACH_PRESET_MAP,
  analyzeVideoSplitToneBleachTelemetry,
  buildVideoSplitToneBleachFiltergraph,
  createBypassVideoSplitToneBleachConfig,
  getVideoSplitToneBleachModeLabel,
  getVideoSplitToneBleachPresetById,
  normalizeVideoSplitToneBleachMode,
  processVideoSplitToneBleachRgba,
  sanitizeVideoSplitToneBleachConfig,
  summarizeVideoSplitToneBleachConfig,
} from '@/lib/videoSplitToneBleachEngine';

function createGradientRgba(width: number, height: number, alpha = 211): Uint8ClampedArray {
  const out = new Uint8ClampedArray(width * height * 4);
  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      const idx = (y * width + x) * 4;
      const t = x / Math.max(1, width - 1);
      const base = Math.round(24 + t * 208);
      out[idx] = base;
      out[idx + 1] = base;
      out[idx + 2] = base;
      out[idx + 3] = alpha;
    }
  }
  return out;
}

function createVividRgba(width: number, height: number, r: number, g: number, b: number, a = 199) {
  const out = new Uint8ClampedArray(width * height * 4);
  for (let i = 0; i < out.length; i += 4) {
    out[i] = r;
    out[i + 1] = g;
    out[i + 2] = b;
    out[i + 3] = a;
  }
  return out;
}

describe('Pro-NLE Phase 92 — Video Split-Tone, Dual-Curve Color Balance & Film Bleach-Bypass Engine', () => {
  it('validates all 4 switch-guarded modes, deeply freezes presets, and provides prototype-safe ReadonlyMap lookup', () => {
    expect(normalizeVideoSplitToneBleachMode('cinema-split-tone')).toBe('cinema-split-tone');
    expect(normalizeVideoSplitToneBleachMode('silver-bleach-bypass')).toBe('silver-bleach-bypass');
    expect(normalizeVideoSplitToneBleachMode('dual-cross-process')).toBe('dual-cross-process');
    expect(normalizeVideoSplitToneBleachMode('noir-silver-retention')).toBe('noir-silver-retention');
    expect(normalizeVideoSplitToneBleachMode('invalid-mode')).toBe('cinema-split-tone');
    expect(normalizeVideoSplitToneBleachMode('__proto__')).toBe('cinema-split-tone');

    expect(getVideoSplitToneBleachModeLabel('cinema-split-tone')).toBe('Cinema Split-Tone');
    expect(getVideoSplitToneBleachModeLabel('silver-bleach-bypass')).toBe('Silver Bleach-Bypass');
    expect(getVideoSplitToneBleachModeLabel('dual-cross-process')).toBe('Dual Cross-Process');
    expect(getVideoSplitToneBleachModeLabel('noir-silver-retention')).toBe('Noir Silver Retention');

    expect(VIDEO_SPLIT_TONE_BLEACH_PRESETS).toHaveLength(4);
    expect(Object.isFrozen(VIDEO_SPLIT_TONE_BLEACH_PRESETS)).toBe(true);
    expect(Object.isFrozen(DEFAULT_VIDEO_SPLIT_TONE_BLEACH_CONFIG)).toBe(true);
    expect(VIDEO_SPLIT_TONE_BLEACH_PRESET_MAP.size).toBe(4);

    for (const preset of VIDEO_SPLIT_TONE_BLEACH_PRESETS) {
      expect(Object.isFrozen(preset)).toBe(true);
      expect(Object.isFrozen(preset.config)).toBe(true);
      expect(getVideoSplitToneBleachPresetById(preset.id)).toBe(preset);
    }

    // Prototype-safe null returns for unknown or prototype keys
    expect(getVideoSplitToneBleachPresetById('__proto__')).toBeNull();
    expect(getVideoSplitToneBleachPresetById('constructor')).toBeNull();
    expect(getVideoSplitToneBleachPresetById('toString')).toBeNull();
    expect(getVideoSplitToneBleachPresetById('nonexistent')).toBeNull();
    expect(getVideoSplitToneBleachPresetById(123)).toBeNull();
  });

  it('clamps out-of-range and non-finite config values safely via sanitizeVideoSplitToneBleachConfig', () => {
    const clampedHigh = sanitizeVideoSplitToneBleachConfig({
      enabled: true,
      mode: 'silver-bleach-bypass',
      shadowHueDeg: 999,
      shadowSaturation: 250,
      highlightHueDeg: -45,
      highlightSaturation: Number.NaN,
      balance: 180,
      bleachAmount: Infinity,
      silverContrast: 140,
      mix: 200,
    });

    expect(Object.isFrozen(clampedHigh)).toBe(true);
    expect(clampedHigh.enabled).toBe(true);
    expect(clampedHigh.mode).toBe('silver-bleach-bypass');
    expect(clampedHigh.shadowHueDeg).toBe(360);
    expect(clampedHigh.shadowSaturation).toBe(100);
    expect(clampedHigh.highlightHueDeg).toBe(0);
    expect(clampedHigh.highlightSaturation).toBe(0);
    expect(clampedHigh.balance).toBe(100);
    expect(clampedHigh.bleachAmount).toBe(0);
    expect(clampedHigh.silverContrast).toBe(100);
    expect(clampedHigh.mix).toBe(100);

    const clampedLow = sanitizeVideoSplitToneBleachConfig({
      enabled: true,
      shadowHueDeg: -10,
      shadowSaturation: -25,
      highlightHueDeg: 720,
      highlightSaturation: -5,
      balance: -250,
      bleachAmount: -10,
      silverContrast: -50,
      mix: -30,
    });
    expect(clampedLow.shadowHueDeg).toBe(0);
    expect(clampedLow.shadowSaturation).toBe(0);
    expect(clampedLow.highlightHueDeg).toBe(360);
    expect(clampedLow.highlightSaturation).toBe(0);
    expect(clampedLow.balance).toBe(-100);
    expect(clampedLow.bleachAmount).toBe(0);
    expect(clampedLow.silverContrast).toBe(0);
    expect(clampedLow.mix).toBe(0);
  });

  it('performs exact bit-identical non-mutating bypass when disabled or mix === 0', () => {
    const src = createGradientRgba(8, 8, 173);
    const snapshot = new Uint8ClampedArray(src);

    const bypass1 = processVideoSplitToneBleachRgba(
      src,
      8,
      8,
      createBypassVideoSplitToneBleachConfig(),
    );
    expect(bypass1).not.toBe(src);
    expect(Array.from(bypass1)).toEqual(Array.from(snapshot));
    expect(Array.from(src)).toEqual(Array.from(snapshot));

    const bypass2 = processVideoSplitToneBleachRgba(src, 8, 8, {
      enabled: true,
      mode: 'noir-silver-retention',
      bleachAmount: 90,
      silverContrast: 80,
      mix: 0,
    });
    expect(bypass2).not.toBe(src);
    expect(Array.from(bypass2)).toEqual(Array.from(snapshot));
  });

  it('tints shadows cool teal and highlights warm amber, reduces chroma in silver bleach-bypass, and preserves alpha verbatim', () => {
    const width = 16;
    const height = 8;
    const src = createGradientRgba(width, height, 149);
    const srcCopy = new Uint8ClampedArray(src);

    // 1. Teal & Amber Cinema split-tone: shadow pixel (left) gains blue > red; highlight pixel (right) gains red > blue
    const cinemaPreset = getVideoSplitToneBleachPresetById('teal-amber-cinema');
    expect(cinemaPreset).not.toBeNull();
    const cinemaOut = processVideoSplitToneBleachRgba(src, width, height, cinemaPreset?.config);
    expect(Array.from(src)).toEqual(Array.from(srcCopy)); // non-mutating

    const shadowIdx = 0; // dark gray (24,24,24)
    const highlightIdx = (width - 1) * 4; // bright gray (232,232,232)
    expect(cinemaOut[shadowIdx + 2]).toBeGreaterThan(cinemaOut[shadowIdx]); // cool teal shadow (B > R)
    expect(cinemaOut[highlightIdx]).toBeGreaterThan(cinemaOut[highlightIdx + 2]); // warm amber highlight (R > B)

    // Alpha preserved verbatim across every pixel
    for (let i = 3; i < cinemaOut.length; i += 4) {
      expect(cinemaOut[i]).toBe(149);
    }

    // 2. Saving Silver Bleach & High-Contrast Noir significantly reduce chroma on saturated frames
    const vivid = createVividRgba(8, 8, 220, 48, 64, 188);
    const noirPreset = getVideoSplitToneBleachPresetById('high-contrast-noir');
    const noirOut = processVideoSplitToneBleachRgba(vivid, 8, 8, noirPreset?.config);
    const srcSpan = Math.max(vivid[0], vivid[1], vivid[2]) - Math.min(vivid[0], vivid[1], vivid[2]);
    const outSpan = Math.max(noirOut[0], noirOut[1], noirOut[2]) - Math.min(noirOut[0], noirOut[1], noirOut[2]);
    expect(outSpan).toBeLessThan(srcSpan * 0.45);
    expect(noirOut[3]).toBe(188);
  });

  it('produces deterministic telemetry, FFmpeg colorbalance/hue/eq filtergraphs, and human-readable summaries', () => {
    const gradient = createGradientRgba(16, 8, 255);
    const cinemaConfig = getVideoSplitToneBleachPresetById('teal-amber-cinema')?.config;
    const bleachConfig = getVideoSplitToneBleachPresetById('saving-silver-bleach')?.config;

    const telemetry = analyzeVideoSplitToneBleachTelemetry(gradient, 16, 8, cinemaConfig);
    expect(Object.isFrozen(telemetry)).toBe(true);
    expect(telemetry.shadowCoveragePct).toBeGreaterThan(40);
    expect(telemetry.highlightCoveragePct).toBeGreaterThan(40);
    expect(telemetry.clippingGuardStatus).toBe('safe');

    const vivid = createVividRgba(8, 8, 230, 50, 50, 255);
    const bleachTelemetry = analyzeVideoSplitToneBleachTelemetry(vivid, 8, 8, bleachConfig);
    expect(bleachTelemetry.chromaRetentionDeltaPct).toBeLessThan(-10);

    // Bypass filtergraph & summary
    expect(buildVideoSplitToneBleachFiltergraph(createBypassVideoSplitToneBleachConfig())).toBe('null');
    expect(summarizeVideoSplitToneBleachConfig(createBypassVideoSplitToneBleachConfig())).toBe(
      'Bypass (no split-tone or bleach-bypass)',
    );

    // Active filtergraphs across presets
    const cinemaGraph = buildVideoSplitToneBleachFiltergraph(cinemaConfig);
    expect(cinemaGraph).toContain('colorbalance=rs=');
    expect(cinemaGraph).toContain('hue=s=');
    expect(cinemaGraph).toContain('eq=contrast=');

    const bleachGraph = buildVideoSplitToneBleachFiltergraph(bleachConfig);
    expect(bleachGraph).toContain('colorbalance=rs=');
    expect(bleachGraph).toContain('hue=s=');
    expect(bleachGraph).toContain('eq=contrast=');

    const summary = summarizeVideoSplitToneBleachConfig(cinemaConfig);
    expect(summary).toContain('Cinema Split-Tone');
    expect(summary).toContain('Shadows 202°/42%');
    expect(summary).toContain('Highlights 36°/38%');
    expect(summary).toContain('Bleach 18%');
    expect(summary).toContain('Mix 88%');
  });
});
