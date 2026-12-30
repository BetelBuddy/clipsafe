import fs from 'node:fs';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { toast } from 'sonner';
import {
  computeSafeAreaOverlayGeometry,
  getSafeAreaGuidePreset,
  SAFE_AREA_GUIDE_PRESET_MAP,
  SAFE_AREA_GUIDE_PRESETS,
} from '@/lib/safeAreaGuides';
import {
  computeSmartReframeCrop,
  generateReframePanKeyframes,
  getSmartReframePreset,
  SMART_REFRAME_PRESET_MAP,
  SMART_REFRAME_PRESETS,
} from '@/lib/smartReframeEngine';
import { DropdownMenu } from '@/components/ui/dropdown-menu';
import { ToolBarOverflowMenu } from '@/components/editor/ToolBarOverflowMenu';
import { StudioWorkspace } from '@/components/editor/StudioWorkspace';
import { useEditorStore, type Clip, type Track } from '@/stores/editorStore';
import programmaticIndex from '@/lib/seo/data/programmaticIndex.json';

vi.mock('@/components/editor/PreviewPlayer', () => ({
  PreviewPlayer: () => <div data-testid="mock-preview-player">Preview</div>,
}));

vi.mock('@/components/editor/Timeline', () => ({
  Timeline: () => <div data-testid="mock-timeline">Timeline</div>,
}));

function makeClip(overrides: Partial<Clip> & { id: string; trackId: string }): Clip {
  return {
    type: 'video',
    sourceFileId: 'media-1',
    sourceFileName: 'widescreen.mp4',
    startOnTimeline: 0,
    trimStart: 0,
    trimEnd: 8,
    duration: 8,
    sourceDuration: 8,
    filters: [],
    color: 'hsl(217 91% 60%)',
    label: overrides.id,
    opacity: 1,
    volume: 1,
    speed: 1,
    ...overrides,
  };
}

describe('Wave 75 — Broadcast Safe-Area Guides, Aspect-Ratio Smart Reframe & 456-Route SEO', () => {
  beforeEach(() => {
    useEditorStore.getState().setActiveSafeAreaGuide(null);
    useEditorStore.getState().resetProject();
  });

  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
  });

  describe('1. Broadcast Safe-Area / Action-Title Guides & StudioWorkspace SVG Overlay', () => {
    it('defines all 4 curated presets and computes pixel-clamped geometry safely', () => {
      expect(SAFE_AREA_GUIDE_PRESETS).toHaveLength(4);
      expect(SAFE_AREA_GUIDE_PRESET_MAP.size).toBe(4);
      expect(SAFE_AREA_GUIDE_PRESETS.map((p) => p.id)).toEqual([
        'broadcast-16-9',
        'social-9-16',
        'instagram-4-5',
        'rule-of-thirds',
      ]);

      expect(getSafeAreaGuidePreset('broadcast-16-9')?.label).toContain('90%/80%');
      expect(getSafeAreaGuidePreset('social-9-16')?.label).toContain('TikTok');
      expect(getSafeAreaGuidePreset('instagram-4-5')?.label).toContain('Instagram');
      expect(getSafeAreaGuidePreset('rule-of-thirds')?.label).toContain('Rule of Thirds');
      expect(getSafeAreaGuidePreset('unknown')).toBeUndefined();

      for (const preset of SAFE_AREA_GUIDE_PRESETS) {
        const geom = computeSafeAreaOverlayGeometry(preset.id, 1920, 1080);
        expect(geom.presetId).toBe(preset.id);
        expect(geom.rects.length).toBeGreaterThan(0);
        for (const r of geom.rects) {
          expect(r.x).toBeGreaterThanOrEqual(0);
          expect(r.y).toBeGreaterThanOrEqual(0);
          expect(r.width).toBeGreaterThanOrEqual(0);
          expect(r.height).toBeGreaterThanOrEqual(0);
          expect(r.x + r.width).toBeLessThanOrEqual(1920.01);
          expect(r.y + r.height).toBeLessThanOrEqual(1080.01);
        }
        for (const l of geom.lines) {
          expect(l.x1).toBeGreaterThanOrEqual(0);
          expect(l.x1).toBeLessThanOrEqual(1920);
          expect(l.y1).toBeGreaterThanOrEqual(0);
          expect(l.y1).toBeLessThanOrEqual(1080);
          expect(l.x2).toBeGreaterThanOrEqual(0);
          expect(l.x2).toBeLessThanOrEqual(1920);
          expect(l.y2).toBeGreaterThanOrEqual(0);
          expect(l.y2).toBeLessThanOrEqual(1080);
        }
      }

      // Broadcast 16:9 exact 90%/80% verification
      const broadcast = computeSafeAreaOverlayGeometry('broadcast-16-9', 1920, 1080);
      expect(broadcast.rects[0]).toMatchObject({ x: 96, y: 54, width: 1728, height: 972, kind: 'action' });
      expect(broadcast.rects[1]).toMatchObject({ x: 192, y: 108, width: 1536, height: 864, kind: 'title' });

      // Invalid / zero / non-finite dimensions return empty arrays safely
      expect(computeSafeAreaOverlayGeometry('broadcast-16-9', 0, 1080)).toEqual({
        presetId: null,
        rects: [],
        lines: [],
      });
      expect(computeSafeAreaOverlayGeometry('broadcast-16-9', 1920, -10)).toEqual({
        presetId: null,
        rects: [],
        lines: [],
      });
      expect(computeSafeAreaOverlayGeometry('broadcast-16-9', Number.NaN, 1080)).toEqual({
        presetId: null,
        rects: [],
        lines: [],
      });
      expect(computeSafeAreaOverlayGeometry('nonexistent', 1920, 1080)).toEqual({
        presetId: null,
        rects: [],
        lines: [],
      });
    });

    it('cycles non-history activeSafeAreaGuide, preserves it across resetProject, and renders SVG overlay in StudioWorkspace', () => {
      // Non-history UI preference
      expect(useEditorStore.getState().activeSafeAreaGuide).toBeNull();
      expect(useEditorStore.getState().past).toHaveLength(0);

      useEditorStore.getState().setActiveSafeAreaGuide('social-9-16');
      expect(useEditorStore.getState().activeSafeAreaGuide).toBe('social-9-16');
      expect(useEditorStore.getState().past).toHaveLength(0);

      // Preserved cleanly in resetProject
      useEditorStore.getState().resetProject();
      expect(useEditorStore.getState().activeSafeAreaGuide).toBe('social-9-16');

      useEditorStore.getState().setActiveSafeAreaGuide(null);

      render(<StudioWorkspace mediaBinFallback={<div>Media</div>} />);

      const guidesBtn = screen.getByTestId('toggle-safe-area-guides');
      expect(guidesBtn.getAttribute('aria-pressed')).toBe('false');
      expect(screen.queryByTestId('safe-area-guide-overlay')).toBeNull();

      // Click 1 -> broadcast-16-9
      fireEvent.click(guidesBtn);
      expect(guidesBtn.getAttribute('aria-pressed')).toBe('true');
      const overlay = screen.getByTestId('safe-area-guide-overlay');
      expect(overlay.getAttribute('data-guide-id')).toBe('broadcast-16-9');
      expect(overlay.getAttribute('class')).toContain('pointer-events-none');
      expect(overlay.querySelectorAll('rect').length).toBe(2);

      // Cycle through remaining 3 presets and back to off (null)
      fireEvent.click(guidesBtn);
      expect(screen.getByTestId('safe-area-guide-overlay').getAttribute('data-guide-id')).toBe(
        'social-9-16',
      );
      fireEvent.click(guidesBtn);
      expect(screen.getByTestId('safe-area-guide-overlay').getAttribute('data-guide-id')).toBe(
        'instagram-4-5',
      );
      fireEvent.click(guidesBtn);
      expect(screen.getByTestId('safe-area-guide-overlay').getAttribute('data-guide-id')).toBe(
        'rule-of-thirds',
      );
      fireEvent.click(guidesBtn);
      expect(guidesBtn.getAttribute('aria-pressed')).toBe('false');
      expect(screen.queryByTestId('safe-area-guide-overlay')).toBeNull();
    });
  });

  describe('2. Aspect-Ratio Smart Reframe Engine', () => {
    it('computes frame-clamped crops for 9:16, 1:1, 4:5, 16:9 and handles edge clamping & invalid dimensions', () => {
      expect(SMART_REFRAME_PRESETS).toHaveLength(4);
      expect(SMART_REFRAME_PRESET_MAP.size).toBe(4);
      expect(getSmartReframePreset('9:16')?.targetWidth).toBe(1080);

      // 1920x1080 -> 9:16 centered
      const verticalCenter = computeSmartReframeCrop(1920, 1080, '9:16', 0.5, 0.5);
      expect(verticalCenter.cropHeight).toBe(1080);
      expect(verticalCenter.cropWidth).toBeCloseTo(607.5, 2);
      expect(verticalCenter.cropX).toBeCloseTo(656.25, 2);
      expect(verticalCenter.cropY).toBe(0);
      expect(verticalCenter.normalizedOffsetX).toBeCloseTo(0, 4);
      expect(verticalCenter.scale).toBeCloseTo(1920 / 607.5, 2);

      // 1920x1080 -> 1:1 centered
      const square = computeSmartReframeCrop(1920, 1080, '1:1', 0.5, 0.5);
      expect(square.cropWidth).toBe(1080);
      expect(square.cropHeight).toBe(1080);
      expect(square.cropX).toBe(420);

      // 1920x1080 -> 4:5 centered
      const portrait45 = computeSmartReframeCrop(1920, 1080, '4:5', 0.5, 0.5);
      expect(portrait45.cropWidth).toBe(864);
      expect(portrait45.cropHeight).toBe(1080);

      // Edge clamping at far left (focusX = 0) and far right (focusX = 1)
      const farLeft = computeSmartReframeCrop(1920, 1080, '9:16', 0, 0.5);
      expect(farLeft.cropX).toBe(0);
      expect(farLeft.cropX + farLeft.cropWidth).toBeLessThanOrEqual(1920);
      expect(farLeft.normalizedOffsetX).toBeGreaterThan(0);

      const farRight = computeSmartReframeCrop(1920, 1080, '9:16', 1, 0.5);
      expect(farRight.cropX + farRight.cropWidth).toBeCloseTo(1920, 2);
      expect(farRight.normalizedOffsetX).toBeLessThan(0);

      // Invalid / zero dimensions return safe zero crop
      expect(computeSmartReframeCrop(0, 1080, '9:16')).toEqual({
        cropX: 0,
        cropY: 0,
        cropWidth: 0,
        cropHeight: 0,
        normalizedOffsetX: 0,
        normalizedOffsetY: 0,
        scale: 1,
      });
      expect(computeSmartReframeCrop(1920, Number.NaN, '1:1')).toEqual({
        cropX: 0,
        cropY: 0,
        cropWidth: 0,
        cropHeight: 0,
        normalizedOffsetX: 0,
        normalizedOffsetY: 0,
        scale: 1,
      });
    });

    it('smooths subject motion and outputs strictly monotonic sorted positionX/positionY/scale keyframes', () => {
      const unsortedSamples = [
        { timeSeconds: 4, focusX: 0.9, focusY: 0.5, confidence: 1 },
        { timeSeconds: 0, focusX: 0.2, focusY: 0.5, confidence: 1 },
        { timeSeconds: 2, focusX: 0.8, focusY: 0.5, confidence: 0.9 },
      ];

      const smoothed = generateReframePanKeyframes(unsortedSamples, 1920, 1080, '9:16', 0.45);
      const raw = generateReframePanKeyframes(unsortedSamples, 1920, 1080, '9:16', 0);

      expect(smoothed.targetAspect).toBe('9:16');
      expect(smoothed.positionX).toHaveLength(3);
      expect(smoothed.positionY).toHaveLength(3);
      expect(smoothed.scale).toHaveLength(3);

      // Monotonic ascending timestamps
      expect(smoothed.positionX.map((k) => k.time)).toEqual([0, 2, 4]);
      expect(smoothed.positionY.map((k) => k.time)).toEqual([0, 2, 4]);
      expect(smoothed.scale.map((k) => k.time)).toEqual([0, 2, 4]);

      // Smoothing damps abrupt jumps compared to smoothing=0
      const rawJump = Math.abs(raw.positionX[1].value - raw.positionX[0].value);
      const smoothedJump = Math.abs(smoothed.positionX[1].value - smoothed.positionX[0].value);
      expect(smoothedJump).toBeLessThan(rawJump);

      // Empty / invalid inputs safely return empty arrays
      expect(generateReframePanKeyframes([], 1920, 1080, '9:16').positionX).toEqual([]);
      expect(generateReframePanKeyframes(unsortedSamples, 0, 1080, '9:16').positionX).toEqual([]);
    });
  });

  describe('3. Store Undo/Redo, Locked-Track Guard & Conditional ToolBarOverflowMenu Wiring', () => {
    it('applies single-snapshot undoable Smart Reframe, skips locked tracks, and wires ToolBarOverflowMenu', () => {
      const tracks: Track[] = [
        { id: 'v1', type: 'video', label: 'Video 1', muted: false, locked: false, visible: true, height: 64 },
        { id: 'v2-locked', type: 'video', label: 'Locked Video', muted: false, locked: true, visible: true, height: 64 },
        { id: 'a1', type: 'audio', label: 'Audio 1', muted: false, locked: false, visible: true, height: 48 },
      ];
      const videoClip = makeClip({ id: 'clip-v1', trackId: 'v1', type: 'video', label: 'Interview.mp4' });
      const lockedClip = makeClip({ id: 'clip-locked', trackId: 'v2-locked', type: 'video', label: 'Locked.mp4' });
      const audioClip = makeClip({ id: 'clip-a1', trackId: 'a1', type: 'audio', label: 'Voice.wav' });

      useEditorStore.setState({
        tracks,
        clips: {
          [videoClip.id]: videoClip,
          [lockedClip.id]: lockedClip,
          [audioClip.id]: audioClip,
        },
        selection: [videoClip.id],
      });

      // Missing clip & locked track no-op without pushing history
      expect(useEditorStore.getState().applySmartReframeToClip('missing-id', '9:16')).toBe(0);
      expect(useEditorStore.getState().applySmartReframeToClip('clip-locked', '9:16')).toBe(0);
      expect(useEditorStore.getState().past).toHaveLength(0);

      // Apply with custom samples -> single history snapshot
      const count = useEditorStore.getState().applySmartReframeToClip('clip-v1', '9:16', [
        { timeSeconds: 0, focusX: 0.25, focusY: 0.5, confidence: 1 },
        { timeSeconds: 4, focusX: 0.75, focusY: 0.5, confidence: 1 },
      ]);
      expect(count).toBe(2);
      expect(useEditorStore.getState().past).toHaveLength(1);
      expect(useEditorStore.getState().clips['clip-v1'].smartReframeKeyframes?.targetAspect).toBe('9:16');
      expect(useEditorStore.getState().clips['clip-v1'].smartReframeKeyframes?.positionX).toHaveLength(2);
      expect(useEditorStore.getState().liveAnnouncement).toContain('9:16 smart reframe');

      // Single-step Undo & Redo
      useEditorStore.getState().undo();
      expect(useEditorStore.getState().clips['clip-v1'].smartReframeKeyframes).toBeUndefined();
      useEditorStore.getState().redo();
      expect(useEditorStore.getState().clips['clip-v1'].smartReframeKeyframes?.positionX).toHaveLength(2);

      // Audio-only selection hides Smart Reframe 9:16 (Vertical) in ToolBarOverflowMenu
      act(() => {
        useEditorStore.setState({ selection: ['clip-a1'] });
      });
      const noop = vi.fn();
      const { rerender } = render(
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
      expect(screen.queryByText('Smart Reframe 9:16 (Vertical)')).toBeNull();

      // Selecting unlocked video clip shows Smart Reframe 9:16 (Vertical) & triggers toast + announcement
      const toastSpy = vi.spyOn(toast, 'success').mockImplementation(() => '1');
      act(() => {
        useEditorStore.setState({ selection: ['clip-v1'] });
      });
      rerender(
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

      const menuItem = screen.getByText('Smart Reframe 9:16 (Vertical)');
      fireEvent.click(menuItem);

      expect(toastSpy).toHaveBeenCalledWith(expect.stringContaining('Smart Reframe 9:16 (Vertical)'));
      expect(useEditorStore.getState().liveAnnouncement).toContain('Smart Reframe 9:16 (Vertical)');
      expect(useEditorStore.getState().clips['clip-v1'].smartReframeKeyframes?.positionX).toHaveLength(3);
    });
  });

  describe('4. 456-Route SEO/AEO/GEO Expansion Parity', () => {
    it('registers all 4 Wave 75 Pro-NLE guides without duplicates and updates sitemap.xml, llms.txt & llms-full.txt to 456 routes', () => {
      const slugs = programmaticIndex.map((entry) => entry.slug);
      expect(new Set(slugs).size).toBe(slugs.length);

      const wave75Slugs = [
        'chroma-key-green-screen-spill-suppression-browser-privately',
        'shape-mask-circle-pip-feather-vignette-browser-video-editor',
        'smart-reframe-16-9-to-9-16-vertical-video-browser-no-upload',
        'broadcast-safe-area-tiktok-reels-ui-guides-browser-editor',
      ];

      for (const slug of wave75Slugs) {
        expect(slugs).toContain(slug);
      }

      const sitemap = fs.readFileSync(path.resolve(process.cwd(), 'public/sitemap.xml'), 'utf8');
      const locMatches = sitemap.match(/<loc>/g) ?? [];
      expect(locMatches.length).toBeGreaterThanOrEqual(456);
      for (const slug of wave75Slugs) {
        expect(sitemap).toContain(`/guides/${slug}</loc>`);
      }

      const llmsTxt = fs.readFileSync(path.resolve(process.cwd(), 'public/llms.txt'), 'utf8');
      const llmsFullTxt = fs.readFileSync(path.resolve(process.cwd(), 'public/llms-full.txt'), 'utf8');
      const llmsRouteMatch = llmsTxt.match(/(\d+) prerendered routes/);
      const llmsFullRouteMatch = llmsFullTxt.match(/(\d+) static SEO\/AEO routes/);
      expect(Number(llmsRouteMatch?.[1] ?? 0)).toBeGreaterThanOrEqual(456);
      expect(Number(llmsFullRouteMatch?.[1] ?? 0)).toBeGreaterThanOrEqual(456);
    });
  });
});
