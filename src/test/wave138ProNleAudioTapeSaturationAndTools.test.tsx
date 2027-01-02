import { Suspense } from 'react';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { ThemeProvider } from '@/components/theme-provider';
import {
  AUDIO_TAPE_SATURATION_PRESETS,
  AUDIO_TAPE_SATURATION_PRESET_MAP,
  createBypassAudioTapeSaturationConfig,
  getAudioTapeSaturationPresetById,
  normalizeAudioTapeSaturationConfig,
  processStereoBuffersTapeSaturation,
  summarizeAudioTapeSaturationConfig,
  type AudioTapeSaturationMode,
} from '@/lib/audioTapeSaturationEngine';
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

function createStereoTonePair(
  length = 4096,
  sampleRate = 48000,
  freqHz = 440,
  amplitude = 0.35,
): {
  left: Float32Array;
  right: Float32Array;
} {
  const left = new Float32Array(length);
  const right = new Float32Array(length);
  for (let i = 0; i < length; i += 1) {
    const t = i / sampleRate;
    const s =
      amplitude *
      (0.7 * Math.sin(2 * Math.PI * freqHz * t) +
        0.2 * Math.sin(2 * Math.PI * 1800 * t) +
        0.1 * Math.sin(2 * Math.PI * 6200 * t));
    left[i] = s;
    right[i] = s;
  }
  return { left, right };
}

function computeRmsDiff(a: Float32Array, b: Float32Array, start = 0, end = a.length): number {
  let sumSq = 0;
  const n = Math.max(1, end - start);
  for (let i = start; i < end; i += 1) {
    const d = a[i] - b[i];
    sumSq += d * d;
  }
  return Math.sqrt(sumSq / n);
}

/**
 * First-difference RMS energy proxy for high-frequency spectral content.
 */
function computeHighFreqEnergy(buf: Float32Array, start = 512, end = buf.length): number {
  let sumSq = 0;
  const n = Math.max(1, end - start - 1);
  for (let i = start + 1; i < end; i += 1) {
    const d = buf[i] - buf[i - 1];
    sumSq += d * d;
  }
  return Math.sqrt(sumSq / n);
}

function computeMean(buf: Float32Array, start = 512, end = buf.length): number {
  let sum = 0;
  const n = Math.max(1, end - start);
  for (let i = start; i < end; i += 1) {
    sum += buf[i];
  }
  return sum / n;
}

describe('Wave 138 — Pro-NLE Phase 59: Audio Tape Saturation, Harmonic Exciter & Analog Warmth Engine + 2 Standalone Tool Upgrades', () => {
  afterEach(() => {
    cleanup();
  });

  describe('1. Pure Zero-Dep Audio Tape Saturation, Harmonic Exciter & Analog Warmth Engine (src/lib/audioTapeSaturationEngine.ts)', () => {
    it('exports 4 deeply frozen studio presets, ReadonlyMap lookup, and prototype-safe fallback', () => {
      expect(AUDIO_TAPE_SATURATION_PRESETS).toHaveLength(4);
      expect(Object.isFrozen(AUDIO_TAPE_SATURATION_PRESETS)).toBe(true);
      expect(AUDIO_TAPE_SATURATION_PRESET_MAP.size).toBe(4);

      const expectedIds = [
        'master-tape-15ips',
        'warm-vocal-tube',
        'bright-air-exciter',
        'lofi-cassette-deck',
      ] as const;

      for (const id of expectedIds) {
        const preset = AUDIO_TAPE_SATURATION_PRESET_MAP.get(id);
        expect(preset).toBeDefined();
        expect(Object.isFrozen(preset)).toBe(true);
        expect(Object.isFrozen(preset!.config)).toBe(true);
        expect(getAudioTapeSaturationPresetById(id)).toBe(preset);
      }

      const firstPreset = AUDIO_TAPE_SATURATION_PRESETS[0];
      expect(firstPreset.id).toBe('master-tape-15ips');
      expect(firstPreset.config).toEqual({
        enabled: true,
        mode: 'analog-tape-15ips',
        driveDb: 6,
        warmth: 45,
        airExciter: 20,
        outputTrimDb: -1.5,
        mix: 80,
      });

      expect(getAudioTapeSaturationPresetById('__proto__')).toBe(firstPreset);
      expect(getAudioTapeSaturationPresetById('constructor')).toBe(firstPreset);
      expect(getAudioTapeSaturationPresetById('toString')).toBe(firstPreset);
      expect(getAudioTapeSaturationPresetById('unknown-preset')).toBe(firstPreset);
      expect(getAudioTapeSaturationPresetById('')).toBe(firstPreset);

      const bypass = createBypassAudioTapeSaturationConfig();
      expect(Object.isFrozen(bypass)).toBe(true);
      expect(bypass.enabled).toBe(false);
      expect(bypass.driveDb).toBe(0);
      expect(bypass.warmth).toBe(0);
      expect(bypass.airExciter).toBe(0);
      expect(bypass.outputTrimDb).toBe(0);
      expect(bypass.mix).toBe(0);
    });

    it('clamps hostile NaN, Infinity, out-of-range, and invalid-mode inputs safely', () => {
      const sanitized = normalizeAudioTapeSaturationConfig({
        enabled: true,
        mode: 'malicious-mode' as unknown as AudioTapeSaturationMode,
        driveDb: Number.NaN,
        warmth: Number.POSITIVE_INFINITY,
        airExciter: Number.NEGATIVE_INFINITY,
        outputTrimDb: Number.NaN,
        mix: -25,
      });

      expect(Object.isFrozen(sanitized)).toBe(true);
      expect(sanitized.enabled).toBe(true);
      expect(sanitized.mode).toBe('analog-tape-15ips');
      expect(sanitized.driveDb).toBe(0);
      expect(sanitized.warmth).toBe(0);
      expect(sanitized.airExciter).toBe(0);
      expect(sanitized.outputTrimDb).toBe(0);
      expect(sanitized.mix).toBe(0);

      const clampedHigh = normalizeAudioTapeSaturationConfig({
        enabled: true,
        mode: 'triode-tube-warmth',
        driveDb: 120,
        warmth: 250,
        airExciter: 500,
        outputTrimDb: 48,
        mix: 999,
      });
      expect(clampedHigh.mode).toBe('triode-tube-warmth');
      expect(clampedHigh.driveDb).toBe(24);
      expect(clampedHigh.warmth).toBe(100);
      expect(clampedHigh.airExciter).toBe(100);
      expect(clampedHigh.outputTrimDb).toBe(6);
      expect(clampedHigh.mix).toBe(100);

      const clampedLow = normalizeAudioTapeSaturationConfig({
        enabled: true,
        mode: 'cassette-lofi-crush',
        driveDb: -24,
        warmth: -50,
        airExciter: -10,
        outputTrimDb: -60,
        mix: -100,
      });
      expect(clampedLow.mode).toBe('cassette-lofi-crush');
      expect(clampedLow.driveDb).toBe(0);
      expect(clampedLow.warmth).toBe(0);
      expect(clampedLow.airExciter).toBe(0);
      expect(clampedLow.outputTrimDb).toBe(-12);
      expect(clampedLow.mix).toBe(0);

      expect(normalizeAudioTapeSaturationConfig(null)).toEqual(
        createBypassAudioTapeSaturationConfig(),
      );
      expect(normalizeAudioTapeSaturationConfig(undefined)).toEqual(
        createBypassAudioTapeSaturationConfig(),
      );
    });

    it('returns exact non-mutating copies on bypass, neutral config, empty buffers, or invalid sample rate', () => {
      const { left, right } = createStereoTonePair(2048, 48000, 440, 0.35);
      const leftSnapshot = new Float32Array(left);
      const rightSnapshot = new Float32Array(right);

      const bypassRes = processStereoBuffersTapeSaturation(
        left,
        right,
        48000,
        createBypassAudioTapeSaturationConfig(),
      );
      expect(Object.isFrozen(bypassRes)).toBe(true);
      expect(bypassRes.left).not.toBe(left);
      expect(bypassRes.right).not.toBe(right);
      expect(bypassRes.peakAfter).toBe(bypassRes.peakBefore);
      expect(bypassRes.rmsAfter).toBe(bypassRes.rmsBefore);
      expect(Array.from(bypassRes.left)).toEqual(Array.from(leftSnapshot));
      expect(Array.from(bypassRes.right)).toEqual(Array.from(rightSnapshot));

      const neutralRes = processStereoBuffersTapeSaturation(left, right, 48000, {
        enabled: true,
        mode: 'analog-tape-15ips',
        driveDb: 0,
        warmth: 0,
        airExciter: 0,
        outputTrimDb: 0,
        mix: 100,
      });
      expect(Array.from(neutralRes.left)).toEqual(Array.from(leftSnapshot));
      expect(Array.from(neutralRes.right)).toEqual(Array.from(rightSnapshot));

      const emptyRes = processStereoBuffersTapeSaturation(
        new Float32Array(0),
        new Float32Array(0),
        48000,
        getAudioTapeSaturationPresetById('master-tape-15ips').config,
      );
      expect(emptyRes.left).toHaveLength(0);
      expect(emptyRes.right).toHaveLength(0);
      expect(emptyRes.peakAfter).toBe(0);
      expect(emptyRes.rmsAfter).toBe(0);

      const badRateRes = processStereoBuffersTapeSaturation(
        left,
        right,
        Number.NaN,
        getAudioTapeSaturationPresetById('warm-vocal-tube').config,
      );
      expect(Array.from(badRateRes.left)).toEqual(Array.from(leftSnapshot));
      expect(Array.from(badRateRes.right)).toEqual(Array.from(rightSnapshot));
    });

    it('processes all 4 modes deterministically with measurable harmonic saturation, air exciter HF boost, and <= 0.99 safety ceiling', () => {
      const { left, right } = createStereoTonePair(4096, 48000, 440, 0.35);
      const leftSnapshot = new Float32Array(left);
      const rightSnapshot = new Float32Array(right);

      // 1. Master Tape 15 IPS: deterministic, non-mutating, measurable harmonic coloration
      const tapeCfg = getAudioTapeSaturationPresetById('master-tape-15ips').config;
      const tapeA = processStereoBuffersTapeSaturation(left, right, 48000, tapeCfg);
      const tapeB = processStereoBuffersTapeSaturation(left, right, 48000, tapeCfg);
      expect(Object.isFrozen(tapeA)).toBe(true);
      expect(tapeA.left).toHaveLength(4096);
      expect(tapeA.right).toHaveLength(4096);
      expect(Array.from(left)).toEqual(Array.from(leftSnapshot));
      expect(Array.from(right)).toEqual(Array.from(rightSnapshot));
      expect(Array.from(tapeA.left)).toEqual(Array.from(tapeB.left));
      expect(computeRmsDiff(tapeA.left, left, 512, 4096)).toBeGreaterThan(0.01);

      // 2. Triode Tube Warmth: distinct asymmetric warmth vs analog-tape-15ips, DC-blocked near 0
      const tubeCfg = getAudioTapeSaturationPresetById('warm-vocal-tube').config;
      const tubeRes = processStereoBuffersTapeSaturation(left, right, 48000, tubeCfg);
      const tapeSameParams = processStereoBuffersTapeSaturation(left, right, 48000, {
        ...tubeCfg,
        mode: 'analog-tape-15ips',
      });
      expect(computeRmsDiff(tubeRes.left, tapeSameParams.left, 512, 4096)).toBeGreaterThan(0.005);
      expect(Math.abs(computeMean(tubeRes.left, 1024, 4096))).toBeLessThan(0.02);

      // 3. Air Harmonic Exciter: increasing airExciter from 0 -> 85 measurably boosts HF spectral energy
      const airDry = processStereoBuffersTapeSaturation(left, right, 48000, {
        enabled: true,
        mode: 'air-harmonic-exciter',
        driveDb: 4,
        warmth: 20,
        airExciter: 0,
        outputTrimDb: 0,
        mix: 100,
      });
      const airHot = processStereoBuffersTapeSaturation(left, right, 48000, {
        enabled: true,
        mode: 'air-harmonic-exciter',
        driveDb: 4,
        warmth: 20,
        airExciter: 85,
        outputTrimDb: 0,
        mix: 100,
      });
      expect(computeHighFreqEnergy(airHot.left)).toBeGreaterThan(
        computeHighFreqEnergy(airDry.left) * 1.15,
      );

      // 4. Lo-Fi Cassette Deck: warmer/darker HF rolloff compared to Bright Air Exciter
      const cassetteRes = processStereoBuffersTapeSaturation(
        left,
        right,
        48000,
        getAudioTapeSaturationPresetById('lofi-cassette-deck').config,
      );
      const brightAirRes = processStereoBuffersTapeSaturation(
        left,
        right,
        48000,
        getAudioTapeSaturationPresetById('bright-air-exciter').config,
      );
      expect(computeRmsDiff(cassetteRes.left, left, 512, 4096)).toBeGreaterThan(0.02);
      expect(computeHighFreqEnergy(cassetteRes.left)).toBeLessThan(
        computeHighFreqEnergy(brightAirRes.left),
      );

      // 5. Soft safety ceiling strictly enforces |sample| <= 0.99 and sanitizes NaN/Infinity input
      const hot = createStereoTonePair(2048, 48000, 440, 2.0);
      hot.left[100] = Number.NaN;
      hot.right[200] = Number.POSITIVE_INFINITY;
      const limited = processStereoBuffersTapeSaturation(hot.left, hot.right, 48000, {
        enabled: true,
        mode: 'cassette-lofi-crush',
        driveDb: 24,
        warmth: 100,
        airExciter: 100,
        outputTrimDb: 6,
        mix: 100,
      });
      expect(limited.peakAfter).toBeLessThanOrEqual(0.99);
      for (let i = 0; i < limited.left.length; i += 1) {
        expect(Number.isFinite(limited.left[i])).toBe(true);
        expect(Number.isFinite(limited.right[i])).toBe(true);
        expect(Math.abs(limited.left[i])).toBeLessThanOrEqual(0.99);
        expect(Math.abs(limited.right[i])).toBeLessThanOrEqual(0.99);
      }
    });

    it('formats concise deterministic summaries for bypass and all 4 studio presets', () => {
      expect(summarizeAudioTapeSaturationConfig(createBypassAudioTapeSaturationConfig())).toBe(
        'Bypass (clean signal)',
      );
      expect(
        summarizeAudioTapeSaturationConfig(
          getAudioTapeSaturationPresetById('master-tape-15ips').config,
        ),
      ).toBe('15 IPS Tape · Drive +6.0 dB · Warmth 45% · Air 20% · Mix 80%');
      expect(
        summarizeAudioTapeSaturationConfig(
          getAudioTapeSaturationPresetById('warm-vocal-tube').config,
        ),
      ).toBe('Triode Tube · Drive +9.0 dB · Warmth 75% · Air 30% · Mix 75%');
      expect(
        summarizeAudioTapeSaturationConfig(
          getAudioTapeSaturationPresetById('bright-air-exciter').config,
        ),
      ).toBe('Air Exciter · Drive +4.0 dB · Warmth 25% · Air 85% · Mix 65%');
      expect(
        summarizeAudioTapeSaturationConfig(
          getAudioTapeSaturationPresetById('lofi-cassette-deck').config,
        ),
      ).toBe('Cassette Lo-Fi · Drive +15.0 dB · Warmth 85% · Air 10% · Mix 90%');
    });
  });

  describe('2. Lazy AudioMixerPanel 100% Astryx Tape Saturation & Harmonic Exciter UI', () => {
    it('renders 4 aria-pressed presets, 4 sliders, Bypass reset, collapse toggle, and preserves single role="status" invariant', async () => {
      const onAudioTapeSaturationChange = vi.fn();

      render(
        <ThemeProvider>
          <Suspense fallback={<div>Loading mixer...</div>}>
            <LazyAudioMixerPanel onAudioTapeSaturationChange={onAudioTapeSaturationChange} />
          </Suspense>
        </ThemeProvider>,
      );

      const panel = await screen.findByTestId(
        'audio-tape-saturation-panel',
        {},
        { timeout: 15000 },
      );
      expect(panel).toBeInTheDocument();

      // Critical invariant: AudioMixerPanel must expose exactly 1 role="status" (audio-mixer-status)
      const statusRegions = screen.getAllByRole('status');
      expect(statusRegions).toHaveLength(1);
      expect(statusRegions[0]).toHaveAttribute('data-testid', 'audio-mixer-status');

      const status = screen.getByTestId('audio-tape-saturation-status');
      expect(status).toHaveAttribute('aria-live', 'polite');
      expect(status.textContent).toBe('Bypass (clean signal)');

      // Select Master Tape 15 IPS preset
      const tapeBtn = screen.getByTestId('audio-tape-saturation-preset-master-tape-15ips');
      expect(tapeBtn).toHaveAttribute('aria-pressed', 'false');
      fireEvent.click(tapeBtn);

      await waitFor(() => {
        expect(tapeBtn).toHaveAttribute('aria-pressed', 'true');
        expect(status.textContent).toBe(
          '15 IPS Tape · Drive +6.0 dB · Warmth 45% · Air 20% · Mix 80%',
        );
      });
      expect(onAudioTapeSaturationChange).toHaveBeenCalled();

      // Adjust all 4 sliders
      fireEvent.change(screen.getByTestId('audio-tape-saturation-drive-slider'), {
        target: { value: '12.5' },
      });
      expect(tapeBtn).toHaveAttribute('aria-pressed', 'false');
      expect(status.textContent).toContain('Drive +12.5 dB');

      fireEvent.change(screen.getByTestId('audio-tape-saturation-warmth-slider'), {
        target: { value: '68' },
      });
      expect(status.textContent).toContain('Warmth 68%');

      fireEvent.change(screen.getByTestId('audio-tape-saturation-air-slider'), {
        target: { value: '55' },
      });
      expect(status.textContent).toContain('Air 55%');

      fireEvent.change(screen.getByTestId('audio-tape-saturation-mix-slider'), {
        target: { value: '90' },
      });
      expect(status.textContent).toContain('Mix 90%');

      expect(onAudioTapeSaturationChange).toHaveBeenLastCalledWith(
        expect.objectContaining({
          enabled: true,
          driveDb: 12.5,
          warmth: 68,
          airExciter: 55,
          mix: 90,
        }),
        '15 IPS Tape · Drive +12.5 dB · Warmth 68% · Air 55% · Mix 90%',
      );

      // Switch to Bright Air Exciter preset
      const airBtn = screen.getByTestId('audio-tape-saturation-preset-bright-air-exciter');
      fireEvent.click(airBtn);
      expect(airBtn).toHaveAttribute('aria-pressed', 'true');
      expect(status.textContent).toBe(
        'Air Exciter · Drive +4.0 dB · Warmth 25% · Air 85% · Mix 65%',
      );

      // Bypass reset
      fireEvent.click(screen.getByTestId('audio-tape-saturation-reset'));
      expect(airBtn).toHaveAttribute('aria-pressed', 'false');
      expect(status.textContent).toBe('Bypass (clean signal)');

      // Collapse & expand toggle
      const collapseBtn = screen.getByTestId('audio-tape-saturation-collapse-toggle');
      expect(collapseBtn).toHaveAttribute('aria-expanded', 'true');
      fireEvent.click(collapseBtn);
      expect(collapseBtn).toHaveAttribute('aria-expanded', 'false');
      expect(
        screen.queryByTestId('audio-tape-saturation-drive-slider'),
      ).not.toBeInTheDocument();

      fireEvent.click(collapseBtn);
      expect(collapseBtn).toHaveAttribute('aria-expanded', 'true');
      expect(screen.getByTestId('audio-tape-saturation-drive-slider')).toBeInTheDocument();
    });
  });

  describe('3. Upgraded Standalone Tools (RemoveSilenceTool & SceneDetectTool)', () => {
    beforeEach(() => {
      const dummyFile = new File([new Uint8Array([0, 1, 2, 3])], 'tape-saturation-test.mp4', {
        type: 'video/mp4',
      });
      useVideoStore.getState().setFile(dummyFile, {
        url: 'blob:mock-tape-saturation-test',
        duration: 60,
        width: 1920,
        height: 1080,
        size: 8192,
        name: 'tape-saturation-test.mp4',
      });
    });

    it('freezes 4 presets and exposes ReadonlyMap-backed getLiveStatus on RemoveSilenceTool and SceneDetectTool', () => {
      const removeSilence = CUT_TRIM_TRANSFORM_SPEED_CONFIGS.RemoveSilenceTool;
      const sceneDetect = CUT_TRIM_TRANSFORM_SPEED_CONFIGS.SceneDetectTool;

      for (const tool of [removeSilence, sceneDetect]) {
        expect(tool.presets).toHaveLength(4);
        expect(Object.isFrozen(tool.presets)).toBe(true);
        for (const preset of tool.presets!) {
          expect(Object.isFrozen(preset)).toBe(true);
          expect(Object.isFrozen(preset.values)).toBe(true);
        }
        expect(typeof tool.getLiveStatus).toBe('function');
      }

      // RemoveSilenceTool live status + hostile clamping
      expect(
        removeSilence.getLiveStatus!(
          buildToolParams(removeSilence, { threshold: -32, minDuration: 0.4, trimStart: true }),
          MOCK_CTX,
        ),
      ).toBe('Remove Silence · Podcast Tight · -32 dB · ≥0.4s · Trim Lead');
      expect(
        removeSilence.getLiveStatus!(
          buildToolParams(removeSilence, { threshold: -45, minDuration: 1.5, trimStart: false }),
          MOCK_CTX,
        ),
      ).toBe('Remove Silence · Gentle Dead Air · -45 dB · ≥1.5s · Keep Lead');
      expect(
        removeSilence.getLiveStatus!(
          buildToolParams(removeSilence, {
            threshold: Number.NaN,
            minDuration: Number.POSITIVE_INFINITY,
            trimStart: true,
          }),
          MOCK_CTX,
        ),
      ).toBe('Remove Silence · Natural Speech · -35 dB · ≥0.6s · Trim Lead');

      // SceneDetectTool live status + prototype-safe fallback
      expect(
        sceneDetect.getLiveStatus!(
          buildToolParams(sceneDetect, {
            threshold: 0.2,
            exportMode: 'analyze',
            thumbWidth: 640,
          }),
          MOCK_CTX,
        ),
      ).toBe('Scene Detect · Sensitive Cuts (0.20) · Timestamp Report (JSON)');
      expect(
        sceneDetect.getLiveStatus!(
          buildToolParams(sceneDetect, {
            threshold: 0.35,
            exportMode: 'keyframes',
            thumbWidth: 1280,
          }),
          MOCK_CTX,
        ),
      ).toBe('Scene Detect · Standard Cuts (0.35) · Keyframe Storyboard (ZIP) · 1280px');
      expect(
        sceneDetect.getLiveStatus!(
          buildToolParams(sceneDetect, {
            threshold: Number.NaN,
            exportMode: '__proto__',
            thumbWidth: 640,
          }),
          MOCK_CTX,
        ),
      ).toBe('Scene Detect · Standard Cuts (0.35) · Timestamp Report (JSON)');

      // Preserved buildArgs & parseAnalysis contracts
      const silenceArgs = removeSilence.buildArgs(
        buildToolParams(removeSilence, { threshold: -32, minDuration: 0.4, trimStart: true }),
        'mp4',
        MOCK_CTX,
      );
      expect(silenceArgs.outputFileName).toContain('no_silence');
      expect(silenceArgs.args).toContain('-af');

      const sceneZipArgs = sceneDetect.buildArgs(
        buildToolParams(sceneDetect, {
          threshold: 0.35,
          exportMode: 'keyframes',
          thumbWidth: 1280,
        }),
        'mp4',
        MOCK_CTX,
      );
      expect(sceneZipArgs.outputFileName).toBe('scene_keyframes.zip');
      expect(sceneZipArgs.outputPattern?.ext).toBe('png');
    });

    it('renders RemoveSilenceTool and SceneDetectTool interactively with aria-pressed presets and live status', () => {
      const { unmount } = render(
        <ThemeProvider>
          <MemoryRouter>
            <GenericFilterTool config={CUT_TRIM_TRANSFORM_SPEED_CONFIGS.RemoveSilenceTool} />
          </MemoryRouter>
        </ThemeProvider>,
      );

      const jumpCutBtn = screen.getByRole('button', { name: 'YouTube Jump-Cut (-30 dB)' });
      fireEvent.click(jumpCutBtn);
      expect(jumpCutBtn).toHaveAttribute('aria-pressed', 'true');
      expect(
        screen.getByText(/Remove Silence · YouTube Jump-Cut · -30 dB · ≥0\.3s · Trim Lead/),
      ).toBeInTheDocument();
      unmount();

      render(
        <ThemeProvider>
          <MemoryRouter>
            <GenericFilterTool config={CUT_TRIM_TRANSFORM_SPEED_CONFIGS.SceneDetectTool} />
          </MemoryRouter>
        </ThemeProvider>,
      );

      const storyboardBtn = screen.getByRole('button', {
        name: 'HD Keyframe Storyboard (ZIP)',
      });
      fireEvent.click(storyboardBtn);
      expect(storyboardBtn).toHaveAttribute('aria-pressed', 'true');
      expect(
        screen.getByText(
          /Scene Detect · Standard Cuts \(0\.35\) · Keyframe Storyboard \(ZIP\) · 1280px/,
        ),
      ).toBeInTheDocument();
    });
  });
});
