import fs from 'node:fs';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import {
  DEFAULT_STABILIZER_PRESET_ID,
  MAX_CROP_ZOOM,
  MIN_CROP_ZOOM,
  STABILIZER_PRESETS,
  STABILIZER_PRESET_MAP,
  buildPreviewMotionSamples,
  computeStabilizationPlan,
  generateStabilizationKeyframes,
  getStabilizerPreset,
  summarizeStabilizationPlan,
  type CameraMotionSample,
  type StabilizerPresetId,
} from '@/lib/videoStabilizerEngine';
import { KeyframeGraphPanel } from '@/components/editor/KeyframeGraphPanel';
import { useEditorStore, type Clip, type Track } from '@/stores/editorStore';
import { useKeyframeStore } from '@/stores/keyframeStore';

const ROOT = process.cwd();

const WAVE_95_GUIDE_SLUGS = [
  'stabilize-shaky-video-and-level-horizon-in-browser-privately',
  'analyze-audio-loudness-lufs-graph-and-true-peak-hotspots-browser',
  'animate-ken-burns-zoom-and-motion-path-keyframes-browser-editor',
  'backup-and-migrate-browser-video-project-json-privately',
] as const;

const SHAKY_HANDHELD_SAMPLES: readonly CameraMotionSample[] = [
  { timeSec: 0.0, dx: 0, dy: 0, rollDeg: 2.0 },
  { timeSec: 0.5, dx: 24, dy: -18, rollDeg: 4.5 },
  { timeSec: 1.0, dx: -19, dy: 21, rollDeg: 1.2 },
  { timeSec: 1.5, dx: 27, dy: -15, rollDeg: 5.1 },
  { timeSec: 2.0, dx: -22, dy: 19, rollDeg: 1.8 },
  { timeSec: 2.5, dx: 18, dy: -14, rollDeg: 3.9 },
  { timeSec: 3.0, dx: -15, dy: 12, rollDeg: 2.2 },
  { timeSec: 3.5, dx: 10, dy: -8, rollDeg: 3.1 },
  { timeSec: 4.0, dx: 0, dy: 0, rollDeg: 2.5 },
];

function makeClip(overrides: Partial<Clip> & { id: string; trackId: string }): Clip {
  return {
    type: 'video',
    sourceFileId: 'media-1',
    sourceFileName: 'handheld.mp4',
    startOnTimeline: 0,
    trimStart: 0,
    trimEnd: 5,
    duration: 5,
    sourceDuration: 10,
    filters: [],
    color: '#3b82f6',
    label: 'Handheld B-Roll',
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

describe('Wave 95 — Pro-NLE Video Stabilization & Horizon Leveling Keyframe Engine + 496-Route SEO/AEO/GEO Expansion', () => {
  const initialEditorSnapshot = useEditorStore.getState();

  beforeEach(() => {
    useKeyframeStore.setState({ keyframes: [], selectedKeyframeId: null });
  });

  afterEach(() => {
    cleanup();
    useEditorStore.setState(initialEditorSnapshot, true);
    useKeyframeStore.setState({ keyframes: [], selectedKeyframeId: null });
  });

  describe('1. Pure Zero-Dep Video Stabilization & Horizon Leveling Engine (src/lib/videoStabilizerEngine.ts)', () => {
    it('exports 4 deeply frozen STABILIZER_PRESETS, STABILIZER_PRESET_MAP, and safe getStabilizerPreset fallback', () => {
      expect(STABILIZER_PRESETS).toHaveLength(4);
      expect(Object.isFrozen(STABILIZER_PRESETS)).toBe(true);
      expect(STABILIZER_PRESET_MAP.size).toBe(4);

      const expectedIds: readonly StabilizerPresetId[] = [
        'handheld-smooth',
        'walking-gimbal',
        'tripod-lock',
        'horizon-level-only',
      ];
      for (const id of expectedIds) {
        const preset = STABILIZER_PRESET_MAP.get(id);
        expect(preset).toBeDefined();
        expect(Object.isFrozen(preset)).toBe(true);
        expect(preset!.maxCropZoom).toBeGreaterThanOrEqual(MIN_CROP_ZOOM);
        expect(preset!.maxCropZoom).toBeLessThanOrEqual(MAX_CROP_ZOOM);
        expect(preset!.damping).toBeGreaterThan(0);
        expect(preset!.damping).toBeLessThanOrEqual(1);
        expect(getStabilizerPreset(id)).toBe(preset);
      }

      // Safe fallback for unknown, empty, null, undefined, and prototype-like keys
      expect(getStabilizerPreset('unknown-preset').id).toBe(DEFAULT_STABILIZER_PRESET_ID);
      expect(getStabilizerPreset('').id).toBe(DEFAULT_STABILIZER_PRESET_ID);
      expect(getStabilizerPreset(null).id).toBe(DEFAULT_STABILIZER_PRESET_ID);
      expect(getStabilizerPreset(undefined).id).toBe(DEFAULT_STABILIZER_PRESET_ID);
      expect(getStabilizerPreset('__proto__').id).toBe(DEFAULT_STABILIZER_PRESET_ID);
      expect(getStabilizerPreset('constructor').id).toBe(DEFAULT_STABILIZER_PRESET_ID);
    });

    it('smooths 2D jitter, levels tilted horizons, and computes border-safe auto-zoom scale clamped to maxCropZoom', () => {
      const handheldPlan = computeStabilizationPlan(SHAKY_HANDHELD_SAMPLES, 'handheld-smooth', 4);
      const tripodPlan = computeStabilizationPlan(SHAKY_HANDHELD_SAMPLES, 'tripod-lock', 4);
      const horizonPlan = computeStabilizationPlan(SHAKY_HANDHELD_SAMPLES, 'horizon-level-only', 4);

      expect(Object.isFrozen(handheldPlan)).toBe(true);
      expect(Object.isFrozen(handheldPlan.points)).toBe(true);
      expect(handheldPlan.points).toHaveLength(SHAKY_HANDHELD_SAMPLES.length);
      expect(handheldPlan.maxShakeReducedPx).toBeGreaterThan(5);
      expect(handheldPlan.maxRollCorrectedDeg).toBeGreaterThan(0.5);
      expect(handheldPlan.autoZoomScale).toBeGreaterThan(1.0);
      expect(handheldPlan.autoZoomScale).toBeLessThanOrEqual(handheldPlan.maxCropZoom);
      expect(handheldPlan.cropPercent).toBeGreaterThan(0);

      // Tripod lock corrects roll strongly toward 0° and achieves higher damping than handheld-smooth
      expect(tripodPlan.lockRotation).toBe(true);
      expect(tripodPlan.maxRollCorrectedDeg).toBeGreaterThan(handheldPlan.maxRollCorrectedDeg);
      expect(tripodPlan.autoZoomScale).toBeLessThanOrEqual(MAX_CROP_ZOOM);

      // Horizon-level-only leaves translational pan untouched (0 px) while leveling roll
      expect(horizonPlan.maxShakeReducedPx).toBe(0);
      expect(horizonPlan.maxRollCorrectedDeg).toBeGreaterThan(3);
      for (const pt of horizonPlan.points) {
        expect(Object.isFrozen(pt)).toBe(true);
        expect(pt.compDx).toBe(0);
        expect(pt.compDy).toBe(0);
        expect(pt.compRollDeg).toBeLessThan(0); // Counter-rotates positive tilt
      }
      expect(horizonPlan.autoZoomScale).toBeGreaterThan(1.0);
      expect(horizonPlan.autoZoomScale).toBeLessThanOrEqual(horizonPlan.maxCropZoom);

      // Extreme shake clamps autoZoomScale strictly to maxCropZoom (<= 1.35)
      const extremeSamples: CameraMotionSample[] = [
        { timeSec: 0, dx: -300, dy: 250, rollDeg: -20 },
        { timeSec: 1, dx: 300, dy: -250, rollDeg: 20 },
        { timeSec: 2, dx: -300, dy: 250, rollDeg: -20 },
      ];
      const extremePlan = computeStabilizationPlan(extremeSamples, 'tripod-lock', 2);
      expect(extremePlan.autoZoomScale).toBe(MAX_CROP_ZOOM);
      expect(extremePlan.cropPercent).toBe(35);
    });

    it('safely handles empty, single-sample, zero/negative duration, and NaN/Infinity inputs', () => {
      // Empty samples
      const emptyPlan = computeStabilizationPlan([], 'walking-gimbal', 5);
      expect(emptyPlan.points).toEqual([]);
      expect(emptyPlan.autoZoomScale).toBe(1);
      expect(emptyPlan.cropPercent).toBe(0);
      expect(emptyPlan.maxShakeReducedPx).toBe(0);
      expect(emptyPlan.maxRollCorrectedDeg).toBe(0);
      expect(Object.isFrozen(emptyPlan)).toBe(true);

      // Bad durations
      for (const badDur of [0, -3, Number.NaN, Number.POSITIVE_INFINITY, Number.NEGATIVE_INFINITY]) {
        const plan = computeStabilizationPlan(SHAKY_HANDHELD_SAMPLES, 'handheld-smooth', badDur);
        expect(plan.clipDurationSec).toBe(0);
        expect(plan.points).toEqual([]);
        expect(plan.autoZoomScale).toBe(1);
        const kfs = generateStabilizationKeyframes(plan);
        expect(kfs.totalKeyframes).toBe(0);
        expect(Object.isFrozen(kfs)).toBe(true);
      }

      // Single sample with horizon-level-only still corrects roll safely
      const singlePlan = computeStabilizationPlan(
        [{ timeSec: 1.5, dx: 12, dy: -9, rollDeg: 4 }],
        'horizon-level-only',
        3,
      );
      expect(singlePlan.points).toHaveLength(1);
      expect(singlePlan.points[0].compDx).toBe(0);
      expect(singlePlan.points[0].compDy).toBe(0);
      expect(singlePlan.points[0].compRollDeg).toBeCloseTo(-3.6, 1);
      expect(singlePlan.autoZoomScale).toBeGreaterThan(1.0);

      // NaN / Infinity fields inside samples are sanitized without throwing or producing NaN
      const dirtySamples: CameraMotionSample[] = [
        { timeSec: Number.NaN, dx: 10, dy: 10, rollDeg: 2 },
        { timeSec: 0, dx: Number.POSITIVE_INFINITY, dy: Number.NaN, rollDeg: Number.NEGATIVE_INFINITY },
        { timeSec: 2, dx: 20, dy: -15, rollDeg: 3 },
      ];
      const sanitizedPlan = computeStabilizationPlan(dirtySamples, 'handheld-smooth', 2, {
        frameWidth: Number.NaN,
        frameHeight: Number.POSITIVE_INFINITY,
        maxCropZoom: 99,
      });
      expect(sanitizedPlan.points).toHaveLength(2);
      expect(sanitizedPlan.maxCropZoom).toBe(MAX_CROP_ZOOM);
      expect(Number.isFinite(sanitizedPlan.autoZoomScale)).toBe(true);
      for (const pt of sanitizedPlan.points) {
        expect(Number.isFinite(pt.compDx)).toBe(true);
        expect(Number.isFinite(pt.compDy)).toBe(true);
        expect(Number.isFinite(pt.compRollDeg)).toBe(true);
      }
    });

    it('generates deeply frozen, finite-clamped positionX/positionY/rotation/scale keyframes and concise summaries', () => {
      const plan = computeStabilizationPlan(SHAKY_HANDHELD_SAMPLES, 'walking-gimbal', 4);
      const kfSet = generateStabilizationKeyframes(plan);

      expect(Object.isFrozen(kfSet)).toBe(true);
      expect(Object.isFrozen(kfSet.positionX)).toBe(true);
      expect(Object.isFrozen(kfSet.positionY)).toBe(true);
      expect(Object.isFrozen(kfSet.rotation)).toBe(true);
      expect(Object.isFrozen(kfSet.scale)).toBe(true);
      expect(kfSet.presetId).toBe('walking-gimbal');
      expect(kfSet.positionX).toHaveLength(SHAKY_HANDHELD_SAMPLES.length);
      expect(kfSet.positionY).toHaveLength(SHAKY_HANDHELD_SAMPLES.length);
      expect(kfSet.rotation).toHaveLength(SHAKY_HANDHELD_SAMPLES.length);
      expect(kfSet.scale).toHaveLength(2);
      expect(kfSet.totalKeyframes).toBe(SHAKY_HANDHELD_SAMPLES.length * 3 + 2);

      for (const kf of [...kfSet.positionX, ...kfSet.positionY]) {
        expect(Object.isFrozen(kf)).toBe(true);
        expect(Number.isFinite(kf.time)).toBe(true);
        expect(kf.time).toBeGreaterThanOrEqual(0);
        expect(kf.time).toBeLessThanOrEqual(4);
        expect(kf.value).toBeGreaterThanOrEqual(-100);
        expect(kf.value).toBeLessThanOrEqual(100);
      }
      for (const kf of kfSet.rotation) {
        expect(kf.value).toBeGreaterThanOrEqual(-45);
        expect(kf.value).toBeLessThanOrEqual(45);
      }
      for (const kf of kfSet.scale) {
        expect(kf.value).toBe(plan.autoZoomScale);
        expect(kf.value).toBeGreaterThanOrEqual(MIN_CROP_ZOOM);
        expect(kf.value).toBeLessThanOrEqual(MAX_CROP_ZOOM);
      }

      const summary = summarizeStabilizationPlan(plan);
      expect(summary).toContain('Walking Gimbal');
      expect(summary).toContain('% crop');
      expect(summary).toContain('px shake');
      expect(summary).toContain('° roll');

      // Deterministic preview sample generator
      const previewA = buildPreviewMotionSamples(4);
      const previewB = buildPreviewMotionSamples(4);
      expect(previewA).toEqual(previewB);
      expect(buildPreviewMotionSamples(0)).toEqual([]);
    });
  });

  describe('2. Lazy KeyframeGraphPanel Video Stabilizer & Horizon Level UI', () => {
    it('renders 4 aria-pressed stabilization presets, polite live status readout, and applies keyframes in one undoable snapshot', () => {
      const tracks: Track[] = [
        { id: 'v1', type: 'video', label: 'Video 1', muted: false, locked: false, visible: true, height: 60 },
      ];
      const clip = makeClip({ id: 'c1', trackId: 'v1', label: 'Street Walk', duration: 6 });
      seedEditorStore(tracks, [clip], ['c1']);

      render(<KeyframeGraphPanel />);

      const panel = screen.getByTestId('video-stabilizer-panel');
      expect(panel).toBeTruthy();

      const handheldBtn = screen.getByTestId('stabilizer-preset-handheld-smooth');
      const walkingBtn = screen.getByTestId('stabilizer-preset-walking-gimbal');
      const tripodBtn = screen.getByTestId('stabilizer-preset-tripod-lock');
      const horizonBtn = screen.getByTestId('stabilizer-preset-horizon-level-only');

      expect(handheldBtn.getAttribute('aria-pressed')).toBe('true');
      expect(walkingBtn.getAttribute('aria-pressed')).toBe('false');
      expect(tripodBtn.getAttribute('aria-pressed')).toBe('false');
      expect(horizonBtn.getAttribute('aria-pressed')).toBe('false');

      const status = screen.getByTestId('video-stabilizer-status');
      expect(status.getAttribute('role')).toBe('status');
      expect(status.getAttribute('aria-live')).toBe('polite');
      expect(status.textContent).toContain('Handheld Smooth');
      expect(status.textContent).toContain('% crop');

      // Switch preset to Horizon Level
      fireEvent.click(horizonBtn);
      expect(horizonBtn.getAttribute('aria-pressed')).toBe('true');
      expect(handheldBtn.getAttribute('aria-pressed')).toBe('false');
      expect(status.textContent).toContain('Horizon Level Only');

      // Apply stabilization keyframes in 1 click
      const pastBefore = useEditorStore.getState().past.length;
      fireEvent.click(screen.getByTestId('apply-stabilization-button'));

      const stateAfter = useEditorStore.getState();
      expect(stateAfter.past.length).toBe(pastBefore + 1);
      expect(stateAfter.clips.c1.stabilizationKeyframes?.presetId).toBe('horizon-level-only');
      expect(stateAfter.clips.c1.transform?.scale).toBeGreaterThan(1.0);
      expect(stateAfter.clips.c1.transform?.scale).toBeLessThanOrEqual(MAX_CROP_ZOOM);
      expect(status.textContent).toContain('Applied Horizon Level Only');

      // Synced into useKeyframeStore for immediate curve visualization
      const syncedKfs = useKeyframeStore.getState().getClipKeyframes('c1');
      expect(syncedKfs.length).toBe(stateAfter.clips.c1.stabilizationKeyframes?.totalKeyframes);
      const props = new Set(syncedKfs.map((kf) => kf.property));
      expect(props.has('positionX')).toBe(true);
      expect(props.has('positionY')).toBe(true);
      expect(props.has('rotation')).toBe(true);
      expect(props.has('scale')).toBe(true);

      // Single-snapshot Undo restores clip cleanly
      act(() => {
        useEditorStore.getState().undo();
      });
      const restored = useEditorStore.getState();
      expect(restored.clips.c1.stabilizationKeyframes).toBeUndefined();
      expect(restored.clips.c1.transform?.scale).toBe(1);
    });

    it('enforces locked-track protection and refuses to mutate locked clips or push history', () => {
      const tracks: Track[] = [
        { id: 'v-locked', type: 'video', label: 'Locked Video', muted: false, locked: true, visible: true, height: 60 },
      ];
      const lockedClip = makeClip({ id: 'c-locked', trackId: 'v-locked', label: 'Locked Clip', duration: 4 });
      seedEditorStore(tracks, [lockedClip], ['c-locked']);

      render(<KeyframeGraphPanel />);

      fireEvent.click(screen.getByTestId('stabilizer-preset-tripod-lock'));
      fireEvent.click(screen.getByTestId('apply-stabilization-button'));

      const stateAfter = useEditorStore.getState();
      expect(stateAfter.past.length).toBe(0);
      expect(stateAfter.clips['c-locked'].stabilizationKeyframes).toBeUndefined();
      expect(useKeyframeStore.getState().getClipKeyframes('c-locked')).toHaveLength(0);

      const status = screen.getByTestId('video-stabilizer-status');
      expect(status.textContent).toContain('locked');
    });
  });

  describe('3. 496-Route SEO/AEO/GEO Expansion Parity', () => {
    it('registers Wave 95 Pro-NLE guides without duplicates and updates sitemap.xml, llms.txt & llms-full.txt to 496 routes', () => {
      const indexRaw = fs.readFileSync(
        path.join(ROOT, 'src/lib/seo/data/programmaticIndex.json'),
        'utf8',
      );
      const indexEntries = JSON.parse(indexRaw) as Array<{ slug: string; path: string }>;
      const slugs = indexEntries.map((entry) => entry.slug);

      // Zero duplicate slugs across programmaticIndex.json
      expect(new Set(slugs).size).toBe(slugs.length);

      for (const slug of WAVE_95_GUIDE_SLUGS) {
        expect(slugs).toContain(slug);
        const guideFile = path.join(ROOT, 'src/lib/seo/data/programmatic', `${slug}.json`);
        expect(fs.existsSync(guideFile)).toBe(true);
      }

      const sitemap = fs.readFileSync(path.join(ROOT, 'public/sitemap.xml'), 'utf8');
      const locMatches = sitemap.match(/<loc>[^<]+<\/loc>/g) ?? [];
      expect(locMatches.length).toBeGreaterThanOrEqual(496);

      for (const slug of WAVE_95_GUIDE_SLUGS) {
        expect(sitemap).toContain(`/guides/${slug}</loc>`);
      }

      const llmsTxt = fs.readFileSync(path.join(ROOT, 'public/llms.txt'), 'utf8');
      const llmsFullTxt = fs.readFileSync(path.join(ROOT, 'public/llms-full.txt'), 'utf8');
      const llmsRouteMatch = llmsTxt.match(/\((\d+)\s+prerendered routes/);
      const llmsFullRouteMatch = llmsFullTxt.match(/Prerendered Coverage:\s+(\d+)\s+static/);
      expect(Number(llmsRouteMatch?.[1] ?? 0)).toBeGreaterThanOrEqual(496);
      expect(Number(llmsFullRouteMatch?.[1] ?? 0)).toBeGreaterThanOrEqual(496);
    });
  });
});
