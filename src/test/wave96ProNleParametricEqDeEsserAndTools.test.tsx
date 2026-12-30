import { describe, it, expect, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor, act } from '@testing-library/react';
import { Suspense, lazy } from 'react';
import { MemoryRouter } from 'react-router-dom';
import {
  EQ_MAGNITUDE_CLAMP_DB,
  EQ_MAX_FREQ_HZ,
  EQ_MIN_FREQ_HZ,
  PARAMETRIC_EQ_PRESETS,
  PARAMETRIC_EQ_PRESET_MAP,
  buildParametricEqSvgCurve,
  evaluateEqMagnitudeDb,
  getParametricEqPreset,
  summarizeEqPreset,
  type DeEsserConfig,
  type EqBandConfig,
} from '@/lib/parametricEqEngine';
import { TEXT_CAPTIONS_CONFIGS } from '@/lib/toolConfigs/textCaptions';
import GenericFilterTool, {
  type BuildArgsContext,
  type FilterToolConfig,
  type ParamRecord,
} from '@/components/tools/GenericFilterTool';
import { useEditorStore } from '@/stores/editorStore';
import { useVideoStore } from '@/stores/videoStore';

const LazyAudioMixerPanel = lazy(() =>
  import('@/components/editor/AudioMixerPanel').then((m) => ({ default: m.AudioMixerPanel })),
);

const MOCK_CTX: BuildArgsContext = {
  duration: 24,
  width: 1920,
  height: 1080,
  extraVideoCount: 0,
  extraVideoNames: [],
  hasExtraFile: false,
  extraFileName: undefined,
  hasAudio: true,
};

function buildToolParams(
  config: FilterToolConfig,
  overrides: Partial<ParamRecord> = {},
): ParamRecord {
  const result: ParamRecord = {};
  for (const param of config.params) {
    result[param.id] = param.defaultValue;
  }
  for (const [key, value] of Object.entries(overrides)) {
    if (value !== undefined) {
      result[key] = value;
    }
  }
  return result;
}

describe('Wave 96 — Pro-NLE Phase 31: Audio De-Esser, Voice Isolation & Parametric 5-Band EQ Curve Visualizer + 2 Standalone Tool Upgrades', () => {
  beforeEach(() => {
    useEditorStore.getState().resetProject();
  });

  describe('1. parametricEqEngine.ts — 5-band biquad response, de-esser notch & log-scale SVG curve', () => {
    it('exports 4 deeply frozen voice/broadcast presets with ReadonlyMap lookup and safe fallback', () => {
      expect(Object.isFrozen(PARAMETRIC_EQ_PRESETS)).toBe(true);
      expect(PARAMETRIC_EQ_PRESETS).toHaveLength(4);

      for (const preset of PARAMETRIC_EQ_PRESETS) {
        expect(Object.isFrozen(preset)).toBe(true);
        expect(Object.isFrozen(preset.bands)).toBe(true);
        expect(Object.isFrozen(preset.deEsser)).toBe(true);
        expect(preset.bands).toHaveLength(5);
        for (const band of preset.bands) {
          expect(Object.isFrozen(band)).toBe(true);
        }
        expect(PARAMETRIC_EQ_PRESET_MAP.get(preset.id)).toBe(preset);
        expect(preset.voiceIsolationStrength).toBeGreaterThanOrEqual(0);
        expect(preset.voiceIsolationStrength).toBeLessThanOrEqual(1);
      }

      expect(getParametricEqPreset('broadcast-dialogue').id).toBe('broadcast-dialogue');
      expect(getParametricEqPreset('voice-isolation-clean').voiceIsolationStrength).toBeGreaterThan(0.7);
      expect(getParametricEqPreset('de-ess-crisp-podcast').deEsser.reductionDb).toBe(5);
      expect(getParametricEqPreset('de-ess-crisp-podcast').deEsser.centerFreqHz).toBe(6500);
      expect(getParametricEqPreset('flat-bypass').voiceIsolationStrength).toBe(0);
      expect(getParametricEqPreset('unknown-preset').id).toBe('broadcast-dialogue');
      expect(getParametricEqPreset('__proto__').id).toBe('broadcast-dialogue');
      expect(getParametricEqPreset(null).id).toBe('broadcast-dialogue');
    });

    it('evaluates flat-bypass as 0 dB across the spectrum, high-pass rolloff, peaking boost/cut, and de-esser sibilance notch', () => {
      const flat = getParametricEqPreset('flat-bypass');
      for (const f of [20, 80, 250, 1000, 3200, 6800, 12000, 20000]) {
        expect(evaluateEqMagnitudeDb(f, flat.bands, flat.deEsser)).toBe(0);
      }

      // High-pass rolloff at 100 Hz: attenuated well below cutoff, ~0 dB well above cutoff
      const hpfOnly: EqBandConfig[] = [
        { id: 'hpf', label: 'HPF', type: 'highpass', freqHz: 100, gainDb: 0, q: 0.707, enabled: true },
      ];
      expect(evaluateEqMagnitudeDb(25, hpfOnly)).toBeLessThan(-18);
      expect(evaluateEqMagnitudeDb(100, hpfOnly)).toBeCloseTo(-3.01, 1);
      expect(evaluateEqMagnitudeDb(1000, hpfOnly)).toBeCloseTo(0, 1);

      // Peaking boost (+6 dB at 3200 Hz) & peaking cut (-4 dB at 250 Hz)
      const peakingBands: EqBandConfig[] = [
        { id: 'cut', label: 'Mud', type: 'peaking', freqHz: 250, gainDb: -4, q: 1.5, enabled: true },
        { id: 'boost', label: 'Presence', type: 'peaking', freqHz: 3200, gainDb: 6, q: 1.5, enabled: true },
      ];
      expect(evaluateEqMagnitudeDb(250, peakingBands)).toBeCloseTo(-4, 0);
      expect(evaluateEqMagnitudeDb(3200, peakingBands)).toBeCloseTo(6, 0);

      // De-esser sibilance notch (-5 dB at 6500 Hz)
      const deEsser: DeEsserConfig = {
        enabled: true,
        centerFreqHz: 6500,
        thresholdDb: -22,
        reductionDb: 5,
      };
      expect(evaluateEqMagnitudeDb(6500, [], deEsser)).toBeCloseTo(-5, 1);
      expect(evaluateEqMagnitudeDb(1000, [], deEsser)).toBeCloseTo(0, 1);

      // Disabled de-esser produces 0 dB
      expect(evaluateEqMagnitudeDb(6500, [], { ...deEsser, enabled: false })).toBe(0);
    });

    it('generates deterministic, finite-clamped log-scale SVG curve coords and handles NaN/Infinity/out-of-range inputs safely', () => {
      const broadcast = getParametricEqPreset('broadcast-dialogue');
      const curveA = buildParametricEqSvgCurve(broadcast, {
        width: 320,
        height: 76,
        padding: 6,
        sampleCount: 48,
      });
      const curveB = buildParametricEqSvgCurve(broadcast, {
        width: 320,
        height: 76,
        padding: 6,
        sampleCount: 48,
      });

      expect(Object.isFrozen(curveA)).toBe(true);
      expect(Object.isFrozen(curveA.points)).toBe(true);
      expect(Object.isFrozen(curveA.bandNodes)).toBe(true);
      expect(curveA.curvePath).toBe(curveB.curvePath);
      expect(curveA.areaPath).toBe(curveB.areaPath);
      expect(curveA.curvePath.startsWith('M')).toBe(true);
      expect(curveA.areaPath.endsWith('Z')).toBe(true);
      expect(curveA.curvePath).not.toContain('NaN');
      expect(curveA.curvePath).not.toContain('Infinity');
      expect(curveA.zeroDbY).toBeCloseTo(38, 1);
      expect(curveA.points).toHaveLength(48);
      expect(curveA.points[0].freqHz).toBe(EQ_MIN_FREQ_HZ);
      expect(curveA.points[curveA.points.length - 1].freqHz).toBe(EQ_MAX_FREQ_HZ);
      expect(curveA.bandNodes).toHaveLength(5);
      expect(curveA.deEsserNode).not.toBeNull();
      expect(curveA.deEsserNode?.enabled).toBe(true);

      // Monotonic log-spaced X coordinates within [padding, width - padding]
      for (let i = 0; i < curveA.points.length; i += 1) {
        const pt = curveA.points[i];
        expect(pt.x).toBeGreaterThanOrEqual(6);
        expect(pt.x).toBeLessThanOrEqual(314);
        expect(pt.y).toBeGreaterThanOrEqual(6);
        expect(pt.y).toBeLessThanOrEqual(70);
        if (i > 0) {
          expect(pt.x).toBeGreaterThan(curveA.points[i - 1].x);
        }
      }

      // Summary formatting
      const summary = summarizeEqPreset(broadcast);
      expect(summary).toContain('Broadcast Dialogue');
      expect(summary).toContain('5/5 bands active');
      expect(summary).toContain('De-Ess -3.5 dB @ 6.8 kHz');
      expect(summary).toContain('Voice Isolation 35%');

      const flatSummary = summarizeEqPreset(getParametricEqPreset('flat-bypass'));
      expect(flatSummary).toContain('0/5 bands (Bypass)');
      expect(flatSummary).toContain('De-Ess Off');
      expect(flatSummary).toContain('Voice Isolation 0%');

      // NaN / Infinity / out-of-range frequency & band inputs remain finite and clamped
      const extremeBands: EqBandConfig[] = [
        {
          id: 'bad',
          label: 'Bad',
          type: 'peaking',
          freqHz: Number.NaN,
          gainDb: Number.POSITIVE_INFINITY,
          q: Number.NEGATIVE_INFINITY,
          enabled: true,
        },
        {
          id: 'huge',
          label: 'Huge',
          type: 'peaking',
          freqHz: 999999,
          gainDb: 999,
          q: 0.0001,
          enabled: true,
        },
      ];
      for (const badFreq of [Number.NaN, Number.POSITIVE_INFINITY, Number.NEGATIVE_INFINITY, -500, 0, 500000]) {
        const mag = evaluateEqMagnitudeDb(badFreq, extremeBands, {
          enabled: true,
          centerFreqHz: Number.NaN,
          thresholdDb: Number.NaN,
          reductionDb: Number.POSITIVE_INFINITY,
        });
        expect(Number.isFinite(mag)).toBe(true);
        expect(Math.abs(mag)).toBeLessThanOrEqual(EQ_MAGNITUDE_CLAMP_DB);
      }

      const safeSvg = buildParametricEqSvgCurve(extremeBands, {
        width: Number.NaN,
        height: Number.NEGATIVE_INFINITY,
        padding: Number.POSITIVE_INFINITY,
        sampleCount: Number.NaN,
        minDb: Number.NaN,
        maxDb: Number.NaN,
      });
      expect(Number.isFinite(safeSvg.zeroDbY)).toBe(true);
      expect(safeSvg.curvePath).not.toContain('NaN');
      expect(safeSvg.curvePath).not.toContain('Infinity');
    });
  });

  describe('2. Lazy AudioMixerPanel — 5-Band EQ & De-Esser Curve Visualizer & Preset Switching', () => {
    it('renders SVG EQ curve with 0 dB line & band nodes, switches 4 aria-pressed presets, and preserves single role=status', async () => {
      render(
        <Suspense fallback={<div>Loading mixer…</div>}>
          <LazyAudioMixerPanel />
        </Suspense>,
      );

      await waitFor(() => {
        expect(screen.getByTestId('parametric-eq-panel')).toBeInTheDocument();
      });
      await act(async () => {
        await new Promise((r) => setTimeout(r, 0));
      });

      // Preserve single unified role="status" in AudioMixerPanel
      expect(screen.getAllByRole('status')).toHaveLength(1);

      // SVG curve, 0 dB line, 5 band nodes, and de-esser marker rendered
      expect(screen.getByTestId('parametric-eq-svg')).toBeInTheDocument();
      expect(screen.getByTestId('parametric-eq-zero-line')).toBeInTheDocument();
      const curvePath = screen.getByTestId('parametric-eq-curve-path');
      const broadcastPath = curvePath.getAttribute('d') ?? '';
      expect(broadcastPath).toMatch(/^M/);
      expect(screen.getByTestId('parametric-eq-node-0')).toBeInTheDocument();
      expect(screen.getByTestId('parametric-eq-node-4')).toBeInTheDocument();
      expect(screen.getByTestId('parametric-eq-deesser-node')).toBeInTheDocument();

      // Polite aria-live status readout
      const status = screen.getByTestId('parametric-eq-status');
      expect(status).toHaveAttribute('aria-live', 'polite');
      expect(status.textContent).toContain('Broadcast Dialogue');
      expect(status.textContent).toContain('De-Ess -3.5 dB @ 6.8 kHz');
      expect(status.textContent).toContain('Voice Isolation 35%');

      // Preset buttons aria-pressed state & switching
      const broadcastBtn = screen.getByTestId('parametric-eq-preset-broadcast-dialogue');
      const isoBtn = screen.getByTestId('parametric-eq-preset-voice-isolation-clean');
      const podcastBtn = screen.getByTestId('parametric-eq-preset-de-ess-crisp-podcast');
      const flatBtn = screen.getByTestId('parametric-eq-preset-flat-bypass');

      expect(broadcastBtn).toHaveAttribute('aria-pressed', 'true');
      expect(isoBtn).toHaveAttribute('aria-pressed', 'false');

      fireEvent.click(isoBtn);
      expect(isoBtn).toHaveAttribute('aria-pressed', 'true');
      expect(broadcastBtn).toHaveAttribute('aria-pressed', 'false');
      expect(status.textContent).toContain('Voice Isolation 85%');
      expect(screen.getByTestId('parametric-eq-curve-path').getAttribute('d')).not.toBe(
        broadcastPath,
      );

      fireEvent.click(podcastBtn);
      expect(podcastBtn).toHaveAttribute('aria-pressed', 'true');
      expect(status.textContent).toContain('De-Ess -5.0 dB @ 6.5 kHz');

      fireEvent.click(flatBtn);
      expect(flatBtn).toHaveAttribute('aria-pressed', 'true');
      expect(status.textContent).toContain('0/5 bands (Bypass)');
      expect(status.textContent).toContain('De-Ess Off');
      expect(screen.queryByTestId('parametric-eq-deesser-node')).not.toBeInTheDocument();
    });
  });

  describe('3. Standalone Tool Upgrades — CaptionStrokeTool & AnimatedCaptionSlideTool', () => {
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

    it('CaptionStrokeTool has 4 curated aria-pressed presets and ReadonlyMap-backed getLiveStatus', () => {
      const config = TEXT_CAPTIONS_CONFIGS.CaptionStrokeTool;
      expect(config.presets).toHaveLength(4);
      expect(typeof config.getLiveStatus).toBe('function');

      const defaultStatus = config.getLiveStatus!(buildToolParams(config), MOCK_CTX);
      expect(defaultStatus).toContain('Bottom-Center');
      expect(defaultStatus).toContain('56px');
      expect(defaultStatus).toContain('7px Bold stroke');

      const built = config.buildArgs(
        buildToolParams(config, { text: 'BIG HOOK', borderw: 14, size: 84 }),
        'mp4',
        MOCK_CTX,
      );
      expect(built.args.join(' ')).toContain('drawtext');
      expect(built.args.join(' ')).toContain('borderw=14');

      render(
        <MemoryRouter>
          <GenericFilterTool config={config} />
        </MemoryRouter>,
      );

      const presetBtn = screen.getByRole('button', { name: 'Comic Poster Heavy' });
      expect(presetBtn.getAttribute('aria-pressed')).toBe('false');
      fireEvent.click(presetBtn);
      expect(presetBtn.getAttribute('aria-pressed')).toBe('true');

      expect(
        screen.getByText(/Top-Center · 84px · 14px Heavy stroke \(#09090b\) · CRF 18/i),
      ).toBeTruthy();
    });

    it('AnimatedCaptionSlideTool has 4 curated aria-pressed presets and ReadonlyMap-backed getLiveStatus', () => {
      const config = TEXT_CAPTIONS_CONFIGS.AnimatedCaptionSlideTool;
      expect(config.presets).toHaveLength(4);
      expect(typeof config.getLiveStatus).toBe('function');

      const defaultStatus = config.getLiveStatus!(buildToolParams(config), MOCK_CTX);
      expect(defaultStatus).toContain('Slide In From Left');
      expect(defaultStatus).toContain('600 px/s (Smooth)');
      expect(defaultStatus).toContain('48px');

      const built = config.buildArgs(
        buildToolParams(config, { direction: 'right', speed: 1200, size: 56 }),
        'mp4',
        MOCK_CTX,
      );
      expect(built.args.join(' ')).toContain('drawtext');
      expect(built.args.join(' ')).toContain('1200*t');

      render(
        <MemoryRouter>
          <GenericFilterTool config={config} />
        </MemoryRouter>,
      );

      const presetBtn = screen.getByRole('button', { name: 'Snappy Right Whip' });
      expect(presetBtn.getAttribute('aria-pressed')).toBe('false');
      fireEvent.click(presetBtn);
      expect(presetBtn.getAttribute('aria-pressed')).toBe('true');

      expect(
        screen.getByText(/Slide In From Right · 1200 px\/s \(Snappy\) · 56px · 4px outline · CRF 18/i),
      ).toBeTruthy();
    });
  });
});
