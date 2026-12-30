import { Suspense } from 'react';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import {
  HALATION_BLOOM_PRESETS,
  HALATION_BLOOM_PRESET_MAP,
  DEFAULT_HALATION_BLOOM_PRESET_ID,
  applyHalationBloomToRgbaFrame,
  buildHalationBloomFilterCss,
  createNeutralHalationBloomConfig,
  getHalationBloomPreset,
  normalizeHalationBloomConfig,
  summarizeHalationBloomImpact,
  type HalationBloomPresetId,
} from '@/lib/halationBloomEngine';
import { LazyVideoScopesPanel } from '@/components/editor/lazyPanels';
import GenericFilterTool, {
  type BuildArgsContext,
  type FilterToolConfig,
  type ParamRecord,
} from '@/components/tools/GenericFilterTool';
import { PRO_COLOR_CONFIGS } from '@/lib/toolConfigs/proColor';
import { useVideoStore } from '@/stores/videoStore';

const MOCK_CTX: BuildArgsContext = {
  duration: 24,
  width: 1920,
  height: 1080,
  extraVideoCount: 0,
  extraVideoNames: [],
  hasAudio: true,
  hasExtraFile: false,
};

function buildToolParams(
  config: FilterToolConfig,
  overrides?: Partial<ParamRecord>,
): ParamRecord {
  const entries: Array<[string, string | number | boolean]> = config.params.map((param) => [
    param.id,
    param.defaultValue,
  ]);
  if (overrides) {
    for (const [k, v] of Object.entries(overrides)) {
      if (v !== undefined) {
        entries.push([k, v]);
      }
    }
  }
  return Object.fromEntries(entries);
}

function makeSpotlightFrame(w: number, h: number, alpha = 230): Uint8ClampedArray {
  const buf = new Uint8ClampedArray(w * h * 4);
  const cx = Math.floor(w / 2);
  const cy = Math.floor(h / 2);
  for (let y = 0; y < h; y += 1) {
    for (let x = 0; x < w; x += 1) {
      const idx = (y * w + x) * 4;
      const isHighlight = Math.abs(x - cx) <= 1 && Math.abs(y - cy) <= 1;
      const v = isHighlight ? 255 : 32;
      buf[idx] = v;
      buf[idx + 1] = v;
      buf[idx + 2] = v;
      buf[idx + 3] = alpha;
    }
  }
  return buf;
}

describe('Wave 102 — Pro-NLE Video Glow / Halation, Film Bloom & Soft-Diffusion Optical Engine + 2 Standalone Tool Upgrades', () => {
  afterEach(() => {
    cleanup();
  });

  describe('1. Pure Zero-Dep Halation & Optical Bloom Engine (src/lib/halationBloomEngine.ts)', () => {
    it('exports 4 deeply frozen cinema presets, ReadonlyMap lookup, and safe prototype-pollution-free fallback', () => {
      expect(HALATION_BLOOM_PRESETS).toHaveLength(4);
      expect(Object.isFrozen(HALATION_BLOOM_PRESETS)).toBe(true);
      expect(HALATION_BLOOM_PRESET_MAP.size).toBe(4);

      const expectedIds: readonly HalationBloomPresetId[] = [
        'kodak-2383-halation',
        'black-promist-quarter',
        'dreamy-anamorphic-bloom',
        'clean-neutral-off',
      ];

      for (const id of expectedIds) {
        const preset = HALATION_BLOOM_PRESET_MAP.get(id);
        expect(preset).toBeDefined();
        expect(Object.isFrozen(preset)).toBe(true);
        expect(Object.isFrozen(preset!.config)).toBe(true);
        expect(getHalationBloomPreset(id)).toBe(preset);
      }

      const neutral = getHalationBloomPreset('clean-neutral-off').config;
      expect(neutral.enabled).toBe(false);
      expect(neutral.halationStrength).toBe(0);
      expect(neutral.bloomIntensity).toBe(0);
      expect(neutral.diffusionStrength).toBe(0);

      expect(getHalationBloomPreset('unknown').id).toBe(DEFAULT_HALATION_BLOOM_PRESET_ID);
      expect(getHalationBloomPreset('').id).toBe(DEFAULT_HALATION_BLOOM_PRESET_ID);
      expect(getHalationBloomPreset(null).id).toBe(DEFAULT_HALATION_BLOOM_PRESET_ID);
      expect(getHalationBloomPreset(undefined).id).toBe(DEFAULT_HALATION_BLOOM_PRESET_ID);
      expect(getHalationBloomPreset('__proto__').id).toBe(DEFAULT_HALATION_BLOOM_PRESET_ID);
      expect(getHalationBloomPreset('constructor').id).toBe(DEFAULT_HALATION_BLOOM_PRESET_ID);
    });

    it('normalizes and clamps NaN, Infinity, and out-of-range values into deeply frozen config', () => {
      const hostile = normalizeHalationBloomConfig({
        enabled: true,
        halationThreshold: Number.NaN,
        halationStrength: Number.POSITIVE_INFINITY,
        halationSpreadPx: -10,
        bloomThreshold: 0.1,
        bloomIntensity: 250,
        bloomRadiusPx: 99,
        diffusionStrength: -5,
        diffusionWarmth: 120,
      });

      expect(Object.isFrozen(hostile)).toBe(true);
      expect(hostile.enabled).toBe(true);
      expect(hostile.halationThreshold).toBe(0.8);
      expect(hostile.halationStrength).toBe(0);
      expect(hostile.halationSpreadPx).toBe(0);
      expect(hostile.bloomThreshold).toBe(0.5);
      expect(hostile.bloomIntensity).toBe(100);
      expect(hostile.bloomRadiusPx).toBe(32);
      expect(hostile.diffusionStrength).toBe(0);
      expect(hostile.diffusionWarmth).toBe(50);

      const lower = normalizeHalationBloomConfig({
        enabled: true,
        halationThreshold: 5,
        halationStrength: -20,
        halationSpreadPx: 50,
        bloomThreshold: 2,
        bloomIntensity: -1,
        bloomRadiusPx: -8,
        diffusionStrength: 150,
        diffusionWarmth: -99,
      });
      expect(lower.halationThreshold).toBe(0.98);
      expect(lower.halationStrength).toBe(0);
      expect(lower.halationSpreadPx).toBe(24);
      expect(lower.bloomThreshold).toBe(0.98);
      expect(lower.bloomIntensity).toBe(0);
      expect(lower.bloomRadiusPx).toBe(0);
      expect(lower.diffusionStrength).toBe(100);
      expect(lower.diffusionWarmth).toBe(-50);
    });

    it('applies deterministic red-orange halation, warm/cool bloom, Pro-Mist diffusion, and exact identity bypass without mutating input', () => {
      const w = 21;
      const h = 21;
      const input = makeSpotlightFrame(w, h, 215);
      const snapshot = new Uint8ClampedArray(input);

      // 1. Neutral bypass returns an exact identity copy
      const bypassed = applyHalationBloomToRgbaFrame(
        input,
        w,
        h,
        createNeutralHalationBloomConfig(),
      );
      expect(bypassed).not.toBe(input);
      expect(bypassed).toEqual(input);

      // 2. Red-orange 35mm halation creates warm red > green > blue halo around specular highlight
      const halOut = applyHalationBloomToRgbaFrame(input, w, h, {
        enabled: true,
        halationThreshold: 0.75,
        halationStrength: 80,
        halationSpreadPx: 4,
        bloomIntensity: 0,
        diffusionStrength: 0,
      });
      // Non-mutation guarantee
      expect(input).toEqual(snapshot);
      // Determinism guarantee
      const halOut2 = applyHalationBloomToRgbaFrame(input, w, h, {
        enabled: true,
        halationThreshold: 0.75,
        halationStrength: 80,
        halationSpreadPx: 4,
        bloomIntensity: 0,
        diffusionStrength: 0,
      });
      expect(halOut).toEqual(halOut2);

      // Neighbor pixel adjacent to spotlight gets red-orange halo (R > G > B > base 32)
      const neighborIdx = (10 * w + 13) * 4;
      expect(halOut[neighborIdx]).toBeGreaterThan(halOut[neighborIdx + 1]);
      expect(halOut[neighborIdx + 1]).toBeGreaterThan(halOut[neighborIdx + 2]);
      expect(halOut[neighborIdx]).toBeGreaterThan(32);
      // Alpha preserved
      for (let i = 3; i < halOut.length; i += 4) {
        expect(halOut[i]).toBe(215);
      }

      // 3. Warm vs Cool bloom shifts R vs B tint on surrounding highlight glow
      const warmBloom = applyHalationBloomToRgbaFrame(input, w, h, {
        enabled: true,
        halationStrength: 0,
        bloomThreshold: 0.7,
        bloomIntensity: 75,
        bloomRadiusPx: 4,
        diffusionStrength: 0,
        diffusionWarmth: 40,
      });
      const coolBloom = applyHalationBloomToRgbaFrame(input, w, h, {
        enabled: true,
        halationStrength: 0,
        bloomThreshold: 0.7,
        bloomIntensity: 75,
        bloomRadiusPx: 4,
        diffusionStrength: 0,
        diffusionWarmth: -40,
      });
      expect(warmBloom[neighborIdx]).toBeGreaterThan(warmBloom[neighborIdx + 2]);
      expect(coolBloom[neighborIdx + 2]).toBeGreaterThan(coolBloom[neighborIdx]);

      // 4. Pro-Mist diffusion lifts soft highlight veil while keeping corner shadows bounded
      const diffOut = applyHalationBloomToRgbaFrame(input, w, h, {
        enabled: true,
        halationStrength: 0,
        bloomIntensity: 0,
        diffusionStrength: 60,
        diffusionWarmth: 0,
      });
      expect(diffOut[neighborIdx]).toBeGreaterThan(32);
      expect(diffOut[0]).toBeLessThan(diffOut[neighborIdx]);
    });

    it('handles empty, 0-dim, NaN-dim, and mismatched buffers safely and builds deterministic impact summaries and CSS filters', () => {
      const frame = makeSpotlightFrame(8, 8);
      const kodakCfg = getHalationBloomPreset('kodak-2383-halation').config;

      expect(
        applyHalationBloomToRgbaFrame(new Uint8ClampedArray(0), 0, 0, kodakCfg),
      ).toEqual(new Uint8ClampedArray(0));
      expect(applyHalationBloomToRgbaFrame(frame, 0, 8, kodakCfg)).toEqual(frame);
      expect(applyHalationBloomToRgbaFrame(frame, Number.NaN, 8, kodakCfg)).toEqual(frame);
      expect(applyHalationBloomToRgbaFrame(frame, 64, 64, kodakCfg)).toEqual(frame);

      const neutralSummary = summarizeHalationBloomImpact(createNeutralHalationBloomConfig());
      expect(Object.isFrozen(neutralSummary)).toBe(true);
      expect(neutralSummary.isNeutral).toBe(true);
      expect(neutralSummary.activePresetLabel).toBe('Clean / Bypass');
      expect(neutralSummary.halationLabel).toBe('Off');
      expect(neutralSummary.bloomLabel).toBe('Off');
      expect(neutralSummary.diffusionLabel).toBe('Off');
      expect(neutralSummary.estimatedGpuCostLabel).toContain('Bypass');
      expect(buildHalationBloomFilterCss(createNeutralHalationBloomConfig())).toBe('none');

      const kodakSummary = summarizeHalationBloomImpact(kodakCfg);
      expect(kodakSummary.isNeutral).toBe(false);
      expect(kodakSummary.activePresetLabel).toBe('35mm Film Halation');
      expect(kodakSummary.halationLabel).toBe('58% (8px)');
      expect(kodakSummary.bloomLabel).toBe('18% (10px)');
      expect(kodakSummary.diffusionLabel).toBe('12% (+10 Warm)');

      const kodakCss = buildHalationBloomFilterCss(kodakCfg);
      expect(kodakCss).toContain('brightness(');
      expect(kodakCss).toContain('contrast(');
      expect(kodakCss).toContain('saturate(');
      expect(kodakCss).toContain('drop-shadow(');
      expect(buildHalationBloomFilterCss(kodakCfg)).toBe(kodakCss);
    });
  });

  describe('2. Lazy VideoScopesPanel Halation & Optical Bloom UI', () => {
    it('renders 4 aria-pressed presets, sliders, Reset, collapse toggle, and polite status while preserving single role="status"', async () => {
      const onHalationBloomChange = vi.fn();
      render(
        <Suspense fallback={<div>Loading scopes...</div>}>
          <LazyVideoScopesPanel onHalationBloomChange={onHalationBloomChange} />
        </Suspense>,
      );

      const panel = await waitFor(() => screen.getByTestId('halation-bloom-panel'));
      expect(panel).toBeInTheDocument();

      // Existing single role="status" contract in VideoScopesPanel remains intact
      expect(screen.getByRole('status')).toBeInTheDocument();

      const kodakBtn = screen.getByTestId('halation-bloom-preset-kodak-2383-halation');
      const promistBtn = screen.getByTestId('halation-bloom-preset-black-promist-quarter');
      const anamorphicBtn = screen.getByTestId('halation-bloom-preset-dreamy-anamorphic-bloom');
      const cleanBtn = screen.getByTestId('halation-bloom-preset-clean-neutral-off');

      expect(cleanBtn).toHaveAttribute('aria-pressed', 'true');
      expect(kodakBtn).toHaveAttribute('aria-pressed', 'false');
      expect(promistBtn).toHaveAttribute('aria-pressed', 'false');
      expect(anamorphicBtn).toHaveAttribute('aria-pressed', 'false');

      const status = screen.getByTestId('halation-bloom-status');
      expect(status).toHaveAttribute('aria-live', 'polite');
      expect(status.textContent).toContain('Clean / Bypass');
      expect(status.textContent).toContain('none');

      // Select 35mm Film Halation preset
      fireEvent.click(kodakBtn);
      expect(kodakBtn).toHaveAttribute('aria-pressed', 'true');
      expect(cleanBtn).toHaveAttribute('aria-pressed', 'false');
      expect(status.textContent).toContain('35mm Film Halation');
      expect(status.textContent).toContain('Halation 58% (8px)');
      expect(onHalationBloomChange).toHaveBeenLastCalledWith(
        getHalationBloomPreset('kodak-2383-halation').config,
        buildHalationBloomFilterCss(getHalationBloomPreset('kodak-2383-halation').config),
      );

      // Adjust Halation, Bloom, and Pro-Mist Diffusion sliders
      fireEvent.change(screen.getByTestId('halation-strength-slider'), {
        target: { value: '72' },
      });
      expect(status.textContent).toContain('Halation 72%');

      fireEvent.change(screen.getByTestId('bloom-intensity-slider'), {
        target: { value: '45' },
      });
      expect(status.textContent).toContain('Bloom 45%');

      fireEvent.change(screen.getByTestId('diffusion-strength-slider'), {
        target: { value: '30' },
      });
      expect(status.textContent).toContain('Diffusion 30%');

      // Reset back to Clean / Bypass
      fireEvent.click(screen.getByTestId('halation-bloom-reset'));
      expect(cleanBtn).toHaveAttribute('aria-pressed', 'true');
      expect(status.textContent).toContain('Clean / Bypass');
      expect(status.textContent).toContain('none');

      // Collapse & expand cleanly
      const collapseBtn = screen.getByTestId('halation-bloom-collapse-toggle');
      expect(collapseBtn).toHaveAttribute('aria-expanded', 'true');
      fireEvent.click(collapseBtn);
      expect(collapseBtn).toHaveAttribute('aria-expanded', 'false');
      expect(screen.queryByTestId('halation-bloom-status')).toBeNull();
    });
  });

  describe('3. Standalone Tool Upgrades — RgbParadeTool & VectorscopeTool', () => {
    beforeEach(() => {
      const mockFile = new File([new Uint8Array(64)], 'sample.mp4', { type: 'video/mp4' });
      useVideoStore.getState().setFile(mockFile, {
        url: 'blob:https://clipsafe.local/sample.mp4',
        duration: 24,
        width: 1920,
        height: 1080,
        size: 64,
        name: 'sample.mp4',
      });
    });

    it('RgbParadeTool has 4 deeply frozen aria-pressed presets and ReadonlyMap-backed getLiveStatus', () => {
      const config = PRO_COLOR_CONFIGS.RgbParadeTool;
      expect(config.presets).toHaveLength(4);
      expect(Object.isFrozen(config.presets)).toBe(true);
      for (const preset of config.presets!) {
        expect(Object.isFrozen(preset)).toBe(true);
        expect(Object.isFrozen(preset.values)).toBe(true);
      }
      expect(typeof config.getLiveStatus).toBe('function');

      const defaultStatus = config.getLiveStatus!(buildToolParams(config), MOCK_CTX);
      expect(defaultStatus).toBe(
        'RGB Parade Scope · PiP Overlay · Compact (360×200) · Quality CRF 22',
      );

      const built = config.buildArgs(
        buildToolParams(config, { layout: 'fullscreen', crf: 18 }),
        'mp4',
        MOCK_CTX,
      );
      expect(built.args.join(' ')).toContain('histogram=display_mode=parade:components=7');

      render(
        <MemoryRouter>
          <GenericFilterTool config={config} />
        </MemoryRouter>,
      );

      const presetBtn = screen.getByRole('button', { name: 'Full-Screen Parade (CRF 18)' });
      expect(presetBtn.getAttribute('aria-pressed')).toBe('false');
      fireEvent.click(presetBtn);
      expect(presetBtn.getAttribute('aria-pressed')).toBe('true');

      const status = screen.getByRole('status');
      expect(status.textContent).toContain(
        'RGB Parade Scope · Full-Screen RGB Parade · Full Frame · Quality CRF 18',
      );
    });

    it('VectorscopeTool has 4 deeply frozen aria-pressed presets and ReadonlyMap-backed getLiveStatus', () => {
      const config = PRO_COLOR_CONFIGS.VectorscopeTool;
      expect(config.presets).toHaveLength(4);
      expect(Object.isFrozen(config.presets)).toBe(true);
      for (const preset of config.presets!) {
        expect(Object.isFrozen(preset)).toBe(true);
        expect(Object.isFrozen(preset.values)).toBe(true);
      }
      expect(typeof config.getLiveStatus).toBe('function');

      const defaultStatus = config.getLiveStatus!(buildToolParams(config), MOCK_CTX);
      expect(defaultStatus).toBe(
        'Vectorscope · Color 3 (Vivid) · Corner Overlay (260×260) · Quality CRF 22',
      );

      const built = config.buildArgs(
        buildToolParams(config, { mode: 'gray', layout: 'fullscreen', crf: 19 }),
        'mp4',
        MOCK_CTX,
      );
      expect(built.args.join(' ')).toContain('vectorscope=m=gray:g=color,scale=512:512');

      render(
        <MemoryRouter>
          <GenericFilterTool config={config} />
        </MemoryRouter>,
      );

      const presetBtn = screen.getByRole('button', { name: 'Grayscale Trace Full-Screen' });
      expect(presetBtn.getAttribute('aria-pressed')).toBe('false');
      fireEvent.click(presetBtn);
      expect(presetBtn.getAttribute('aria-pressed')).toBe('true');

      const status = screen.getByRole('status');
      expect(status.textContent).toContain(
        'Vectorscope · Grayscale Trace · Full-Screen (512×512) · Quality CRF 19',
      );
    });
  });
});
