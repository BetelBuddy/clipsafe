import fs from 'node:fs';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import {
  DEFAULT_MOTION_INTENSITY,
  DEFAULT_MOTION_PATH_PRESET_ID,
  MAX_MOTION_INTENSITY,
  MIN_MOTION_INTENSITY,
  MOTION_PATH_PRESETS,
  MOTION_PATH_PRESET_MAP,
  generateMotionPathKeyframes,
  getMotionPathPreset,
  normalizeMotionIntensity,
  summarizeMotionPathPreset,
  type MotionPathPresetId,
} from '@/lib/motionPathPresets';
import { KeyframeGraphPanel } from '@/components/editor/KeyframeGraphPanel';
import { useEditorStore, type Clip, type Track } from '@/stores/editorStore';
import { useKeyframeStore } from '@/stores/keyframeStore';

const ROOT = process.cwd();

const WAVE_93_GUIDE_SLUGS = [
  'backup-and-migrate-video-project-json-in-browser-privately',
  'apply-ken-burns-zoom-and-motion-path-presets-browser-editor',
  'style-caption-color-and-font-size-for-accessible-video-subtitles-browser',
  'animate-keyframe-easing-curves-and-punch-in-zoom-browser-editor',
] as const;

function makeClip(overrides: Partial<Clip> & { id: string; trackId: string }): Clip {
  return {
    type: 'video',
    sourceFileId: 'media-1',
    sourceFileName: 'scene.mp4',
    startOnTimeline: 0,
    trimStart: 0,
    trimEnd: 5,
    duration: 5,
    sourceDuration: 10,
    filters: [],
    color: '#3b82f6',
    label: 'Hero Shot',
    opacity: 1,
    volume: 1,
    speed: 1,
    transform: { x: 0, y: 0, scale: 1, rotation: 0, flipH: false, flipV: false },
    ...overrides,
  };
}

function seedEditorStore(tracks: Track[], clips: Clip[], selection: string[]) {
  const clipsRecord = Object.fromEntries(clips.map((c) => [c.id, c]));
  useEditorStore.setState({
    tracks,
    clips: clipsRecord,
    selection,
    playhead: 0,
    duration: 10,
    past: [],
    future: [],
    liveAnnouncement: '',
    hasUnsavedChanges: false,
  });
  useKeyframeStore.setState({ keyframes: [], selectedKeyframeId: null });
}

describe('Wave 93 — Pro-NLE Keyframe Easing & Motion Path Presets Library + 492-Route SEO/AEO/GEO Expansion', () => {
  const initialEditorSnapshot = useEditorStore.getState();

  beforeEach(() => {
    useKeyframeStore.setState({ keyframes: [], selectedKeyframeId: null });
  });

  afterEach(() => {
    cleanup();
    useEditorStore.setState(initialEditorSnapshot, true);
    useKeyframeStore.setState({ keyframes: [], selectedKeyframeId: null });
  });

  describe('1. Pure Zero-Dep Motion Path Presets Library (src/lib/motionPathPresets.ts)', () => {
    it('exports deeply frozen MOTION_PATH_PRESETS (>= 6 presets), MOTION_PATH_PRESET_MAP, and safe getMotionPathPreset fallback', () => {
      expect(MOTION_PATH_PRESETS.length).toBeGreaterThanOrEqual(6);
      expect(Object.isFrozen(MOTION_PATH_PRESETS)).toBe(true);
      expect(MOTION_PATH_PRESET_MAP.size).toBe(MOTION_PATH_PRESETS.length);

      for (const preset of MOTION_PATH_PRESETS) {
        expect(Object.isFrozen(preset)).toBe(true);
        expect(MOTION_PATH_PRESET_MAP.get(preset.id)).toBe(preset);
        expect(getMotionPathPreset(preset.id)).toBe(preset);
      }

      // Safe fallback for unknown, empty, null, or prototype-like keys
      expect(getMotionPathPreset('unknown-preset-id').id).toBe(DEFAULT_MOTION_PATH_PRESET_ID);
      expect(getMotionPathPreset('').id).toBe(DEFAULT_MOTION_PATH_PRESET_ID);
      expect(getMotionPathPreset(null).id).toBe(DEFAULT_MOTION_PATH_PRESET_ID);
      expect(getMotionPathPreset(undefined).id).toBe(DEFAULT_MOTION_PATH_PRESET_ID);
      expect(getMotionPathPreset('__proto__').id).toBe(DEFAULT_MOTION_PATH_PRESET_ID);
      expect(getMotionPathPreset('constructor').id).toBe(DEFAULT_MOTION_PATH_PRESET_ID);
    });

    it('generates deeply frozen, finite-clamped scale/positionX/positionY/opacity tracks across all presets', () => {
      const presetIds: readonly MotionPathPresetId[] = [
        'ken-burns-zoom-in',
        'ken-burns-zoom-out',
        'smooth-pan-left',
        'punch-in-hook',
        'slide-up-reveal',
        'cinema-fade-pop',
      ];

      for (const id of presetIds) {
        const result = generateMotionPathKeyframes(id, 4.5);
        expect(result.presetId).toBe(id);
        expect(result.clipDurationSec).toBe(4.5);
        expect(result.intensity).toBe(DEFAULT_MOTION_INTENSITY);
        expect(result.totalKeyframes).toBe(
          result.scale.length +
            result.positionX.length +
            result.positionY.length +
            result.opacity.length,
        );
        expect(result.totalKeyframes).toBeGreaterThanOrEqual(8);

        // Deep-freeze verification
        expect(Object.isFrozen(result)).toBe(true);
        expect(Object.isFrozen(result.scale)).toBe(true);
        expect(Object.isFrozen(result.positionX)).toBe(true);
        expect(Object.isFrozen(result.positionY)).toBe(true);
        expect(Object.isFrozen(result.opacity)).toBe(true);

        for (const kf of result.scale) {
          expect(Object.isFrozen(kf)).toBe(true);
          expect(Number.isFinite(kf.time)).toBe(true);
          expect(kf.time).toBeGreaterThanOrEqual(0);
          expect(kf.time).toBeLessThanOrEqual(4.5);
          expect(kf.value).toBeGreaterThanOrEqual(0.1);
          expect(kf.value).toBeLessThanOrEqual(3);
        }
        for (const kf of [...result.positionX, ...result.positionY]) {
          expect(Object.isFrozen(kf)).toBe(true);
          expect(Number.isFinite(kf.time)).toBe(true);
          expect(kf.time).toBeGreaterThanOrEqual(0);
          expect(kf.time).toBeLessThanOrEqual(4.5);
          expect(kf.value).toBeGreaterThanOrEqual(-100);
          expect(kf.value).toBeLessThanOrEqual(100);
        }
        for (const kf of result.opacity) {
          expect(Object.isFrozen(kf)).toBe(true);
          expect(Number.isFinite(kf.time)).toBe(true);
          expect(kf.time).toBeGreaterThanOrEqual(0);
          expect(kf.time).toBeLessThanOrEqual(4.5);
          expect(kf.value).toBeGreaterThanOrEqual(0);
          expect(kf.value).toBeLessThanOrEqual(1);
        }
      }
    });

    it('clamps intensity into [0.25, 2.0] and safely handles NaN, Infinity, zero/negative, and ultra-short durations', () => {
      expect(normalizeMotionIntensity(undefined)).toBe(DEFAULT_MOTION_INTENSITY);
      expect(normalizeMotionIntensity(Number.NaN)).toBe(DEFAULT_MOTION_INTENSITY);
      expect(normalizeMotionIntensity(Number.POSITIVE_INFINITY)).toBe(DEFAULT_MOTION_INTENSITY);
      expect(normalizeMotionIntensity(Number.NEGATIVE_INFINITY)).toBe(DEFAULT_MOTION_INTENSITY);
      expect(normalizeMotionIntensity(0.01)).toBe(MIN_MOTION_INTENSITY);
      expect(normalizeMotionIntensity(-5)).toBe(MIN_MOTION_INTENSITY);
      expect(normalizeMotionIntensity(9.5)).toBe(MAX_MOTION_INTENSITY);

      const subtle = generateMotionPathKeyframes('ken-burns-zoom-in', 4, { intensity: 0.1 });
      const strong = generateMotionPathKeyframes('ken-burns-zoom-in', 4, { intensity: 99 });
      expect(subtle.intensity).toBe(0.25);
      expect(strong.intensity).toBe(2.0);
      expect(strong.scale[1].value).toBeGreaterThan(subtle.scale[1].value);

      // Zero, negative, NaN, Infinity duration -> empty deeply frozen result
      for (const badDur of [0, -2, Number.NaN, Number.POSITIVE_INFINITY, Number.NEGATIVE_INFINITY]) {
        const empty = generateMotionPathKeyframes('punch-in-hook', badDur, { intensity: Number.NaN });
        expect(empty.clipDurationSec).toBe(0);
        expect(empty.totalKeyframes).toBe(0);
        expect(empty.scale).toEqual([]);
        expect(empty.positionX).toEqual([]);
        expect(empty.positionY).toEqual([]);
        expect(empty.opacity).toEqual([]);
        expect(Object.isFrozen(empty)).toBe(true);
      }

      // Ultra-short clip clamping (0.2s) keeps all timestamps within [0, 0.2] and sorted
      const shortClip = generateMotionPathKeyframes('punch-in-hook', 0.2);
      expect(shortClip.clipDurationSec).toBe(0.2);
      for (let i = 1; i < shortClip.scale.length; i += 1) {
        expect(shortClip.scale[i].time).toBeGreaterThanOrEqual(shortClip.scale[i - 1].time);
        expect(shortClip.scale[i].time).toBeLessThanOrEqual(0.2);
      }
    });

    it('formats concise UI readouts via summarizeMotionPathPreset', () => {
      const summary = summarizeMotionPathPreset('slide-up-reveal', 3.5);
      expect(summary).toContain('Slide-Up Reveal');
      expect(summary).toContain('3.50s');
      expect(summary).toContain('ease-out');

      const emptySummary = summarizeMotionPathPreset('cinema-fade-pop', 0);
      expect(emptySummary).toContain('Cinema Fade Pop');
      expect(emptySummary).toContain('duration > 0s');
    });
  });

  describe('2. Lazy KeyframeGraphPanel Motion Path Presets UI & Undoable Single-Snapshot Application', () => {
    it('renders curated aria-pressed presets, polite role="status" readout, and applies a preset in one undoable snapshot', () => {
      const tracks: Track[] = [
        { id: 'v1', type: 'video', label: 'Video 1', muted: false, locked: false, visible: true, height: 60 },
      ];
      const clip = makeClip({ id: 'c1', trackId: 'v1', label: 'Intro B-Roll', duration: 6 });
      seedEditorStore(tracks, [clip], ['c1']);

      render(<KeyframeGraphPanel />);

      const panel = screen.getByTestId('motion-path-presets-panel');
      expect(panel).toBeTruthy();

      // At least 4 curated aria-pressed preset buttons visible
      const zoomInBtn = screen.getByTestId('motion-preset-ken-burns-zoom-in');
      const zoomOutBtn = screen.getByTestId('motion-preset-ken-burns-zoom-out');
      const panLeftBtn = screen.getByTestId('motion-preset-smooth-pan-left');
      const punchInBtn = screen.getByTestId('motion-preset-punch-in-hook');
      expect(zoomInBtn.getAttribute('aria-pressed')).toBe('true');
      expect(punchInBtn.getAttribute('aria-pressed')).toBe('false');
      expect(zoomOutBtn).toBeTruthy();
      expect(panLeftBtn).toBeTruthy();

      const status = screen.getByTestId('motion-path-status');
      expect(status.getAttribute('role')).toBe('status');
      expect(status.getAttribute('aria-live')).toBe('polite');
      expect(status.textContent).toContain('Ken Burns Zoom In');
      expect(status.textContent).toContain('6.00s');

      // Select Slide-Up Reveal preset
      const slideUpBtn = screen.getByTestId('motion-preset-slide-up-reveal');
      fireEvent.click(slideUpBtn);
      expect(slideUpBtn.getAttribute('aria-pressed')).toBe('true');
      expect(zoomInBtn.getAttribute('aria-pressed')).toBe('false');
      expect(status.textContent).toContain('Slide-Up Reveal');

      // Click 1-click Apply Motion Preset
      const pastBefore = useEditorStore.getState().past.length;
      fireEvent.click(screen.getByTestId('apply-motion-preset-button'));

      const stateAfter = useEditorStore.getState();
      expect(stateAfter.past.length).toBe(pastBefore + 1);
      expect(stateAfter.clips.c1.motionPathKeyframes?.presetId).toBe('slide-up-reveal');
      expect(stateAfter.clips.c1.opacity).toBe(0);
      expect(stateAfter.clips.c1.transform?.y).toBe(14);
      expect(status.textContent).toContain('Applied Slide-Up Reveal');

      // Keyframes synced into keyframeStore for curve visualization
      const syncedKfs = useKeyframeStore.getState().getClipKeyframes('c1');
      expect(syncedKfs.length).toBe(stateAfter.clips.c1.motionPathKeyframes?.totalKeyframes);

      // Single-snapshot Undo restores clip cleanly
      act(() => {
        useEditorStore.getState().undo();
      });
      const restored = useEditorStore.getState();
      expect(restored.clips.c1.motionPathKeyframes).toBeUndefined();
      expect(restored.clips.c1.opacity).toBe(1);
      expect(restored.clips.c1.transform?.y).toBe(0);
    });

    it('preserves locked-track protection and refuses to mutate locked clips or push history', () => {
      const tracks: Track[] = [
        { id: 'v-locked', type: 'video', label: 'Locked Video', muted: false, locked: true, visible: true, height: 60 },
      ];
      const lockedClip = makeClip({ id: 'c-locked', trackId: 'v-locked', label: 'Protected Clip', duration: 4 });
      seedEditorStore(tracks, [lockedClip], ['c-locked']);

      render(<KeyframeGraphPanel />);

      fireEvent.click(screen.getByTestId('motion-preset-punch-in-hook'));
      fireEvent.click(screen.getByTestId('apply-motion-preset-button'));

      const stateAfter = useEditorStore.getState();
      expect(stateAfter.past.length).toBe(0);
      expect(stateAfter.clips['c-locked'].motionPathKeyframes).toBeUndefined();
      expect(useKeyframeStore.getState().getClipKeyframes('c-locked')).toHaveLength(0);

      const status = screen.getByTestId('motion-path-status');
      expect(status.textContent).toContain('locked');
    });
  });

  describe('3. 492-Route SEO/AEO/GEO Expansion Parity', () => {
    it('registers Wave 93 Pro-NLE guides without duplicates and updates sitemap.xml, llms.txt & llms-full.txt to 492 routes', () => {
      const indexRaw = fs.readFileSync(
        path.join(ROOT, 'src/lib/seo/data/programmaticIndex.json'),
        'utf8',
      );
      const indexEntries = JSON.parse(indexRaw) as Array<{ slug: string; path: string }>;
      const slugs = indexEntries.map((entry) => entry.slug);

      // Zero duplicate slugs across the programmatic index
      expect(new Set(slugs).size).toBe(slugs.length);

      for (const slug of WAVE_93_GUIDE_SLUGS) {
        expect(slugs).toContain(slug);
        const guideFile = path.join(ROOT, 'src/lib/seo/data/programmatic', `${slug}.json`);
        expect(fs.existsSync(guideFile)).toBe(true);
      }

      const sitemap = fs.readFileSync(path.join(ROOT, 'public/sitemap.xml'), 'utf8');
      const locMatches = sitemap.match(/<loc>[^<]+<\/loc>/g) ?? [];
      expect(locMatches.length).toBeGreaterThanOrEqual(492);

      for (const slug of WAVE_93_GUIDE_SLUGS) {
        expect(sitemap).toContain(`/guides/${slug}</loc>`);
      }

      const llmsTxt = fs.readFileSync(path.join(ROOT, 'public/llms.txt'), 'utf8');
      const llmsFullTxt = fs.readFileSync(path.join(ROOT, 'public/llms-full.txt'), 'utf8');
      const llmsRouteMatch = llmsTxt.match(/\((\d+)\s+prerendered routes/);
      const llmsFullRouteMatch = llmsFullTxt.match(/Prerendered Coverage:\s+(\d+)\s+static/);
      expect(Number(llmsRouteMatch?.[1] ?? 0)).toBeGreaterThanOrEqual(492);
      expect(Number(llmsFullRouteMatch?.[1] ?? 0)).toBeGreaterThanOrEqual(492);
    });
  });
});
