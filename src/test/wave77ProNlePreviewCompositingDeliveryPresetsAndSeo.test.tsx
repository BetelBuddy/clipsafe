import fs from 'node:fs';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import {
  buildChromaKeyPreviewSummary,
  buildCompositeClipPreviewStyle,
  buildShapeMaskPreviewStyle,
} from '@/lib/previewCompositing';
import {
  DELIVERY_PRESET_MAP,
  DELIVERY_PRESETS,
  estimateExportFileSizeMb,
  formatDeliveryPresetSummary,
  getDeliveryPreset,
} from '@/lib/deliveryPresets';
import { PreviewPlayer } from '@/components/editor/PreviewPlayer';
import { ExportModal } from '@/components/editor/ExportModal';
import { useEditorStore, type Clip, type MediaFile, type Track } from '@/stores/editorStore';
import programmaticIndex from '@/lib/seo/data/programmaticIndex.json';

function makeMediaFile(overrides: Partial<MediaFile> = {}): MediaFile {
  return {
    id: 'media-1',
    name: 'studio-clip.mp4',
    type: 'video',
    url: 'blob:http://localhost/studio-clip',
    duration: 20,
    width: 1920,
    height: 1080,
    size: 1024,
    addedAt: 1_700_000_000_000,
    file: new File(['video-bytes'], 'studio-clip.mp4', { type: 'video/mp4' }),
    ...overrides,
  };
}

function makeClip(overrides: Partial<Clip> & { id: string; trackId: string }): Clip {
  return {
    type: 'video',
    sourceFileId: 'media-1',
    sourceFileName: 'studio-clip.mp4',
    startOnTimeline: 0,
    trimStart: 0,
    trimEnd: 20,
    duration: 20,
    sourceDuration: 20,
    filters: [],
    color: 'hsl(217 91% 60%)',
    label: overrides.id,
    opacity: 1,
    volume: 1,
    speed: 1,
    ...overrides,
  };
}

describe('Wave 77 — Live Preview Compositing, Broadcast/Social Delivery Presets & 460-Route SEO', () => {
  beforeEach(() => {
    useEditorStore.getState().resetProject();
  });

  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
  });

  describe('1. Live Shape Mask & Chroma Key Preview Compositing Helper', () => {
    it('builds CSS clipPath/maskImage styles for circle, ellipse, rectangle, vignette, and handles disabled/undefined', () => {
      expect(buildShapeMaskPreviewStyle(undefined)).toEqual({});
      expect(
        buildShapeMaskPreviewStyle({
          shape: 'none',
          centerX: 0.5,
          centerY: 0.5,
          radiusX: 0.35,
          radiusY: 0.35,
          feather: 0,
          invert: false,
        }),
      ).toEqual({});
      expect(
        buildShapeMaskPreviewStyle({
          shape: 'circle',
          enabled: false,
          centerX: 0.5,
          centerY: 0.5,
          radiusX: 0.35,
          radiusY: 0.35,
          feather: 0,
          invert: false,
        }),
      ).toEqual({});

      const circleCrisp = buildShapeMaskPreviewStyle({
        shape: 'circle',
        centerX: 0.5,
        centerY: 0.5,
        radiusX: 0.35,
        radiusY: 0.35,
        feather: 0,
        invert: false,
      });
      expect(circleCrisp.clipPath).toBe('circle(35% at 50% 50%)');

      const ellipseFeathered = buildShapeMaskPreviewStyle({
        shape: 'ellipse',
        centerX: 0.5,
        centerY: 0.5,
        radiusX: 0.4,
        radiusY: 0.3,
        feather: 0.1,
        invert: false,
      });
      expect(ellipseFeathered.maskImage).toContain('radial-gradient(ellipse');
      expect(ellipseFeathered.WebkitMaskImage).toBe(ellipseFeathered.maskImage);

      const rectangle = buildShapeMaskPreviewStyle({
        shape: 'rectangle',
        centerX: 0.5,
        centerY: 0.5,
        radiusX: 0.4,
        radiusY: 0.3,
        feather: 0,
        invert: false,
      });
      expect(rectangle.clipPath).toBe('inset(20% 10% 20% 10%)');

      const vignette = buildShapeMaskPreviewStyle({
        shape: 'vignette',
        centerX: 0.5,
        centerY: 0.5,
        radiusX: 0.45,
        radiusY: 0.45,
        feather: 0.25,
        invert: false,
      });
      expect(vignette.maskImage).toContain('radial-gradient(ellipse');
      expect(vignette.WebkitMaskImage).toBe(vignette.maskImage);

      // Non-finite values clamp safely without NaN
      const nonFinite = buildShapeMaskPreviewStyle({
        shape: 'rectangle',
        centerX: Number.NaN,
        centerY: Number.POSITIVE_INFINITY,
        radiusX: -5,
        radiusY: Number.NaN,
        feather: Number.NaN,
        invert: false,
      });
      expect(nonFinite.clipPath).toBeDefined();
      expect(nonFinite.clipPath).not.toContain('NaN');
    });

    it('builds validated chroma key preview summary and composite clip preview styles', () => {
      expect(buildChromaKeyPreviewSummary(undefined)).toBeNull();
      expect(
        buildChromaKeyPreviewSummary({
          enabled: false,
          keyColorHex: '#00b140',
          similarity: 0.38,
          smoothness: 0.12,
          spillSuppression: 0.65,
          edgeFeather: 0.08,
        }),
      ).toBeNull();

      const activeKey = buildChromaKeyPreviewSummary({
        enabled: true,
        keyColorHex: '#00B140',
        similarity: 0.38,
        smoothness: 0.12,
        spillSuppression: 0.65,
        edgeFeather: 0.08,
      });
      expect(activeKey).toEqual({
        active: true,
        label: 'Chroma Key: #00b140',
        keyColor: '#00b140',
      });

      // Malformed hex falls back safely to #00b140
      const fallbackKey = buildChromaKeyPreviewSummary({
        enabled: true,
        keyColorHex: 'javascript:alert(1)',
        similarity: 0.38,
        smoothness: 0.12,
        spillSuppression: 0.65,
        edgeFeather: 0.08,
      });
      expect(fallbackKey).toEqual({
        active: true,
        label: 'Chroma Key: #00b140',
        keyColor: '#00b140',
      });

      const composite = buildCompositeClipPreviewStyle(
        makeClip({
          id: 'c-comp',
          trackId: 'v1',
          opacity: 0.85,
          transform: { x: 10, y: -5, scale: 1.2, rotation: 15, flipH: false, flipV: false },
          shapeMask: {
            shape: 'rectangle',
            centerX: 0.5,
            centerY: 0.5,
            radiusX: 0.4,
            radiusY: 0.4,
            feather: 0,
            invert: false,
          },
        }),
      );
      expect(composite.clipPath).toBe('inset(10% 10% 10% 10%)');
      expect(composite.transform).toContain('translate(10%, -5%)');
      expect(composite.opacity).toBe(0.85);
    });
  });

  describe('2. PreviewPlayer Live Shape Mask & Chroma Key Status Pill Wiring', () => {
    it('renders live shape mask CSS style and non-interactive studio chroma key pill for active clips', () => {
      const tracks: Track[] = [
        { id: 'v1', type: 'video', label: 'V1', muted: false, locked: false, visible: true, height: 64, volume: 1 },
      ];
      const media = makeMediaFile();
      const clip = makeClip({
        id: 'clip-fx',
        trackId: 'v1',
        shapeMask: {
          shape: 'rectangle',
          centerX: 0.5,
          centerY: 0.5,
          radiusX: 0.4,
          radiusY: 0.35,
          feather: 0,
          invert: false,
        },
        chromaKey: {
          enabled: true,
          keyColorHex: '#00b140',
          similarity: 0.38,
          smoothness: 0.12,
          spillSuppression: 0.65,
          edgeFeather: 0.08,
        },
      });

      useEditorStore.setState({
        tracks,
        mediaFiles: [media],
        clips: { [clip.id]: clip },
        playhead: 2,
        duration: 20,
      });

      render(<PreviewPlayer />);

      const clipWrapper = screen.getByTestId('preview-visual-clip-clip-fx');
      const videoEl = clipWrapper.querySelector('video');
      expect(videoEl).not.toBeNull();
      expect(videoEl?.style.clipPath).toBe('inset(15% 10% 15% 10%)');

      const badge = screen.getByTestId('preview-chroma-key-badge-clip-fx');
      expect(badge.textContent).toContain('Chroma Key: #00b140');
      expect(badge.className).toContain('pointer-events-none');
    });
  });

  describe('3. Broadcast & Social Delivery Export Presets Engine & ExportModal Integration', () => {
    it('defines all 4 curated frozen DELIVERY_PRESETS, computes finite file-size MB, and formats summaries', () => {
      expect(DELIVERY_PRESETS).toHaveLength(4);
      expect(Object.isFrozen(DELIVERY_PRESETS)).toBe(true);
      expect(DELIVERY_PRESET_MAP.size).toBe(4);
      expect(DELIVERY_PRESETS.map((p) => p.id)).toEqual([
        'youtube-4k60',
        'tiktok-reels-9-16',
        'broadcast-1080p24',
        'podcast-web-1080p',
      ]);

      const yt4k = getDeliveryPreset('youtube-4k60');
      expect(yt4k?.width).toBe(3840);
      expect(yt4k?.height).toBe(2160);
      expect(yt4k?.fps).toBe(60);
      expect(yt4k?.targetLufs).toBe(-14);
      expect(yt4k?.container).toBe('mp4');

      const broadcast = getDeliveryPreset('broadcast-1080p24');
      expect(broadcast?.targetLufs).toBe(-23);
      expect(broadcast?.fps).toBe(24);

      const podcastWeb = getDeliveryPreset('podcast-web-1080p');
      expect(podcastWeb?.container).toBe('webm');
      expect(podcastWeb?.targetLufs).toBe(-16);

      expect(getDeliveryPreset('unknown-id')).toBeUndefined();

      // Valid estimation: 60s at 8 Mbps video + 200 kbps audio = 8.2 Mbps * 60 / 8 = 61.5 MB
      expect(estimateExportFileSizeMb(60, 8, 200)).toBeCloseTo(61.5, 2);

      // Zero / negative / NaN / Infinity inputs return 0 cleanly
      expect(estimateExportFileSizeMb(0, 12, 192)).toBe(0);
      expect(estimateExportFileSizeMb(-10, 12, 192)).toBe(0);
      expect(estimateExportFileSizeMb(Number.NaN, 12, 192)).toBe(0);
      expect(estimateExportFileSizeMb(Number.POSITIVE_INFINITY, 12, 192)).toBe(0);
      expect(estimateExportFileSizeMb(60, -5, 192)).toBe(0);
      expect(estimateExportFileSizeMb(60, 12, Number.NaN)).toBe(0);

      const summary = formatDeliveryPresetSummary(yt4k!, 60);
      expect(summary).toContain('YouTube 4K 60fps');
      expect(summary).toContain('3840×2160');
      expect(summary).toContain('-14 LUFS');
      expect(summary).toContain('MB');
    });

    it('renders all 4 aria-pressed delivery presets and polite role="status" readout in ExportModal', () => {
      const tracks: Track[] = [
        { id: 'v1', type: 'video', label: 'V1', muted: false, locked: false, visible: true, height: 64, volume: 1 },
      ];
      const media = makeMediaFile({ duration: 60 });
      const clip = makeClip({ id: 'clip-exp', trackId: 'v1', duration: 60, trimEnd: 60, sourceDuration: 60 });

      useEditorStore.setState({
        tracks,
        mediaFiles: [media],
        clips: { [clip.id]: clip },
        duration: 60,
      });

      render(<ExportModal onClose={vi.fn()} />);

      const status = screen.getByTestId('delivery-preset-status');
      expect(status.getAttribute('role')).toBe('status');

      for (const preset of DELIVERY_PRESETS) {
        const btn = screen.getByTestId(`delivery-preset-${preset.id}`);
        expect(btn.getAttribute('aria-pressed')).toBe('false');
      }

      const ytBtn = screen.getByTestId('delivery-preset-youtube-4k60');
      fireEvent.click(ytBtn);
      expect(ytBtn.getAttribute('aria-pressed')).toBe('true');
      expect(status.textContent).toContain('YouTube 4K 60fps');
      expect(status.textContent).toContain('-14 LUFS');
      expect(status.textContent).toContain('MB');

      const broadcastBtn = screen.getByTestId('delivery-preset-broadcast-1080p24');
      fireEvent.click(broadcastBtn);
      expect(broadcastBtn.getAttribute('aria-pressed')).toBe('true');
      expect(ytBtn.getAttribute('aria-pressed')).toBe('false');
      expect(status.textContent).toContain('Broadcast 1080p24');
      expect(status.textContent).toContain('-23 LUFS');
    });
  });

  describe('4. 460-Route SEO/AEO/GEO Expansion Parity', () => {
    it('registers all 4 Wave 77 Pro-NLE guides without duplicates and updates sitemap.xml, llms.txt & llms-full.txt to 460 routes', () => {
      const slugs = programmaticIndex.map((entry) => entry.slug);
      expect(new Set(slugs).size).toBe(slugs.length);

      const wave77Slugs = [
        'blade-slip-slide-roll-trim-tools-browser-video-editor',
        'edit-4k-video-with-proxy-media-in-browser-privately',
        'export-youtube-4k60-tiktok-9-16-broadcast-lufs-browser',
        'color-match-and-sdr-to-hdr-grading-browser-no-upload',
      ];

      for (const slug of wave77Slugs) {
        expect(slugs).toContain(slug);
      }

      const sitemap = fs.readFileSync(path.resolve(process.cwd(), 'public/sitemap.xml'), 'utf8');
      const locMatches = sitemap.match(/<loc>/g) ?? [];
      expect(locMatches.length).toBeGreaterThanOrEqual(460);
      for (const slug of wave77Slugs) {
        expect(sitemap).toContain(`/guides/${slug}</loc>`);
      }

      const llmsTxt = fs.readFileSync(path.resolve(process.cwd(), 'public/llms.txt'), 'utf8');
      const llmsFullTxt = fs.readFileSync(path.resolve(process.cwd(), 'public/llms-full.txt'), 'utf8');
      const llmsRouteMatch = llmsTxt.match(/(\d+) prerendered routes/);
      const llmsFullRouteMatch = llmsFullTxt.match(/(\d+) static SEO\/AEO routes/);
      expect(Number(llmsRouteMatch?.[1] ?? 0)).toBeGreaterThanOrEqual(460);
      expect(Number(llmsFullRouteMatch?.[1] ?? 0)).toBeGreaterThanOrEqual(460);
    });
  });
});
