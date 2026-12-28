import { describe, it, expect, beforeEach } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import { TooltipProvider } from '@/components/ui/tooltip';
import { useEditorStore, type Clip } from '@/stores/editorStore';
import { clampTransitionDuration, resolveXfadeTransition } from '@/lib/transitions';
import {
  buildClipVisualEffects,
  computeTextOverlayDragPosition,
  computeTextOverlayScale,
  computeTextOverlayArrowNudge,
} from '@/lib/previewEngine';
import { buildExportArgs, buildTextClipDrawtextFilter } from '@/lib/exportPipeline';
import { DEFAULT_CAPTION_STYLE } from '@/lib/captionStyles';
import { PreviewPlayer } from '@/components/editor/PreviewPlayer';
import { PropertiesPanel } from '@/components/editor/PropertiesPanel';
import { Timeline } from '@/components/editor/Timeline';

function makeVideoClip(overrides: Partial<Clip> & { id: string }): Clip {
  return {
    trackId: 'v1',
    type: 'video',
    sourceFileId: 'm1',
    sourceFileName: 'clip.mp4',
    startOnTimeline: 0,
    trimStart: 0,
    trimEnd: 6,
    duration: 6,
    filters: [],
    color: '#3b82f6',
    label: 'Clip',
    opacity: 1,
    volume: 1,
    speed: 1,
    ...overrides,
  };
}

function makeTextClip(overrides: Partial<Clip> & { id: string }): Clip {
  return {
    trackId: 't1',
    type: 'text',
    sourceFileId: '',
    sourceFileName: '',
    startOnTimeline: 0,
    trimStart: 0,
    trimEnd: 5,
    duration: 5,
    filters: [],
    color: '#10b981',
    label: 'Headline',
    opacity: 1,
    volume: 1,
    speed: 1,
    textContent: {
      text: 'Hello World',
      fontSize: 48,
      fontFamily: 'Inter, sans-serif',
      color: '#ffffff',
      backgroundColor: '#000000',
      bold: true,
      align: 'center',
      preset: 'title',
    },
    ...overrides,
  };
}

describe('Wave 4: Native clip transitions, FFmpeg xfade/text export, and interactive text editing', () => {
  beforeEach(() => {
    useEditorStore.getState().resetProject();
  });

  describe('Transition clamping & store actions', () => {
    it('clamps transition duration so it never exceeds half the shorter adjacent clip duration', () => {
      expect(clampTransitionDuration(4, 2, 3)).toBe(1);
      expect(clampTransitionDuration(4, 3, 0.8)).toBe(0.8);
      expect(clampTransitionDuration(4, 4, 0.01)).toBe(0.1);
      expect(resolveXfadeTransition('slide-left')).toBe('slideleft');
      expect(resolveXfadeTransition('dissolve')).toBe('fade');
    });

    it('setClipTransition clamps transitionDuration against shorter adjacent clip and records history', () => {
      const store = useEditorStore.getState();
      store.addClip(makeVideoClip({ id: 'c1', startOnTimeline: 0, duration: 2, trimEnd: 2 }));
      store.addClip(makeVideoClip({ id: 'c2', startOnTimeline: 2, duration: 8, trimEnd: 8 }));

      useEditorStore.getState().setClipTransition('c2', 'in', 'wipe-left', 3.5);
      const updated = useEditorStore.getState().clips['c2'];
      expect(updated.transitionIn).toBe('wipe-left');
      // Shorter adjacent clip is c1 (2s) -> max transition duration is 1.0s
      expect(updated.transitionDuration).toBe(1);

      // Removing transition clears transitionIn
      useEditorStore.getState().setClipTransition('c2', 'in', undefined);
      expect(useEditorStore.getState().clips['c2'].transitionIn).toBeUndefined();
    });
  });

  describe('CSS transition previews & interactive text math', () => {
    it('applies CSS opacity fade and clip-path wipe during transitionIn/transitionOut windows', () => {
      const fadeClip = makeVideoClip({
        id: 'fade1',
        transitionIn: 'cross-dissolve',
        transitionDuration: 1,
      });
      const midFade = buildClipVisualEffects(fadeClip, 0.5);
      expect(midFade.opacity).toBeCloseTo(0.5, 2);

      const wipeClip = makeVideoClip({
        id: 'wipe1',
        transitionIn: 'wipe-left',
        transitionDuration: 1,
      });
      const midWipe = buildClipVisualEffects(wipeClip, 0.5);
      expect(midWipe.clipPath).toContain('inset(0 50.0% 0 0)');
    });

    it('computes clamped drag position, scale, and keyboard arrow nudge for on-canvas text', () => {
      expect(computeTextOverlayDragPosition(0, 0, 100, -50, 1000, 500)).toEqual({
        x: 10,
        y: -10,
      });
      expect(computeTextOverlayDragPosition(45, -45, 500, -500, 500, 500)).toEqual({
        x: 48,
        y: -48,
      });
      expect(computeTextOverlayScale(1, 140, 0)).toBe(2);
      expect(computeTextOverlayScale(0.5, -500, 0)).toBe(0.25);
      expect(computeTextOverlayArrowNudge(0, 0, 'ArrowRight', false)).toEqual({
        x: 1,
        y: 0,
      });
      expect(computeTextOverlayArrowNudge(0, 0, 'ArrowUp', true)).toEqual({
        x: 0,
        y: -5,
      });
    });
  });

  describe('FFmpeg xfade transitions & text overlay export', () => {
    it('compiles multi-clip xfade filter_complex and stages inputClipIds', () => {
      const c1 = makeVideoClip({ id: 'c1', startOnTimeline: 0, duration: 4, trimEnd: 4, sourceFileId: 'm1' });
      const c2 = makeVideoClip({
        id: 'c2',
        startOnTimeline: 4,
        duration: 5,
        trimEnd: 5,
        sourceFileId: 'm2',
        transitionIn: 'wipe-left',
        transitionDuration: 1,
      });

      const plan = buildExportArgs({
        clips: [c1, c2],
        format: 'mp4',
        quality: 'high',
        resolution: '1080p',
        burnCaptions: false,
        captions: [],
        captionStyle: DEFAULT_CAPTION_STYLE,
      });

      expect(plan.inputClipIds).toEqual(['c1', 'c2']);
      expect(plan.args).toContain('-filter_complex');
      const fcIdx = plan.args.indexOf('-filter_complex');
      const filterGraph = plan.args[fcIdx + 1];
      expect(filterGraph).toContain('xfade=transition=wipeleft:duration=1.000:offset=3.000');
    });

    it('compiles active textContent clips into FFmpeg drawtext overlays', () => {
      const videoClip = makeVideoClip({ id: 'v1' });
      const textClip = makeTextClip({ id: 't1', startOnTimeline: 1, duration: 3 });

      const drawtext = buildTextClipDrawtextFilter(textClip);
      expect(drawtext).toContain('drawtext=');
      expect(drawtext).toContain('text=Hello World');
      expect(drawtext).toContain("enable='between(t,1.000,4.000)'");

      const plan = buildExportArgs({
        clips: [videoClip, textClip],
        format: 'mp4',
        quality: 'medium',
        resolution: '720p',
        burnCaptions: false,
        captions: [],
        captionStyle: DEFAULT_CAPTION_STYLE,
      });

      const vfIdx = plan.args.indexOf('-vf');
      expect(vfIdx).toBeGreaterThan(-1);
      expect(plan.args[vfIdx + 1]).toContain('drawtext=');
      expect(plan.args[vfIdx + 1]).toContain('Hello World');
    });
  });

  describe('UI integration: PreviewPlayer, PropertiesPanel, and Timeline seam badges', () => {
    it('supports double-click inline text editing and keyboard arrow nudge on PreviewPlayer', () => {
      useEditorStore.getState().addClip(makeTextClip({ id: 'txt1' }));
      useEditorStore.getState().selectClip('txt1');
      useEditorStore.getState().setPlayhead(1);

      render(<PreviewPlayer />);

      const overlay = screen.getByTestId('canvas-text-clip-txt1');
      // Keyboard arrow nudge updates transform.x
      fireEvent.keyDown(overlay, { key: 'ArrowRight', shiftKey: true });
      expect(useEditorStore.getState().clips['txt1'].transform?.x).toBe(5);

      // Double-click opens inline text editor
      fireEvent.doubleClick(overlay);
      const input = screen.getByRole('textbox', { name: /edit text overlay/i });
      fireEvent.change(input, { target: { value: 'Updated Title' } });
      fireEvent.keyDown(input, { key: 'Enter' });

      expect(useEditorStore.getState().clips['txt1'].textContent?.text).toBe('Updated Title');
    });

    it('exposes all 8 TextClipConfig fields with accessible labels in PropertiesPanel', () => {
      useEditorStore.getState().addClip(makeTextClip({ id: 'txt1' }));
      useEditorStore.getState().selectClip('txt1');

      render(<PropertiesPanel />);

      expect(screen.getByLabelText(/text content/i)).toBeInTheDocument();
      expect(screen.getByLabelText(/font family/i)).toBeInTheDocument();
      expect(screen.getByLabelText(/font size/i)).toBeInTheDocument();
      expect(screen.getByLabelText(/text color/i)).toBeInTheDocument();
      expect(screen.getByLabelText(/background/i)).toBeInTheDocument();
      expect(screen.getByRole('radio', { name: /align left/i })).toBeInTheDocument();
      expect(screen.getByLabelText(/bold/i)).toBeInTheDocument();
      expect(screen.getByLabelText(/text preset/i)).toBeInTheDocument();
    });

    it('renders a clickable transition seam badge between adjacent clips in Timeline', () => {
      useEditorStore.getState().addClip(makeVideoClip({ id: 'c1', startOnTimeline: 0, duration: 4, trimEnd: 4 }));
      useEditorStore.getState().addClip(makeVideoClip({ id: 'c2', startOnTimeline: 4, duration: 4, trimEnd: 4 }));

      render(
        <TooltipProvider>
          <Timeline />
        </TooltipProvider>,
      );

      const seamButton = screen.getByTestId('transition-seam-c2');
      expect(seamButton).toBeInTheDocument();
      expect(seamButton).toHaveAttribute('aria-label', expect.stringContaining('transition'));
    });
  });
});
