import { describe, expect, it } from 'vitest';
import {
  VIDEO_CHROMA_KEY_SPILL_PRESETS,
  VIDEO_CHROMA_KEY_SPILL_PRESET_MAP,
  analyzeVideoChromaKeySpillFrame,
  createBypassVideoChromaKeySpillConfig,
  getVideoChromaKeySpillPresetById,
  isVideoChromaKeySpillBypassed,
  normalizeVideoChromaKeyColor,
  normalizeVideoChromaKeyMode,
  normalizeVideoChromaKeySpillConfig,
  processVideoChromaKeySpillFrame,
  summarizeVideoChromaKeySpillConfig,
} from '@/lib/videoChromaKeySpillEngine';

function buildSolidFrame(
  width: number,
  height: number,
  r: number,
  g: number,
  b: number,
  a = 255,
): Uint8ClampedArray {
  const buf = new Uint8ClampedArray(width * height * 4);
  for (let i = 0; i < width * height; i++) {
    const idx = i * 4;
    buf[idx] = r;
    buf[idx + 1] = g;
    buf[idx + 2] = b;
    buf[idx + 3] = a;
  }
  return buf;
}

function buildSplitFrame(
  width: number,
  height: number,
  leftRgb: readonly [number, number, number],
  rightRgb: readonly [number, number, number],
): Uint8ClampedArray {
  const buf = new Uint8ClampedArray(width * height * 4);
  const mid = Math.floor(width / 2);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const idx = (y * width + x) * 4;
      const [r, g, b] = x < mid ? leftRgb : rightRgb;
      buf[idx] = r;
      buf[idx + 1] = g;
      buf[idx + 2] = b;
      buf[idx + 3] = 255;
    }
  }
  return buf;
}

describe('videoChromaKeySpillEngine (Pro-NLE Phase 70)', () => {
  it('exposes 4 deeply frozen studio presets backed by a prototype-safe ReadonlyMap and validates modes/clamping', () => {
    expect(VIDEO_CHROMA_KEY_SPILL_PRESETS).toHaveLength(4);
    expect(Object.isFrozen(VIDEO_CHROMA_KEY_SPILL_PRESETS)).toBe(true);
    expect(VIDEO_CHROMA_KEY_SPILL_PRESET_MAP.size).toBe(4);

    for (const preset of VIDEO_CHROMA_KEY_SPILL_PRESETS) {
      expect(Object.isFrozen(preset)).toBe(true);
      expect(Object.isFrozen(preset.config)).toBe(true);
      expect(getVideoChromaKeySpillPresetById(preset.id)).toBe(preset);
    }

    expect(normalizeVideoChromaKeyMode('blue-screen')).toBe('blue-screen');
    expect(normalizeVideoChromaKeyMode('luma-key')).toBe('luma-key');
    expect(normalizeVideoChromaKeyMode('custom-chroma')).toBe('custom-chroma');
    expect(normalizeVideoChromaKeyMode('__proto__')).toBe('green-screen');

    expect(normalizeVideoChromaKeyColor('magenta')).toBe('magenta');
    expect(normalizeVideoChromaKeyColor('constructor')).toBe('green');

    const normalized = normalizeVideoChromaKeySpillConfig({
      enabled: true,
      mode: 'custom-chroma',
      keyColor: 'custom',
      keyHueDeg: 999,
      similarity: Number.NaN,
      smoothness: -40,
      spillSuppression: Infinity,
      edgeChoke: -500,
    });
    expect(Object.isFrozen(normalized)).toBe(true);
    expect(normalized.keyHueDeg).toBe(360);
    expect(normalized.similarity).toBe(0);
    expect(normalized.smoothness).toBe(0);
    expect(normalized.spillSuppression).toBe(0);
    expect(normalized.edgeChoke).toBe(-100);
  });

  it('preserves exact bypass identity without mutating input when disabled or similarity <= 0 && spillSuppression <= 0', () => {
    const input = buildSplitFrame(8, 6, [18, 224, 34], [218, 165, 134]);
    const snapshot = new Uint8ClampedArray(input);

    const disabledCfg = createBypassVideoChromaKeySpillConfig();
    expect(isVideoChromaKeySpillBypassed(disabledCfg)).toBe(true);

    const resDisabled = processVideoChromaKeySpillFrame(input, 8, 6, disabledCfg);
    expect(resDisabled.output).not.toBe(input);
    expect(Array.from(resDisabled.output)).toEqual(Array.from(snapshot));
    expect(Array.from(input)).toEqual(Array.from(snapshot));
    expect(resDisabled.summary).toBe('Chroma Keyer · Bypass (0% key)');

    const zeroActiveRes = processVideoChromaKeySpillFrame(input, 8, 6, {
      enabled: true,
      similarity: 0,
      spillSuppression: 0,
    });
    expect(Array.from(zeroActiveRes.output)).toEqual(Array.from(snapshot));
    expect(zeroActiveRes.telemetry.opaquePct).toBe(100);
  });

  it('keys green-screen and blue-screen backdrops cleanly while keeping foreground skin opaque and reporting accurate telemetry', () => {
    // Half pure green screen, half warm skin tone
    const greenFrame = buildSplitFrame(10, 6, [20, 235, 30], [215, 162, 132]);
    const greenPreset = getVideoChromaKeySpillPresetById('studio-green-screen');
    const greenRes = processVideoChromaKeySpillFrame(greenFrame, 10, 6, greenPreset.config);

    // Left pixel (green) should be transparent; right pixel (skin) should remain opaque
    expect(greenRes.output[3]).toBeLessThanOrEqual(12);
    expect(greenRes.output[(2 * 10 + 8) * 4 + 3]).toBe(255);
    expect(greenRes.telemetry.transparentPct).toBeGreaterThanOrEqual(40);
    expect(greenRes.telemetry.opaquePct).toBeGreaterThanOrEqual(40);
    expect(greenRes.summary).toContain('Studio Green Screen');
    expect(greenRes.summary).toContain('Keyed');

    // Half pure blue screen, half green leaf/foreground
    const blueFrame = buildSplitFrame(10, 6, [20, 35, 235], [40, 200, 60]);
    const bluePreset = getVideoChromaKeySpillPresetById('broadcast-blue-screen');
    const blueRes = processVideoChromaKeySpillFrame(blueFrame, 10, 6, bluePreset.config);

    expect(blueRes.output[3]).toBeLessThanOrEqual(12);
    expect(blueRes.output[(2 * 10 + 8) * 4 + 3]).toBe(255);
    expect(blueRes.telemetry.transparentPct).toBeGreaterThanOrEqual(40);
    expect(blueRes.telemetry.opaquePct).toBeGreaterThanOrEqual(40);
  });

  it('supports luma-key and custom-chroma modes plus black/white Matte preview', () => {
    // Half black background, half bright white title
    const lumaFrame = buildSplitFrame(8, 6, [6, 6, 6], [242, 242, 242]);
    const lumaPreset = getVideoChromaKeySpillPresetById('high-contrast-luma');
    const lumaRes = processVideoChromaKeySpillFrame(lumaFrame, 8, 6, lumaPreset.config);

    expect(lumaRes.output[3]).toBe(0);
    expect(lumaRes.output[(2 * 8 + 6) * 4 + 3]).toBe(255);

    // Custom magenta chroma key + showMatte preview
    const magentaFrame = buildSplitFrame(8, 6, [235, 20, 235], [40, 195, 70]);
    const matteRes = processVideoChromaKeySpillFrame(magentaFrame, 8, 6, {
      enabled: true,
      mode: 'custom-chroma',
      keyColor: 'magenta',
      similarity: 45,
      smoothness: 15,
      spillSuppression: 50,
      edgeChoke: 0,
      showMatte: true,
    });

    // Matte preview outputs R=G=B=alpha and A=255
    expect(matteRes.output[0]).toBe(0);
    expect(matteRes.output[1]).toBe(0);
    expect(matteRes.output[2]).toBe(0);
    expect(matteRes.output[3]).toBe(255);
    const fgIdx = (2 * 8 + 6) * 4;
    expect(matteRes.output[fgIdx]).toBe(255);
    expect(matteRes.output[fgIdx + 1]).toBe(255);
    expect(matteRes.output[fgIdx + 2]).toBe(255);
    expect(matteRes.output[fgIdx + 3]).toBe(255);
    expect(matteRes.summary).toContain('Matte ON');
  });

  it('suppresses green spill while preserving pixel luminance and refines matte boundary via edgeChoke', () => {
    // Midtone skin/hair pixel contaminated with green bounce (G > avg(R, B))
    const spillFrame = buildSolidFrame(4, 4, 110, 160, 90);
    const inputLuma = 0.2126 * 110 + 0.7152 * 160 + 0.0722 * 90;

    const despillRes = processVideoChromaKeySpillFrame(spillFrame, 4, 4, {
      enabled: true,
      mode: 'green-screen',
      keyColor: 'green',
      similarity: 0,
      smoothness: 20,
      spillSuppression: 90,
      edgeChoke: 0,
      showMatte: false,
    });

    const outR = despillRes.output[0];
    const outG = despillRes.output[1];
    const outB = despillRes.output[2];
    const outLuma = 0.2126 * outR + 0.7152 * outG + 0.0722 * outB;

    // Green channel is significantly reduced toward neutral R/B average
    expect(outG).toBeLessThan(115);
    // Luminance is preserved (no darkening of skin/hair)
    expect(Math.abs(outLuma - inputLuma)).toBeLessThan(2);

    // Edge choke shrinks foreground vs negative choke expands foreground on split boundary
    const split = buildSplitFrame(10, 6, [20, 230, 25], [210, 155, 130]);
    const expanded = analyzeVideoChromaKeySpillFrame(split, 10, 6, {
      enabled: true,
      mode: 'green-screen',
      similarity: 40,
      smoothness: 20,
      spillSuppression: 50,
      edgeChoke: -80,
    });
    const choked = analyzeVideoChromaKeySpillFrame(split, 10, 6, {
      enabled: true,
      mode: 'green-screen',
      similarity: 40,
      smoothness: 20,
      spillSuppression: 50,
      edgeChoke: 80,
    });
    expect(choked.transparentPixels).toBeGreaterThanOrEqual(expanded.transparentPixels);
    expect(expanded.opaquePixels).toBeGreaterThanOrEqual(choked.opaquePixels);
    expect(
      summarizeVideoChromaKeySpillConfig(
        { enabled: true, mode: 'green-screen', similarity: 40, smoothness: 20, spillSuppression: 50, edgeChoke: 15 },
        choked,
      ),
    ).toContain('Choke +15');
  });
});
