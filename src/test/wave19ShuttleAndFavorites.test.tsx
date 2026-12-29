import fs from 'node:fs';
import path from 'node:path';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { act, render, screen, fireEvent } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { useEditorStore } from '@/stores/editorStore';
import { PreviewPlayer } from '@/components/editor/PreviewPlayer';
import { Timeline } from '@/components/editor/Timeline';
import { useKeyboardShortcuts } from '@/hooks/useKeyboardShortcuts';
import {
  FAVORITE_TOOLS_STORAGE_KEY,
  getFavoriteToolIds,
  isFavoriteTool,
  toggleFavoriteTool,
} from '@/lib/favoriteTools';
import programmaticIndex from '@/lib/seo/data/programmaticIndex.json';

function EditorShortcutHarness() {
  useKeyboardShortcuts();
  return null;
}

function seedTwoTracksAndThreeClips() {
  const store = useEditorStore.getState();
  store.resetProject();
  const tracks = useEditorStore.getState().tracks;
  const v1 = tracks.find((t) => t.type === 'video')!;
  const a1 = tracks.find((t) => t.type === 'audio')!;

  useEditorStore.getState().addMediaFile({
    id: 'media-1',
    file: new File(['video'], 'clip1.mp4', { type: 'video/mp4' }),
    url: 'blob:http://localhost/clip1',
    name: 'clip1.mp4',
    duration: 10,
    width: 1920,
    height: 1080,
    size: 1024,
    type: 'video',
    addedAt: Date.now(),
  });

  useEditorStore.getState().addClip({
    id: 'clip-v1-a',
    trackId: v1.id,
    type: 'video',
    sourceFileId: 'media-1',
    sourceFileName: 'clip1.mp4',
    startOnTimeline: 0,
    trimStart: 0,
    trimEnd: 4,
    duration: 4,
    sourceDuration: 10,
    filters: [],
    color: '#3b82f6',
    label: 'Clip A',
    opacity: 1,
    volume: 1,
    speed: 1,
  });

  useEditorStore.getState().addClip({
    id: 'clip-v1-b',
    trackId: v1.id,
    type: 'video',
    sourceFileId: 'media-1',
    sourceFileName: 'clip1.mp4',
    startOnTimeline: 4,
    trimStart: 4,
    trimEnd: 8,
    duration: 4,
    sourceDuration: 10,
    filters: [],
    color: '#6366f1',
    label: 'Clip B',
    opacity: 1,
    volume: 1,
    speed: 1,
  });

  useEditorStore.getState().addClip({
    id: 'clip-a1-c',
    trackId: a1.id,
    type: 'audio',
    sourceFileId: 'media-1',
    sourceFileName: 'clip1.mp4',
    startOnTimeline: 0,
    trimStart: 0,
    trimEnd: 5,
    duration: 5,
    sourceDuration: 10,
    filters: [],
    color: '#10b981',
    label: 'Audio C',
    opacity: 1,
    volume: 1,
    speed: 1,
  });

  return { v1, a1 };
}

describe('Wave 19 — J/K/L Shuttle, Loop Playback, Multi-Clip Selection, Favorites & SEO', () => {
  beforeEach(() => {
    useEditorStore.getState().resetProject();
    useEditorStore.setState({ loopPlayback: false, playbackRate: 1, isPlaying: false });
    window.localStorage.clear();
    vi.restoreAllMocks();
  });

  describe('J/K/L variable-speed shuttle playback & loop toggle', () => {
    it('steps shuttleBackward (-1 -> -2 -> -4), shuttlePause (1, paused), and shuttleForward (1 -> 2 -> 4)', () => {
      const store = useEditorStore.getState();
      expect(store.playbackRate).toBe(1);
      expect(store.isPlaying).toBe(false);
      expect(store.loopPlayback).toBe(false);

      // Reverse shuttle from paused -> -1 -> -2 -> -4 -> stays -4
      store.shuttleBackward();
      expect(useEditorStore.getState().isPlaying).toBe(true);
      expect(useEditorStore.getState().playbackRate).toBe(-1);

      useEditorStore.getState().shuttleBackward();
      expect(useEditorStore.getState().playbackRate).toBe(-2);

      useEditorStore.getState().shuttleBackward();
      expect(useEditorStore.getState().playbackRate).toBe(-4);

      useEditorStore.getState().shuttleBackward();
      expect(useEditorStore.getState().playbackRate).toBe(-4);

      // Switching straight to forward resets to +1 -> +2 -> +4 -> stays +4
      useEditorStore.getState().shuttleForward();
      expect(useEditorStore.getState().isPlaying).toBe(true);
      expect(useEditorStore.getState().playbackRate).toBe(1);

      useEditorStore.getState().shuttleForward();
      expect(useEditorStore.getState().playbackRate).toBe(2);

      useEditorStore.getState().shuttleForward();
      expect(useEditorStore.getState().playbackRate).toBe(4);

      useEditorStore.getState().shuttleForward();
      expect(useEditorStore.getState().playbackRate).toBe(4);

      // Pause resets speed to 1x
      useEditorStore.getState().shuttlePause();
      expect(useEditorStore.getState().isPlaying).toBe(false);
      expect(useEditorStore.getState().playbackRate).toBe(1);

      // Loop toggle flips cleanly
      useEditorStore.getState().toggleLoopPlayback();
      expect(useEditorStore.getState().loopPlayback).toBe(true);
      useEditorStore.getState().toggleLoopPlayback();
      expect(useEditorStore.getState().loopPlayback).toBe(false);
    });

    it('renders accessible Loop toggle in PreviewPlayer and loops within In/Out range during rAF playback', () => {
      seedTwoTracksAndThreeClips();
      useEditorStore.setState({
        inPoint: 2,
        outPoint: 5,
        playhead: 4.5,
        loopPlayback: false,
      });

      vi.spyOn(HTMLMediaElement.prototype, 'play').mockResolvedValue(undefined);
      vi.spyOn(HTMLMediaElement.prototype, 'pause').mockImplementation(() => {});
      const rafCallbacks: FrameRequestCallback[] = [];
      vi.spyOn(window, 'requestAnimationFrame').mockImplementation((cb) => {
        rafCallbacks.push(cb);
        return rafCallbacks.length;
      });
      vi.spyOn(window, 'cancelAnimationFrame').mockImplementation(() => {});

      render(
        <MemoryRouter initialEntries={['/editor']}>
          <PreviewPlayer />
        </MemoryRouter>,
      );

      const loopBtn = screen.getByTestId('loop-playback-toggle');
      expect(loopBtn).toHaveAttribute('aria-pressed', 'false');
      fireEvent.click(loopBtn);
      expect(useEditorStore.getState().loopPlayback).toBe(true);
      expect(loopBtn).toHaveAttribute('aria-pressed', 'true');

      // Start forward playback and advance past outPoint (5s) -> wraps to inPoint (2s)
      act(() => {
        useEditorStore.getState().shuttleForward();
      });
      expect(rafCallbacks.length).toBeGreaterThan(0);

      // First rAF initializes `last`, second advances by 1.0s (4.5 -> 5.5 >= 5 -> loops to 2)
      act(() => {
        const cb1 = rafCallbacks.shift()!;
        cb1(1000);
        const cb2 = rafCallbacks.shift()!;
        cb2(2000);
      });

      expect(useEditorStore.getState().playhead).toBe(2);
      expect(useEditorStore.getState().isPlaying).toBe(true);
    });
  });

  describe('Multi-clip timeline selection (Shift/Ctrl+Click, Ctrl+A, Esc)', () => {
    it('supports toggleClipSelection, selectAllUnlockedClips skipping locked tracks, and clearSelection', () => {
      const { a1 } = seedTwoTracksAndThreeClips();
      useEditorStore.getState().toggleTrackLock(a1.id);

      // Select all unlocked clips skips clip on locked audio track
      useEditorStore.getState().selectAllUnlockedClips();
      expect(useEditorStore.getState().selection).toEqual(['clip-v1-a', 'clip-v1-b']);

      // Toggle removes an already-selected clip
      useEditorStore.getState().toggleClipSelection('clip-v1-a');
      expect(useEditorStore.getState().selection).toEqual(['clip-v1-b']);

      // Toggle adds it back
      useEditorStore.getState().toggleClipSelection('clip-v1-a');
      expect(useEditorStore.getState().selection).toEqual(['clip-v1-b', 'clip-v1-a']);

      // Clear selection empties array
      useEditorStore.getState().clearSelection();
      expect(useEditorStore.getState().selection).toEqual([]);
    });

    it('wires Ctrl/Cmd+A and Escape in useKeyboardShortcuts and renders N selected badge in Timeline', () => {
      const { a1 } = seedTwoTracksAndThreeClips();
      useEditorStore.getState().toggleTrackLock(a1.id);

      render(
        <MemoryRouter initialEntries={['/editor']}>
          <EditorShortcutHarness />
          <Timeline />
        </MemoryRouter>,
      );

      // Ctrl+A selects unlocked clips and displays "2 selected"
      fireEvent.keyDown(window, { key: 'a', ctrlKey: true });
      expect(useEditorStore.getState().selection).toHaveLength(2);
      expect(screen.getByTestId('timeline-selection-count')).toHaveTextContent('2 selected');

      // Escape clears selection and removes badge
      fireEvent.keyDown(window, { key: 'Escape' });
      expect(useEditorStore.getState().selection).toEqual([]);
      expect(screen.queryByTestId('timeline-selection-count')).not.toBeInTheDocument();
    });
  });

  describe('favoriteTools localStorage persistence', () => {
    it('persists toggled tool IDs and recovers cleanly from invalid JSON', () => {
      expect(getFavoriteToolIds()).toEqual([]);
      expect(isFavoriteTool('trim')).toBe(false);

      toggleFavoriteTool('trim');
      toggleFavoriteTool('compress');
      expect(getFavoriteToolIds()).toEqual(['trim', 'compress']);
      expect(isFavoriteTool('trim')).toBe(true);
      expect(window.localStorage.getItem(FAVORITE_TOOLS_STORAGE_KEY)).toBe(
        JSON.stringify(['trim', 'compress']),
      );

      // Untoggle removes tool
      toggleFavoriteTool('trim');
      expect(getFavoriteToolIds()).toEqual(['compress']);
      expect(isFavoriteTool('trim')).toBe(false);

      // Corrupt JSON in localStorage never throws
      window.localStorage.setItem(FAVORITE_TOOLS_STORAGE_KEY, '{not-valid-json');
      expect(getFavoriteToolIds()).toEqual([]);

      // Non-array JSON in localStorage recovers cleanly
      window.localStorage.setItem(FAVORITE_TOOLS_STORAGE_KEY, JSON.stringify({ foo: 'bar' }));
      expect(getFavoriteToolIds()).toEqual([]);
    });
  });

  describe('Wave 19 SEO guides & sitemap coverage', () => {
    const newSlugs = [
      'add-text-overlay-to-video-online-free',
      'combine-audio-and-video-in-browser',
      'change-video-aspect-ratio-without-cropping',
      'transcribe-video-to-srt-subtitles-offline',
    ];

    it('includes all 4 new non-duplicate guide routes in programmaticIndex.json and public/sitemap.xml', () => {
      const indexPaths = programmaticIndex.map((p) => p.path);
      expect(new Set(indexPaths).size).toBe(indexPaths.length);

      const sitemapPath = path.resolve(__dirname, '../../public/sitemap.xml');
      const sitemapXml = fs.readFileSync(sitemapPath, 'utf-8');

      for (const slug of newSlugs) {
        const expectedPath = `/guides/${slug}`;
        expect(indexPaths).toContain(expectedPath);
        expect(sitemapXml).toContain(`${expectedPath}</loc>`);
      }
    });
  });
});
