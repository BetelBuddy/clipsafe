import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { render, screen, fireEvent, act } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import fs from 'node:fs';
import path from 'node:path';
import { useEditorStore, type Clip, type Track } from '@/stores/editorStore';
import { useVideoStore } from '@/stores/videoStore';
import { SHORTCUTS, useKeyboardShortcuts } from '@/hooks/useKeyboardShortcuts';
import { findAdjacentClipBoundaryTime } from '@/lib/timelineNavigation';
import { PropertiesPanel } from '@/components/editor/PropertiesPanel';
import GenericFilterTool from '@/components/tools/GenericFilterTool';
import { COLOR_FILTERS_CONFIGS } from '@/lib/toolConfigs/colorFilters';
import { AUDIO_CONFIGS } from '@/lib/toolConfigs/audio';
import programmaticIndex from '@/lib/seo/data/programmaticIndex.json';

function makeClip(overrides: Partial<Clip> & { id: string; trackId: string }): Clip {
  return {
    sourceFileId: 'media-1',
    sourceFileName: 'talking-head.mp4',
    type: 'video',
    startOnTimeline: 0,
    trimStart: 0,
    trimEnd: 10,
    duration: 10,
    sourceDuration: 10,
    filters: [],
    color: '#3b82f6',
    label: 'Clip',
    opacity: 1,
    volume: 1,
    speed: 1,
    ...overrides,
  };
}

function ShortcutHarness() {
  useKeyboardShortcuts();
  return (
    <div>
      <input aria-label="Test input" />
      <textarea aria-label="Test textarea" />
      <select aria-label="Test select">
        <option value="a">A</option>
      </select>
      <div role="slider" aria-label="Test slider" aria-valuenow={50} tabIndex={0} />
      <div contentEditable suppressContentEditableWarning aria-label="Test editable" />
      <div role="dialog" aria-label="Test dialog">
        <button type="button">Dialog Button</button>
      </div>
      <div role="menu" aria-label="Test menu">
        <button type="button" role="menuitem">Menu Item</button>
      </div>
      <div role="listbox" aria-label="Test listbox">
        <div role="option" aria-selected="true" tabIndex={0}>Option 1</div>
      </div>
    </div>
  );
}

describe('Wave 32: Timeline Navigation Shortcuts, Quick Scale Presets, Blur & Audio Fade Presets & 308 SEO Routes', () => {
  beforeEach(() => {
    useEditorStore.getState().resetProject();
    useVideoStore.getState().clearFile();
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('findAdjacentClipBoundaryTime collects unique clip start/end edges plus 0 and duration with 0.005s epsilon', () => {
    const clips: Record<string, Clip> = {
      c1: makeClip({ id: 'c1', trackId: 'v1', startOnTimeline: 2, duration: 5 }), // 2, 7
      c2: makeClip({ id: 'c2', trackId: 'v1', startOnTimeline: 7, duration: 4 }), // 7, 11
      c3: makeClip({ id: 'c3', trackId: 'a1', type: 'audio', startOnTimeline: 3.5, duration: 2 }), // 3.5, 5.5
    };
    const duration = 15;
    // Sorted unique boundaries: 0, 2, 3.5, 5.5, 7, 11, 15

    expect(findAdjacentClipBoundaryTime(clips, 0, 'prev', duration)).toBeNull();
    expect(findAdjacentClipBoundaryTime(clips, 0, 'next', duration)).toBe(2);
    expect(findAdjacentClipBoundaryTime(clips, 2, 'next', duration)).toBe(3.5);
    expect(findAdjacentClipBoundaryTime(clips, 2.003, 'prev', duration)).toBe(0);
    expect(findAdjacentClipBoundaryTime(clips, 6.998, 'next', duration)).toBe(11);
    expect(findAdjacentClipBoundaryTime(clips, 7, 'prev', duration)).toBe(5.5);
    expect(findAdjacentClipBoundaryTime(clips, 11, 'next', duration)).toBe(15);
    expect(findAdjacentClipBoundaryTime(clips, 15, 'next', duration)).toBeNull();
    expect(findAdjacentClipBoundaryTime(clips, 15, 'prev', duration)).toBe(11);

    // Works with array input too
    expect(findAdjacentClipBoundaryTime(Object.values(clips), 4, 'prev', duration)).toBe(3.5);
    expect(findAdjacentClipBoundaryTime(Object.values(clips), 4, 'next', duration)).toBe(5.5);
  });

  it('wires Home, End, ArrowUp, and ArrowDown in useKeyboardShortcuts with strict input/slider/dialog/menu/listbox guards', () => {
    const tracks: Track[] = [
      { id: 'v1', type: 'video', label: 'V1', muted: false, locked: false, height: 64 },
    ];
    const clips: Record<string, Clip> = {
      c1: makeClip({ id: 'c1', trackId: 'v1', startOnTimeline: 2, duration: 6 }), // 2, 8
      c2: makeClip({ id: 'c2', trackId: 'v1', startOnTimeline: 10, duration: 5 }), // 10, 15
    };
    useEditorStore.setState({ tracks, clips, duration: 20, playhead: 0 });

    render(
      <MemoryRouter initialEntries={['/editor']}>
        <ShortcutHarness />
      </MemoryRouter>,
    );

    // ArrowDown steps forward through clip edit boundaries: 0 -> 2 -> 8 -> 10 -> 15 -> 20
    fireEvent.keyDown(window, { key: 'ArrowDown' });
    expect(useEditorStore.getState().playhead).toBe(2);
    fireEvent.keyDown(window, { key: 'ArrowDown' });
    expect(useEditorStore.getState().playhead).toBe(8);
    fireEvent.keyDown(window, { key: 'ArrowDown' });
    expect(useEditorStore.getState().playhead).toBe(10);

    // ArrowUp steps backward: 10 -> 8 -> 2
    fireEvent.keyDown(window, { key: 'ArrowUp' });
    expect(useEditorStore.getState().playhead).toBe(8);
    fireEvent.keyDown(window, { key: 'ArrowUp' });
    expect(useEditorStore.getState().playhead).toBe(2);

    // End jumps to duration; Home jumps to 0
    fireEvent.keyDown(window, { key: 'End' });
    expect(useEditorStore.getState().playhead).toBe(20);
    fireEvent.keyDown(window, { key: 'Home' });
    expect(useEditorStore.getState().playhead).toBe(0);

    // Alt+ArrowDown does not trigger boundary jump (reserved for cross-track clip movement)
    fireEvent.keyDown(window, { key: 'ArrowDown', altKey: true });
    expect(useEditorStore.getState().playhead).toBe(0);

    // Move playhead to 8 and verify focus guards skip Home/End/ArrowUp/ArrowDown
    act(() => {
      useEditorStore.getState().setPlayhead(8);
    });
    const guardedElements = [
      screen.getByLabelText('Test input'),
      screen.getByLabelText('Test textarea'),
      screen.getByLabelText('Test select'),
      screen.getByLabelText('Test slider'),
      screen.getByLabelText('Test editable'),
      screen.getByText('Dialog Button'),
      screen.getByText('Menu Item'),
      screen.getByText('Option 1'),
    ];
    for (const el of guardedElements) {
      fireEvent.keyDown(el, { key: 'ArrowDown' });
      fireEvent.keyDown(el, { key: 'ArrowUp' });
      fireEvent.keyDown(el, { key: 'Home' });
      fireEvent.keyDown(el, { key: 'End' });
      expect(useEditorStore.getState().playhead).toBe(8);
    }

    // Documented in SHORTCUTS
    expect(SHORTCUTS.some((s) => s.keys.includes('Home'))).toBe(true);
    expect(SHORTCUTS.some((s) => s.keys.includes('End'))).toBe(true);
    expect(SHORTCUTS.some((s) => s.keys.includes('↑'))).toBe(true);
    expect(SHORTCUTS.some((s) => s.keys.includes('↓'))).toBe(true);
  });

  it('PropertiesPanel renders 4 accessible aria-pressed quick scale presets with single-step undo and locked-track protection', () => {
    const tracks: Track[] = [
      { id: 'v1', type: 'video', label: 'V1', muted: false, locked: false, height: 64 },
      { id: 'v2', type: 'video', label: 'V2 (Locked)', muted: false, locked: true, height: 64 },
    ];
    const clips: Record<string, Clip> = {
      c1: makeClip({ id: 'c1', trackId: 'v1', startOnTimeline: 0, duration: 10 }),
      cLocked: makeClip({ id: 'cLocked', trackId: 'v2', startOnTimeline: 0, duration: 10 }),
    };
    useEditorStore.setState({ tracks, clips, selection: ['c1'], past: [], future: [] });

    const { rerender } = render(<PropertiesPanel />);

    const pipBtn = screen.getByTestId('scale-preset-pip-50');
    const fitBtn = screen.getByTestId('scale-preset-fit-100');
    const punchBtn = screen.getByTestId('scale-preset-punch-115');
    const closeupBtn = screen.getByTestId('scale-preset-closeup-130');

    expect(pipBtn.textContent).toBe('50% PiP');
    expect(fitBtn.textContent).toBe('100% Fit');
    expect(punchBtn.textContent).toBe('115% Punch-In');
    expect(closeupBtn.textContent).toBe('130% Close-Up');

    // Default scale is 1.0 -> 100% Fit is pressed
    expect(fitBtn.getAttribute('aria-pressed')).toBe('true');
    expect(punchBtn.getAttribute('aria-pressed')).toBe('false');

    // Click 115% Punch-In -> single undoable snapshot
    fireEvent.click(punchBtn);
    expect(useEditorStore.getState().clips.c1.transform?.scale).toBeCloseTo(1.15, 3);
    expect(useEditorStore.getState().past).toHaveLength(1);
    expect(screen.getByTestId('scale-preset-punch-115').getAttribute('aria-pressed')).toBe('true');

    // Click 130% Close-Up, then 50% PiP
    fireEvent.click(closeupBtn);
    expect(useEditorStore.getState().clips.c1.transform?.scale).toBeCloseTo(1.3, 3);
    fireEvent.click(pipBtn);
    expect(useEditorStore.getState().clips.c1.transform?.scale).toBeCloseTo(0.5, 3);

    // Single undo restores 130% Close-Up
    act(() => {
      useEditorStore.getState().undo();
    });
    expect(useEditorStore.getState().clips.c1.transform?.scale).toBeCloseTo(1.3, 3);

    // Locked track disables all 4 quick scale preset buttons
    act(() => {
      useEditorStore.setState({ selection: ['cLocked'] });
    });
    rerender(<PropertiesPanel />);
    expect((screen.getByTestId('scale-preset-punch-115') as HTMLButtonElement).disabled).toBe(true);
    fireEvent.click(screen.getByTestId('scale-preset-punch-115'));
    expect(useEditorStore.getState().clips.cLocked.transform?.scale ?? 1).toBe(1);
  });

  it('BlurTool renders 4 accessible aria-pressed presets and polite role="status" live readout', () => {
    const file = new File(['dummy'], 'screen-recording.mp4', { type: 'video/mp4' });
    useVideoStore.getState().setFile(file, {
      url: 'blob:http://localhost/screen-recording',
      duration: 30,
      width: 1920,
      height: 1080,
      size: 8192,
      name: 'screen-recording.mp4',
      decodeFailed: false,
    });

    render(
      <MemoryRouter>
        <GenericFilterTool config={COLOR_FILTERS_CONFIGS.BlurTool} />
      </MemoryRouter>,
    );

    const softBtn = screen.getByRole('button', { name: 'Soft Focus' });
    const privacyBtn = screen.getByRole('button', { name: 'Privacy Blur' });
    const censorshipBtn = screen.getByRole('button', { name: 'Heavy Censorship' });
    const bokehBtn = screen.getByRole('button', { name: 'Background Bokeh' });

    const status = screen.getByTestId('tool-live-status');
    expect(status.getAttribute('role')).toBe('status');
    expect(status.textContent).toContain('Gaussian Blur');

    fireEvent.click(softBtn);
    expect(softBtn.getAttribute('aria-pressed')).toBe('true');
    expect(status.textContent).toContain('3px');
    expect(status.textContent).toContain('Soft Focus');

    fireEvent.click(privacyBtn);
    expect(privacyBtn.getAttribute('aria-pressed')).toBe('true');
    expect(status.textContent).toContain('12px');
    expect(status.textContent).toContain('Privacy Blur');

    fireEvent.click(censorshipBtn);
    expect(censorshipBtn.getAttribute('aria-pressed')).toBe('true');
    expect(status.textContent).toContain('Box Blur');
    expect(status.textContent).toContain('24px');

    fireEvent.click(bokehBtn);
    expect(bokehBtn.getAttribute('aria-pressed')).toBe('true');
    expect(status.textContent).toContain('8px');
    expect(status.textContent).toContain('Background Bokeh');
  });

  it('AudioFadeTool renders 4 accessible aria-pressed presets and polite role="status" live readout', () => {
    const file = new File(['dummy'], 'interview.mp4', { type: 'video/mp4' });
    useVideoStore.getState().setFile(file, {
      url: 'blob:http://localhost/interview',
      duration: 45,
      width: 1920,
      height: 1080,
      size: 6144,
      name: 'interview.mp4',
      decodeFailed: false,
    });

    render(
      <MemoryRouter>
        <GenericFilterTool config={AUDIO_CONFIGS.AudioFadeTool} />
      </MemoryRouter>,
    );

    const quickBtn = screen.getByRole('button', { name: 'Quick 0.5s' });
    const smoothBtn = screen.getByRole('button', { name: 'Smooth 1.5s' });
    const cinematicBtn = screen.getByRole('button', { name: 'Cinematic 3s' });
    const fadeOutBtn = screen.getByRole('button', { name: 'Fade Out Only' });

    const status = screen.getByTestId('tool-live-status');
    expect(status.getAttribute('role')).toBe('status');
    expect(status.textContent).toContain('Fade In & Out');
    expect(status.textContent).toContain('45.0s');

    fireEvent.click(quickBtn);
    expect(quickBtn.getAttribute('aria-pressed')).toBe('true');
    expect(status.textContent).toContain('0.5s');

    fireEvent.click(smoothBtn);
    expect(smoothBtn.getAttribute('aria-pressed')).toBe('true');
    expect(status.textContent).toContain('1.5s');
    expect(status.textContent).toContain('Exponential');

    fireEvent.click(cinematicBtn);
    expect(cinematicBtn.getAttribute('aria-pressed')).toBe('true');
    expect(status.textContent).toContain('3s');

    fireEvent.click(fadeOutBtn);
    expect(fadeOutBtn.getAttribute('aria-pressed')).toBe('true');
    expect(status.textContent).toContain('Fade Out Only');
    expect(status.textContent).toContain('Logarithmic');
  });

  it('registers all 4 Wave 32 SEO guides and reaches 308 routes in sitemap.xml', () => {
    const expectedSlugs = [
      'punch-in-zoom-jump-cuts-for-talking-head-videos-in-browser',
      'add-smooth-audio-fade-in-and-fade-out-offline-in-browser',
      'blur-sensitive-info-in-screen-recordings-privately',
      'convert-asf-or-rmvb-to-mp4-privately-offline',
    ];
    const indexSlugs = new Set(programmaticIndex.map((entry) => entry.slug));
    for (const slug of expectedSlugs) {
      expect(indexSlugs.has(slug)).toBe(true);
      const filePath = path.resolve(process.cwd(), 'src/lib/seo/data/programmatic', `${slug}.json`);
      expect(fs.existsSync(filePath)).toBe(true);
    }

    const sitemap = fs.readFileSync(path.resolve(process.cwd(), 'public/sitemap.xml'), 'utf8');
    for (const slug of expectedSlugs) {
      expect(sitemap).toContain(`/guides/${slug}`);
    }
    const urlCount = (sitemap.match(/<url>/g) || []).length;
    expect(urlCount).toBeGreaterThanOrEqual(308);
  });
});
