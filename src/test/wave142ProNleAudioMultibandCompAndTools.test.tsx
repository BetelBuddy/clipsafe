import { Suspense } from 'react';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { ThemeProvider } from '@/components/theme-provider';
import {
  AUDIO_MULTIBAND_COMP_PRESETS,
  AUDIO_MULTIBAND_COMP_PRESET_MAP,
  createBypassAudioMultibandCompConfig,
  getAudioMultibandCompPresetById,
  normalizeAudioMultibandCompConfig,
  processStereoBuffersMultibandComp,
  splitThreeBandCrossover,
  summarizeAudioMultibandCompConfig,
} from '@/lib/audioMultibandCompEngine';
import { LazyAudioMixerPanel } from '@/components/editor/lazyPanels';
import GenericFilterTool, {
  type BuildArgsContext,
  type FilterToolConfig,
  type ParamRecord,
} from '@/components/tools/GenericFilterTool';
import { CUT_TRIM_TRANSFORM_SPEED_CONFIGS } from '@/lib/toolConfigs/cutTrimTransformSpeed';
import { useVideoStore } from '@/stores/videoStore';

const MOCK_CTX: BuildArgsContext = {
  duration: 60,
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

function createSineBuffer(
  length: number,
  sampleRate: number,
  freqHz: number,
  amplitude: number,
): Float32Array {
  const buf = new Float32Array(length);
  for (let i = 0; i < length; i += 1) {
    buf[i] = amplitude * Math.sin((2 * Math.PI * freqHz * i) / sampleRate);
  }
  return buf;
}

function createStereoMultiTone(
  length = 8192,
  sampleRate = 48000,
  amplitude = 0.4,
): { left: Float32Array; right: Float32Array } {
  const left = new Float32Array(length);
  const right = new Float32Array(length);
  for (let i = 0; i < length; i += 1) {
    const t = i / sampleRate;
    const s =
      amplitude *
      (0.45 * Math.sin(2 * Math.PI * 100 * t) +
        0.4 * Math.sin(2 * Math.PI * 1000 * t) +
        0.15 * Math.sin(2 * Math.PI * 7500 * t));
    left[i] = s;
    right[i] = s;
  }
  return { left, right };
}

function computeRms(buf: Float32Array, start = 512, end = buf.length): number {
  let sumSq = 0;
  const n = Math.max(1, end - start);
  for (let i = start; i < end; i += 1) {
    sumSq += buf[i] * buf[i];
  }
  return Math.sqrt(sumSq / n);
}

describe('Wave 142 — Pro-NLE Phase 61: Audio Multi-Band Compressor & Broadcast Voice Leveler Engine + 2 Standalone Tool Upgrades', () => {
  afterEach(() => {
    cleanup();
  });

  describe('1. Pure Zero-Dep Audio Multi-Band Compressor & Broadcast Voice Leveler Engine (src/lib/audioMultibandCompEngine.ts)', () => {
    it('exports 4 deeply frozen studio presets, ReadonlyMap lookup, and prototype-safe fallback', () => {
      expect(AUDIO_MULTIBAND_COMP_PRESETS).toHaveLength(4);
      expect(Object.isFrozen(AUDIO_MULTIBAND_COMP_PRESETS)).toBe(true);
      expect(AUDIO_MULTIBAND_COMP_PRESET_MAP.size).toBe(4);

      const expectedIds = [
        'broadcast-voice',
        'podcast-warm-clarity',
        'music-master-glue',
        'dialogue-control',
      ] as const;

      for (const id of expectedIds) {
        const preset = AUDIO_MULTIBAND_COMP_PRESET_MAP.get(id);
        expect(preset).toBeDefined();
        expect(Object.isFrozen(preset)).toBe(true);
        expect(Object.isFrozen(preset!.config)).toBe(true);
        expect(Object.isFrozen(preset!.config.lowBand)).toBe(true);
        expect(Object.isFrozen(preset!.config.midBand)).toBe(true);
        expect(Object.isFrozen(preset!.config.highBand)).toBe(true);
        expect(getAudioMultibandCompPresetById(id)).toBe(preset);
      }

      const firstPreset = AUDIO_MULTIBAND_COMP_PRESETS[0];
      expect(firstPreset.id).toBe('broadcast-voice');
      expect(getAudioMultibandCompPresetById('__proto__')).toBe(firstPreset);
      expect(getAudioMultibandCompPresetById('constructor')).toBe(firstPreset);
      expect(getAudioMultibandCompPresetById('prototype')).toBe(firstPreset);
      expect(getAudioMultibandCompPresetById('toString')).toBe(firstPreset);
      expect(getAudioMultibandCompPresetById('unknown-preset')).toBe(firstPreset);
      expect(getAudioMultibandCompPresetById('')).toBe(firstPreset);

      const bypass = createBypassAudioMultibandCompConfig();
      expect(Object.isFrozen(bypass)).toBe(true);
      expect(Object.isFrozen(bypass.lowBand)).toBe(true);
      expect(Object.isFrozen(bypass.midBand)).toBe(true);
      expect(Object.isFrozen(bypass.highBand)).toBe(true);
      expect(bypass.enabled).toBe(false);
      expect(bypass.mix).toBe(0);
      expect(bypass.voiceLevelerStrength).toBe(0);
    });

    it('clamps hostile NaN, Infinity, inverted crossover, and out-of-range inputs safely', () => {
      const sanitized = normalizeAudioMultibandCompConfig({
        enabled: true,
        lowMidHz: Number.NaN,
        midHighHz: Number.NEGATIVE_INFINITY,
        lowBand: {
          thresholdDb: Number.NaN,
          ratio: Number.POSITIVE_INFINITY,
          attackMs: -10,
          releaseMs: Number.NaN,
          makeupDb: 999,
        },
        midBand: {
          thresholdDb: -100,
          ratio: 0.2,
          attackMs: 500,
          releaseMs: 5000,
          makeupDb: -99,
        },
        highBand: {
          thresholdDb: 25,
          ratio: 100,
          attackMs: 0.01,
          releaseMs: 1,
          makeupDb: Number.POSITIVE_INFINITY,
        },
        voiceLevelerTargetDbfs: Number.NaN,
        voiceLevelerStrength: 500,
        ceilingLinear: 5.0,
        mix: -50,
      });

      expect(Object.isFrozen(sanitized)).toBe(true);
      expect(sanitized.lowMidHz).toBe(220);
      expect(sanitized.midHighHz).toBe(3200);
      expect(sanitized.lowBand.thresholdDb).toBe(0);
      expect(sanitized.lowBand.ratio).toBe(1);
      expect(sanitized.lowBand.attackMs).toBe(0.5);
      expect(sanitized.lowBand.releaseMs).toBe(120);
      expect(sanitized.lowBand.makeupDb).toBe(18);
      expect(sanitized.midBand.thresholdDb).toBe(-48);
      expect(sanitized.midBand.ratio).toBe(1);
      expect(sanitized.midBand.attackMs).toBe(100);
      expect(sanitized.midBand.releaseMs).toBe(1000);
      expect(sanitized.midBand.makeupDb).toBe(-12);
      expect(sanitized.highBand.thresholdDb).toBe(0);
      expect(sanitized.highBand.ratio).toBe(20);
      expect(sanitized.highBand.attackMs).toBe(0.5);
      expect(sanitized.highBand.releaseMs).toBe(10);
      expect(sanitized.highBand.makeupDb).toBe(0);
      expect(sanitized.voiceLevelerTargetDbfs).toBe(-16);
      expect(sanitized.voiceLevelerStrength).toBe(100);
      expect(sanitized.ceilingLinear).toBe(0.99);
      expect(sanitized.mix).toBe(0);

      expect(normalizeAudioMultibandCompConfig(null)).toEqual(
        createBypassAudioMultibandCompConfig(),
      );
      expect(normalizeAudioMultibandCompConfig(undefined)).toEqual(
        createBypassAudioMultibandCompConfig(),
      );
    });

    it('splits signals cleanly across Low / Mid / High crossover bands with exact unity reconstruction', () => {
      const sr = 48000;
      const len = 4096;
      const lowTone = createSineBuffer(len, sr, 80, 0.5);
      const midTone = createSineBuffer(len, sr, 1000, 0.5);
      const highTone = createSineBuffer(len, sr, 8000, 0.5);

      const lowSplit = splitThreeBandCrossover(lowTone, sr, 250, 3200);
      expect(Object.isFrozen(lowSplit)).toBe(true);
      expect(computeRms(lowSplit.low)).toBeGreaterThan(computeRms(lowSplit.mid) * 1.5);
      expect(computeRms(lowSplit.low)).toBeGreaterThan(computeRms(lowSplit.high) * 5);

      const midSplit = splitThreeBandCrossover(midTone, sr, 250, 3200);
      expect(computeRms(midSplit.mid)).toBeGreaterThan(computeRms(midSplit.low) * 2);
      expect(computeRms(midSplit.mid)).toBeGreaterThan(computeRms(midSplit.high) * 1.5);

      const highSplit = splitThreeBandCrossover(highTone, sr, 250, 3200);
      expect(computeRms(highSplit.high)).toBeGreaterThan(computeRms(highSplit.mid) * 1.5);
      expect(computeRms(highSplit.high)).toBeGreaterThan(computeRms(highSplit.low) * 10);

      // Complementary reconstruction: low[i] + mid[i] + high[i] === input[i]
      for (let i = 0; i < len; i += 1) {
        const sum = midSplit.low[i] + midSplit.mid[i] + midSplit.high[i];
        expect(Math.abs(sum - midTone[i])).toBeLessThan(1e-5);
      }
    });

    it('applies per-band compression gain reduction selectively to each frequency band', () => {
      const sr = 48000;
      const len = 8192;
      const loudLow = createSineBuffer(len, sr, 80, 0.65);
      const loudMid = createSineBuffer(len, sr, 1000, 0.65);
      const loudHigh = createSineBuffer(len, sr, 8000, 0.65);

      const cfg = {
        enabled: true,
        lowMidHz: 250,
        midHighHz: 3200,
        lowBand: { thresholdDb: -24, ratio: 6, attackMs: 5, releaseMs: 100, makeupDb: 0 },
        midBand: { thresholdDb: -24, ratio: 6, attackMs: 5, releaseMs: 100, makeupDb: 0 },
        highBand: { thresholdDb: -24, ratio: 6, attackMs: 5, releaseMs: 100, makeupDb: 0 },
        voiceLevelerTargetDbfs: -16,
        voiceLevelerStrength: 0,
        ceilingLinear: 0.99,
        mix: 100,
      };

      const lowRes = processStereoBuffersMultibandComp(loudLow, loudLow, sr, cfg);
      expect(lowRes.metrics.lowGainReductionDb).toBeLessThan(-3);
      expect(Math.abs(lowRes.metrics.lowGainReductionDb)).toBeGreaterThan(
        Math.abs(lowRes.metrics.highGainReductionDb) * 2,
      );

      const midRes = processStereoBuffersMultibandComp(loudMid, loudMid, sr, cfg);
      expect(midRes.metrics.midGainReductionDb).toBeLessThan(-3);
      expect(Math.abs(midRes.metrics.midGainReductionDb)).toBeGreaterThan(
        Math.abs(midRes.metrics.lowGainReductionDb) * 2,
      );

      const highRes = processStereoBuffersMultibandComp(loudHigh, loudHigh, sr, cfg);
      expect(highRes.metrics.highGainReductionDb).toBeLessThan(-3);
      expect(Math.abs(highRes.metrics.highGainReductionDb)).toBeGreaterThan(
        Math.abs(highRes.metrics.lowGainReductionDb) * 2,
      );
    });

    it('converges both quiet and hot voice signals toward the broadcast voice leveler target dBFS', () => {
      const sr = 48000;
      const len = 24000; // 0.5s
      const quietVoice = createSineBuffer(len, sr, 800, 0.03); // ~ -33.5 dBFS RMS
      const hotVoice = createSineBuffer(len, sr, 800, 0.75); // ~ -5.5 dBFS RMS

      const levelerOnlyCfg = {
        enabled: true,
        lowMidHz: 200,
        midHighHz: 3200,
        lowBand: { thresholdDb: 0, ratio: 1, attackMs: 10, releaseMs: 120, makeupDb: 0 },
        midBand: { thresholdDb: 0, ratio: 1, attackMs: 10, releaseMs: 120, makeupDb: 0 },
        highBand: { thresholdDb: 0, ratio: 1, attackMs: 10, releaseMs: 120, makeupDb: 0 },
        voiceLevelerTargetDbfs: -16,
        voiceLevelerStrength: 100,
        ceilingLinear: 0.99,
        mix: 100,
      };

      const quietRes = processStereoBuffersMultibandComp(quietVoice, quietVoice, sr, levelerOnlyCfg);
      expect(quietRes.metrics.levelerGainDb).toBeGreaterThan(6);
      expect(quietRes.metrics.outputRmsDbfs).toBeGreaterThan(quietRes.metrics.inputRmsDbfs + 6);
      expect(Math.abs(quietRes.metrics.outputRmsDbfs - -16)).toBeLessThan(
        Math.abs(quietRes.metrics.inputRmsDbfs - -16),
      );

      const hotRes = processStereoBuffersMultibandComp(hotVoice, hotVoice, sr, levelerOnlyCfg);
      expect(hotRes.metrics.levelerGainDb).toBeLessThan(-4);
      expect(hotRes.metrics.outputRmsDbfs).toBeLessThan(hotRes.metrics.inputRmsDbfs - 4);
      expect(Math.abs(hotRes.metrics.outputRmsDbfs - -16)).toBeLessThan(
        Math.abs(hotRes.metrics.inputRmsDbfs - -16),
      );
    });

    it('enforces <= 0.99 soft safety ceiling, sanitizes NaN/Infinity, handles bypass/empty/bad-rate, and never mutates input', () => {
      const { left, right } = createStereoMultiTone(4096, 48000, 0.35);
      const leftSnapshot = new Float32Array(left);
      const rightSnapshot = new Float32Array(right);

      // Bypass returns non-mutating copy
      const bypassRes = processStereoBuffersMultibandComp(
        left,
        right,
        48000,
        createBypassAudioMultibandCompConfig(),
      );
      expect(Object.isFrozen(bypassRes)).toBe(true);
      expect(Object.isFrozen(bypassRes.metrics)).toBe(true);
      expect(bypassRes.left).not.toBe(left);
      expect(bypassRes.right).not.toBe(right);
      expect(Array.from(bypassRes.left)).toEqual(Array.from(leftSnapshot));
      expect(Array.from(bypassRes.right)).toEqual(Array.from(rightSnapshot));
      expect(bypassRes.metrics.statusText).toBe('Bypass (clean signal)');

      // Empty buffer
      const emptyRes = processStereoBuffersMultibandComp(
        new Float32Array(0),
        new Float32Array(0),
        48000,
        getAudioMultibandCompPresetById('broadcast-voice').config,
      );
      expect(emptyRes.left).toHaveLength(0);
      expect(emptyRes.right).toHaveLength(0);
      expect(emptyRes.metrics.peakAfter).toBe(0);
      expect(emptyRes.metrics.statusText).toBe('Empty buffer (0 samples)');

      // Invalid sample rate
      const badRateRes = processStereoBuffersMultibandComp(
        left,
        right,
        Number.NaN,
        getAudioMultibandCompPresetById('broadcast-voice').config,
      );
      expect(Array.from(badRateRes.left)).toEqual(Array.from(leftSnapshot));

      // Determinism & non-mutation on studio preset
      const presetCfg = getAudioMultibandCompPresetById('broadcast-voice').config;
      const runA = processStereoBuffersMultibandComp(left, right, 48000, presetCfg);
      const runB = processStereoBuffersMultibandComp(left, right, 48000, presetCfg);
      expect(Array.from(left)).toEqual(Array.from(leftSnapshot));
      expect(Array.from(right)).toEqual(Array.from(rightSnapshot));
      expect(Array.from(runA.left)).toEqual(Array.from(runB.left));
      expect(Array.from(runA.right)).toEqual(Array.from(runB.right));
      expect(runA.metrics.statusText).toContain('3-Band 200/3200 Hz');

      // Extreme hot + NaN/Infinity input strictly stays <= 0.99
      const hot = createStereoMultiTone(2048, 48000, 3.0);
      hot.left[42] = Number.NaN;
      hot.right[99] = Number.POSITIVE_INFINITY;
      hot.left[150] = Number.NEGATIVE_INFINITY;
      const limited = processStereoBuffersMultibandComp(hot.left, hot.right, 48000, {
        ...presetCfg,
        lowBand: { ...presetCfg.lowBand, makeupDb: 18 },
        midBand: { ...presetCfg.midBand, makeupDb: 18 },
        highBand: { ...presetCfg.highBand, makeupDb: 18 },
        voiceLevelerTargetDbfs: -6,
        voiceLevelerStrength: 100,
        ceilingLinear: 0.99,
        mix: 100,
      });
      expect(limited.metrics.peakAfter).toBeLessThanOrEqual(0.99);
      for (let i = 0; i < limited.left.length; i += 1) {
        expect(Number.isFinite(limited.left[i])).toBe(true);
        expect(Number.isFinite(limited.right[i])).toBe(true);
        expect(Math.abs(limited.left[i])).toBeLessThanOrEqual(0.99);
        expect(Math.abs(limited.right[i])).toBeLessThanOrEqual(0.99);
      }
    });

    it('formats concise deterministic summaries for bypass and all 4 studio presets', () => {
      expect(summarizeAudioMultibandCompConfig(createBypassAudioMultibandCompConfig())).toBe(
        'Bypass (clean signal)',
      );
      expect(
        summarizeAudioMultibandCompConfig(
          getAudioMultibandCompPresetById('broadcast-voice').config,
        ),
      ).toBe('3-Band 200/3200 Hz · Mid -20 dB (4.0:1) · Leveler -16 dBFS (85%) · Mix 100%');
      expect(
        summarizeAudioMultibandCompConfig(
          getAudioMultibandCompPresetById('podcast-warm-clarity').config,
        ),
      ).toBe('3-Band 240/3600 Hz · Mid -18 dB (3.0:1) · Leveler -18 dBFS (70%) · Mix 90%');
      expect(
        summarizeAudioMultibandCompConfig(
          getAudioMultibandCompPresetById('music-master-glue').config,
        ),
      ).toBe('3-Band 160/4200 Hz · Mid -16 dB (2.2:1) · Leveler -14 dBFS (35%) · Mix 80%');
      expect(
        summarizeAudioMultibandCompConfig(
          getAudioMultibandCompPresetById('dialogue-control').config,
        ),
      ).toBe('3-Band 260/3000 Hz · Mid -22 dB (4.5:1) · Leveler -20 dBFS (90%) · Mix 95%');
    });
  });

  describe('2. Lazy AudioMixerPanel 100% Astryx Multi-Band Compressor & Broadcast Voice Leveler UI', () => {
    it('renders 4 aria-pressed presets, 4 sliders, Bypass reset, collapse toggle, and preserves single role="status" invariant', async () => {
      const onAudioMultibandCompChange = vi.fn();

      render(
        <ThemeProvider>
          <Suspense fallback={<div>Loading mixer...</div>}>
            <LazyAudioMixerPanel onAudioMultibandCompChange={onAudioMultibandCompChange} />
          </Suspense>
        </ThemeProvider>,
      );

      const panel = await screen.findByTestId(
        'audio-multiband-comp-panel',
        {},
        { timeout: 5000 },
      );
      expect(panel).toBeInTheDocument();

      // Critical invariant: AudioMixerPanel must expose exactly 1 role="status" (audio-mixer-status)
      const statusRegions = screen.getAllByRole('status');
      expect(statusRegions).toHaveLength(1);
      expect(statusRegions[0]).toHaveAttribute('data-testid', 'audio-mixer-status');

      const status = screen.getByTestId('audio-multiband-comp-status');
      expect(status).toHaveAttribute('aria-live', 'polite');
      expect(status.textContent).toBe('Bypass (clean signal)');

      // Select Broadcast Voice preset
      const broadcastBtn = screen.getByTestId('audio-multiband-comp-preset-broadcast-voice');
      expect(broadcastBtn).toHaveAttribute('aria-pressed', 'false');
      fireEvent.click(broadcastBtn);

      await waitFor(() => {
        expect(broadcastBtn).toHaveAttribute('aria-pressed', 'true');
        expect(status.textContent).toBe(
          '3-Band 200/3200 Hz · Mid -20 dB (4.0:1) · Leveler -16 dBFS (85%) · Mix 100%',
        );
      });
      expect(onAudioMultibandCompChange).toHaveBeenCalled();

      // Adjust all 4 sliders
      fireEvent.change(screen.getByTestId('audio-multiband-comp-lowmid-slider'), {
        target: { value: '280' },
      });
      expect(broadcastBtn).toHaveAttribute('aria-pressed', 'false');
      expect(status.textContent).toContain('3-Band 280/3200 Hz');

      fireEvent.change(screen.getByTestId('audio-multiband-comp-mid-threshold-slider'), {
        target: { value: '-26' },
      });
      expect(status.textContent).toContain('Mid -26 dB');

      fireEvent.change(screen.getByTestId('audio-multiband-comp-leveler-target-slider'), {
        target: { value: '-14' },
      });
      expect(status.textContent).toContain('Leveler -14 dBFS');

      fireEvent.change(screen.getByTestId('audio-multiband-comp-mix-slider'), {
        target: { value: '85' },
      });
      expect(status.textContent).toContain('Mix 85%');

      expect(onAudioMultibandCompChange).toHaveBeenLastCalledWith(
        expect.objectContaining({
          enabled: true,
          lowMidHz: 280,
          voiceLevelerTargetDbfs: -14,
          mix: 85,
        }),
        expect.stringContaining('3-Band 280/3200 Hz'),
      );

      // Switch to Dialogue Control preset
      const dialogueBtn = screen.getByTestId('audio-multiband-comp-preset-dialogue-control');
      fireEvent.click(dialogueBtn);
      expect(dialogueBtn).toHaveAttribute('aria-pressed', 'true');
      expect(status.textContent).toBe(
        '3-Band 260/3000 Hz · Mid -22 dB (4.5:1) · Leveler -20 dBFS (90%) · Mix 95%',
      );

      // Bypass reset
      fireEvent.click(screen.getByTestId('audio-multiband-comp-reset'));
      expect(dialogueBtn).toHaveAttribute('aria-pressed', 'false');
      expect(status.textContent).toBe('Bypass (clean signal)');

      // Collapse & expand toggle
      const collapseBtn = screen.getByTestId('audio-multiband-comp-collapse-toggle');
      expect(collapseBtn).toHaveAttribute('aria-expanded', 'true');
      fireEvent.click(collapseBtn);
      expect(collapseBtn).toHaveAttribute('aria-expanded', 'false');
      expect(
        screen.queryByTestId('audio-multiband-comp-lowmid-slider'),
      ).not.toBeInTheDocument();

      fireEvent.click(collapseBtn);
      expect(collapseBtn).toHaveAttribute('aria-expanded', 'true');
      expect(screen.getByTestId('audio-multiband-comp-lowmid-slider')).toBeInTheDocument();
    });
  });

  describe('3. Upgraded Standalone Tools (FlipTool & PadTool)', () => {
    beforeEach(() => {
      const dummyFile = new File([new Uint8Array([0, 1, 2, 3])], 'multiband-comp-test.mp4', {
        type: 'video/mp4',
      });
      useVideoStore.getState().setFile(dummyFile, {
        url: 'blob:mock-multiband-comp-test',
        duration: 60,
        width: 1920,
        height: 1080,
        size: 8192,
        name: 'multiband-comp-test.mp4',
      });
    });

    it('freezes 4 presets and exposes ReadonlyMap-backed getLiveStatus on FlipTool and PadTool', () => {
      const flipTool = CUT_TRIM_TRANSFORM_SPEED_CONFIGS.FlipTool;
      const padTool = CUT_TRIM_TRANSFORM_SPEED_CONFIGS.PadTool;

      for (const tool of [flipTool, padTool]) {
        expect(tool.presets).toHaveLength(4);
        expect(Object.isFrozen(tool.presets)).toBe(true);
        for (const preset of tool.presets!) {
          expect(Object.isFrozen(preset)).toBe(true);
          expect(Object.isFrozen(preset.values)).toBe(true);
        }
        expect(typeof tool.getLiveStatus).toBe('function');
      }

      // FlipTool live status + prototype-safe & hostile clamping
      expect(
        flipTool.getLiveStatus!(
          buildToolParams(flipTool, { direction: 'hflip', crf: 18 }),
          MOCK_CTX,
        ),
      ).toBe('Flip Video · Horizontal Mirror (L↔R) · CRF 18');
      expect(
        flipTool.getLiveStatus!(
          buildToolParams(flipTool, { direction: 'hflip,vflip', crf: 20 }),
          MOCK_CTX,
        ),
      ).toBe('Flip Video · 180° Both Axes (H+V) · CRF 20');
      expect(
        flipTool.getLiveStatus!(
          buildToolParams(flipTool, { direction: '__proto__', crf: Number.NaN }),
          MOCK_CTX,
        ),
      ).toBe('Flip Video · Horizontal Mirror (L↔R) · CRF 18');

      // PadTool live status + prototype-safe & hostile clamping
      expect(
        padTool.getLiveStatus!(
          buildToolParams(padTool, { w: 1920, h: 1080, bgMode: 'solid', color: '#000000' }),
          MOCK_CTX,
        ),
      ).toBe('Pad / Letterbox · 1920×1080 · Solid Bars (#000000)');
      expect(
        padTool.getLiveStatus!(
          buildToolParams(padTool, { w: 1080, h: 1920, bgMode: 'blur', blurStrength: 24 }),
          MOCK_CTX,
        ),
      ).toBe('Pad / Letterbox · 1080×1920 · Blurred Video BG (24px)');
      expect(
        padTool.getLiveStatus!(
          buildToolParams(padTool, {
            w: Number.NaN,
            h: Number.POSITIVE_INFINITY,
            bgMode: 'constructor',
            color: 'invalid-color',
          }),
          MOCK_CTX,
        ),
      ).toBe('Pad / Letterbox · 1920×1080 · Solid Bars (#000000)');

      // Preserved buildArgs contracts
      const flipArgs = flipTool.buildArgs(
        buildToolParams(flipTool, { direction: 'vflip', crf: 18 }),
        'mp4',
        MOCK_CTX,
      );
      expect(flipArgs.outputFileName).toContain('flipped');
      expect(flipArgs.args.join(' ')).toContain('vflip');

      const padBlurArgs = padTool.buildArgs(
        buildToolParams(padTool, { w: 1080, h: 1920, bgMode: 'blur', blurStrength: 24 }),
        'mp4',
        MOCK_CTX,
      );
      expect(padBlurArgs.outputFileName).toContain('padded');
      expect(padBlurArgs.args).toContain('-filter_complex');
    });

    it('renders FlipTool and PadTool interactively with aria-pressed presets and live status', () => {
      const { unmount } = render(
        <ThemeProvider>
          <MemoryRouter>
            <GenericFilterTool config={CUT_TRIM_TRANSFORM_SPEED_CONFIGS.FlipTool} />
          </MemoryRouter>
        </ThemeProvider>,
      );

      const invertBtn = screen.getByRole('button', { name: '180° Invert (Both Axes)' });
      fireEvent.click(invertBtn);
      expect(invertBtn).toHaveAttribute('aria-pressed', 'true');
      expect(
        screen.getByText(/Flip Video · 180° Both Axes \(H\+V\) · CRF 18/),
      ).toBeInTheDocument();
      unmount();

      render(
        <ThemeProvider>
          <MemoryRouter>
            <GenericFilterTool config={CUT_TRIM_TRANSFORM_SPEED_CONFIGS.PadTool} />
          </MemoryRouter>
        </ThemeProvider>,
      );

      const blurBtn = screen.getByRole('button', { name: 'Vertical Blur (9:16)' });
      fireEvent.click(blurBtn);
      expect(blurBtn).toHaveAttribute('aria-pressed', 'true');
      expect(
        screen.getByText(/Pad \/ Letterbox · 1080×1920 · Blurred Video BG \(24px\)/),
      ).toBeInTheDocument();
    });
  });
});
