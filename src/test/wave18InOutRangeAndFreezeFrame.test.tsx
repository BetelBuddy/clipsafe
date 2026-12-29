import { describe, it, expect, beforeEach, vi } from 'vitest';
import { render, screen, fireEvent, act } from '@testing-library/react';
import fs from 'node:fs';
import path from 'node:path';
import { useEditorStore, type Clip, type MediaFile } from '@/stores/editorStore';
import { serializeProjectBackup, parseAndValidateProjectBackup } from '@/lib/projectBackup';
import { sliceTimelineForExportRange, buildExportArgs } from '@/lib/exportPipeline';
import { DEFAULT_CAPTION_STYLE } from '@/lib/captionStyles';
import { useKeyboardShortcuts } from '@/hooks/useKeyboardShortcuts';
import { setSingleCharShortcutsEnabled } from '@/lib/shortcutPreferences';
import { Timeline } from '@/components/editor/Timeline';
import { PreviewPlayer } from '@/components/editor/PreviewPlayer';
import { ExportModal } from '@/components/editor/ExportModal';
import { TooltipProvider } from '@/components/ui/tooltip';
import { MemoryRouter } from 'react-router-dom';
import programmaticIndex from '@/lib/seo/data/programmaticIndex.json';

function makeVideoMedia(overrides: Partial<MediaFile> = {}): MediaFile {
  return {
    id: 'm1',
    name: 'sample.mp4',
    type: 'video',
    size: 1024 * 1024,
    duration: 12,
    width: 1920,
    height: 1080,
    url: 'blob:http://localhost/sample-video',
    file: new File(['video-bytes'], 'sample.mp4', { type: 'video/mp4' }),
    addedAt: Date.now(),
    ...overrides,
  };
}

function makeVideoClip(overrides: Partial<Clip> = {}): Clip {
  return {
    id: 'c1',
    trackId: 'v1',
    type: 'video',
    sourceFileId: 'm1',
    sourceFileName: 'sample.mp4',
    label: 'sample.mp4',
    startOnTimeline: 0,
    trimStart: 0,
    trimEnd: 10,
    duration: 10,
    volume: 1,
    speed: 1,
    opacity: 1,
    filters: [],
    fadeIn: 0,
    fadeOut: 0,
    color: 'hsl(217, 72%, 52%)',
    ...overrides,
  };
}

function ShortcutHarness() {
  useKeyboardShortcuts();
  return <div data-testid="shortcut-harness" />;
}

describe('Wave 18: In/Out Export Range, Insert Freeze Frame & SEO Guides', () => {
  beforeEach(() => {
    useEditorStore.getState().resetProject();
    setSingleCharShortcutsEnabled(true);
  });

  describe('Store: In/Out Export Range state, clamping, ordering, undo & backup', () => {
    it('clamps In/Out points to [0, duration], maintains ordering, and supports undo/redo', () => {
      const store = useEditorStore.getState();
      store.addMediaFile(makeVideoMedia());
      store.addClip(makeVideoClip({ id: 'c1', startOnTimeline: 0, duration: 10, trimEnd: 10 }));

      // Set In=2, Out=7
      useEditorStore.getState().setInPoint(2);
      useEditorStore.getState().setOutPoint(7);
      expect(useEditorStore.getState().inPoint).toBe(2);
      expect(useEditorStore.getState().outPoint).toBe(7);

      // Setting In >= Out clears stale Out so user can set a new Out point
      useEditorStore.getState().setInPoint(8.5);
      expect(useEditorStore.getState().inPoint).toBe(8.5);
      expect(useEditorStore.getState().outPoint).toBeNull();

      // Undo restores In=2, Out=7
      useEditorStore.getState().undo();
      expect(useEditorStore.getState().inPoint).toBe(2);
      expect(useEditorStore.getState().outPoint).toBe(7);

      // Clear In/Out is undoable
      useEditorStore.getState().clearInOutRange();
      expect(useEditorStore.getState().inPoint).toBeNull();
      expect(useEditorStore.getState().outPoint).toBeNull();

      useEditorStore.getState().undo();
      expect(useEditorStore.getState().inPoint).toBe(2);
      expect(useEditorStore.getState().outPoint).toBe(7);
    });

    it('round-trips inPoint/outPoint in .clipsafe.json and stays backwards compatible when omitted', () => {
      const state = useEditorStore.getState();
      const serialized = serializeProjectBackup({
        projectName: state.projectName,
        tracks: state.tracks,
        clips: state.clips,
        chapters: state.chapters,
        mediaFiles: [],
        aspectRatio: state.aspectRatio,
        fps: state.fps,
        duration: 15,
        playhead: 3,
        inPoint: 2.5,
        outPoint: 9.25,
      });

      const parsed = parseAndValidateProjectBackup(serialized);
      expect(parsed.inPoint).toBe(2.5);
      expect(parsed.outPoint).toBe(9.25);

      // Backwards compatibility: older backup JSON without inPoint/outPoint
      const legacyObj = JSON.parse(serialized);
      delete legacyObj.inPoint;
      delete legacyObj.outPoint;
      const parsedLegacy = parseAndValidateProjectBackup(JSON.stringify(legacyObj));
      expect(parsedLegacy.inPoint).toBeNull();
      expect(parsedLegacy.outPoint).toBeNull();
    });
  });

  describe('Keyboard shortcuts: I / O / Alt+X & WCAG 2.1.4 toggle', () => {
    it('sets In (I), Out (O), clears (Alt+X), and respects singleCharShortcutsEnabled', () => {
      const store = useEditorStore.getState();
      store.addClip(makeVideoClip({ id: 'c1', startOnTimeline: 0, duration: 10, trimEnd: 10 }));
      store.setPlayhead(2.5);

      render(
        <MemoryRouter initialEntries={['/editor']}>
          <ShortcutHarness />
        </MemoryRouter>,
      );

      fireEvent.keyDown(window, { key: 'i' });
      expect(useEditorStore.getState().inPoint).toBe(2.5);

      act(() => {
        useEditorStore.getState().setPlayhead(6.5);
      });
      fireEvent.keyDown(window, { key: 'o' });
      expect(useEditorStore.getState().outPoint).toBe(6.5);

      // Alt+X clears both
      fireEvent.keyDown(window, { key: 'x', altKey: true });
      expect(useEditorStore.getState().inPoint).toBeNull();
      expect(useEditorStore.getState().outPoint).toBeNull();

      // Disable WCAG 2.1.4 single-character shortcuts -> I and O ignored
      act(() => {
        setSingleCharShortcutsEnabled(false);
        useEditorStore.getState().setPlayhead(4);
      });
      fireEvent.keyDown(window, { key: 'i' });
      fireEvent.keyDown(window, { key: 'o' });
      expect(useEditorStore.getState().inPoint).toBeNull();
      expect(useEditorStore.getState().outPoint).toBeNull();
    });
  });

  describe('Export pipeline: sliceTimelineForExportRange & buildExportArgs', () => {
    it('slices and rebases overlapping clips, captions, and chapters to [0, out - in]', () => {
      const videoClip = makeVideoClip({
        id: 'v1',
        startOnTimeline: 0,
        duration: 10,
        trimStart: 0,
        trimEnd: 10,
        speed: 1,
      });
      const textClip: Clip = {
        ...makeVideoClip({
          id: 't1',
          trackId: 't1',
          type: 'text',
          sourceFileId: '',
          sourceFileName: 'Title',
          startOnTimeline: 4,
          duration: 6,
          trimStart: 0,
          trimEnd: 6,
        }),
        textContent: {
          text: 'Hello Range',
          fontSize: 48,
          fontFamily: 'Inter',
          color: '#ffffff',
          backgroundColor: 'transparent',
          bold: true,
          align: 'center',
          preset: 'title',
        },
      };
      const outOfRangeClip = makeVideoClip({
        id: 'v2',
        startOnTimeline: 12,
        duration: 4,
        trimStart: 0,
        trimEnd: 4,
      });

      const sliced = sliceTimelineForExportRange({
        clips: [videoClip, textClip, outOfRangeClip],
        captions: [
          {
            id: 'cap1',
            speaker: 'Speaker 1',
            start: 1,
            end: 2.5,
            words: [{ id: 'w1', text: 'Before', start: 1, end: 2.5, confidence: 1, type: 'word', deleted: false }],
          },
          {
            id: 'cap2',
            speaker: 'Speaker 1',
            start: 3,
            end: 7,
            words: [{ id: 'w2', text: 'Inside', start: 3, end: 7, confidence: 1, type: 'word', deleted: false }],
          },
        ],
        chapters: [
          { id: 'ch1', time: 1, label: 'Before' },
          { id: 'ch2', time: 5, label: 'Mid' },
        ],
        rangeStart: 3,
        rangeEnd: 8,
      });

      expect(sliced.clips.map((c) => c.id)).toEqual(['v1', 't1']);
      expect(sliced.clips[0].startOnTimeline).toBe(0);
      expect(sliced.clips[0].trimStart).toBe(3);
      expect(sliced.clips[0].trimEnd).toBe(8);
      expect(sliced.clips[0].duration).toBe(5);

      expect(sliced.clips[1].startOnTimeline).toBe(1);
      expect(sliced.clips[1].duration).toBe(4);

      expect(sliced.captions).toHaveLength(1);
      expect(sliced.captions[0].start).toBe(0);
      expect(sliced.captions[0].end).toBe(4);

      expect(sliced.chapters).toHaveLength(1);
      expect(sliced.chapters[0].time).toBe(2);

      const plan = buildExportArgs({
        clips: [videoClip, textClip, outOfRangeClip],
        format: 'mp4',
        quality: 'medium',
        resolution: '720p',
        burnCaptions: false,
        captions: [],
        captionStyle: DEFAULT_CAPTION_STYLE,
        inOutRange: { start: 3, end: 8 },
      });

      expect(plan.args).toContain('-ss');
      expect(plan.args).toContain('3.000');
      expect(plan.args).toContain('-t');
      expect(plan.args).toContain('5.000');
      const vfIdx = plan.args.indexOf('-vf');
      expect(vfIdx).toBeGreaterThan(-1);
      expect(plan.args[vfIdx + 1]).toContain('Hello Range');
    });
  });

  describe('Store: insertFreezeFrame at playhead', () => {
    it('splits active video clip, inserts 3s freeze-frame image clip, shifts unlocked downstream clips, respects locked tracks, and undoes atomically', () => {
      const store = useEditorStore.getState();
      store.addMediaFile(makeVideoMedia());
      store.addClip(makeVideoClip({ id: 'c1', trackId: 'v1', startOnTimeline: 0, duration: 10, trimEnd: 10 }));
      store.addClip(makeVideoClip({ id: 'c2', trackId: 'v1', startOnTimeline: 10, duration: 4, trimEnd: 4 }));

      // Add a second locked track with a clip at t=6 to verify locked tracks are not shifted
      const lockedTrackId = store.addTrack('video');
      store.addClip(makeVideoClip({ id: 'locked-c', trackId: lockedTrackId, startOnTimeline: 6, duration: 3, trimEnd: 3 }));
      store.toggleTrackLock(lockedTrackId);

      // Position playhead strictly inside c1 at t=4
      store.setPlayhead(4);

      const pngFile = new File(['png-bytes'], 'freeze-04.00s.png', { type: 'image/png' });
      const createdId = useEditorStore
        .getState()
        .insertFreezeFrame(pngFile, 'blob:http://localhost/freeze-frame', 3);

      expect(createdId).toBeTruthy();
      const after = useEditorStore.getState();

      // Original c1 split into left [0, 4] and right [7, 13]
      expect(after.clips['c1'].duration).toBeCloseTo(4, 3);
      expect(after.clips['c1'].trimEnd).toBeCloseTo(4, 3);

      // Freeze-frame clip inserted at [4, 7]
      const freezeClip = after.clips[createdId!];
      expect(freezeClip.type).toBe('image');
      expect(freezeClip.startOnTimeline).toBeCloseTo(4, 3);
      expect(freezeClip.duration).toBe(3);

      // Downstream unlocked clip c2 shifted by +3s (10 -> 13)
      expect(after.clips['c2'].startOnTimeline).toBeCloseTo(13, 3);

      // Locked track clip remained at 6s
      expect(after.clips['locked-c'].startOnTimeline).toBe(6);

      // Single-step undo restores original c1 (10s), c2 (10s), and removes freeze clip
      useEditorStore.getState().undo();
      const undone = useEditorStore.getState();
      expect(undone.clips['c1'].duration).toBe(10);
      expect(undone.clips['c2'].startOnTimeline).toBe(10);
      expect(undone.clips[createdId!]).toBeUndefined();
    });

    it('returns null when active video clip track is locked', () => {
      const store = useEditorStore.getState();
      store.addMediaFile(makeVideoMedia());
      store.addClip(makeVideoClip({ id: 'c1', trackId: 'v1', startOnTimeline: 0, duration: 10, trimEnd: 10 }));
      store.toggleTrackLock('v1');
      store.setPlayhead(3);

      const pngFile = new File(['png-bytes'], 'freeze.png', { type: 'image/png' });
      const result = useEditorStore
        .getState()
        .insertFreezeFrame(pngFile, 'blob:http://localhost/freeze-locked', 3);

      expect(result).toBeNull();
    });
  });

  describe('UI integration: Timeline In/Out overlay, ExportModal range toggle & PreviewPlayer Freeze Frame', () => {
    it('renders In/Out range overlay & badge on Timeline and clears on click', () => {
      const store = useEditorStore.getState();
      store.addClip(makeVideoClip({ id: 'c1', startOnTimeline: 0, duration: 10, trimEnd: 10 }));
      store.setInPoint(2);
      store.setOutPoint(6);

      render(
        <TooltipProvider>
          <Timeline />
        </TooltipProvider>,
      );

      expect(screen.getByTestId('timeline-in-out-range')).toBeInTheDocument();
      expect(screen.getByTestId('timeline-in-marker')).toBeInTheDocument();
      expect(screen.getByTestId('timeline-out-marker')).toBeInTheDocument();
      expect(screen.getByTestId('timeline-in-out-badge')).toBeInTheDocument();

      fireEvent.click(screen.getByRole('button', { name: /clear in\/out/i }));
      expect(useEditorStore.getState().inPoint).toBeNull();
      expect(useEditorStore.getState().outPoint).toBeNull();
    });

    it('shows Export In/Out range toggle in ExportModal when a valid range is set', () => {
      const store = useEditorStore.getState();
      store.addMediaFile(makeVideoMedia());
      store.addClip(makeVideoClip({ id: 'c1', startOnTimeline: 0, duration: 10, trimEnd: 10 }));
      store.setInPoint(1);
      store.setOutPoint(5);

      render(<ExportModal onClose={vi.fn()} />);

      expect(screen.getByTestId('export-in-out-range-row')).toBeInTheDocument();
      const toggle = screen.getByRole('switch', { name: /export in\/out range only/i });
      expect(toggle).toHaveAttribute('aria-checked', 'true');
    });

    it('renders Freeze Frame (3s) button in PreviewPlayer enabled for unlocked video and disabled when track is locked', () => {
      const store = useEditorStore.getState();
      store.addMediaFile(makeVideoMedia());
      store.addClip(makeVideoClip({ id: 'c1', trackId: 'v1', startOnTimeline: 0, duration: 10, trimEnd: 10 }));
      store.setPlayhead(3);

      const { rerender } = render(<PreviewPlayer />);
      const freezeBtn = screen.getByRole('button', { name: /freeze frame \(3s\)/i });
      expect(freezeBtn).not.toBeDisabled();

      act(() => {
        useEditorStore.getState().toggleTrackLock('v1');
      });
      rerender(<PreviewPlayer />);
      expect(screen.getByRole('button', { name: /freeze frame \(3s\)/i })).toBeDisabled();
    });
  });

  describe('SEO / AEO / GEO: Wave 18 guides & llms.txt', () => {
    it('includes all 4 new Wave 18 /guides/* pages in programmaticIndex, sitemap.xml, llms.txt, and llms-full.txt', () => {
      const expectedPaths = [
        '/guides/create-freeze-frame-in-video-online',
        '/guides/export-clip-section-in-out-range-browser',
        '/guides/add-background-music-to-video-offline',
        '/guides/blur-or-pixelate-video-privately-in-browser',
      ];

      const indexedPaths = new Set(programmaticIndex.map((entry) => entry.path));
      const root = process.cwd();
      const sitemap = fs.readFileSync(path.join(root, 'public', 'sitemap.xml'), 'utf8');
      const llms = fs.readFileSync(path.join(root, 'public', 'llms.txt'), 'utf8');
      const llmsFull = fs.readFileSync(path.join(root, 'public', 'llms-full.txt'), 'utf8');

      for (const routePath of expectedPaths) {
        expect(indexedPaths.has(routePath)).toBe(true);
        expect(sitemap).toContain(routePath);
        expect(llms).toContain(routePath);
        expect(llmsFull).toContain(routePath);
      }

      expect(llms).toContain('In/Out Export Range');
      expect(llms).toContain('Freeze Frame');
      expect(llmsFull).toContain('In/Out Export Range');
      expect(llmsFull).toContain('Insert Freeze Frame');
    });
  });
});
