import fs from 'node:fs';
import path from 'node:path';
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { toast } from 'sonner';
import {
  DEFAULT_ADJACENT_TOLERANCE_SEC,
  DEFAULT_MIN_TRANSITION_CLIP_DURATION_SEC,
  TRANSITION_PRESETS,
  TRANSITION_PRESET_MAP,
  computeAdjacentTransitionPlan,
  evaluateTransitionWeights,
  getTransitionPreset,
  type TransitionPlanTrack,
} from '@/lib/transitionCurves';
import { useEditorStore, type Clip, type Track } from '@/stores/editorStore';
import { DropdownMenu } from '@/components/ui/dropdown-menu';
import { ToolBarOverflowMenu } from '@/components/editor/ToolBarOverflowMenu';

const ROOT = process.cwd();

const WAVE_87_GUIDE_SLUGS = [
  'close-timeline-gaps-and-remove-flash-frames-browser-editor',
  'apply-equal-power-audio-crossfades-and-film-dissolves-browser',
  'add-animated-video-progress-bar-and-caption-fade-in-browser',
  'build-pro-video-edit-with-zero-upload-webcodecs-browser-nle',
] as const;

function makeTrack(overrides: Partial<Track> = {}): Track {
  return {
    id: 'v1',
    type: 'video',
    label: 'V1',
    muted: false,
    locked: false,
    visible: true,
    height: 64,
    volume: 1,
    ...overrides,
  };
}

function makeClip(overrides: Partial<Clip> = {}): Clip {
  return {
    id: 'clip-1',
    trackId: 'v1',
    type: 'video',
    sourceFileId: 'media-1',
    sourceFileName: 'scene.mp4',
    startOnTimeline: 0,
    trimStart: 0,
    trimEnd: 0,
    duration: 5,
    filters: [],
    color: '#3b82f6',
    label: 'Scene Clip',
    opacity: 1,
    volume: 1,
    speed: 1,
    ...overrides,
  };
}

describe('Wave 87 — Multi-Track Transition & Crossfade Curve Presets Engine + 480-Route SEO/AEO/GEO Expansion', () => {
  beforeEach(() => {
    useEditorStore.setState({
      projectName: 'Wave 87 Project',
      tracks: [
        makeTrack({ id: 'v1', label: 'V1', locked: false }),
        makeTrack({ id: 'v2', label: 'V2 Locked', locked: true }),
      ],
      mediaFiles: [],
      clips: {},
      selection: [],
      past: [],
      future: [],
      duration: 10,
      liveAnnouncement: '',
    });
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  describe('1. transitionCurves.ts — pure zero-dep engine', () => {
    it('exports 4 deeply frozen presets backed by TRANSITION_PRESET_MAP and safe getTransitionPreset lookup', () => {
      expect(DEFAULT_ADJACENT_TOLERANCE_SEC).toBe(0.05);
      expect(DEFAULT_MIN_TRANSITION_CLIP_DURATION_SEC).toBe(0.1);
      expect(TRANSITION_PRESETS).toHaveLength(4);
      expect(Object.isFrozen(TRANSITION_PRESETS)).toBe(true);
      expect(TRANSITION_PRESET_MAP.size).toBe(4);

      for (const preset of TRANSITION_PRESETS) {
        expect(Object.isFrozen(preset)).toBe(true);
        expect(TRANSITION_PRESET_MAP.get(preset.id)).toBe(preset);
        expect(getTransitionPreset(preset.id)).toBe(preset);
      }

      expect(getTransitionPreset('film-dissolve')?.label).toBe('Film Dissolve');
      expect(getTransitionPreset('constant-power-audio')?.curve).toBe('equal-power');
      expect(getTransitionPreset('dip-to-black')?.transitionType).toBe('fade-black');
      expect(getTransitionPreset('fast-cut-blend')?.durationSec).toBe(0.2);
      expect(getTransitionPreset('non-existent')).toBeUndefined();
      expect(getTransitionPreset('__proto__')).toBeUndefined();
    });

    it('evaluates linear, equal-power, s-curve, and dip-to-black weights accurately and clamps NaN/Infinity/out-of-range', () => {
      // Linear
      const linStart = evaluateTransitionWeights(0, 'linear');
      const linMid = evaluateTransitionWeights(0.5, 'linear');
      const linEnd = evaluateTransitionWeights(1, 'linear');
      expect(Object.isFrozen(linMid)).toBe(true);
      expect(linStart).toEqual({ outgoingWeight: 1, incomingWeight: 0, blackDipOpacity: 0 });
      expect(linMid).toEqual({ outgoingWeight: 0.5, incomingWeight: 0.5, blackDipOpacity: 0 });
      expect(linEnd).toEqual({ outgoingWeight: 0, incomingWeight: 1, blackDipOpacity: 0 });

      // Equal-power: out^2 + in^2 ≈ 1 with zero mid-transition dip
      const eqStart = evaluateTransitionWeights(0, 'equal-power');
      const eqMid = evaluateTransitionWeights(0.5, 'equal-power');
      const eqEnd = evaluateTransitionWeights(1, 'equal-power');
      expect(eqStart).toEqual({ outgoingWeight: 1, incomingWeight: 0, blackDipOpacity: 0 });
      expect(eqEnd).toEqual({ outgoingWeight: 0, incomingWeight: 1, blackDipOpacity: 0 });
      expect(eqMid.outgoingWeight).toBeCloseTo(Math.SQRT1_2, 6);
      expect(eqMid.incomingWeight).toBeCloseTo(Math.SQRT1_2, 6);
      expect(eqMid.outgoingWeight ** 2 + eqMid.incomingWeight ** 2).toBeCloseTo(1, 6);
      expect(eqMid.blackDipOpacity).toBe(0);

      // S-curve (smoothstep)
      const sQuarter = evaluateTransitionWeights(0.25, 's-curve');
      const sMid = evaluateTransitionWeights(0.5, 's-curve');
      const sThreeQuarter = evaluateTransitionWeights(0.75, 's-curve');
      expect(sQuarter.incomingWeight).toBeCloseTo(0.15625, 6);
      expect(sQuarter.outgoingWeight).toBeCloseTo(0.84375, 6);
      expect(sMid).toEqual({ outgoingWeight: 0.5, incomingWeight: 0.5, blackDipOpacity: 0 });
      expect(sThreeQuarter.incomingWeight).toBeCloseTo(0.84375, 6);
      expect(sThreeQuarter.blackDipOpacity).toBe(0);

      // Dip-to-black peaking at t = 0.5
      const dipStart = evaluateTransitionWeights(0, 'dip-to-black');
      const dipQuarter = evaluateTransitionWeights(0.25, 'dip-to-black');
      const dipMid = evaluateTransitionWeights(0.5, 'dip-to-black');
      const dipThreeQuarter = evaluateTransitionWeights(0.75, 'dip-to-black');
      const dipEnd = evaluateTransitionWeights(1, 'dip-to-black');
      expect(dipStart).toEqual({ outgoingWeight: 1, incomingWeight: 0, blackDipOpacity: 0 });
      expect(dipQuarter).toEqual({ outgoingWeight: 0.5, incomingWeight: 0, blackDipOpacity: 0.5 });
      expect(dipMid).toEqual({ outgoingWeight: 0, incomingWeight: 0, blackDipOpacity: 1 });
      expect(dipThreeQuarter).toEqual({ outgoingWeight: 0, incomingWeight: 0.5, blackDipOpacity: 0.5 });
      expect(dipEnd).toEqual({ outgoingWeight: 0, incomingWeight: 1, blackDipOpacity: 0 });

      // Safe clamping on NaN, Infinity, -Infinity, < 0, > 1
      expect(evaluateTransitionWeights(Number.NaN, 'linear')).toEqual({
        outgoingWeight: 1,
        incomingWeight: 0,
        blackDipOpacity: 0,
      });
      expect(evaluateTransitionWeights(Number.NEGATIVE_INFINITY, 'equal-power')).toEqual({
        outgoingWeight: 1,
        incomingWeight: 0,
        blackDipOpacity: 0,
      });
      expect(evaluateTransitionWeights(Number.POSITIVE_INFINITY, 'equal-power')).toEqual({
        outgoingWeight: 0,
        incomingWeight: 1,
        blackDipOpacity: 0,
      });
      expect(evaluateTransitionWeights(-2, 's-curve')).toEqual({
        outgoingWeight: 1,
        incomingWeight: 0,
        blackDipOpacity: 0,
      });
      expect(evaluateTransitionWeights(5, 'dip-to-black')).toEqual({
        outgoingWeight: 0,
        incomingWeight: 1,
        blackDipOpacity: 0,
      });
    });

    it('computes immutable adjacent transition plans, skipping locked tracks, clamping short clips, and skipping micro-clips', () => {
      const tracks: TransitionPlanTrack[] = [
        {
          id: 'v1',
          locked: false,
          clips: [
            { id: 'c2', startTime: 4.02, duration: 0.8 }, // near-touching c1 (0.02s <= 0.05s); clamped to 0.4s for 1.0s dip-to-black
            { id: 'c1', startTime: 0, duration: 4 },
            { id: 'c3', startTime: 4.82, duration: 0.05 }, // too short (< 0.1s) -> skipped
            { id: 'c4', startTime: 6.5, duration: 3 }, // gap > 0.05s -> not adjacent
            { id: 'c5', startTime: 9.5, duration: 4 }, // touching c4 -> full 1.0s dip-to-black
          ],
        },
        {
          id: 'v2-locked',
          locked: true,
          clips: [
            { id: 'l1', startTime: 0, duration: 5 },
            { id: 'l2', startTime: 5, duration: 5 },
          ],
        },
      ];

      const plan = computeAdjacentTransitionPlan(tracks, 'dip-to-black');
      expect(Object.isFrozen(plan)).toBe(true);
      expect(Object.isFrozen(plan.transitions)).toBe(true);
      expect(Object.isFrozen(plan.skippedLockedTrackIds)).toBe(true);
      expect(plan.presetId).toBe('dip-to-black');
      expect(plan.appliedCount).toBe(2);
      expect(plan.skippedShortCount).toBe(1);
      expect(plan.skippedLockedTrackIds).toEqual(['v2-locked']);

      // First pair (c1 -> c2): c2 is 0.8s so duration clamped to <= 0.4s
      expect(Object.isFrozen(plan.transitions[0])).toBe(true);
      expect(plan.transitions[0]).toEqual({
        trackId: 'v1',
        outgoingClipId: 'c1',
        incomingClipId: 'c2',
        cutTimeSec: 4,
        presetId: 'dip-to-black',
        curve: 'dip-to-black',
        audioCurve: 'equal-power',
        transitionType: 'fade-black',
        durationSec: 0.4,
        clamped: true,
      });

      // Second pair (c4 -> c5): both >= 3s so full 1.0s duration applies unclamped
      expect(plan.transitions[1]).toEqual({
        trackId: 'v1',
        outgoingClipId: 'c4',
        incomingClipId: 'c5',
        cutTimeSec: 9.5,
        presetId: 'dip-to-black',
        curve: 'dip-to-black',
        audioCurve: 'equal-power',
        transitionType: 'fade-black',
        durationSec: 1,
        clamped: false,
      });

      expect(plan.summary).toContain('2 adjacent cuts ready');
      expect(plan.summary).toContain('Dip to Black');
    });
  });

  describe('2. Lazy ToolBarOverflowMenu — Transition & Crossfade Presets UI', () => {
    it('renders 4 aria-pressed presets, live status readout, and applies transitions in a single undoable snapshot while respecting locked tracks', () => {
      const toastSpy = vi.spyOn(toast, 'success').mockImplementation(() => 'toast-id');

      useEditorStore.setState({
        clips: {
          c1: makeClip({ id: 'c1', trackId: 'v1', startOnTimeline: 0, duration: 4 }),
          c2: makeClip({ id: 'c2', trackId: 'v1', startOnTimeline: 4, duration: 3 }),
          c3: makeClip({ id: 'c3', trackId: 'v1', startOnTimeline: 7, duration: 3 }),
          l1: makeClip({ id: 'l1', trackId: 'v2', startOnTimeline: 0, duration: 4 }),
          l2: makeClip({ id: 'l2', trackId: 'v2', startOnTimeline: 4, duration: 4 }),
        },
        past: [],
        future: [],
      });

      const noop = vi.fn();
      render(
        <MemoryRouter>
          <DropdownMenu open>
            <ToolBarOverflowMenu
              isCloudAiActive={false}
              onTogglePlay={noop}
              onShowImportModal={noop}
              onShowProjectsModal={noop}
              onShowResetConfirm={noop}
            />
          </DropdownMenu>
        </MemoryRouter>,
      );

      expect(screen.getByTestId('transition-presets-panel')).toBeInTheDocument();

      const filmBtn = screen.getByTestId('transition-preset-film-dissolve');
      const audioBtn = screen.getByTestId('transition-preset-constant-power-audio');
      const dipBtn = screen.getByTestId('transition-preset-dip-to-black');
      const fastBtn = screen.getByTestId('transition-preset-fast-cut-blend');

      expect(filmBtn).toHaveAttribute('aria-pressed', 'true');
      expect(audioBtn).toHaveAttribute('aria-pressed', 'false');
      expect(dipBtn).toHaveAttribute('aria-pressed', 'false');
      expect(fastBtn).toHaveAttribute('aria-pressed', 'false');

      const status = screen.getByTestId('transition-presets-status');
      expect(status).toHaveAttribute('role', 'status');
      expect(status).toHaveAttribute('aria-live', 'polite');
      expect(status).toHaveTextContent('2 adjacent cuts ready');
      expect(status).toHaveTextContent('Film Dissolve (s-curve, 0.75s)');

      // Switch to Dip to Black preset
      fireEvent.click(dipBtn);
      expect(filmBtn).toHaveAttribute('aria-pressed', 'false');
      expect(dipBtn).toHaveAttribute('aria-pressed', 'true');
      expect(status).toHaveTextContent('Dip to Black (dip-to-black, 1s)');

      // Apply to Adjacent Cuts in 1 click
      const applyBtn = screen.getByTestId('transition-presets-apply');
      expect(applyBtn).toHaveTextContent('Apply to Adjacent Cuts (2)');
      fireEvent.click(applyBtn);

      const stateAfter = useEditorStore.getState();
      // Single undoable history snapshot
      expect(stateAfter.past).toHaveLength(1);
      // Unlocked track adjacent clips updated
      expect(stateAfter.clips.c1.transitionOut).toBe('fade-black');
      expect(stateAfter.clips.c1.transitionDuration).toBe(1);
      expect(stateAfter.clips.c2.transitionIn).toBe('fade-black');
      expect(stateAfter.clips.c2.transitionOut).toBe('fade-black');
      expect(stateAfter.clips.c2.transitionDuration).toBe(1);
      expect(stateAfter.clips.c3.transitionIn).toBe('fade-black');
      expect(stateAfter.clips.c3.transitionDuration).toBe(1);
      // Locked track untouched
      expect(stateAfter.clips.l1.transitionOut).toBeUndefined();
      expect(stateAfter.clips.l2.transitionIn).toBeUndefined();
      expect(status).toHaveTextContent('Applied Dip to Black (dip-to-black, 1s) to 2 adjacent cuts');
      expect(toastSpy).toHaveBeenCalledTimes(1);

      // Single undo restores all clip transition metadata
      useEditorStore.getState().undo();
      const restored = useEditorStore.getState();
      expect(restored.clips.c1.transitionOut).toBeUndefined();
      expect(restored.clips.c2.transitionIn).toBeUndefined();
      expect(restored.clips.c3.transitionIn).toBeUndefined();
    });
  });

  describe('3. 480-Route SEO/AEO/GEO Expansion Parity', () => {
    it('registers Wave 87 Pro-NLE guides without duplicates and updates sitemap.xml, llms.txt & llms-full.txt to 480 routes', () => {
      const indexRaw = fs.readFileSync(
        path.join(ROOT, 'src/lib/seo/data/programmaticIndex.json'),
        'utf8',
      );
      const indexEntries = JSON.parse(indexRaw) as Array<{ slug: string; path: string }>;
      const slugs = indexEntries.map((entry) => entry.slug);

      // Zero duplicate slugs across the programmatic index
      expect(new Set(slugs).size).toBe(slugs.length);

      for (const slug of WAVE_87_GUIDE_SLUGS) {
        expect(slugs).toContain(slug);
        const guideFile = path.join(ROOT, 'src/lib/seo/data/programmatic', `${slug}.json`);
        expect(fs.existsSync(guideFile)).toBe(true);
      }

      const sitemap = fs.readFileSync(path.join(ROOT, 'public/sitemap.xml'), 'utf8');
      const locMatches = sitemap.match(/<loc>[^<]+<\/loc>/g) ?? [];
      expect(locMatches.length).toBeGreaterThanOrEqual(480);

      for (const slug of WAVE_87_GUIDE_SLUGS) {
        expect(sitemap).toContain(`/guides/${slug}</loc>`);
      }

      const llmsTxt = fs.readFileSync(path.join(ROOT, 'public/llms.txt'), 'utf8');
      const llmsFullTxt = fs.readFileSync(path.join(ROOT, 'public/llms-full.txt'), 'utf8');
      const llmsRouteMatch = llmsTxt.match(/\((\d+)\s+prerendered routes/);
      const llmsFullRouteMatch = llmsFullTxt.match(/Prerendered Coverage:\s+(\d+)\s+static/);
      expect(Number(llmsRouteMatch?.[1] ?? 0)).toBeGreaterThanOrEqual(480);
      expect(Number(llmsFullRouteMatch?.[1] ?? 0)).toBeGreaterThanOrEqual(480);
    });
  });
});
