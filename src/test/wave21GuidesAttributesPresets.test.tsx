import { describe, it, expect, beforeEach, vi } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { PreviewGuideOverlay } from '@/components/editor/PreviewGuideOverlay';
import { PreviewPlayer } from '@/components/editor/PreviewPlayer';
import { PropertiesPanel } from '@/components/editor/PropertiesPanel';
import { useEditorStore, type Clip, type MediaFile } from '@/stores/editorStore';
import { useKeyboardShortcuts, SHORTCUTS } from '@/hooks/useKeyboardShortcuts';
import {
  clearToolPreset,
  loadToolPreset,
  MAX_STORED_TOOL_PRESETS,
  saveToolPreset,
  TOOL_PRESET_MEMORY_KEY,
} from '@/lib/toolPresetMemory';
import GenericFilterTool, { type FilterToolConfig } from '@/components/tools/GenericFilterTool';
import { useVideoStore } from '@/stores/videoStore';
import programmaticIndex from '@/lib/seo/data/programmaticIndex.json';

function ShortcutHarness() {
  useKeyboardShortcuts();
  return <div data-testid="shortcut-harness" />;
}

function makeClip(overrides: Partial<Clip> & { id: string; trackId: string }): Clip {
  return {
    type: 'video',
    sourceFileId: 'media-1',
    sourceFileName: 'sample.mp4',
    startOnTimeline: 0,
    trimStart: 0,
    trimEnd: 0,
    duration: 5,
    sourceDuration: 10,
    filters: [],
    color: 'hsl(217 91% 60%)',
    label: overrides.id,
    opacity: 1,
    volume: 1,
    speed: 1,
    ...overrides,
  };
}

describe('Wave 21: Preview Guides, Copy/Paste Clip Attributes, Tool Settings Memory & SEO', () => {
  beforeEach(() => {
    window.localStorage.clear();
    useEditorStore.getState().resetProject();
    useVideoStore.getState().clearFile();
  });

  describe('1. Preview Safe-Zone & Rule-of-Thirds Guides', () => {
    it('renders nothing for off mode, crisp 3x3 grid + crosshair for thirds, and aspect-aware safe zones with pointer-events-none & aria-hidden', () => {
      const { rerender, container } = render(
        <PreviewGuideOverlay mode="off" aspectRatio="16:9" />,
      );
      expect(container.firstChild).toBeNull();

      rerender(<PreviewGuideOverlay mode="thirds" aspectRatio="16:9" />);
      const thirdsOverlay = screen.getByTestId('preview-guide-overlay');
      expect(thirdsOverlay).toHaveAttribute('data-guide-mode', 'thirds');
      expect(thirdsOverlay).toHaveAttribute('aria-hidden', 'true');
      expect(thirdsOverlay.className).toContain('pointer-events-none');
      // 4 thirds lines + 2 center crosshair lines = 6 SVG lines
      expect(thirdsOverlay.querySelectorAll('line').length).toBe(6);

      rerender(<PreviewGuideOverlay mode="safe-zones" aspectRatio="9:16" />);
      const socialOverlay = screen.getByTestId('preview-guide-overlay');
      expect(socialOverlay).toHaveAttribute('data-safe-zone-variant', 'social-9-16');
      expect(socialOverlay).toHaveAttribute('aria-hidden', 'true');
      expect(socialOverlay.className).toContain('pointer-events-none');
      expect(screen.getByTestId('safe-zone-top-ui')).toHaveTextContent(/12%/);
      expect(screen.getByTestId('safe-zone-bottom-captions')).toHaveTextContent(/22%/);
      expect(screen.getByTestId('safe-zone-right-actions')).toHaveTextContent(/16%/);
      expect(screen.getByTestId('safe-zone-inner-frame')).toHaveTextContent(/Safe Content/i);

      rerender(<PreviewGuideOverlay mode="safe-zones" aspectRatio="16:9" />);
      const broadcastOverlay = screen.getByTestId('preview-guide-overlay');
      expect(broadcastOverlay).toHaveAttribute('data-safe-zone-variant', 'broadcast');
      expect(screen.getByTestId('safe-zone-action-frame')).toHaveTextContent(/Action Safe 90%/i);
      expect(screen.getByTestId('safe-zone-title-frame')).toHaveTextContent(/Title Safe 80%/i);
    });

    it('cycles guide mode via PreviewPlayer transport button and persists to localStorage', async () => {
      const media: MediaFile = {
        id: 'media-1',
        file: new File(['abc'], 'clip.mp4', { type: 'video/mp4' }),
        url: 'blob:http://localhost/clip-1',
        name: 'clip.mp4',
        duration: 5,
        width: 1080,
        height: 1920,
        size: 1024,
        type: 'video',
        addedAt: Date.now(),
      };
      useEditorStore.getState().addMediaFile(media);
      useEditorStore.getState().setAspectRatio('9:16');

      render(<PreviewPlayer />);

      const toggleBtn = screen.getByTestId('preview-guide-toggle');
      expect(toggleBtn).toHaveAttribute('aria-pressed', 'false');
      expect(screen.queryByTestId('preview-guide-overlay')).toBeNull();

      // Cycle: off -> thirds
      fireEvent.click(toggleBtn);
      expect(window.localStorage.getItem('clipsafe-preview-guide')).toBe('thirds');
      expect(toggleBtn).toHaveAttribute('aria-pressed', 'true');
      await waitFor(() => {
        expect(screen.getByTestId('preview-guide-overlay')).toHaveAttribute('data-guide-mode', 'thirds');
      });

      // Cycle: thirds -> safe-zones
      fireEvent.click(toggleBtn);
      expect(window.localStorage.getItem('clipsafe-preview-guide')).toBe('safe-zones');
      await waitFor(() => {
        expect(screen.getByTestId('preview-guide-overlay')).toHaveAttribute('data-safe-zone-variant', 'social-9-16');
      });

      // Cycle: safe-zones -> off
      fireEvent.click(toggleBtn);
      expect(window.localStorage.getItem('clipsafe-preview-guide')).toBe('off');
      expect(screen.queryByTestId('preview-guide-overlay')).toBeNull();
    });
  });

  describe('2. Copy & Paste Clip Attributes + Shortcuts + PropertiesPanel', () => {
    it('deep-clones attributes, regenerates filter IDs, skips locked tracks, and supports single-snapshot undo', () => {
      const store = useEditorStore.getState();
      const v1 = store.tracks.find((t) => t.type === 'video')!;
      const v2Id = store.addTrack('video', 'V2');

      const sourceClip = makeClip({
        id: 'clip-src',
        trackId: v1.id,
        label: 'Source Clip',
        filters: [{ id: 'orig-filter-1', type: 'blur', label: 'Blur', params: { intensity: 7 } }],
        transform: { x: 12, y: -5, scale: 1.4, rotation: 15, flipH: true, flipV: false },
        opacity: 0.85,
        volume: 0.6,
        muted: true,
        fadeIn: 0.5,
        fadeOut: 0.75,
        colorLabel: 'emerald',
      });
      const targetUnlocked = makeClip({
        id: 'clip-target-1',
        trackId: v1.id,
        startOnTimeline: 5,
        label: 'Target Unlocked',
      });
      const targetLocked = makeClip({
        id: 'clip-target-locked',
        trackId: v2Id,
        startOnTimeline: 10,
        label: 'Target Locked',
      });

      store.addClip(sourceClip);
      store.addClip(targetUnlocked);
      store.addClip(targetLocked);
      store.toggleTrackLock(v2Id);

      // Copy returns false when nothing is selected and no clipId passed
      expect(useEditorStore.getState().copyClipAttributes()).toBe(false);

      // Copy from sourceClip
      useEditorStore.getState().selectClip('clip-src');
      expect(useEditorStore.getState().copyClipAttributes()).toBe(true);

      // Mutate sourceClip after copy to prove deep-clone isolation
      useEditorStore.getState().updateFilterOnClip('clip-src', 'orig-filter-1', { intensity: 99 });
      expect(useEditorStore.getState().copiedClipAttributes?.filters[0].params.intensity).toBe(7);

      const historyBefore = useEditorStore.getState().past.length;
      const pastedCount = useEditorStore.getState().pasteClipAttributes(['clip-target-1', 'clip-target-locked']);
      expect(pastedCount).toBe(1);

      // Single undoable history snapshot pushed
      expect(useEditorStore.getState().past.length).toBe(historyBefore + 1);

      const updatedTarget = useEditorStore.getState().clips['clip-target-1'];
      expect(updatedTarget.filters).toHaveLength(1);
      expect(updatedTarget.filters[0].id).not.toBe('orig-filter-1');
      expect(updatedTarget.filters[0].params.intensity).toBe(7);
      expect(updatedTarget.transform).toEqual({ x: 12, y: -5, scale: 1.4, rotation: 15, flipH: true, flipV: false });
      expect(updatedTarget.opacity).toBe(0.85);
      expect(updatedTarget.volume).toBe(0.6);
      expect(updatedTarget.muted).toBe(true);
      expect(updatedTarget.fadeIn).toBe(0.5);
      expect(updatedTarget.fadeOut).toBe(0.75);
      expect(updatedTarget.colorLabel).toBe('emerald');

      // Locked track clip remained untouched
      const lockedClip = useEditorStore.getState().clips['clip-target-locked'];
      expect(lockedClip.filters).toHaveLength(0);
      expect(lockedClip.colorLabel).toBeUndefined();

      // Single undo reverts targetUnlocked cleanly
      useEditorStore.getState().undo();
      const revertedTarget = useEditorStore.getState().clips['clip-target-1'];
      expect(revertedTarget.filters).toHaveLength(0);
      expect(revertedTarget.volume).toBe(1);
      expect(revertedTarget.colorLabel).toBeUndefined();
    });

    it('wires Ctrl/Cmd+Shift+C and Ctrl/Cmd+Shift+V shortcuts, documents them in SHORTCUTS, and exposes PropertiesPanel buttons', () => {
      expect(SHORTCUTS.some((s) => s.keys.join('+') === 'Ctrl/Cmd+Shift+C')).toBe(true);
      expect(SHORTCUTS.some((s) => s.keys.join('+') === 'Ctrl/Cmd+Shift+V')).toBe(true);

      const store = useEditorStore.getState();
      const v1 = store.tracks.find((t) => t.type === 'video')!;
      store.addClip(
        makeClip({
          id: 'clip-a',
          trackId: v1.id,
          label: 'Clip A',
          volume: 0.4,
          colorLabel: 'violet',
        }),
      );
      store.addClip(
        makeClip({
          id: 'clip-b',
          trackId: v1.id,
          startOnTimeline: 5,
          label: 'Clip B',
          volume: 1,
        }),
      );

      store.selectClip('clip-a');

      render(
        <MemoryRouter initialEntries={['/editor']}>
          <ShortcutHarness />
          <PropertiesPanel />
        </MemoryRouter>,
      );

      // Paste button starts disabled when clipboard is empty
      expect(screen.getByTestId('paste-attributes-btn')).toBeDisabled();

      // Ctrl+Shift+C copies attributes
      fireEvent.keyDown(window, { key: 'C', ctrlKey: true, shiftKey: true });
      expect(useEditorStore.getState().copiedClipAttributes?.colorLabel).toBe('violet');
      expect(screen.getByTestId('paste-attributes-btn')).not.toBeDisabled();

      // Select Clip B and press Cmd+Shift+V
      useEditorStore.getState().selectClip('clip-b');
      fireEvent.keyDown(window, { key: 'v', metaKey: true, shiftKey: true });
      expect(useEditorStore.getState().clips['clip-b'].colorLabel).toBe('violet');
      expect(useEditorStore.getState().clips['clip-b'].volume).toBe(0.4);

      // Ignored inside an <input>
      const labelInput = screen.getByLabelText('Label');
      useEditorStore.getState().setClipColorLabel('clip-b', 'amber');
      fireEvent.keyDown(labelInput, { key: 'c', ctrlKey: true, shiftKey: true });
      expect(useEditorStore.getState().copiedClipAttributes?.colorLabel).toBe('violet');
    });
  });

  describe('3. Recent Standalone Tool Settings Memory & GenericFilterTool Integration', () => {
    it('saves, loads, clears presets, rejects prototype-pollution keys, recovers from invalid JSON, and enforces 60-entry cap', () => {
      expect(loadToolPreset('blur')).toBeNull();

      expect(
        saveToolPreset('blur', {
          intensity: 12,
          mode: 'box',
          hq: true,
          __proto__: 'polluted',
          constructor: 'bad',
          prototype: 'bad',
          nanVal: Number.NaN,
          nestedObj: { a: 1 },
        }),
      ).toBe(true);

      const loaded = loadToolPreset('blur');
      expect(loaded).toEqual({ intensity: 12, mode: 'box', hq: true });
      expect(Object.hasOwn(loaded!, '__proto__')).toBe(false);
      expect(Object.hasOwn(loaded!, 'constructor')).toBe(false);
      expect(Object.hasOwn(loaded!, 'prototype')).toBe(false);

      // Reject forbidden toolIds
      expect(saveToolPreset('__proto__', { a: 1 })).toBe(false);
      expect(saveToolPreset('constructor', { a: 1 })).toBe(false);
      expect(loadToolPreset('prototype')).toBeNull();

      // Recover from corrupted JSON
      window.localStorage.setItem(TOOL_PRESET_MEMORY_KEY, '{not-valid-json');
      expect(loadToolPreset('blur')).toBeNull();

      // Enforce 60-entry LRU cap
      for (let i = 0; i < MAX_STORED_TOOL_PRESETS + 5; i++) {
        saveToolPreset(`tool-${i}`, { v: i });
      }
      expect(loadToolPreset('tool-0')).toBeNull();
      expect(loadToolPreset('tool-4')).toBeNull();
      expect(loadToolPreset('tool-5')).toEqual({ v: 5 });
      expect(loadToolPreset(`tool-${MAX_STORED_TOOL_PRESETS + 4}`)).toEqual({
        v: MAX_STORED_TOOL_PRESETS + 4,
      });

      clearToolPreset('tool-5');
      expect(loadToolPreset('tool-5')).toBeNull();
    });

    it('restores saved settings merged with defaults in GenericFilterTool and resets via Reset Defaults', () => {
      saveToolPreset('test-delay-tool', { delayMs: 350, obsoleteParam: 'ignored' });

      const config: FilterToolConfig = {
        id: 'test-delay-tool',
        title: 'Test Delay Tool',
        description: 'Shift audio delay',
        params: [
          { id: 'delayMs', label: 'Delay', type: 'number', defaultValue: 100, min: -1000, max: 1000 },
          { id: 'newParam', label: 'New Option', type: 'toggle', defaultValue: true },
        ],
        buildArgs: vi.fn(() => ({ args: ['-c', 'copy'], outputFileName: 'out.mp4' })),
      };

      // Put a file into videoStore so GenericFilterTool renders its controls panel
      useVideoStore.setState({
        file: new File(['video'], 'demo.mp4', { type: 'video/mp4' }),
        fileName: 'demo.mp4',
        fileSize: 5,
        fileUrl: 'blob:http://localhost/demo',
        fileDuration: 10,
      });

      render(
        <MemoryRouter>
          <GenericFilterTool config={config} />
        </MemoryRouter>,
      );

      const delayInput = screen.getByLabelText('Delay') as HTMLInputElement;
      expect(delayInput.value).toBe('350');

      const resetBtn = screen.getByTestId('reset-defaults-btn');
      expect(resetBtn).toHaveTextContent(/Reset Defaults/i);

      fireEvent.click(resetBtn);
      expect(delayInput.value).toBe('100');
      expect(loadToolPreset('test-delay-tool')).toBeNull();
    });
  });

  describe('4. Wave 21 SEO / AEO / GEO Routes', () => {
    it('registers all 4 new Wave 21 /guides/* routes in programmaticIndex.json without duplicates', () => {
      const paths = programmaticIndex.map((entry) => entry.path);
      expect(new Set(paths).size).toBe(paths.length);

      const expected = [
        '/guides/add-safe-zones-for-tiktok-reels-shorts',
        '/guides/fix-audio-sync-delay-in-video-browser',
        '/guides/convert-avi-to-mp4-privately-offline',
        '/guides/crop-and-zoom-video-in-browser-free',
      ];
      for (const route of expected) {
        expect(paths).toContain(route);
      }
    });
  });
});
