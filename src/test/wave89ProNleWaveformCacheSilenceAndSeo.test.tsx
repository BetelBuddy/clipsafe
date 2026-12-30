import fs from 'node:fs';
import path from 'node:path';
import { Suspense } from 'react';
import { describe, it, expect, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor, act } from '@testing-library/react';
import {
  DEFAULT_MIN_SILENCE_SEC,
  DEFAULT_SILENCE_THRESHOLD_DB,
  DEFAULT_WAVEFORM_CACHE_MAX_ENTRIES,
  SILENCE_SENSITIVITY_PRESETS,
  SILENCE_SENSITIVITY_PRESET_MAP,
  computeWaveformPeaks,
  createWaveformPeakCache,
  detectSilenceSpans,
  findNextSilenceBoundary,
} from '@/lib/audioWaveformCache';
import { LazyAudioMixerPanel } from '@/components/editor/lazyPanels';
import { useEditorStore, type Clip, type Track } from '@/stores/editorStore';

const ROOT = process.cwd();

const WAVE_89_GUIDE_SLUGS = [
  'organize-media-bin-smart-folders-and-remove-unused-assets-browser',
  'detect-and-jump-audio-silence-with-waveform-peaks-browser',
  'style-caption-outline-and-drop-shadow-for-readable-subtitles-browser',
  'master-podcast-and-youtube-audio-stems-in-browser-privately',
] as const;

function makeTrack(overrides: Partial<Track> = {}): Track {
  return {
    id: 'a1',
    type: 'audio',
    label: 'Audio 1',
    muted: false,
    locked: false,
    visible: true,
    height: 48,
    volume: 1,
    ...overrides,
  };
}

function makeClip(overrides: Partial<Clip> = {}): Clip {
  return {
    id: 'clip-1',
    trackId: 'a1',
    type: 'audio',
    sourceFileId: 'media-1',
    sourceFileName: 'voice.wav',
    startOnTimeline: 0,
    trimStart: 0,
    trimEnd: 0,
    duration: 2,
    filters: [],
    color: '#10b981',
    label: 'Voice Clip',
    opacity: 1,
    volume: 1,
    speed: 1,
    ...overrides,
  };
}

describe('Wave 89 — Audio Waveform Peak Cache & Silence-Jump Navigation Engine + 484-Route SEO/AEO/GEO Expansion', () => {
  beforeEach(() => {
    useEditorStore.setState({
      projectName: 'Wave 89 Audio Project',
      playhead: 0,
      tracks: [
        makeTrack({ id: 'v1', type: 'video', label: 'Video 1' }),
        makeTrack({ id: 'a1', type: 'audio', label: 'Audio 1' }),
      ],
      clips: {},
      trackAudioDsp: {},
      mediaFiles: [],
      selection: [],
      past: [],
      future: [],
      duration: 10,
      liveAnnouncement: '',
    });
  });

  describe('1. audioWaveformCache.ts — pure zero-dep engine', () => {
    it('exports frozen defaults and 3 silence sensitivity presets backed by a ReadonlyMap', () => {
      expect(DEFAULT_SILENCE_THRESHOLD_DB).toBe(-40);
      expect(DEFAULT_MIN_SILENCE_SEC).toBe(0.4);
      expect(DEFAULT_WAVEFORM_CACHE_MAX_ENTRIES).toBe(128);
      expect(SILENCE_SENSITIVITY_PRESETS).toHaveLength(3);
      expect(Object.isFrozen(SILENCE_SENSITIVITY_PRESETS)).toBe(true);
      expect(SILENCE_SENSITIVITY_PRESET_MAP.size).toBe(3);

      for (const preset of SILENCE_SENSITIVITY_PRESETS) {
        expect(Object.isFrozen(preset)).toBe(true);
        expect(SILENCE_SENSITIVITY_PRESET_MAP.get(preset.id)).toBe(preset);
      }
      expect(SILENCE_SENSITIVITY_PRESET_MAP.get('tight')?.thresholdDb).toBe(-32);
      expect(SILENCE_SENSITIVITY_PRESET_MAP.get('standard')?.thresholdDb).toBe(-40);
      expect(SILENCE_SENSITIVITY_PRESET_MAP.get('gentle')?.thresholdDb).toBe(-48);
    });

    it('computeWaveformPeaks normalizes peaks/rms to [0, 1], clamps binCount, and safely handles empty/NaN/Infinity inputs', () => {
      // Alternating amplitude blocks: [0.25, -0.25, 0.5, -0.5, 1.0, -1.0, 0, 0]
      const pcm = new Float32Array([0.25, -0.25, 0.5, -0.5, 1.0, -1.0, 0, 0]);
      const result = computeWaveformPeaks(pcm, 4);

      expect(Object.isFrozen(result)).toBe(true);
      expect(Object.isFrozen(result.peaks)).toBe(true);
      expect(Object.isFrozen(result.rms)).toBe(true);
      expect(result.maxPeak).toBeCloseTo(1.0, 6);
      expect(result.peaks).toHaveLength(4);
      expect(result.rms).toHaveLength(4);
      expect(result.peaks[0]).toBeCloseTo(0.25, 6);
      expect(result.peaks[1]).toBeCloseTo(0.5, 6);
      expect(result.peaks[2]).toBeCloseTo(1.0, 6);
      expect(result.peaks[3]).toBe(0);
      expect(result.rms[2]).toBeCloseTo(1.0, 6);

      // Empty input returns zero-filled bins
      const empty = computeWaveformPeaks([], 8);
      expect(Object.isFrozen(empty)).toBe(true);
      expect(empty.maxPeak).toBe(0);
      expect(empty.peaks).toEqual([0, 0, 0, 0, 0, 0, 0, 0]);
      expect(empty.rms).toEqual([0, 0, 0, 0, 0, 0, 0, 0]);

      // NaN / Infinity safety & binCount clamping [1, 2048]
      const dirty = [Number.NaN, Number.POSITIVE_INFINITY, 0.4, Number.NEGATIVE_INFINITY, -0.8, 0];
      const cleaned = computeWaveformPeaks(dirty, 3);
      expect(cleaned.maxPeak).toBeCloseTo(0.8, 6);
      expect(cleaned.peaks[0]).toBe(0);
      expect(cleaned.peaks[1]).toBeCloseTo(0.5, 6);
      expect(cleaned.peaks[2]).toBeCloseTo(1.0, 6);
      for (const v of [...cleaned.peaks, ...cleaned.rms]) {
        expect(Number.isFinite(v)).toBe(true);
        expect(v).toBeGreaterThanOrEqual(0);
        expect(v).toBeLessThanOrEqual(1);
      }

      expect(computeWaveformPeaks([0.5], 0).peaks).toHaveLength(1);
      expect(computeWaveformPeaks([0.5], -10).peaks).toHaveLength(1);
      expect(computeWaveformPeaks([0.5], Number.NaN).peaks).toHaveLength(1);
      expect(computeWaveformPeaks([0.5], 99999).peaks).toHaveLength(2048);
    });

    it('createWaveformPeakCache enforces LRU eviction order and clamps maxEntries to [1, 1024]', () => {
      const cache = createWaveformPeakCache(3);
      expect(Object.isFrozen(cache)).toBe(true);
      expect(cache.maxEntries).toBe(3);
      expect(cache.size).toBe(0);

      const p1 = computeWaveformPeaks([0.1], 2);
      const p2 = computeWaveformPeaks([0.2], 2);
      const p3 = computeWaveformPeaks([0.3], 2);
      const p4 = computeWaveformPeaks([0.4], 2);

      cache.set('clip-1', p1);
      cache.set('clip-2', p2);
      cache.set('clip-3', p3);
      expect(cache.size).toBe(3);

      // Access clip-1 so clip-2 becomes the least-recently-used entry
      expect(cache.get('clip-1')).toBe(p1);
      cache.set('clip-4', p4);

      expect(cache.size).toBe(3);
      expect(cache.has('clip-2')).toBe(false);
      expect(cache.has('clip-1')).toBe(true);
      expect(cache.has('clip-3')).toBe(true);
      expect(cache.has('clip-4')).toBe(true);

      expect(cache.delete('clip-3')).toBe(true);
      expect(cache.delete('clip-3')).toBe(false);
      expect(cache.size).toBe(2);

      cache.clear();
      expect(cache.size).toBe(0);

      // Bounds clamping [1, 1024]
      expect(createWaveformPeakCache(0).maxEntries).toBe(1);
      expect(createWaveformPeakCache(-5).maxEntries).toBe(1);
      expect(createWaveformPeakCache(50000).maxEntries).toBe(1024);
      expect(createWaveformPeakCache(Number.NaN).maxEntries).toBe(DEFAULT_WAVEFORM_CACHE_MAX_ENTRIES);
    });

    it('detectSilenceSpans detects alternating speech/silence, all-silent, all-loud, and invalid sampleRate safely without mutating inputs', () => {
      const sampleRate = 1000;
      // 4.0s buffer: [0..1s] loud (0.5), [1..2s] silent (0), [2..3s] loud (0.5), [3..4s] silent (0)
      const pcm = new Float32Array(4 * sampleRate);
      for (let i = 0; i < sampleRate; i += 1) {
        pcm[i] = 0.5;
      }
      for (let i = 2 * sampleRate; i < 3 * sampleRate; i += 1) {
        pcm[i] = 0.5;
      }
      const snapshot = Array.from(pcm);

      const res = detectSilenceSpans(pcm, sampleRate, {
        thresholdDb: -40,
        minSilenceSec: 0.4,
        windowSec: 0.05,
      });

      expect(Object.isFrozen(res)).toBe(true);
      expect(Object.isFrozen(res.spans)).toBe(true);
      expect(res.spans).toHaveLength(2);
      expect(Object.isFrozen(res.spans[0])).toBe(true);
      expect(res.spans[0]).toEqual({ startSec: 1, endSec: 2, durationSec: 1 });
      expect(res.spans[1]).toEqual({ startSec: 3, endSec: 4, durationSec: 1 });
      expect(res.totalSilenceSec).toBeCloseTo(2, 3);
      expect(res.speechRatio).toBeCloseTo(0.5, 3);
      expect(res.summary).toContain('2 silences');
      // Input buffer untouched
      expect(Array.from(pcm)).toEqual(snapshot);

      // All-silent
      const allSilent = detectSilenceSpans(new Float32Array(2000), 1000);
      expect(allSilent.spans).toEqual([{ startSec: 0, endSec: 2, durationSec: 2 }]);
      expect(allSilent.totalSilenceSec).toBeCloseTo(2, 3);
      expect(allSilent.speechRatio).toBe(0);

      // All-loud
      const loud = new Float32Array(2000).fill(0.8);
      const allLoud = detectSilenceSpans(loud, 1000);
      expect(allLoud.spans).toEqual([]);
      expect(allLoud.totalSilenceSec).toBe(0);
      expect(allLoud.speechRatio).toBe(1);
      expect(allLoud.summary).toContain('0 silences');

      // Invalid sampleRate / empty samples
      expect(detectSilenceSpans(loud, 0).spans).toEqual([]);
      expect(detectSilenceSpans(loud, -44100).spans).toEqual([]);
      expect(detectSilenceSpans(loud, Number.NaN).spans).toEqual([]);
      expect(detectSilenceSpans([], 48000).spans).toEqual([]);
    });

    it('findNextSilenceBoundary returns strictly next/prev silence boundary or null when none exists', () => {
      const spans = [
        { startSec: 1.5, endSec: 2.5, durationSec: 1.0 },
        { startSec: 5.0, endSec: 6.2, durationSec: 1.2 },
      ] as const;

      // Forward ('next')
      expect(findNextSilenceBoundary(spans, 0, 'next')).toBe(1.5);
      expect(findNextSilenceBoundary(spans, 1.5, 'next')).toBe(2.5);
      expect(findNextSilenceBoundary(spans, 2.5, 'next')).toBe(5.0);
      expect(findNextSilenceBoundary(spans, 5.0, 'next')).toBe(6.2);
      expect(findNextSilenceBoundary(spans, 6.2, 'next')).toBeNull();
      expect(findNextSilenceBoundary(spans, 10, 'next')).toBeNull();

      // Backward ('prev')
      expect(findNextSilenceBoundary(spans, 10, 'prev')).toBe(6.2);
      expect(findNextSilenceBoundary(spans, 6.2, 'prev')).toBe(5.0);
      expect(findNextSilenceBoundary(spans, 5.0, 'prev')).toBe(2.5);
      expect(findNextSilenceBoundary(spans, 2.5, 'prev')).toBe(1.5);
      expect(findNextSilenceBoundary(spans, 1.5, 'prev')).toBeNull();
      expect(findNextSilenceBoundary(spans, 0, 'prev')).toBeNull();

      // Empty or non-finite
      expect(findNextSilenceBoundary([], 1, 'next')).toBeNull();
      expect(findNextSilenceBoundary(spans, Number.NaN, 'next')).toBeNull();
    });
  });

  describe('2. Lazy AudioMixerPanel — Silence Detector & Jump UI', () => {
    it('renders 3 aria-pressed sensitivity presets, polite status readout, and jumps playhead to next silence boundary without regressing existing mixer controls', async () => {
      // Two clips on Audio 1 separated by a 2.0s silent gap [2s..4s]
      useEditorStore.setState({
        playhead: 0,
        clips: {
          c1: makeClip({ id: 'c1', trackId: 'a1', startOnTimeline: 0, duration: 2, volume: 0.8 }),
          c2: makeClip({ id: 'c2', trackId: 'a1', startOnTimeline: 4, duration: 2, volume: 0.8 }),
        },
      });

      render(
        <Suspense fallback={<div>Loading mixer…</div>}>
          <LazyAudioMixerPanel />
        </Suspense>,
      );

      await waitFor(() => {
        expect(screen.getByTestId('audio-silence-panel')).toBeInTheDocument();
      });
      await act(async () => {
        await new Promise((r) => setTimeout(r, 0));
      });

      // Existing mixer controls remain intact
      expect(screen.getByTestId('audio-mixer-panel')).toBeInTheDocument();
      expect(screen.getByTestId('audio-submix-panel')).toBeInTheDocument();
      expect(screen.getByTestId('mixer-auto-duck-button')).toBeInTheDocument();

      // 3 aria-pressed sensitivity presets
      const tightBtn = screen.getByTestId('audio-silence-preset-tight');
      const standardBtn = screen.getByTestId('audio-silence-preset-standard');
      const gentleBtn = screen.getByTestId('audio-silence-preset-gentle');

      expect(tightBtn).toHaveTextContent('Tight -32 dB');
      expect(standardBtn).toHaveTextContent('Standard -40 dB');
      expect(gentleBtn).toHaveTextContent('Gentle -48 dB');
      expect(standardBtn).toHaveAttribute('aria-pressed', 'true');
      expect(tightBtn).toHaveAttribute('aria-pressed', 'false');
      expect(gentleBtn).toHaveAttribute('aria-pressed', 'false');

      const silenceStatus = screen.getByTestId('audio-silence-status');
      expect(silenceStatus).toHaveAttribute('aria-live', 'polite');
      expect(silenceStatus).toHaveTextContent(/1 silence/i);
      expect(silenceStatus).toHaveTextContent(/-40 dB/i);

      // Single unified role="status" in AudioMixerPanel also reflects silence summary
      const mixerStatus = screen.getByRole('status');
      expect(mixerStatus).toHaveAttribute('aria-live', 'polite');
      expect(mixerStatus).toHaveTextContent(/Silence:/i);

      // Toggle sensitivity preset to Tight -32 dB
      fireEvent.click(tightBtn);
      expect(tightBtn).toHaveAttribute('aria-pressed', 'true');
      expect(standardBtn).toHaveAttribute('aria-pressed', 'false');
      expect(silenceStatus).toHaveTextContent(/-32 dB/i);

      // Toggle sensitivity preset to Gentle -48 dB
      fireEvent.click(gentleBtn);
      expect(gentleBtn).toHaveAttribute('aria-pressed', 'true');
      expect(tightBtn).toHaveAttribute('aria-pressed', 'false');
      expect(silenceStatus).toHaveTextContent(/-48 dB/i);

      // Click Jump to Next Cut / Silence -> advances playhead to 2.0s, then 4.0s, then announces none
      const jumpBtn = screen.getByTestId('audio-silence-jump');
      fireEvent.click(jumpBtn);
      expect(useEditorStore.getState().playhead).toBeCloseTo(2.0, 2);
      expect(silenceStatus).toHaveTextContent(/Jumped to 2\.00s/i);

      fireEvent.click(jumpBtn);
      expect(useEditorStore.getState().playhead).toBeCloseTo(4.0, 2);
      expect(silenceStatus).toHaveTextContent(/Jumped to 4\.00s/i);

      fireEvent.click(jumpBtn);
      expect(useEditorStore.getState().playhead).toBeCloseTo(4.0, 2);
      expect(silenceStatus).toHaveTextContent(/No next silence after 4\.00s/i);
    });
  });

  describe('3. 484-Route SEO/AEO/GEO Expansion Parity', () => {
    it('registers Wave 89 Pro-NLE guides without duplicates and updates sitemap.xml, llms.txt & llms-full.txt to 484 routes', () => {
      const indexRaw = fs.readFileSync(
        path.join(ROOT, 'src/lib/seo/data/programmaticIndex.json'),
        'utf8',
      );
      const indexEntries = JSON.parse(indexRaw) as Array<{ slug: string; path: string }>;
      const slugs = indexEntries.map((entry) => entry.slug);

      // Zero duplicate slugs across the programmatic index
      expect(new Set(slugs).size).toBe(slugs.length);

      for (const slug of WAVE_89_GUIDE_SLUGS) {
        expect(slugs).toContain(slug);
        const guideFile = path.join(ROOT, 'src/lib/seo/data/programmatic', `${slug}.json`);
        expect(fs.existsSync(guideFile)).toBe(true);
      }

      const sitemap = fs.readFileSync(path.join(ROOT, 'public/sitemap.xml'), 'utf8');
      const locMatches = sitemap.match(/<loc>[^<]+<\/loc>/g) ?? [];
      expect(locMatches.length).toBeGreaterThanOrEqual(484);

      for (const slug of WAVE_89_GUIDE_SLUGS) {
        expect(sitemap).toContain(`/guides/${slug}</loc>`);
      }

      const llmsTxt = fs.readFileSync(path.join(ROOT, 'public/llms.txt'), 'utf8');
      const llmsFullTxt = fs.readFileSync(path.join(ROOT, 'public/llms-full.txt'), 'utf8');
      const llmsRouteMatch = llmsTxt.match(/\((\d+)\s+prerendered routes/);
      const llmsFullRouteMatch = llmsFullTxt.match(/Prerendered Coverage:\s+(\d+)\s+static/);
      expect(Number(llmsRouteMatch?.[1] ?? 0)).toBeGreaterThanOrEqual(484);
      expect(Number(llmsFullRouteMatch?.[1] ?? 0)).toBeGreaterThanOrEqual(484);
    });
  });
});
