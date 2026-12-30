import { Suspense, useState } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import {
  buildCaptionOverlayStyles,
  CAPTION_STYLE_PRESET_MAP,
  CAPTION_STYLE_PRESETS,
  getCaptionStylePreset,
  resolveActiveKaraokeWordIndex,
} from '@/lib/captionStyleEngine';
import {
  dbToLinearGain,
  evaluateLoudnessCompliance,
  getLoudnessStandard,
  LOUDNESS_STANDARD_MAP,
  LOUDNESS_STANDARDS,
} from '@/lib/loudnessCompliance';
import { DEFAULT_CAPTION_STYLE, type CaptionStyle } from '@/lib/captionStyles';
import { LazyAudioMixerPanel, LazyCaptionPropertiesPanel } from '@/components/editor/lazyPanels';
import { TEXT_CAPTIONS_CONFIGS } from '@/lib/toolConfigs/textCaptions';
import { useEditorStore } from '@/stores/editorStore';

function ControlledCaptionPanelHarness() {
  const [style, setStyle] = useState<CaptionStyle>(DEFAULT_CAPTION_STYLE);
  return (
    <Suspense fallback={<div>Loading caption panel…</div>}>
      <LazyCaptionPropertiesPanel style={style} onChange={setStyle} onClose={() => {}} />
    </Suspense>
  );
}

describe('Wave 78 — Karaoke Word-Highlight Captions, Broadcast Loudness Compliance & Tool Upgrades', () => {
  beforeEach(() => {
    useEditorStore.getState().resetProject();
  });

  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
  });

  describe('1. Karaoke Word-Highlight Caption Burn-In Styling Engine', () => {
    it('exports 4 frozen curated presets and a ReadonlyMap with safe fallback', () => {
      expect(Object.isFrozen(CAPTION_STYLE_PRESETS)).toBe(true);
      expect(CAPTION_STYLE_PRESETS).toHaveLength(4);
      expect(CAPTION_STYLE_PRESET_MAP.size).toBe(4);

      const ids = CAPTION_STYLE_PRESETS.map((p) => p.id);
      expect(ids).toEqual([
        'hormozi-bold-pop',
        'broadcast-lower-third',
        'minimal-cinema',
        'neon-karaoke',
      ]);

      for (const preset of CAPTION_STYLE_PRESETS) {
        expect(Object.isFrozen(preset)).toBe(true);
        expect(CAPTION_STYLE_PRESET_MAP.get(preset.id)).toBe(preset);
        expect(getCaptionStylePreset(preset.id)).toBe(preset);
      }

      expect(getCaptionStylePreset('hormozi-bold-pop').activeWordColor).toBe('#facc15');
      expect(getCaptionStylePreset('broadcast-lower-third').activeWordColor).toBe('#38bdf8');
      expect(getCaptionStylePreset('minimal-cinema').activeWordColor).toBe('#fde68a');
      expect(getCaptionStylePreset('neon-karaoke').activeWordColor).toBe('#22d3ee');

      // Unknown / untrusted IDs fall back safely to hormozi-bold-pop
      expect(getCaptionStylePreset('__proto__').id).toBe('hormozi-bold-pop');
      expect(getCaptionStylePreset('nonexistent').id).toBe('hormozi-bold-pop');
    });

    it('resolves active karaoke word index cleanly across boundaries, overlaps, unsorted & invalid inputs', () => {
      const words = [
        { text: 'Privacy', startTime: 0.5, endTime: 1.0 },
        { text: 'first', startTime: 1.0, endTime: 1.6 },
        { text: 'editing', startTime: 1.6, endTime: 2.4 },
      ];

      // Empty & non-finite inputs
      expect(resolveActiveKaraokeWordIndex([], 1.0)).toBe(-1);
      expect(resolveActiveKaraokeWordIndex(words, Number.NaN)).toBe(-1);
      expect(resolveActiveKaraokeWordIndex(words, Number.POSITIVE_INFINITY)).toBe(-1);
      expect(resolveActiveKaraokeWordIndex(words, Number.NEGATIVE_INFINITY)).toBe(-1);

      // Before first word and after last word
      expect(resolveActiveKaraokeWordIndex(words, 0.0)).toBe(-1);
      expect(resolveActiveKaraokeWordIndex(words, 0.49)).toBe(-1);
      expect(resolveActiveKaraokeWordIndex(words, 2.41)).toBe(-1);

      // Exact boundaries & midpoints
      expect(resolveActiveKaraokeWordIndex(words, 0.5)).toBe(0);
      expect(resolveActiveKaraokeWordIndex(words, 0.75)).toBe(0);
      expect(resolveActiveKaraokeWordIndex(words, 1.0)).toBe(1);
      expect(resolveActiveKaraokeWordIndex(words, 1.6)).toBe(2);
      expect(resolveActiveKaraokeWordIndex(words, 2.4)).toBe(2);

      // Unsorted and overlapping word timings
      const unsortedOverlapping = [
        { text: 'late', startTime: 2.0, endTime: 3.0 },
        { text: 'early', startTime: 0.0, endTime: 1.5 },
        { text: 'overlap', startTime: 1.0, endTime: 2.5 },
        { text: 'bad', startTime: Number.NaN, endTime: 2.0 },
      ];
      expect(resolveActiveKaraokeWordIndex(unsortedOverlapping, 0.5)).toBe(1);
      expect(resolveActiveKaraokeWordIndex(unsortedOverlapping, 1.2)).toBe(2);
      expect(resolveActiveKaraokeWordIndex(unsortedOverlapping, 2.2)).toBe(0);
    });

    it('builds sanitized overlay CSS descriptors with clamped fontSizePx and safe hex colors', () => {
      const clampedHigh = buildCaptionOverlayStyles('hormozi-bold-pop', {
        fontSizePx: 999,
        activeWordColor: 'javascript:alert(1)',
      });
      expect(clampedHigh.containerStyle.fontSize).toBe('120px');
      expect(clampedHigh.activeWordStyle.color).toBe('#facc15');
      expect(clampedHigh.summary).toContain('Hormozi Bold Pop');
      expect(clampedHigh.summary).toContain('120px');
      expect(clampedHigh.summary).toContain('#facc15');

      const clampedLow = buildCaptionOverlayStyles('broadcast-lower-third', {
        fontSizePx: 2,
        activeWordColor: '#38BDF8',
      });
      expect(clampedLow.containerStyle.fontSize).toBe('12px');
      expect(clampedLow.activeWordStyle.color).toBe('#38bdf8');
      expect(clampedLow.containerStyle.textTransform).toBe('none');

      const nanFallback = buildCaptionOverlayStyles('neon-karaoke', {
        fontSizePx: Number.NaN,
        activeWordColor: '#ff00ff',
      });
      expect(nanFallback.containerStyle.fontSize).toBe('36px');
      expect(nanFallback.activeWordStyle.color).toBe('#ff00ff');
      expect(String(nanFallback.activeWordStyle.textShadow)).toContain('#ff00ff');
    });
  });

  describe('2. Broadcast Loudness Compliance & Auto-Normalization Engine', () => {
    it('exports 4 frozen broadcast/streaming standards with ReadonlyMap lookup', () => {
      expect(Object.isFrozen(LOUDNESS_STANDARDS)).toBe(true);
      expect(LOUDNESS_STANDARDS).toHaveLength(4);
      expect(LOUDNESS_STANDARD_MAP.size).toBe(4);

      expect(getLoudnessStandard('youtube').targetLufs).toBe(-14.0);
      expect(getLoudnessStandard('podcast').targetLufs).toBe(-16.0);
      expect(getLoudnessStandard('ebu-r128').targetLufs).toBe(-23.0);
      expect(getLoudnessStandard('ebu-r128').toleranceLu).toBe(0.5);
      expect(getLoudnessStandard('atsc-a85').targetLufs).toBe(-24.0);
      expect(getLoudnessStandard('atsc-a85').maxTruePeakDbtp).toBe(-2.0);
      expect(getLoudnessStandard('unknown-std').id).toBe('youtube');
    });

    it('evaluates pass, too-loud, too-quiet, peak-exceeded, gain clamping & NaN safety', () => {
      // Pass
      const pass = evaluateLoudnessCompliance(-14.2, -1.8, 'youtube');
      expect(pass.compliant).toBe(true);
      expect(pass.status).toBe('pass');
      expect(pass.gainAdjustmentDb).toBe(0);
      expect(pass.peakHeadroomDb).toBe(0.8);
      expect(pass.summary).toContain('PASS');

      // Too loud
      const tooLoud = evaluateLoudnessCompliance(-18.0, -3.0, 'ebu-r128');
      expect(tooLoud.compliant).toBe(false);
      expect(tooLoud.status).toBe('too-loud');
      expect(tooLoud.gainAdjustmentDb).toBe(-5.0);
      expect(tooLoud.summary).toContain('TOO LOUD');

      // Too quiet — limited by peak headroom
      const quietPeakLimited = evaluateLoudnessCompliance(-22.0, -3.0, 'youtube');
      expect(quietPeakLimited.compliant).toBe(false);
      expect(quietPeakLimited.status).toBe('too-quiet');
      expect(quietPeakLimited.peakHeadroomDb).toBe(2.0);
      expect(quietPeakLimited.gainAdjustmentDb).toBe(2.0);

      // Peak exceeded even when LUFS is within tolerance
      const peakExceeded = evaluateLoudnessCompliance(-24.0, -0.5, 'atsc-a85');
      expect(peakExceeded.compliant).toBe(false);
      expect(peakExceeded.status).toBe('peak-exceeded');
      expect(peakExceeded.peakHeadroomDb).toBe(-1.5);
      expect(peakExceeded.gainAdjustmentDb).toBe(-1.5);
      expect(peakExceeded.summary).toContain('PEAK EXCEEDED');

      // Gain clamping to [-24, +24]
      const extremeQuiet = evaluateLoudnessCompliance(-60.0, -50.0, 'youtube');
      expect(extremeQuiet.gainAdjustmentDb).toBe(24);

      const extremeLoud = evaluateLoudnessCompliance(0.0, 12.0, 'atsc-a85');
      expect(extremeLoud.gainAdjustmentDb).toBe(-24);

      // NaN / Infinity safety
      const nanResult = evaluateLoudnessCompliance(Number.NaN, Number.POSITIVE_INFINITY, 'podcast');
      expect(Number.isFinite(nanResult.gainAdjustmentDb)).toBe(true);
      expect(Number.isFinite(nanResult.peakHeadroomDb)).toBe(true);
      expect(nanResult.compliant).toBe(true);
      expect(nanResult.status).toBe('pass');

      // dbToLinearGain sanity
      expect(dbToLinearGain(0)).toBe(1);
      expect(dbToLinearGain(Number.NaN)).toBe(1);
      expect(dbToLinearGain(6)).toBeCloseTo(1.995, 2);
    });
  });

  describe('3. Lazy CaptionPropertiesPanel & AudioMixerPanel UI Wiring', () => {
    it('renders 4 aria-pressed Burn-In Caption Style presets and polite role="status" readout in LazyCaptionPropertiesPanel', async () => {
      render(<ControlledCaptionPanelHarness />);

      await waitFor(() => {
        expect(screen.getByTestId('caption-burnin-preset-hormozi-bold-pop')).toBeInTheDocument();
      });

      const hormoziBtn = screen.getByTestId('caption-burnin-preset-hormozi-bold-pop');
      const broadcastBtn = screen.getByTestId('caption-burnin-preset-broadcast-lower-third');
      const cinemaBtn = screen.getByTestId('caption-burnin-preset-minimal-cinema');
      const neonBtn = screen.getByTestId('caption-burnin-preset-neon-karaoke');

      expect(hormoziBtn).toHaveAttribute('aria-pressed', 'true');
      expect(broadcastBtn).toHaveAttribute('aria-pressed', 'false');
      expect(cinemaBtn).toHaveAttribute('aria-pressed', 'false');
      expect(neonBtn).toHaveAttribute('aria-pressed', 'false');

      fireEvent.click(neonBtn);
      await waitFor(() => {
        expect(neonBtn).toHaveAttribute('aria-pressed', 'true');
      });
      expect(hormoziBtn).toHaveAttribute('aria-pressed', 'false');

      const status = screen.getByTestId('caption-burnin-status');
      expect(status).toHaveAttribute('role', 'status');
      expect(status).toHaveAttribute('aria-live', 'polite');
      expect(status).toHaveTextContent(/Neon Karaoke/i);
      expect(status).toHaveTextContent(/#22d3ee/i);
    });

    it('renders Loudness Compliance targets, live badge, and 1-Click Normalize in LazyAudioMixerPanel', async () => {
      render(
        <Suspense fallback={<div>Loading mixer…</div>}>
          <LazyAudioMixerPanel />
        </Suspense>,
      );

      await waitFor(() => {
        expect(screen.getByTestId('audio-mixer-panel')).toBeInTheDocument();
      });
      await act(async () => {
        await new Promise((resolve) => setTimeout(resolve, 0));
      });

      const youtubeBtn = screen.getByTestId('loudness-standard-youtube');
      const ebuBtn = screen.getByTestId('loudness-standard-ebu-r128');
      const normalizeBtn = screen.getByTestId('mixer-normalize-button');
      const badge = screen.getByTestId('loudness-compliance-badge');

      expect(youtubeBtn).toHaveAttribute('aria-pressed', 'true');
      expect(ebuBtn).toHaveAttribute('aria-pressed', 'false');
      // Default track volume 1.0 estimates -18.0 LUFS → TOO QUIET for YouTube (-14.0 LUFS)
      expect(badge).toHaveTextContent(/YouTube \/ Streaming/);
      expect(badge).toHaveTextContent(/TOO QUIET/);

      // Switch to EBU R128 (-23.0 LUFS) → TOO LOUD, then 1-Click Normalize
      fireEvent.click(ebuBtn);
      await waitFor(() => {
        expect(ebuBtn).toHaveAttribute('aria-pressed', 'true');
      });
      expect(badge).toHaveTextContent(/Broadcast EBU R128/);
      expect(badge).toHaveTextContent(/TOO LOUD/);
      expect(normalizeBtn).not.toBeDisabled();

      const beforeVolume = useEditorStore.getState().tracks.find((t) => t.id === 'a1')?.volume ?? 1;
      fireEvent.click(normalizeBtn);

      await waitFor(() => {
        const afterVolume = useEditorStore.getState().tracks.find((t) => t.id === 'a1')?.volume ?? 1;
        expect(afterVolume).toBeLessThan(beforeVolume);
      });
      expect(badge).toHaveTextContent(/PASS/);
      expect(useEditorStore.getState().past.length).toBe(1);
    });
  });

  describe('4. Standalone Tool Upgrades (KaraokeCaptionsTool & AutoCaptionStyleTool)', () => {
    const mockCtx = {
      duration: 15,
      width: 1920,
      height: 1080,
      extraVideoCount: 0,
      extraVideoNames: [] as string[],
      hasExtraFile: false,
      hasAudio: true,
    };

    it('provides 4 curated presets and ReadonlyMap-backed getLiveStatus on KaraokeCaptionsTool', () => {
      const tool = TEXT_CAPTIONS_CONFIGS.KaraokeCaptionsTool;
      expect(tool.presets).toHaveLength(4);
      expect(typeof tool.getLiveStatus).toBe('function');

      const defaultStatus = tool.getLiveStatus?.(
        {
          text: 'Privacy first browser video editing',
          wordDur: 0.6,
          size: 56,
          position: 'bottom-center',
          activeColor: '#facc15',
        },
        mockCtx,
      );
      expect(defaultStatus).toContain('5 words');
      expect(defaultStatus).toContain('0.6s/word (3.0s)');
      expect(defaultStatus).toContain('56px');
      expect(defaultStatus).toContain('Bottom Center');
      expect(defaultStatus).toContain('#facc15');

      const presetStatus = tool.getLiveStatus?.(
        {
          text: 'Ship fast',
          ...tool.presets?.[1]?.values,
        },
        mockCtx,
      );
      expect(presetStatus).toContain('2 words');
      expect(presetStatus).toContain('#22d3ee');
    });

    it('provides 4 curated presets and ReadonlyMap-backed getLiveStatus on AutoCaptionStyleTool', () => {
      const tool = TEXT_CAPTIONS_CONFIGS.AutoCaptionStyleTool;
      expect(tool.presets).toHaveLength(4);
      expect(typeof tool.getLiveStatus).toBe('function');

      const tiktokStatus = tool.getLiveStatus?.(
        {
          style: 'tiktok',
          size: 58,
          crf: 20,
        },
        mockCtx,
      );
      expect(tiktokStatus).toContain('TikTok Bold Yellow');
      expect(tiktokStatus).toContain('58px');
      expect(tiktokStatus).toContain('CRF 20');

      const fallbackStatus = tool.getLiveStatus?.(
        {
          style: '__proto__',
          size: 40,
          crf: 18,
        },
        mockCtx,
      );
      expect(fallbackStatus).toContain('TikTok Bold Yellow');
      expect(fallbackStatus).toContain('40px');
    });
  });
});
