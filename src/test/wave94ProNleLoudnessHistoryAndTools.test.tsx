import { describe, it, expect, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor, act } from '@testing-library/react';
import { Suspense, lazy } from 'react';
import { MemoryRouter } from 'react-router-dom';
import {
  FLOOR_DBTP,
  FLOOR_LUFS,
  LOUDNESS_HISTORY_TARGETS,
  LOUDNESS_HISTORY_TARGET_MAP,
  analyzeMultiTrackLoudnessHistory,
  buildLoudnessSparklineSvg,
  detectTruePeakHotspots,
  formatLoudnessTimecode,
  getLoudnessHistoryTarget,
  type LoudnessClipInput,
  type LoudnessTrackInput,
} from '@/lib/loudnessHistoryEngine';
import { TEXT_CAPTIONS_CONFIGS } from '@/lib/toolConfigs/textCaptions';
import GenericFilterTool, {
  type BuildArgsContext,
  type FilterToolConfig,
  type ParamRecord,
} from '@/components/tools/GenericFilterTool';
import { useEditorStore, type Clip } from '@/stores/editorStore';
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

function makeClip(overrides: Partial<Clip> & { id: string; trackId: string }): Clip {
  return {
    type: 'audio',
    label: 'Audio Clip',
    sourceFileId: 'src-1',
    sourceFileName: 'voice.wav',
    trimStart: 0,
    trimEnd: 0,
    startOnTimeline: 0,
    duration: 5,
    filters: [],
    color: '#10b981',
    volume: 1,
    muted: false,
    speed: 1,
    opacity: 1,
    transform: { x: 0, y: 0, scale: 1, rotation: 0, flipH: false, flipV: false },
    fadeIn: 0,
    fadeOut: 0,
    ...overrides,
  };
}

describe('Wave 94 — Pro-NLE Phase 29: Multi-Track Audio Loudness Graph & True-Peak History Analyzer + 2 Standalone Tool Upgrades', () => {
  beforeEach(() => {
    useEditorStore.getState().resetProject();
  });

  describe('1. loudnessHistoryEngine.ts — sampling, LRA, true-peak hotspots & SVG sparkline', () => {
    it('exports deeply frozen loudness targets and safe ReadonlyMap fallback', () => {
      expect(Object.isFrozen(LOUDNESS_HISTORY_TARGETS)).toBe(true);
      expect(LOUDNESS_HISTORY_TARGETS).toHaveLength(4);
      for (const t of LOUDNESS_HISTORY_TARGETS) {
        expect(Object.isFrozen(t)).toBe(true);
        expect(LOUDNESS_HISTORY_TARGET_MAP.get(t.id)).toBe(t);
      }

      expect(getLoudnessHistoryTarget('youtube').targetLufs).toBe(-14);
      expect(getLoudnessHistoryTarget('youtube').truePeakCeilingDbtp).toBe(-1);
      expect(getLoudnessHistoryTarget('ebu-r128').targetLufs).toBe(-23);
      expect(getLoudnessHistoryTarget('podcast').targetLufs).toBe(-16);
      expect(getLoudnessHistoryTarget('podcast').truePeakCeilingDbtp).toBe(-1.5);
      expect(getLoudnessHistoryTarget('atsc-a85').targetLufs).toBe(-24);
      expect(getLoudnessHistoryTarget('atsc-a85').truePeakCeilingDbtp).toBe(-2);
      expect(getLoudnessHistoryTarget('unknown-standard').id).toBe('youtube');
      expect(getLoudnessHistoryTarget(null).id).toBe('youtube');
    });

    it('samples Momentary (400ms) & Short-Term (3s) LUFS + True-Peak across multi-track clips and computes LRA', () => {
      const tracks: LoudnessTrackInput[] = [
        { id: 'a1', type: 'audio', muted: false, solo: false, volume: 1 },
        { id: 'a2', type: 'audio', muted: false, solo: false, volume: 1 },
        { id: 'a3-muted', type: 'audio', muted: true, solo: false, volume: 2 },
      ];
      // Dynamic range: quiet dialogue [0..6s] followed by loud chorus [6..12s]
      const clips: LoudnessClipInput[] = [
        { id: 'c1', trackId: 'a1', startOnTimeline: 0, duration: 6, volume: 0.35 },
        { id: 'c2', trackId: 'a1', startOnTimeline: 6, duration: 6, volume: 1.0 },
        { id: 'c3', trackId: 'a2', startOnTimeline: 8, duration: 4, volume: 0.5 },
        { id: 'c-muted', trackId: 'a3-muted', startOnTimeline: 0, duration: 12, volume: 3 },
      ];

      const analysis = analyzeMultiTrackLoudnessHistory(tracks, clips, {
        targetId: 'youtube',
        intervalSec: 0.5,
      });

      expect(Object.isFrozen(analysis)).toBe(true);
      expect(Object.isFrozen(analysis.samples)).toBe(true);
      expect(Object.isFrozen(analysis.hotspots)).toBe(true);
      expect(analysis.durationSec).toBe(12);
      expect(analysis.intervalSec).toBe(0.5);
      expect(analysis.samples.length).toBeGreaterThanOrEqual(20);

      for (const s of analysis.samples) {
        expect(Object.isFrozen(s)).toBe(true);
        expect(Number.isFinite(s.timeSec)).toBe(true);
        expect(s.momentaryLufs).toBeGreaterThanOrEqual(FLOOR_LUFS);
        expect(s.momentaryLufs).toBeLessThanOrEqual(0);
        expect(s.shortTermLufs).toBeGreaterThanOrEqual(FLOOR_LUFS);
        expect(s.shortTermLufs).toBeLessThanOrEqual(0);
        expect(s.truePeakDbtp).toBeGreaterThanOrEqual(FLOOR_DBTP);
        expect(s.truePeakDbtp).toBeLessThanOrEqual(12);
      }

      // Dynamic material should have positive LRA (> 2 LU)
      expect(analysis.lraLu).toBeGreaterThan(2);
      expect(analysis.integratedLufs).toBeGreaterThan(-30);
      expect(analysis.integratedLufs).toBeLessThan(-10);
      expect(analysis.maxMomentaryLufs).toBeGreaterThanOrEqual(analysis.maxShortTermLufs - 0.1);
      expect(analysis.complianceStatus).toBe('PASS');
    });

    it('detects and ranks true-peak clipping hotspots with exact timecodes and overshoot dB delta across ceilings', () => {
      const tracks: LoudnessTrackInput[] = [
        { id: 'a1', type: 'audio', volume: 1 },
      ];
      // Two loud bursts: moderate hotspot [1..2.5s] and worse hotspot [6..7.5s]
      const clips: LoudnessClipInput[] = [
        { id: 'quiet', trackId: 'a1', startOnTimeline: 0, duration: 10, volume: 0.5 },
        { id: 'burst-1', trackId: 'a1', startOnTimeline: 1, duration: 1.5, volume: 1.9 },
        { id: 'burst-2', trackId: 'a1', startOnTimeline: 6, duration: 1.5, volume: 2.8 },
      ];

      const ytAnalysis = analyzeMultiTrackLoudnessHistory(tracks, clips, {
        targetId: 'youtube', // -1.0 dBTP ceiling
        intervalSec: 0.5,
      });

      expect(ytAnalysis.complianceStatus).toBe('TRUE_PEAK_CLIP');
      expect(ytAnalysis.hotspots.length).toBe(2);

      // Worst hotspot ranked first (burst-2 around 6s)
      const worst = ytAnalysis.hotspots[0];
      const second = ytAnalysis.hotspots[1];
      expect(Object.isFrozen(worst)).toBe(true);
      expect(worst.overshootDb).toBeGreaterThan(second.overshootDb);
      expect(worst.startSec).toBeGreaterThanOrEqual(5.5);
      expect(worst.startSec).toBeLessThanOrEqual(6.5);
      expect(worst.startTimecode).toBe(formatLoudnessTimecode(worst.startSec));
      expect(worst.endTimecode).toBe(formatLoudnessTimecode(worst.endSec));
      expect(worst.maxTruePeakDbtp).toBeGreaterThan(-1.0);

      // Stricter ATSC A/85 ceiling (-2.0 dBTP) reports larger overshoot delta
      const atscAnalysis = analyzeMultiTrackLoudnessHistory(tracks, clips, {
        targetId: 'atsc-a85',
        intervalSec: 0.5,
      });
      expect(atscAnalysis.hotspots[0].overshootDb).toBeGreaterThan(worst.overshootDb);

      // OVER_TARGET when integrated LUFS exceeds target but true peak stays under ceiling
      const overTargetAnalysis = analyzeMultiTrackLoudnessHistory(
        tracks,
        [{ id: 'loud-flat', trackId: 'a1', startOnTimeline: 0, duration: 6, volume: 1.0, baseLufs: -15, crestFactorDb: 5 }],
        { targetId: 'ebu-r128', intervalSec: 0.5 },
      );
      expect(overTargetAnalysis.complianceStatus).toBe('OVER_TARGET');
      expect(overTargetAnalysis.hotspots).toHaveLength(0);
    });

    it('generates deterministic, finite-clamped SVG sparkline paths and handles edge cases safely', () => {
      const tracks: LoudnessTrackInput[] = [{ id: 'a1', type: 'audio', volume: 1 }];
      const clips: LoudnessClipInput[] = [
        { id: 'c1', trackId: 'a1', startOnTimeline: 0, duration: 4, volume: 2.2 },
      ];
      const analysis = analyzeMultiTrackLoudnessHistory(tracks, clips, {
        targetId: 'youtube',
        intervalSec: 0.5,
      });

      const svgA = buildLoudnessSparklineSvg(analysis.samples, {
        width: 300,
        height: 60,
        targetLufs: -14,
      });
      const svgB = buildLoudnessSparklineSvg(analysis.samples, {
        width: 300,
        height: 60,
        targetLufs: -14,
      });

      expect(Object.isFrozen(svgA)).toBe(true);
      expect(svgA.shortTermPath).toBe(svgB.shortTermPath);
      expect(svgA.shortTermPath.startsWith('M')).toBe(true);
      expect(svgA.areaPath.endsWith('Z')).toBe(true);
      expect(svgA.shortTermPath).not.toContain('NaN');
      expect(svgA.shortTermPath).not.toContain('Infinity');
      expect(svgA.targetLineY).toBeGreaterThanOrEqual(0);
      expect(svgA.targetLineY).toBeLessThanOrEqual(60);
      expect(svgA.hotspotMarkers.length).toBeGreaterThan(0);

      for (const pt of svgA.points) {
        expect(pt.x).toBeGreaterThanOrEqual(0);
        expect(pt.x).toBeLessThanOrEqual(300);
        expect(pt.y).toBeGreaterThanOrEqual(0);
        expect(pt.y).toBeLessThanOrEqual(60);
      }

      // Empty / zero-duration / NaN / Infinity inputs
      const emptyAnalysis = analyzeMultiTrackLoudnessHistory([], []);
      expect(emptyAnalysis.samples).toEqual([]);
      expect(emptyAnalysis.hotspots).toEqual([]);
      expect(emptyAnalysis.integratedLufs).toBe(FLOOR_LUFS);
      expect(emptyAnalysis.lraLu).toBe(0);
      expect(emptyAnalysis.complianceStatus).toBe('PASS');

      const nanAnalysis = analyzeMultiTrackLoudnessHistory(
        [{ id: 'a1', type: 'audio', volume: Number.NaN, dspGainDb: Number.POSITIVE_INFINITY }],
        [
          {
            id: 'bad',
            trackId: 'a1',
            startOnTimeline: Number.NaN,
            duration: Number.POSITIVE_INFINITY,
            volume: Number.NEGATIVE_INFINITY,
          },
          {
            id: 'zero',
            trackId: 'a1',
            startOnTimeline: 0,
            duration: 0,
            volume: 1,
          },
        ],
        { intervalSec: Number.NaN, truePeakCeilingDbtp: Number.NaN },
      );
      expect(nanAnalysis.samples).toEqual([]);
      expect(Number.isFinite(nanAnalysis.integratedLufs)).toBe(true);
      expect(Number.isFinite(nanAnalysis.lraLu)).toBe(true);

      const emptySvg = buildLoudnessSparklineSvg([], {
        width: Number.NaN,
        height: Number.NEGATIVE_INFINITY,
        targetLufs: Number.NaN,
      });
      expect(emptySvg.shortTermPath).toBe('');
      expect(Number.isFinite(emptySvg.targetLineY)).toBe(true);

      expect(detectTruePeakHotspots([], Number.NaN)).toEqual([]);
    });
  });

  describe('2. Lazy AudioMixerPanel — Loudness History Graph, Target Switching & Hotspot Seek', () => {
    it('renders SVG loudness history graph, switches broadcast targets, and jumps playhead to worst hotspot with 0 duplicate role=status', async () => {
      useEditorStore.setState({
        playhead: 0,
        clips: {
          c1: makeClip({ id: 'c1', trackId: 'a1', startOnTimeline: 0, duration: 4, volume: 0.6 }),
          c2: makeClip({ id: 'c2', trackId: 'a1', startOnTimeline: 5, duration: 3, volume: 2.5 }),
        },
      });

      render(
        <Suspense fallback={<div>Loading mixer…</div>}>
          <LazyAudioMixerPanel />
        </Suspense>,
      );

      await waitFor(() => {
        expect(screen.getByTestId('loudness-history-panel')).toBeInTheDocument();
      });
      await act(async () => {
        await new Promise((r) => setTimeout(r, 0));
      });

      // Single unified role="status" preserved
      expect(screen.getAllByRole('status')).toHaveLength(1);

      // SVG graph, curve, threshold line, and hotspot markers rendered
      expect(screen.getByTestId('loudness-history-svg')).toBeInTheDocument();
      const shortTermPath = screen.getByTestId('loudness-short-term-path');
      expect(shortTermPath.getAttribute('d')).toMatch(/^M/);
      expect(screen.getByTestId('loudness-target-line')).toBeInTheDocument();
      expect(screen.getByTestId('loudness-hotspot-marker-0')).toBeInTheDocument();

      // Summary readout shows Integrated LUFS, LRA, Max TP, hotspots, and TRUE_PEAK_CLIP
      const summary = screen.getByTestId('loudness-history-summary');
      expect(summary).toHaveAttribute('aria-live', 'polite');
      expect(summary.textContent).toContain('Integrated');
      expect(summary.textContent).toContain('LRA');
      expect(summary.textContent).toContain('Max TP');
      expect(screen.getByTestId('loudness-history-compliance').textContent).toBe('TRUE_PEAK_CLIP');

      // Interactive target switching updates aria-pressed & target threshold line Y
      const ytBtn = screen.getByTestId('loudness-history-target-youtube');
      const ebuBtn = screen.getByTestId('loudness-history-target-ebu-r128');
      const podBtn = screen.getByTestId('loudness-history-target-podcast');
      const atscBtn = screen.getByTestId('loudness-history-target-atsc-a85');
      expect(ytBtn).toHaveAttribute('aria-pressed', 'true');
      expect(ebuBtn).toHaveAttribute('aria-pressed', 'false');

      const ytLineY = screen.getByTestId('loudness-target-line').getAttribute('y1');
      fireEvent.click(ebuBtn);
      expect(ebuBtn).toHaveAttribute('aria-pressed', 'true');
      expect(ytBtn).toHaveAttribute('aria-pressed', 'false');
      const ebuLineY = screen.getByTestId('loudness-target-line').getAttribute('y1');
      expect(ebuLineY).not.toBe(ytLineY);

      fireEvent.click(podBtn);
      expect(podBtn).toHaveAttribute('aria-pressed', 'true');
      fireEvent.click(atscBtn);
      expect(atscBtn).toHaveAttribute('aria-pressed', 'true');

      // 1-click jump to worst hotspot seeks playhead without adding playhead subscriptions
      const jumpBtn = screen.getByTestId('loudness-jump-hotspot-button');
      expect(jumpBtn).not.toBeDisabled();
      fireEvent.click(jumpBtn);
      expect(useEditorStore.getState().playhead).toBeGreaterThanOrEqual(4.5);
      expect(screen.getByTestId('loudness-history-summary').textContent).toContain('Jumped to');
    });
  });

  describe('3. Standalone Tool Upgrades — UppercaseCaptionsTool & MultiLineCaptionsTool', () => {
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

    it('UppercaseCaptionsTool has 4 curated aria-pressed presets and ReadonlyMap-backed getLiveStatus', () => {
      const config = TEXT_CAPTIONS_CONFIGS.UppercaseCaptionsTool;
      expect(config.presets).toHaveLength(4);
      expect(typeof config.getLiveStatus).toBe('function');

      const defaultStatus = config.getLiveStatus!(buildToolParams(config), MOCK_CTX);
      expect(defaultStatus).toContain('ALL-CAPS (Impact)');
      expect(defaultStatus).toContain('54px');
      expect(defaultStatus).toContain('Bottom-Center');

      const built = config.buildArgs(
        buildToolParams(config, { text: 'hello world', size: 64 }),
        'mp4',
        MOCK_CTX,
      );
      expect(built.args.join(' ')).toContain('HELLO WORLD');

      render(
        <MemoryRouter>
          <GenericFilterTool config={config} />
        </MemoryRouter>,
      );

      const presetBtn = screen.getByRole('button', { name: 'Hormozi Yellow Hook' });
      expect(presetBtn.getAttribute('aria-pressed')).toBe('false');
      fireEvent.click(presetBtn);
      expect(presetBtn.getAttribute('aria-pressed')).toBe('true');

      expect(
        screen.getByText(/ALL-CAPS \(Impact\) · 64px · Center · #facc15 · 5px outline · CRF 18/i),
      ).toBeTruthy();
    });

    it('MultiLineCaptionsTool has 4 curated aria-pressed presets and ReadonlyMap-backed getLiveStatus', () => {
      const config = TEXT_CAPTIONS_CONFIGS.MultiLineCaptionsTool;
      expect(config.presets).toHaveLength(4);
      expect(typeof config.getLiveStatus).toBe('function');

      const defaultStatus = config.getLiveStatus!(buildToolParams(config), MOCK_CTX);
      expect(defaultStatus).toContain('2 lines');
      expect(defaultStatus).toContain('40px');
      expect(defaultStatus).toContain('14px spacing (Balanced)');

      const built = config.buildArgs(
        buildToolParams(config, { line3: 'Third line', spacing: 26 }),
        'mp4',
        MOCK_CTX,
      );
      expect(built.args.join(' ')).toContain('drawtext');

      render(
        <MemoryRouter>
          <GenericFilterTool config={config} />
        </MemoryRouter>,
      );

      const presetBtn = screen.getByRole('button', { name: 'Airy Editorial Stack' });
      expect(presetBtn.getAttribute('aria-pressed')).toBe('false');
      fireEvent.click(presetBtn);
      expect(presetBtn.getAttribute('aria-pressed')).toBe('true');

      expect(
        screen.getByText(/2 lines · 44px · 26px spacing \(Airy\) · CRF 19/i),
      ).toBeTruthy();
    });
  });
});
