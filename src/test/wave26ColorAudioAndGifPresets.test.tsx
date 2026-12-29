import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import fs from 'node:fs';
import path from 'node:path';
import {
  COLOR_PRESETS,
  buildFiltersFromColorPreset,
  detectActiveColorPresetId,
  getColorPresetById,
} from '@/lib/colorPresets';
import {
  buildClipVisualEffects,
  computeClipAudioFadeMultiplier,
} from '@/lib/previewEngine';
import { mapFilter } from '@/lib/exportPipeline';
import { useEditorStore, type Clip } from '@/stores/editorStore';
import { useVideoStore } from '@/stores/videoStore';
import { PropertiesPanel } from '@/components/editor/PropertiesPanel';
import GifMakerTool from '@/pages/GifMakerTool';

vi.mock('sonner', () => ({
  toast: {
    success: vi.fn(),
    error: vi.fn(),
    info: vi.fn(),
  },
}));

function makeVideoClip(overrides: Partial<Clip> = {}): Clip {
  const videoTrack = useEditorStore.getState().tracks.find((t) => t.type === 'video')!;
  return {
    id: 'clip-w26-1',
    trackId: videoTrack.id,
    type: 'video',
    sourceFileId: 'm1',
    sourceFileName: 'sample.mp4',
    startOnTimeline: 0,
    trimStart: 0,
    trimEnd: 8,
    duration: 8,
    filters: [],
    color: 'hsl(217 91% 60%)',
    label: 'Sample Video',
    opacity: 1,
    volume: 1,
    speed: 1,
    ...overrides,
  };
}

describe('Wave 26 — Color Grading Looks, Audio Quick-Presets, GifMakerTool Presets & SEO Guides', () => {
  beforeEach(() => {
    useEditorStore.getState().resetProject();
    useVideoStore.getState().clearFile();
  });

  describe('1. Quick Color Grading & Look Presets (colorPresets.ts, previewEngine, exportPipeline, editorStore, PropertiesPanel)', () => {
    it('defines 5 Map-backed look presets honored by both live CSS preview and FFmpeg export', () => {
      expect(COLOR_PRESETS.map((p) => p.id)).toEqual([
        'cinematic-warm',
        'cool-teal',
        'high-contrast-bw',
        'vintage-film',
        'crisp-daylight',
      ]);
      expect(getColorPresetById('non-existent')).toBeUndefined();

      for (const preset of COLOR_PRESETS) {
        expect(getColorPresetById(preset.id)).toEqual(preset);
        const filters = buildFiltersFromColorPreset(preset);
        expect(filters.length).toBeGreaterThan(0);
        expect(detectActiveColorPresetId(filters)).toBe(preset.id);

        const clip = makeVideoClip({ filters });
        const previewEffects = buildClipVisualEffects(clip, 1);
        expect(previewEffects.filter).toBeTruthy();

        for (const f of filters) {
          const ffmpegFilter = mapFilter(f, clip.duration);
          expect(ffmpegFilter).toBeTruthy();
        }
      }
    });

    it('applies, replaces, and resets color presets in a single undoable snapshot while preserving non-color filters & respecting locked tracks', () => {
      const store = useEditorStore.getState();
      const clip = makeVideoClip({
        filters: [{ id: 'blur-keep', type: 'blur', label: 'Blur', params: { intensity: 4 } }],
      });
      store.addClip(clip);

      // Apply Cinematic Warm
      expect(useEditorStore.getState().applyColorPresetToClip(clip.id, 'cinematic-warm')).toBe(true);
      const afterWarm = useEditorStore.getState().clips[clip.id];
      expect(afterWarm.filters.some((f) => f.id === 'blur-keep')).toBe(true);
      expect(detectActiveColorPresetId(afterWarm.filters)).toBe('cinematic-warm');

      // Replace with Cool Teal (should not stack previous color filters)
      expect(useEditorStore.getState().applyColorPresetToClip(clip.id, 'cool-teal')).toBe(true);
      const afterTeal = useEditorStore.getState().clips[clip.id];
      expect(afterTeal.filters.some((f) => f.id === 'blur-keep')).toBe(true);
      expect(detectActiveColorPresetId(afterTeal.filters)).toBe('cool-teal');
      expect(afterTeal.filters.filter((f) => f.type === 'color-adjust')).toHaveLength(1);

      // Single undo reverts cleanly to Cinematic Warm
      useEditorStore.getState().undo();
      expect(detectActiveColorPresetId(useEditorStore.getState().clips[clip.id].filters)).toBe('cinematic-warm');

      // Reset with null removes color filters while preserving blur
      expect(useEditorStore.getState().applyColorPresetToClip(clip.id, null)).toBe(true);
      const afterReset = useEditorStore.getState().clips[clip.id];
      expect(afterReset.filters.map((f) => f.id)).toEqual(['blur-keep']);

      // Reset again when no color filters exist is a safe no-op
      expect(useEditorStore.getState().applyColorPresetToClip(clip.id, 'reset')).toBe(false);

      // Locked track blocks preset application
      useEditorStore.getState().toggleTrackLock(clip.trackId);
      expect(useEditorStore.getState().applyColorPresetToClip(clip.id, 'vintage-film')).toBe(false);
      expect(useEditorStore.getState().clips[clip.id].filters.map((f) => f.id)).toEqual(['blur-keep']);
    });

    it('renders Color Looks & Reset Color buttons in PropertiesPanel and disables them on locked tracks', () => {
      const store = useEditorStore.getState();
      const clip = makeVideoClip();
      store.addClip(clip);
      store.selectClip(clip.id);

      const { rerender } = render(<PropertiesPanel />);
      const resetBtn = screen.getByTestId('reset-color-preset-btn');
      expect(resetBtn).toBeDisabled();

      const bwBtn = screen.getByTestId('color-preset-high-contrast-bw');
      expect(bwBtn).toHaveAttribute('aria-pressed', 'false');
      fireEvent.click(bwBtn);

      rerender(<PropertiesPanel />);
      expect(screen.getByTestId('color-preset-high-contrast-bw')).toHaveAttribute('aria-pressed', 'true');
      expect(screen.getByTestId('reset-color-preset-btn')).not.toBeDisabled();

      fireEvent.click(screen.getByTestId('reset-color-preset-btn'));
      rerender(<PropertiesPanel />);
      expect(screen.getByTestId('color-preset-high-contrast-bw')).toHaveAttribute('aria-pressed', 'false');
      expect(screen.getByTestId('reset-color-preset-btn')).toBeDisabled();

      // Lock track -> color preset buttons must be disabled
      useEditorStore.getState().toggleTrackLock(clip.trackId);
      rerender(<PropertiesPanel />);
      expect(screen.getByTestId('color-preset-cinematic-warm')).toBeDisabled();
      expect(screen.getByTestId('reset-color-preset-btn')).toBeDisabled();
    });
  });

  describe('2. Audio Quick-Presets & Fade Controls (PropertiesPanel + previewEngine)', () => {
    it('applies Podcast Voice, Background Music, Smooth Fades (preserving volume), and Reset Audio with single-step undo & duration clamping', () => {
      const store = useEditorStore.getState();
      const clip = makeVideoClip({ id: 'clip-audio-1', duration: 6, volume: 0.8, muted: true });
      store.addClip(clip);
      store.selectClip(clip.id);

      const { rerender } = render(<PropertiesPanel />);

      // Podcast Voice
      fireEvent.click(screen.getByTestId('audio-preset-podcast-voice'));
      let updated = useEditorStore.getState().clips[clip.id];
      expect(updated.volume).toBe(1.25);
      expect(updated.muted).toBe(false);
      expect(updated.fadeIn).toBe(0.25);
      expect(updated.fadeOut).toBe(0.25);

      // Background Music
      fireEvent.click(screen.getByTestId('audio-preset-background-music'));
      updated = useEditorStore.getState().clips[clip.id];
      expect(updated.volume).toBe(0.25);
      expect(updated.muted).toBe(false);
      expect(updated.fadeIn).toBe(1);
      expect(updated.fadeOut).toBe(1);

      // Verify preview fade multiplier works seamlessly
      expect(computeClipAudioFadeMultiplier(updated, 0.5)).toBeCloseTo(0.5, 2);
      expect(computeClipAudioFadeMultiplier(updated, 3)).toBe(1);
      expect(computeClipAudioFadeMultiplier(updated, 5.5)).toBeCloseTo(0.5, 2);

      // Smooth Fades preserves current volume (0.25)
      fireEvent.click(screen.getByTestId('audio-preset-smooth-fades'));
      updated = useEditorStore.getState().clips[clip.id];
      expect(updated.volume).toBe(0.25);
      expect(updated.fadeIn).toBe(0.5);
      expect(updated.fadeOut).toBe(0.5);

      // Reset Audio
      fireEvent.click(screen.getByTestId('audio-preset-reset-audio'));
      updated = useEditorStore.getState().clips[clip.id];
      expect(updated.volume).toBe(1);
      expect(updated.muted).toBe(false);
      expect(updated.fadeIn).toBe(0);
      expect(updated.fadeOut).toBe(0);

      // Single undo restores Smooth Fades state
      useEditorStore.getState().undo();
      updated = useEditorStore.getState().clips[clip.id];
      expect(updated.volume).toBe(0.25);
      expect(updated.fadeIn).toBe(0.5);
      expect(updated.fadeOut).toBe(0.5);

      // Short clip (0.8s): Background Music (1s fade) must clamp to <= duration / 2 (0.4s)
      useEditorStore.getState().updateClip(clip.id, { duration: 0.8 }, false);
      rerender(<PropertiesPanel />);
      fireEvent.click(screen.getByTestId('audio-preset-background-music'));
      updated = useEditorStore.getState().clips[clip.id];
      expect(updated.fadeIn).toBeLessThanOrEqual(0.4);
      expect(updated.fadeOut).toBeLessThanOrEqual(0.4);

      // Locked track disables all audio quick presets
      useEditorStore.getState().toggleTrackLock(clip.trackId);
      rerender(<PropertiesPanel />);
      expect(screen.getByTestId('audio-preset-podcast-voice')).toBeDisabled();
      expect(screen.getByTestId('audio-preset-background-music')).toBeDisabled();
      expect(screen.getByTestId('audio-preset-smooth-fades')).toBeDisabled();
      expect(screen.getByTestId('audio-preset-reset-audio')).toBeDisabled();
    });
  });

  describe('3. Standalone GifMakerTool Quality/Size Presets & Live Estimated Size Readout', () => {
    it('switches aria-pressed presets and updates the live status estimated GIF size readout', () => {
      const dummyFile = new File(['video'], 'clip.mp4', { type: 'video/mp4' });
      useVideoStore.getState().setFile(dummyFile, {
        url: 'blob:http://localhost/clip.mp4',
        duration: 10,
        width: 1280,
        height: 720,
        size: 1024 * 1024,
        name: 'clip.mp4',
      });

      render(
        <MemoryRouter>
          <GifMakerTool />
        </MemoryRouter>,
      );

      const discordBtn = screen.getByTestId('gif-preset-discord-sticker');
      const highBtn = screen.getByTestId('gif-preset-high-quality');
      const tinyBtn = screen.getByTestId('gif-preset-tiny-share');
      const sizeStatus = screen.getByTestId('gif-estimated-size');
      expect(sizeStatus).toHaveAttribute('role', 'status');

      fireEvent.click(discordBtn);
      expect(discordBtn).toHaveAttribute('aria-pressed', 'true');
      expect(highBtn).toHaveAttribute('aria-pressed', 'false');
      expect(tinyBtn).toHaveAttribute('aria-pressed', 'false');
      expect(sizeStatus.textContent).toContain('480px');

      fireEvent.click(highBtn);
      expect(highBtn).toHaveAttribute('aria-pressed', 'true');
      expect(discordBtn).toHaveAttribute('aria-pressed', 'false');
      expect(sizeStatus.textContent).toContain('720px');

      fireEvent.click(tinyBtn);
      expect(tinyBtn).toHaveAttribute('aria-pressed', 'true');
      expect(highBtn).toHaveAttribute('aria-pressed', 'false');
      expect(sizeStatus.textContent).toContain('320px');
    });
  });

  describe('4. Wave 26 SEO Guide Registration (284 Routes)', () => {
    it('registers all 4 Wave 26 non-duplicate guides in programmaticIndex.json, JSON files, and sitemap.xml', () => {
      const indexPath = path.resolve(process.cwd(), 'src/lib/seo/data/programmaticIndex.json');
      const entries = JSON.parse(fs.readFileSync(indexPath, 'utf8')) as Array<{ slug: string; path: string }>;
      const slugs = entries.map((e) => e.slug);
      expect(new Set(slugs).size).toBe(slugs.length);

      const wave26Slugs = [
        'color-grade-video-in-browser-free',
        'fade-audio-in-and-out-of-video-online',
        'make-discord-gif-from-video-under-10mb',
        'convert-ogv-or-mpeg-to-mp4-privately-offline',
      ];
      for (const slug of wave26Slugs) {
        expect(slugs).toContain(slug);
        const guideFile = path.resolve(process.cwd(), `src/lib/seo/data/programmatic/${slug}.json`);
        expect(fs.existsSync(guideFile)).toBe(true);
      }

      const sitemapPath = path.resolve(process.cwd(), 'public/sitemap.xml');
      const sitemapXml = fs.readFileSync(sitemapPath, 'utf8');
      const locCount = (sitemapXml.match(/<loc>/g) || []).length;
      expect(locCount).toBeGreaterThanOrEqual(284);
      for (const slug of wave26Slugs) {
        expect(sitemapXml).toContain(`/guides/${slug}`);
      }
    });
  });
});
