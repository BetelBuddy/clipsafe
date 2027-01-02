import { Suspense } from 'react';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { ThemeProvider } from '@/components/theme-provider';
import {
  AUDIO_PITCH_VARISPEED_PRESETS,
  AUDIO_PITCH_VARISPEED_PRESET_MAP,
  computePitchRatio,
  createBypassAudioPitchVarispeedConfig,
  getAudioPitchVarispeedPresetById,
  normalizeAudioPitchVarispeedConfig,
  processStereoBuffersPitchVarispeed,
  summarizeAudioPitchVarispeedConfig,
  type AudioPitchVarispeedMode,
} from '@/lib/audioPitchVarispeedEngine';
import { LazyAudioMixerPanel } from '@/components/editor/lazyPanels';
import GenericFilterTool, {
  type BuildArgsContext,
  type FilterToolConfig,
  type ParamRecord,
} from '@/components/tools/GenericFilterTool';
import { COMBINE_EXTRACT_CONFIGS } from '@/lib/toolConfigs/combineExtract';
import { useVideoStore } from '@/stores/videoStore';

const MOCK_CTX: BuildArgsContext = {
  duration: 45,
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
  length = 8192,
  sampleRate = 48000,
  freqHz = 440,
  amplitude = 0.4,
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
      (0.75 * Math.sin(2 * Math.PI * freqHz * t) + 0.25 * Math.sin(2 * Math.PI * freqHz * 3 * t));
    left[i] = s;
    right[i] = s;
  }
  return { left, right };
}

function countZeroCrossings(buf: Float32Array, start: number, end: number): number {
  let count = 0;
  for (let i = start + 1; i < end; i += 1) {
    if ((buf[i - 1] <= 0 && buf[i] > 0) || (buf[i - 1] >= 0 && buf[i] < 0)) {
      count += 1;
    }
  }
  return count;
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

describe('Wave 134 — Pro-NLE Phase 57: Audio Pitch Shifter, Formant & Tape Speed Varispeed Engine + 2 Standalone Tool Upgrades', () => {
  afterEach(() => {
    cleanup();
  });

  describe('1. Pure Zero-Dep Audio Pitch Shifter, Formant & Tape Varispeed Engine (src/lib/audioPitchVarispeedEngine.ts)', () => {
    it('exports 4 deeply frozen studio presets, ReadonlyMap lookup, and prototype-safe fallback', () => {
      expect(AUDIO_PITCH_VARISPEED_PRESETS).toHaveLength(4);
      expect(Object.isFrozen(AUDIO_PITCH_VARISPEED_PRESETS)).toBe(true);
      expect(AUDIO_PITCH_VARISPEED_PRESET_MAP.size).toBe(4);

      const expectedIds = [
        'slowed-tape-85',
        'broadcast-voice-deep',
        'bright-harmony-up',
        'stereo-micro-detune',
      ] as const;

      for (const id of expectedIds) {
        const preset = AUDIO_PITCH_VARISPEED_PRESET_MAP.get(id);
        expect(preset).toBeDefined();
        expect(Object.isFrozen(preset)).toBe(true);
        expect(Object.isFrozen(preset!.config)).toBe(true);
        expect(getAudioPitchVarispeedPresetById(id)).toBe(preset);
      }

      const firstPreset = AUDIO_PITCH_VARISPEED_PRESETS[0];
      expect(firstPreset.id).toBe('slowed-tape-85');
      expect(firstPreset.config).toEqual({
        enabled: true,
        mode: 'tape-varispeed',
        semitones: -3,
        fineCents: 0,
        formantPreserve: 0.15,
        grainMs: 45,
        mix: 1.0,
      });

      expect(getAudioPitchVarispeedPresetById('__proto__')).toBe(firstPreset);
      expect(getAudioPitchVarispeedPresetById('constructor')).toBe(firstPreset);
      expect(getAudioPitchVarispeedPresetById('toString')).toBe(firstPreset);
      expect(getAudioPitchVarispeedPresetById('unknown-preset')).toBe(firstPreset);
      expect(getAudioPitchVarispeedPresetById('')).toBe(firstPreset);

      const bypass = createBypassAudioPitchVarispeedConfig();
      expect(Object.isFrozen(bypass)).toBe(true);
      expect(bypass.enabled).toBe(false);
      expect(bypass.semitones).toBe(0);
      expect(bypass.fineCents).toBe(0);
      expect(bypass.mix).toBe(0);
    });

    it('clamps hostile NaN, Infinity, out-of-range, and invalid-mode inputs safely', () => {
      const sanitized = normalizeAudioPitchVarispeedConfig({
        enabled: true,
        mode: 'malicious-mode' as unknown as AudioPitchVarispeedMode,
        semitones: Number.NaN,
        fineCents: Number.POSITIVE_INFINITY,
        formantPreserve: Number.NEGATIVE_INFINITY,
        grainMs: Number.NaN,
        mix: -0.5,
      });

      expect(Object.isFrozen(sanitized)).toBe(true);
      expect(sanitized.enabled).toBe(true);
      expect(sanitized.mode).toBe('granular-pitch');
      expect(sanitized.semitones).toBe(0);
      expect(sanitized.fineCents).toBe(0);
      expect(sanitized.formantPreserve).toBe(0.5);
      expect(sanitized.grainMs).toBe(40);
      expect(sanitized.mix).toBe(0);

      const clampedHigh = normalizeAudioPitchVarispeedConfig({
        enabled: true,
        mode: 'voice-formant',
        semitones: 48,
        fineCents: 500,
        formantPreserve: 3,
        grainMs: 999,
        mix: 5,
      });
      expect(clampedHigh.mode).toBe('voice-formant');
      expect(clampedHigh.semitones).toBe(12);
      expect(clampedHigh.fineCents).toBe(100);
      expect(clampedHigh.formantPreserve).toBe(1);
      expect(clampedHigh.grainMs).toBe(120);
      expect(clampedHigh.mix).toBe(1);

      const clampedLow = normalizeAudioPitchVarispeedConfig({
        enabled: true,
        mode: 'detune-microshift',
        semitones: -48,
        fineCents: -500,
        formantPreserve: -2,
        grainMs: 1,
        mix: -2,
      });
      expect(clampedLow.mode).toBe('detune-microshift');
      expect(clampedLow.semitones).toBe(-12);
      expect(clampedLow.fineCents).toBe(-100);
      expect(clampedLow.formantPreserve).toBe(0);
      expect(clampedLow.grainMs).toBe(15);
      expect(clampedLow.mix).toBe(0);

      expect(normalizeAudioPitchVarispeedConfig(null)).toEqual(
        createBypassAudioPitchVarispeedConfig(),
      );
      expect(normalizeAudioPitchVarispeedConfig(undefined)).toEqual(
        createBypassAudioPitchVarispeedConfig(),
      );
    });

    it('computes exact pitch ratios with finite clamping', () => {
      expect(computePitchRatio(0, 0)).toBeCloseTo(1, 8);
      expect(computePitchRatio(12, 0)).toBeCloseTo(2, 8);
      expect(computePitchRatio(-12, 0)).toBeCloseTo(0.5, 8);
      expect(computePitchRatio(-3, 0)).toBeCloseTo(Math.pow(2, -3 / 12), 8);
      expect(computePitchRatio(0, 100)).toBeCloseTo(Math.pow(2, 1 / 12), 8);
      expect(computePitchRatio(4, 5)).toBeCloseTo(Math.pow(2, 4.05 / 12), 8);
      // Hostile clamping
      expect(computePitchRatio(Number.NaN, Number.POSITIVE_INFINITY)).toBeCloseTo(1, 8);
      expect(computePitchRatio(99, 0)).toBeCloseTo(2, 8);
      expect(computePitchRatio(-99, 0)).toBeCloseTo(0.5, 8);
    });

    it('returns exact non-mutating copies on bypass, zero shift, empty buffers, or invalid sample rate', () => {
      const { left, right } = createStereoTonePair(2048, 48000, 440, 0.35);
      const leftSnapshot = new Float32Array(left);
      const rightSnapshot = new Float32Array(right);

      const bypassRes = processStereoBuffersPitchVarispeed(
        left,
        right,
        48000,
        createBypassAudioPitchVarispeedConfig(),
      );
      expect(Object.isFrozen(bypassRes)).toBe(true);
      expect(bypassRes.left).not.toBe(left);
      expect(bypassRes.right).not.toBe(right);
      expect(bypassRes.pitchRatio).toBe(1);
      expect(Array.from(bypassRes.left)).toEqual(Array.from(leftSnapshot));
      expect(Array.from(bypassRes.right)).toEqual(Array.from(rightSnapshot));

      const zeroShiftRes = processStereoBuffersPitchVarispeed(left, right, 48000, {
        enabled: true,
        mode: 'granular-pitch',
        semitones: 0,
        fineCents: 0,
        formantPreserve: 0.5,
        grainMs: 40,
        mix: 1,
      });
      expect(zeroShiftRes.pitchRatio).toBe(1);
      expect(Array.from(zeroShiftRes.left)).toEqual(Array.from(leftSnapshot));
      expect(Array.from(zeroShiftRes.right)).toEqual(Array.from(rightSnapshot));

      const emptyRes = processStereoBuffersPitchVarispeed(
        new Float32Array(0),
        new Float32Array(0),
        48000,
        getAudioPitchVarispeedPresetById('slowed-tape-85').config,
      );
      expect(emptyRes.left).toHaveLength(0);
      expect(emptyRes.right).toHaveLength(0);
      expect(emptyRes.pitchRatio).toBe(1);
      expect(emptyRes.peakAfter).toBe(0);

      const badRateRes = processStereoBuffersPitchVarispeed(
        left,
        right,
        Number.NaN,
        getAudioPitchVarispeedPresetById('bright-harmony-up').config,
      );
      expect(badRateRes.pitchRatio).toBe(1);
      expect(Array.from(badRateRes.left)).toEqual(Array.from(leftSnapshot));
      expect(Array.from(badRateRes.right)).toEqual(Array.from(rightSnapshot));
    });

    it('processes all 4 DSP modes deterministically, decorrelates detune-microshift L/R, and enforces soft safety ceiling', () => {
      const { left, right } = createStereoTonePair(8192, 48000, 330, 0.4);
      const leftSnapshot = new Float32Array(left);
      const rightSnapshot = new Float32Array(right);

      const dryCrossings = countZeroCrossings(left, 2000, 7000);

      // 1. granular-pitch (+5 st) raises frequency while preserving buffer length
      const granularA = processStereoBuffersPitchVarispeed(left, right, 48000, {
        enabled: true,
        mode: 'granular-pitch',
        semitones: 5,
        fineCents: 0,
        formantPreserve: 0.5,
        grainMs: 40,
        mix: 1,
      });
      const granularB = processStereoBuffersPitchVarispeed(left, right, 48000, {
        enabled: true,
        mode: 'granular-pitch',
        semitones: 5,
        fineCents: 0,
        formantPreserve: 0.5,
        grainMs: 40,
        mix: 1,
      });
      expect(Object.isFrozen(granularA)).toBe(true);
      expect(granularA.left).toHaveLength(8192);
      expect(granularA.right).toHaveLength(8192);
      expect(Array.from(left)).toEqual(Array.from(leftSnapshot));
      expect(Array.from(right)).toEqual(Array.from(rightSnapshot));
      expect(Array.from(granularA.left)).toEqual(Array.from(granularB.left));
      expect(countZeroCrossings(granularA.left, 2000, 7000)).toBeGreaterThan(dryCrossings * 1.15);

      // 2. tape-varispeed (slowed-tape-85: -3 st -> 0.8409x slows frequency cleanly)
      const tapeSlow = processStereoBuffersPitchVarispeed(
        left,
        right,
        48000,
        getAudioPitchVarispeedPresetById('slowed-tape-85').config,
      );
      expect(tapeSlow.left).toHaveLength(8192);
      expect(tapeSlow.pitchRatio).toBeCloseTo(Math.pow(2, -3 / 12), 3);
      expect(countZeroCrossings(tapeSlow.left, 2000, 7000)).toBeLessThan(dryCrossings * 0.92);

      // tape-varispeed sped-up (+12 st -> 2.0x) zero-pads the second half cleanly
      const tapeFast = processStereoBuffersPitchVarispeed(left, right, 48000, {
        enabled: true,
        mode: 'tape-varispeed',
        semitones: 12,
        fineCents: 0,
        formantPreserve: 0,
        grainMs: 40,
        mix: 1,
      });
      expect(tapeFast.left).toHaveLength(8192);
      expect(tapeFast.pitchRatio).toBeCloseTo(2, 4);
      expect(tapeFast.left[7000]).toBe(0);

      // 3. voice-formant differs measurably from granular-pitch at same shift due to formant tilt
      const voiceCfg = getAudioPitchVarispeedPresetById('broadcast-voice-deep').config;
      const voiceRes = processStereoBuffersPitchVarispeed(left, right, 48000, voiceCfg);
      const granularSameShift = processStereoBuffersPitchVarispeed(left, right, 48000, {
        ...voiceCfg,
        mode: 'granular-pitch',
      });
      const voiceZeroFormant = processStereoBuffersPitchVarispeed(left, right, 48000, {
        ...voiceCfg,
        formantPreserve: 0,
      });
      expect(computeRmsDiff(voiceRes.left, granularSameShift.left, 2000, 7000)).toBeGreaterThan(
        0.005,
      );
      expect(computeRmsDiff(voiceZeroFormant.left, granularSameShift.left, 2000, 7000)).toBe(0);

      // 4. detune-microshift produces opposing L/R stereo decorrelation from identical mono input
      const detuneRes = processStereoBuffersPitchVarispeed(
        left,
        right,
        48000,
        getAudioPitchVarispeedPresetById('stereo-micro-detune').config,
      );
      expect(detuneRes.left).toHaveLength(8192);
      expect(computeRmsDiff(detuneRes.left, detuneRes.right, 2000, 7000)).toBeGreaterThan(0.01);

      // 5. Soft safety limiter enforces |sample| <= 0.99 (and strictly <= 1) on hot inputs
      const hot = createStereoTonePair(2048, 48000, 440, 1.8);
      const limited = processStereoBuffersPitchVarispeed(
        hot.left,
        hot.right,
        48000,
        getAudioPitchVarispeedPresetById('bright-harmony-up').config,
      );
      expect(limited.peakAfter).toBeLessThanOrEqual(0.9901);
      for (let i = 0; i < limited.left.length; i += 1) {
        expect(Math.abs(limited.left[i])).toBeLessThanOrEqual(1);
        expect(Math.abs(limited.right[i])).toBeLessThanOrEqual(1);
      }
    });

    it('formats concise deterministic summaries for bypass and all 4 studio presets', () => {
      expect(summarizeAudioPitchVarispeedConfig(createBypassAudioPitchVarispeedConfig())).toBe(
        'Bypass (original pitch)',
      );
      expect(
        summarizeAudioPitchVarispeedConfig(
          getAudioPitchVarispeedPresetById('slowed-tape-85').config,
        ),
      ).toBe('Tape Varispeed · -3.0 st · 0.84x · Mix 100%');
      expect(
        summarizeAudioPitchVarispeedConfig(
          getAudioPitchVarispeedPresetById('broadcast-voice-deep').config,
        ),
      ).toBe('Voice Formant · -2.1 st · 0.89x · Mix 100%');
      expect(
        summarizeAudioPitchVarispeedConfig(
          getAudioPitchVarispeedPresetById('bright-harmony-up').config,
        ),
      ).toBe('Granular Pitch · +4.1 st · 1.26x · Mix 65%');
      expect(
        summarizeAudioPitchVarispeedConfig(
          getAudioPitchVarispeedPresetById('stereo-micro-detune').config,
        ),
      ).toBe('Stereo Micro-Detune · ±12¢ · 1.01x · Mix 50%');
    });
  });

  describe('2. Lazy AudioMixerPanel 100% Astryx Pitch Shifter & Tape Varispeed UI', () => {
    it('renders 4 aria-pressed presets, 4 sliders, Bypass reset, collapse toggle, and preserves single role="status" invariant', async () => {
      const onAudioPitchVarispeedChange = vi.fn();

      render(
        <ThemeProvider>
          <Suspense fallback={<div>Loading mixer...</div>}>
            <LazyAudioMixerPanel onAudioPitchVarispeedChange={onAudioPitchVarispeedChange} />
          </Suspense>
        </ThemeProvider>,
      );

      const panel = await screen.findByTestId(
        'audio-pitch-varispeed-panel',
        {},
        { timeout: 15000 },
      );
      expect(panel).toBeInTheDocument();

      // Critical invariant: AudioMixerPanel must expose exactly 1 role="status" (audio-mixer-status)
      const statusRegions = screen.getAllByRole('status');
      expect(statusRegions).toHaveLength(1);
      expect(statusRegions[0]).toHaveAttribute('data-testid', 'audio-mixer-status');

      const status = screen.getByTestId('audio-pitch-varispeed-status');
      expect(status).toHaveAttribute('aria-live', 'polite');
      expect(status.textContent).toBe('Bypass (original pitch)');

      // Select Slowed Tape (-3 st) preset
      const tapeBtn = screen.getByTestId('audio-pitch-varispeed-preset-slowed-tape-85');
      expect(tapeBtn).toHaveAttribute('aria-pressed', 'false');
      fireEvent.click(tapeBtn);

      await waitFor(() => {
        expect(tapeBtn).toHaveAttribute('aria-pressed', 'true');
        expect(status.textContent).toBe('Tape Varispeed · -3.0 st · 0.84x · Mix 100%');
      });
      expect(onAudioPitchVarispeedChange).toHaveBeenCalled();

      // Adjust all 4 sliders
      fireEvent.change(screen.getByTestId('audio-pitch-varispeed-semitones-slider'), {
        target: { value: '3.5' },
      });
      expect(tapeBtn).toHaveAttribute('aria-pressed', 'false');
      expect(status.textContent).toContain('+3.5 st');

      fireEvent.change(screen.getByTestId('audio-pitch-varispeed-fine-slider'), {
        target: { value: '20' },
      });
      expect(status.textContent).toContain('+3.7 st');

      fireEvent.change(screen.getByTestId('audio-pitch-varispeed-formant-slider'), {
        target: { value: '75' },
      });

      fireEvent.change(screen.getByTestId('audio-pitch-varispeed-mix-slider'), {
        target: { value: '80' },
      });
      expect(status.textContent).toContain('Mix 80%');

      expect(onAudioPitchVarispeedChange).toHaveBeenLastCalledWith(
        expect.objectContaining({
          enabled: true,
          semitones: 3.5,
          fineCents: 20,
          formantPreserve: 0.75,
          mix: 0.8,
        }),
        'Tape Varispeed · +3.7 st · 1.24x · Mix 80%',
      );

      // Switch to Stereo Micro-Detune preset
      const detuneBtn = screen.getByTestId('audio-pitch-varispeed-preset-stereo-micro-detune');
      fireEvent.click(detuneBtn);
      expect(detuneBtn).toHaveAttribute('aria-pressed', 'true');
      expect(status.textContent).toBe('Stereo Micro-Detune · ±12¢ · 1.01x · Mix 50%');

      // Bypass reset
      fireEvent.click(screen.getByTestId('audio-pitch-varispeed-reset'));
      expect(detuneBtn).toHaveAttribute('aria-pressed', 'false');
      expect(status.textContent).toBe('Bypass (original pitch)');

      // Collapse & expand toggle
      const collapseBtn = screen.getByTestId('audio-pitch-varispeed-collapse-toggle');
      expect(collapseBtn).toHaveAttribute('aria-expanded', 'true');
      fireEvent.click(collapseBtn);
      expect(collapseBtn).toHaveAttribute('aria-expanded', 'false');
      expect(
        screen.queryByTestId('audio-pitch-varispeed-semitones-slider'),
      ).not.toBeInTheDocument();

      fireEvent.click(collapseBtn);
      expect(collapseBtn).toHaveAttribute('aria-expanded', 'true');
      expect(screen.getByTestId('audio-pitch-varispeed-semitones-slider')).toBeInTheDocument();
    });
  });

  describe('3. Upgraded Standalone Tools (FrameAtTimeTool & EveryNthFrameTool)', () => {
    beforeEach(() => {
      const dummyFile = new File([new Uint8Array([0, 1, 2, 3])], 'pitch-varispeed-test.mp4', {
        type: 'video/mp4',
      });
      useVideoStore.getState().setFile(dummyFile, {
        url: 'blob:mock-pitch-varispeed-test',
        duration: 45,
        width: 1920,
        height: 1080,
        size: 8192,
        name: 'pitch-varispeed-test.mp4',
      });
    });

    it('freezes 4 presets and exposes ReadonlyMap-backed getLiveStatus on FrameAtTimeTool and EveryNthFrameTool', () => {
      const frameAtTime = COMBINE_EXTRACT_CONFIGS.FrameAtTimeTool;
      const everyNth = COMBINE_EXTRACT_CONFIGS.EveryNthFrameTool;

      for (const tool of [frameAtTime, everyNth]) {
        expect(tool.presets).toHaveLength(4);
        expect(Object.isFrozen(tool.presets)).toBe(true);
        for (const preset of tool.presets!) {
          expect(Object.isFrozen(preset)).toBe(true);
          expect(Object.isFrozen(preset.values)).toBe(true);
        }
        expect(typeof tool.getLiveStatus).toBe('function');
      }

      // FrameAtTimeTool live status + prototype-safe fallback
      expect(
        frameAtTime.getLiveStatus!(buildToolParams(frameAtTime, { time: 3, format: 'png' }), MOCK_CTX),
      ).toBe('Frame at Time · PNG (Lossless) · Intro Hook (3.0s)');
      expect(
        frameAtTime.getLiveStatus!(
          buildToolParams(frameAtTime, { time: 30, format: 'jpg' }),
          MOCK_CTX,
        ),
      ).toBe('Frame at Time · JPEG (Compact) · Chapter Cue (30.0s)');
      expect(
        frameAtTime.getLiveStatus!(
          buildToolParams(frameAtTime, { time: Number.NaN, format: '__proto__' }),
          MOCK_CTX,
        ),
      ).toBe('Frame at Time · PNG (Lossless) · Opening Still (1.0s)');

      // EveryNthFrameTool live status + prototype-safe fallback
      expect(
        everyNth.getLiveStatus!(
          buildToolParams(everyNth, { n: 5, format: 'png', width: 0 }),
          MOCK_CTX,
        ),
      ).toBe('Every Nth Frame · Every 5 frames (Dense Motion Study) · PNG (Lossless) · Original Resolution');
      expect(
        everyNth.getLiveStatus!(
          buildToolParams(everyNth, { n: 30, format: 'jpg', width: 1280 }),
          MOCK_CTX,
        ),
      ).toBe(
        'Every Nth Frame · Every 30 frames (Compact Social Pack) · JPEG (Compact) · HD Thumbnail 1280px',
      );
      expect(
        everyNth.getLiveStatus!(
          buildToolParams(everyNth, { n: 60, format: 'constructor', width: 960 }),
          MOCK_CTX,
        ),
      ).toBe('Every Nth Frame · Every 60 frames (Fast Overview ZIP) · PNG (Lossless) · 960px width');

      // Preserved buildArgs & validate contracts
      const frameArgs = frameAtTime.buildArgs({ time: 3, format: 'png' }, 'mp4', MOCK_CTX);
      expect(frameArgs.outputFileName).toBe('frame_at_30.png');
      expect(frameAtTime.validate!({ time: -1, format: 'png' }, MOCK_CTX)).toBe(
        'Timestamp cannot be negative.',
      );

      const nthArgs = everyNth.buildArgs({ n: 15, format: 'jpg', width: 1280 }, 'mp4', MOCK_CTX);
      expect(nthArgs.outputFileName).toBe('every_15th_frames.zip');
      expect(nthArgs.outputPattern?.ext).toBe('jpg');
    });

    it('renders FrameAtTimeTool and EveryNthFrameTool interactively with aria-pressed presets and live status', () => {
      const { unmount } = render(
        <ThemeProvider>
          <MemoryRouter>
            <GenericFilterTool config={COMBINE_EXTRACT_CONFIGS.FrameAtTimeTool} />
          </MemoryRouter>
        </ThemeProvider>,
      );

      const hookBtn = screen.getByRole('button', { name: 'Intro Hook 3.0s (PNG)' });
      fireEvent.click(hookBtn);
      expect(hookBtn).toHaveAttribute('aria-pressed', 'true');
      expect(
        screen.getByText(/Frame at Time · PNG \(Lossless\) · Intro Hook \(3\.0s\)/),
      ).toBeInTheDocument();
      unmount();

      render(
        <ThemeProvider>
          <MemoryRouter>
            <GenericFilterTool config={COMBINE_EXTRACT_CONFIGS.EveryNthFrameTool} />
          </MemoryRouter>
        </ThemeProvider>,
      );

      const socialBtn = screen.getByRole('button', {
        name: 'Compact Social Pack (Every 30th · JPG)',
      });
      fireEvent.click(socialBtn);
      expect(socialBtn).toHaveAttribute('aria-pressed', 'true');
      expect(
        screen.getByText(
          /Every Nth Frame · Every 30 frames \(Compact Social Pack\) · JPEG \(Compact\) · HD Thumbnail 1280px/,
        ),
      ).toBeInTheDocument();
    });
  });
});
