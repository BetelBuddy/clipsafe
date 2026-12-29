import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import fs from 'node:fs';
import path from 'node:path';
import { TEXT_PRESETS, getTextPresetById } from '@/lib/textPresets';
import { useEditorStore, DEFAULT_CLIP_TRANSFORM } from '@/stores/editorStore';
import { useVideoStore } from '@/stores/videoStore';
import { ToolsEffectsPanel } from '@/components/editor/ToolsEffectsPanel';
import { PropertiesPanel } from '@/components/editor/PropertiesPanel';
import ConvertTool from '@/pages/ConvertTool';

vi.mock('sonner', () => ({
  toast: {
    success: vi.fn(),
    error: vi.fn(),
    info: vi.fn(),
  },
}));

describe('Wave 25 — Text Presets, Clip Alignment/Reset, ConvertTool Presets & SEO Guides', () => {
  beforeEach(() => {
    useEditorStore.getState().resetProject();
    useVideoStore.getState().clearFile();
  });

  describe('1. Text Presets (textPresets.ts, editorStore, ToolsEffectsPanel, PropertiesPanel)', () => {
    it('defines 5 production-ready presets and resolves them via getTextPresetById', () => {
      expect(TEXT_PRESETS.map((p) => p.id)).toEqual([
        'title-card',
        'lower-third',
        'subtle-caption',
        'callout-badge',
        'end-screen-cta',
      ]);
      for (const preset of TEXT_PRESETS) {
        expect(getTextPresetById(preset.id)).toEqual(preset);
      }
      expect(getTextPresetById('non-existent')).toBeUndefined();
    });

    it('inserts a 4-second styled text preset clip at playhead with single-step undo/redo', () => {
      const store = useEditorStore.getState();
      store.setPlayhead(7.5);

      const clipId = store.addTextPresetClip('lower-third');
      expect(clipId).toBeTruthy();

      const afterInsert = useEditorStore.getState();
      const inserted = afterInsert.clips[clipId!];
      expect(inserted).toBeDefined();
      expect(inserted.type).toBe('text');
      expect(inserted.startOnTimeline).toBe(7.5);
      expect(inserted.duration).toBe(4);
      expect(inserted.textContent?.preset).toBe('lower-third');
      expect(inserted.textContent?.align).toBe('left');
      expect(inserted.transform?.x).toBe(-24);
      expect(inserted.transform?.y).toBe(34);
      expect(afterInsert.selection).toEqual([clipId]);

      afterInsert.undo();
      expect(useEditorStore.getState().clips[clipId!]).toBeUndefined();

      useEditorStore.getState().redo();
      expect(useEditorStore.getState().clips[clipId!]).toBeDefined();
    });

    it('applies a preset style to an existing text clip while preserving user text, respecting undo/redo & locked tracks', () => {
      const store = useEditorStore.getState();
      const clipId = store.addTextClip('My Custom Headline', 2);

      const applied = useEditorStore.getState().applyTextPresetToClip(clipId, 'callout-badge');
      expect(applied).toBe(true);

      const styled = useEditorStore.getState().clips[clipId];
      expect(styled.textContent?.text).toBe('My Custom Headline');
      expect(styled.textContent?.backgroundColor).toBe('#facc15');
      expect(styled.transform?.x).toBe(30);
      expect(styled.transform?.y).toBe(-36);

      useEditorStore.getState().undo();
      const reverted = useEditorStore.getState().clips[clipId];
      expect(reverted.textContent?.backgroundColor).toBe('rgba(0,0,0,0.45)');

      // Lock the text track and ensure preset application is blocked
      useEditorStore.getState().toggleTrackLock(reverted.trackId);
      const blocked = useEditorStore.getState().applyTextPresetToClip(clipId, 'end-screen-cta');
      expect(blocked).toBe(false);
      expect(useEditorStore.getState().clips[clipId].textContent?.backgroundColor).toBe('rgba(0,0,0,0.45)');
    });

    it('renders Quick-Add Titles buttons in ToolsEffectsPanel and Quick Style Presets in PropertiesPanel', () => {
      useEditorStore.getState().setPlayhead(3);
      render(<ToolsEffectsPanel />);

      const ctaBtn = screen.getByTestId('quick-add-text-end-screen-cta');
      fireEvent.click(ctaBtn);

      const sel = useEditorStore.getState().selection;
      expect(sel).toHaveLength(1);
      const inserted = useEditorStore.getState().clips[sel[0]];
      expect(inserted.label).toBe('End Screen CTA');
      expect(inserted.startOnTimeline).toBe(3);

      const { rerender } = render(<PropertiesPanel />);
      const lowerThirdStyleBtn = screen.getByTestId('apply-text-preset-lower-third');
      expect(lowerThirdStyleBtn).not.toBeDisabled();
      fireEvent.click(lowerThirdStyleBtn);
      expect(useEditorStore.getState().clips[inserted.id].textContent?.preset).toBe('lower-third');

      // Lock track -> Quick Style Preset button must be disabled
      useEditorStore.getState().toggleTrackLock(inserted.trackId);
      rerender(<PropertiesPanel />);
      expect(screen.getByTestId('apply-text-preset-lower-third')).toBeDisabled();
    });
  });

  describe('2. PropertiesPanel Clip Alignment & Reset Transform Controls', () => {
    it('aligns clip to Top/Bottom/Left/Right/Center and resets transform + opacity in one undoable step', () => {
      const store = useEditorStore.getState();
      const videoTrack = store.tracks.find((t) => t.type === 'video')!;
      store.addClip({
        id: 'clip-align-1',
        trackId: videoTrack.id,
        type: 'video',
        sourceFileId: 'm1',
        sourceFileName: 'sample.mp4',
        startOnTimeline: 0,
        trimStart: 0,
        trimEnd: 5,
        duration: 5,
        filters: [],
        color: 'hsl(217 91% 60%)',
        label: 'Sample Clip',
        opacity: 0.45,
        volume: 1,
        speed: 1,
        transform: { ...DEFAULT_CLIP_TRANSFORM, x: 12, y: -10, scale: 1.5, rotation: 25, flipH: true },
      });
      store.selectClip('clip-align-1');

      const { rerender } = render(<PropertiesPanel />);

      fireEvent.click(screen.getByTestId('align-clip-top'));
      expect(useEditorStore.getState().clips['clip-align-1'].transform?.y).toBe(-35);
      expect(useEditorStore.getState().clips['clip-align-1'].transform?.x).toBe(12);

      fireEvent.click(screen.getByTestId('align-clip-right'));
      expect(useEditorStore.getState().clips['clip-align-1'].transform?.x).toBe(35);
      expect(useEditorStore.getState().clips['clip-align-1'].transform?.y).toBe(-35);

      fireEvent.click(screen.getByTestId('align-clip-bottom'));
      expect(useEditorStore.getState().clips['clip-align-1'].transform?.y).toBe(35);

      fireEvent.click(screen.getByTestId('align-clip-left'));
      expect(useEditorStore.getState().clips['clip-align-1'].transform?.x).toBe(-35);

      fireEvent.click(screen.getByTestId('align-clip-center'));
      expect(useEditorStore.getState().clips['clip-align-1'].transform?.x).toBe(0);
      expect(useEditorStore.getState().clips['clip-align-1'].transform?.y).toBe(0);

      // Reset Transform resets x, y, scale, rotation, flipH, flipV, and opacity in ONE undoable step
      fireEvent.click(screen.getByTestId('reset-transform-btn'));
      const afterReset = useEditorStore.getState().clips['clip-align-1'];
      expect(afterReset.transform).toEqual(DEFAULT_CLIP_TRANSFORM);
      expect(afterReset.opacity).toBe(1);

      useEditorStore.getState().undo();
      const afterUndo = useEditorStore.getState().clips['clip-align-1'];
      expect(afterUndo.transform?.scale).toBe(1.5);
      expect(afterUndo.transform?.rotation).toBe(25);
      expect(afterUndo.opacity).toBe(0.45);

      // Locked track disables alignment & reset controls
      useEditorStore.getState().toggleTrackLock(videoTrack.id);
      rerender(<PropertiesPanel />);
      expect(screen.getByTestId('align-clip-center')).toBeDisabled();
      expect(screen.getByTestId('align-clip-top')).toBeDisabled();
      expect(screen.getByTestId('reset-transform-btn')).toBeDisabled();
    });
  });

  describe('3. Standalone ConvertTool One-Click Compatibility Presets', () => {
    it('updates format, quality, and codec cleanly when clicking compatibility presets', () => {
      const dummyFile = new File(['video'], 'clip.mp4', { type: 'video/mp4' });
      useVideoStore.getState().setFile(dummyFile, {
        url: 'blob:http://localhost/clip.mp4',
        duration: 12,
        width: 1280,
        height: 720,
        size: 1024,
        name: 'clip.mp4',
      });

      render(
        <MemoryRouter>
          <ConvertTool />
        </MemoryRouter>,
      );

      const mp4Preset = screen.getByTestId('convert-preset-universal-mp4');
      const webmPreset = screen.getByTestId('convert-preset-web-webm');
      const movPreset = screen.getByTestId('convert-preset-apple-mov');
      const gifPreset = screen.getByTestId('convert-preset-animated-gif');
      const mp3Preset = screen.getByTestId('convert-preset-audio-mp3');

      expect(mp4Preset).toHaveAttribute('aria-pressed', 'true');

      fireEvent.click(webmPreset);
      expect(webmPreset).toHaveAttribute('aria-pressed', 'true');
      expect(mp4Preset).toHaveAttribute('aria-pressed', 'false');
      expect(screen.getByRole('button', { name: /Convert to WebM/i })).toBeInTheDocument();

      fireEvent.click(movPreset);
      expect(movPreset).toHaveAttribute('aria-pressed', 'true');
      expect(screen.getByRole('button', { name: /Convert to MOV/i })).toBeInTheDocument();

      fireEvent.click(gifPreset);
      expect(gifPreset).toHaveAttribute('aria-pressed', 'true');
      expect(screen.getByRole('button', { name: /Convert to GIF/i })).toBeInTheDocument();

      fireEvent.click(mp3Preset);
      expect(mp3Preset).toHaveAttribute('aria-pressed', 'true');
      expect(screen.getByRole('button', { name: /Convert to MP3/i })).toBeInTheDocument();
    });
  });

  describe('4. Wave 25 SEO Guide Registration (280 Routes)', () => {
    it('registers all 4 Wave 25 non-duplicate guides in programmaticIndex.json with matching JSON files', () => {
      const indexPath = path.resolve(process.cwd(), 'src/lib/seo/data/programmaticIndex.json');
      const entries = JSON.parse(fs.readFileSync(indexPath, 'utf8')) as Array<{ slug: string; path: string }>;
      const slugs = entries.map((e) => e.slug);
      expect(new Set(slugs).size).toBe(slugs.length);

      const wave25Slugs = [
        'add-lower-third-titles-to-video-online-free',
        'convert-video-for-iphone-android-universal-mp4',
        'center-or-reposition-video-overlay-in-browser',
        'convert-ts-or-vob-to-mp4-privately-offline',
      ];
      for (const slug of wave25Slugs) {
        expect(slugs).toContain(slug);
        const guideFile = path.resolve(process.cwd(), `src/lib/seo/data/programmatic/${slug}.json`);
        expect(fs.existsSync(guideFile)).toBe(true);
      }

      const sitemapPath = path.resolve(process.cwd(), 'public/sitemap.xml');
      const sitemapXml = fs.readFileSync(sitemapPath, 'utf8');
      const locCount = (sitemapXml.match(/<loc>/g) || []).length;
      expect(locCount).toBeGreaterThanOrEqual(280);
    });
  });
});
