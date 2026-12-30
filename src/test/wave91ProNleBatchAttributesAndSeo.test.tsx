import fs from 'node:fs';
import path from 'node:path';
import { describe, it, expect, beforeEach, vi } from 'vitest';
import { render, screen, fireEvent, act } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { toast } from 'sonner';
import { DropdownMenu } from '@/components/ui/dropdown-menu';
import { ToolBarOverflowMenu } from '@/components/editor/ToolBarOverflowMenu';
import {
  ALL_CLIP_ATTRIBUTE_CATEGORIES,
  CLIP_ATTRIBUTE_CATEGORY_LABELS,
  applyClipAttributesToClips,
  extractClipAttributes,
  formatAttributeSnapshotSummary,
  type ClipAttributeTrack,
} from '@/lib/clipAttributesEngine';
import { useEditorStore, type Clip, type Track } from '@/stores/editorStore';

const ROOT = process.cwd();

const WAVE_91_GUIDE_SLUGS = [
  'convert-smpte-drop-frame-timecode-and-export-marker-cue-sheets-browser',
  'copy-and-paste-clip-attributes-across-multiple-video-clips-browser',
  'style-caption-background-box-and-safe-subtitle-position-browser',
  'export-broadcast-ready-video-with-preflight-and-loudness-check-browser',
] as const;

function makeTrack(overrides: Partial<Track> = {}): Track {
  return {
    id: 'v1',
    type: 'video',
    label: 'Video 1',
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
    trackId: 'v1',
    type: 'video',
    sourceFileId: 'media-1',
    sourceFileName: 'hero.mp4',
    startOnTimeline: 0,
    trimStart: 0,
    trimEnd: 0,
    duration: 4,
    filters: [],
    color: '#3b82f6',
    label: 'Hero Clip',
    opacity: 1,
    volume: 1,
    speed: 1,
    ...overrides,
  };
}

describe('Wave 91 — Multi-Clip Batch Attributes Copy/Paste Engine + 488-Route SEO/AEO/GEO Expansion', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    useEditorStore.setState({
      projectName: 'Wave 91 Batch Attributes Project',
      playhead: 0,
      tracks: [
        makeTrack({ id: 'v1', type: 'video', label: 'Video 1', locked: false }),
        makeTrack({ id: 'v2', type: 'video', label: 'Locked Video 2', locked: true }),
      ],
      clips: {},
      mediaFiles: [],
      selection: [],
      past: [],
      future: [],
      duration: 12,
      liveAnnouncement: '',
    });
  });

  describe('1. clipAttributesEngine.ts — pure zero-dep engine', () => {
    it('exports deeply frozen ALL_CLIP_ATTRIBUTE_CATEGORIES and ReadonlyMap labels', () => {
      expect(ALL_CLIP_ATTRIBUTE_CATEGORIES).toHaveLength(7);
      expect(Object.isFrozen(ALL_CLIP_ATTRIBUTE_CATEGORIES)).toBe(true);
      expect(CLIP_ATTRIBUTE_CATEGORY_LABELS.size).toBe(7);

      for (const cat of ALL_CLIP_ATTRIBUTE_CATEGORIES) {
        expect(typeof CLIP_ATTRIBUTE_CATEGORY_LABELS.get(cat)).toBe('string');
      }
    });

    it('extractClipAttributes deeply freezes, deep-clones nested objects, sanitizes non-finite numbers, and computes availableCategories', () => {
      const source = makeClip({
        id: 'hero',
        label: 'Graded Hero',
        transform: {
          x: 12,
          y: -8,
          scale: 1.35,
          rotation: 15,
          flipH: true,
          flipV: false,
        },
        filters: [
          {
            id: 'f-color',
            type: 'color-adjust',
            label: 'Warm',
            params: { brightness: 0.05, contrast: 1.2, saturation: Number.NaN },
          },
        ],
        volume: 0.75,
        muted: false,
        fadeIn: 0.5,
        fadeOut: 0.8,
        speed: 1.5,
        chromaKey: {
          enabled: true,
          keyColorHex: '#00b140',
          similarity: 0.4,
          smoothness: 0.15,
          spillSuppression: 0.7,
          edgeFeather: 0.1,
        },
        shapeMask: {
          shape: 'ellipse',
          centerX: 0.5,
          centerY: 0.5,
          radiusX: 0.35,
          radiusY: 0.35,
          feather: 0.06,
          invert: false,
        },
        opacity: 0.85,
      });

      const snapshot = extractClipAttributes(source);

      expect(Object.isFrozen(snapshot)).toBe(true);
      expect(Object.isFrozen(snapshot.availableCategories)).toBe(true);
      expect(Object.isFrozen(snapshot.transform)).toBe(true);
      expect(Object.isFrozen(snapshot.color)).toBe(true);
      expect(Object.isFrozen(snapshot.color?.filters)).toBe(true);
      expect(Object.isFrozen(snapshot.audio)).toBe(true);
      expect(Object.isFrozen(snapshot.speed)).toBe(true);
      expect(Object.isFrozen(snapshot.chromaKey)).toBe(true);
      expect(Object.isFrozen(snapshot.shapeMask)).toBe(true);

      expect(snapshot.sourceClipId).toBe('hero');
      expect(snapshot.sourceClipName).toBe('Graded Hero');
      expect(snapshot.availableCategories).toEqual([
        'transform',
        'color',
        'audio',
        'speed',
        'chromaKey',
        'shapeMask',
        'opacity',
      ]);
      expect(snapshot.color?.filters[0].params.saturation).toBe(0);

      // Mutating original clip afterwards must NOT mutate frozen snapshot
      source.transform!.scale = 4;
      source.chromaKey!.similarity = 0.99;
      source.filters[0].params.contrast = 9;
      expect(snapshot.transform?.scale).toBe(1.35);
      expect(snapshot.chromaKey?.similarity).toBe(0.4);
      expect(snapshot.color?.filters[0].params.contrast).toBe(1.2);

      // Minimal clip without transform/filters/chromaKey/shapeMask only lists present categories
      const plain = makeClip({ id: 'plain', label: 'Plain Clip', opacity: Number.NaN, speed: Number.POSITIVE_INFINITY });
      const plainSnap = extractClipAttributes(plain);
      expect(plainSnap.availableCategories).toEqual(['audio', 'speed', 'opacity']);
      expect(plainSnap.opacity).toBe(1);
      expect(plainSnap.speed?.speed).toBe(1);

      expect(formatAttributeSnapshotSummary(snapshot, ['audio', 'opacity'])).toBe(
        'Copied from "Graded Hero" · 2/7 groups (Audio, Opacity)',
      );
    });

    it('applyClipAttributesToClips selectively pastes only requested categories, skips locked tracks, never mutates inputs, and handles 0 matches', () => {
      const hero = makeClip({
        id: 'hero',
        trackId: 'v1',
        label: 'Hero',
        transform: { x: 25, y: 10, scale: 1.5, rotation: 20, flipH: false, flipV: false },
        volume: 0.4,
        muted: true,
        fadeIn: 0.3,
        fadeOut: 0.6,
        speed: 2,
        opacity: 0.65,
        chromaKey: {
          enabled: true,
          keyColorHex: '#00b140',
          similarity: 0.42,
          smoothness: 0.12,
          spillSuppression: 0.65,
          edgeFeather: 0.08,
        },
      });
      const target1 = makeClip({
        id: 't1',
        trackId: 'v1',
        label: 'Target 1',
        transform: { x: 0, y: 0, scale: 1, rotation: 0, flipH: false, flipV: false },
        volume: 1,
        speed: 1,
        opacity: 1,
      });
      const lockedTarget = makeClip({
        id: 'l1',
        trackId: 'v2',
        label: 'Locked Clip',
        volume: 1,
        speed: 1,
        opacity: 1,
      });

      const tracks: ClipAttributeTrack[] = [
        { id: 'v1', label: 'Video 1', locked: false, clips: [hero, target1] },
        { id: 'v2', label: 'Video 2', locked: true, clips: [lockedTarget] },
      ];

      const snapshot = extractClipAttributes(hero);
      const result = applyClipAttributesToClips(
        tracks,
        new Set(['t1', 'l1']),
        snapshot,
        ['audio', 'opacity', 'chromaKey'],
      );

      expect(Object.isFrozen(result)).toBe(true);
      expect(Object.isFrozen(result.tracks)).toBe(true);
      expect(result.updatedCount).toBe(1);
      expect(result.skippedLockedCount).toBe(1);
      expect(result.summary).toBe('Pasted 3 attribute groups to 1 clip (1 locked skipped)');

      // Original inputs are untouched
      expect(target1.volume).toBe(1);
      expect(target1.opacity).toBe(1);
      expect(target1.chromaKey).toBeUndefined();

      // Target 1 received audio + opacity + chromaKey, while transform & speed stayed untouched
      const updatedT1 = result.tracks[0].clips.find((c) => c.id === 't1')!;
      expect(updatedT1.volume).toBe(0.4);
      expect(updatedT1.muted).toBe(true);
      expect(updatedT1.fadeIn).toBe(0.3);
      expect(updatedT1.fadeOut).toBe(0.6);
      expect(updatedT1.opacity).toBe(0.65);
      expect(updatedT1.chromaKey?.enabled).toBe(true);
      expect(updatedT1.chromaKey).not.toBe(snapshot.chromaKey);
      expect(updatedT1.transform?.scale).toBe(1);
      expect(updatedT1.speed).toBe(1);

      // Locked track clip remained untouched
      const untouchedLocked = result.tracks[1].clips[0];
      expect(untouchedLocked.volume).toBe(1);
      expect(untouchedLocked.opacity).toBe(1);

      // 0 matches handling
      const noMatch = applyClipAttributesToClips(tracks, ['does-not-exist'], snapshot, ['audio']);
      expect(noMatch.updatedCount).toBe(0);
      expect(noMatch.skippedLockedCount).toBe(0);
      expect(noMatch.summary).toContain('No matching unlocked clips');

      // Empty categories handling
      const noCats = applyClipAttributesToClips(tracks, ['t1'], snapshot, []);
      expect(noCats.updatedCount).toBe(0);
      expect(noCats.summary).toContain('No matching attribute groups');
    });
  });

  describe('2. Lazy ToolBarOverflowMenu — Paste Clip Attributes UI', () => {
    it('copies from selected clip, toggles aria-pressed category chips, pastes to unlocked clips with single-snapshot Undo, skips locked tracks, and updates polite status', () => {
      const toastSuccessSpy = vi.spyOn(toast, 'success').mockImplementation(() => 'toast-id');

      useEditorStore.setState({
        clips: {
          src: makeClip({
            id: 'src',
            trackId: 'v1',
            label: 'Source Hero',
            transform: { x: 15, y: -5, scale: 1.4, rotation: 10, flipH: false, flipV: false },
            volume: 0.5,
            muted: false,
            fadeIn: 0.25,
            fadeOut: 0.25,
            speed: 1.75,
            opacity: 0.7,
          }),
          dst1: makeClip({
            id: 'dst1',
            trackId: 'v1',
            label: 'Dest 1',
            transform: { x: 0, y: 0, scale: 1, rotation: 0, flipH: false, flipV: false },
            volume: 1,
            speed: 1,
            opacity: 1,
          }),
          dstLocked: makeClip({
            id: 'dstLocked',
            trackId: 'v2',
            label: 'Dest Locked',
            volume: 1,
            speed: 1,
            opacity: 1,
          }),
        },
        selection: ['src'],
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

      expect(screen.getByTestId('paste-attributes-panel')).toBeInTheDocument();
      const status = screen.getByTestId('paste-attributes-status');
      expect(status).toHaveAttribute('role', 'status');
      expect(status).toHaveAttribute('aria-live', 'polite');

      // 1-click Copy Attributes from Selected
      fireEvent.click(screen.getByTestId('copy-clip-attributes'));
      expect(status).toHaveTextContent('Copied from "Source Hero"');
      expect(toastSuccessSpy).toHaveBeenCalledTimes(1);

      // Toggle off Transform, Color, Speed, Mask/Key so only Audio + Opacity remain active
      const transformChip = screen.getByTestId('paste-attr-chip-transform');
      const colorChip = screen.getByTestId('paste-attr-chip-color');
      const audioChip = screen.getByTestId('paste-attr-chip-audio');
      const speedChip = screen.getByTestId('paste-attr-chip-speed');
      const maskKeyChip = screen.getByTestId('paste-attr-chip-mask-key');
      const opacityChip = screen.getByTestId('paste-attr-chip-opacity');

      expect(transformChip).toHaveAttribute('aria-pressed', 'true');
      expect(audioChip).toHaveAttribute('aria-pressed', 'true');

      fireEvent.click(transformChip);
      fireEvent.click(colorChip);
      fireEvent.click(speedChip);
      fireEvent.click(maskKeyChip);

      expect(transformChip).toHaveAttribute('aria-pressed', 'false');
      expect(speedChip).toHaveAttribute('aria-pressed', 'false');
      expect(audioChip).toHaveAttribute('aria-pressed', 'true');
      expect(opacityChip).toHaveAttribute('aria-pressed', 'true');

      // Select unlocked dst1 + locked dstLocked
      act(() => {
        useEditorStore.setState({ selection: ['dst1', 'dstLocked'] });
      });

      // Paste Attributes to Selection
      fireEvent.click(screen.getByTestId('paste-clip-attributes'));

      const stateAfter = useEditorStore.getState();
      expect(stateAfter.past).toHaveLength(1);
      // dst1 updated with Audio + Opacity only; Transform & Speed preserved
      expect(stateAfter.clips.dst1.volume).toBe(0.5);
      expect(stateAfter.clips.dst1.fadeIn).toBe(0.25);
      expect(stateAfter.clips.dst1.opacity).toBe(0.7);
      expect(stateAfter.clips.dst1.transform?.scale).toBe(1);
      expect(stateAfter.clips.dst1.speed).toBe(1);
      // Locked clip untouched
      expect(stateAfter.clips.dstLocked.volume).toBe(1);
      expect(stateAfter.clips.dstLocked.opacity).toBe(1);
      expect(status).toHaveTextContent('Pasted 2 attribute groups to 1 clip (1 locked skipped)');

      // Single-snapshot Undo restores dst1 cleanly
      act(() => {
        useEditorStore.getState().undo();
      });
      const restored = useEditorStore.getState();
      expect(restored.clips.dst1.volume).toBe(1);
      expect(restored.clips.dst1.opacity).toBe(1);
    });
  });

  describe('3. 488-Route SEO/AEO/GEO Expansion Parity', () => {
    it('registers Wave 91 Pro-NLE guides without duplicates and updates sitemap.xml, llms.txt & llms-full.txt to 488 routes', () => {
      const indexRaw = fs.readFileSync(
        path.join(ROOT, 'src/lib/seo/data/programmaticIndex.json'),
        'utf8',
      );
      const indexEntries = JSON.parse(indexRaw) as Array<{ slug: string; path: string }>;
      const slugs = indexEntries.map((entry) => entry.slug);

      // Zero duplicate slugs across the programmatic index
      expect(new Set(slugs).size).toBe(slugs.length);

      for (const slug of WAVE_91_GUIDE_SLUGS) {
        expect(slugs).toContain(slug);
        const guideFile = path.join(ROOT, 'src/lib/seo/data/programmatic', `${slug}.json`);
        expect(fs.existsSync(guideFile)).toBe(true);
      }

      const sitemap = fs.readFileSync(path.join(ROOT, 'public/sitemap.xml'), 'utf8');
      const locMatches = sitemap.match(/<loc>[^<]+<\/loc>/g) ?? [];
      expect(locMatches.length).toBeGreaterThanOrEqual(488);

      for (const slug of WAVE_91_GUIDE_SLUGS) {
        expect(sitemap).toContain(`/guides/${slug}</loc>`);
      }

      const llmsTxt = fs.readFileSync(path.join(ROOT, 'public/llms.txt'), 'utf8');
      const llmsFullTxt = fs.readFileSync(path.join(ROOT, 'public/llms-full.txt'), 'utf8');
      const llmsRouteMatch = llmsTxt.match(/\((\d+)\s+prerendered routes/);
      const llmsFullRouteMatch = llmsFullTxt.match(/Prerendered Coverage:\s+(\d+)\s+static/);
      expect(Number(llmsRouteMatch?.[1] ?? 0)).toBeGreaterThanOrEqual(488);
      expect(Number(llmsFullRouteMatch?.[1] ?? 0)).toBeGreaterThanOrEqual(488);
    });
  });
});
