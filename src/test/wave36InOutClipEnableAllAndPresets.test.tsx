import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { render, screen, fireEvent, act } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import fs from 'node:fs';
import path from 'node:path';
import { useEditorStore, type Clip, type Track } from '@/stores/editorStore';
import { useVideoStore } from '@/stores/videoStore';
import { PropertiesPanel } from '@/components/editor/PropertiesPanel';
import { ToolBarOverflowMenu } from '@/components/editor/ToolBarOverflowMenu';
import { DropdownMenu } from '@/components/ui/dropdown-menu';
import GenericFilterTool from '@/components/tools/GenericFilterTool';
import { AUDIO_CONFIGS } from '@/lib/toolConfigs/audio';
import programmaticIndex from '@/lib/seo/data/programmaticIndex.json';

function makeClip(overrides: Partial<Clip> & { id: string; trackId: string }): Clip {
  return {
    sourceFileId: 'media-1',
    sourceFileName: 'sample.mp4',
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

describe('Wave 36: setInOutToClip, enableAllDisabledClips, Equalizer/Compressor Presets & 324-Route Milestone', () => {
  beforeEach(() => {
    useEditorStore.getState().resetProject();
    useVideoStore.getState().clearFile();
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('setInOutToClip sets rounded inPoint/outPoint in a single undo snapshot, no-ops when already matching or invalid, and wires to PropertiesPanel', () => {
    const tracks: Track[] = [
      { id: 'v1', type: 'video', label: 'V1', muted: false, locked: false, height: 64 },
    ];
    const clips: Record<string, Clip> = {
      c1: makeClip({ id: 'c1', trackId: 'v1', label: 'Intro Shot', startOnTimeline: 2.3456, duration: 5.1234 }),
      cZero: makeClip({ id: 'cZero', trackId: 'v1', label: 'Zero', startOnTimeline: 1, duration: 0 }),
    };
    useEditorStore.setState({
      tracks,
      clips,
      selection: ['c1'],
      inPoint: 0,
      outPoint: 10,
      past: [],
      future: [],
      liveAnnouncement: '',
    });

    // Missing or zero-duration clip -> no-op
    expect(useEditorStore.getState().setInOutToClip('missing-id')).toBe(false);
    expect(useEditorStore.getState().setInOutToClip('cZero')).toBe(false);
    expect(useEditorStore.getState().past).toHaveLength(0);

    // Click button in PropertiesPanel Timing & Trim
    render(<PropertiesPanel />);
    const setRangeBtn = screen.getByTestId('set-in-out-to-clip-btn');
    expect(setRangeBtn.getAttribute('aria-label')).toBe('Set export In/Out range to this clip');
    fireEvent.click(setRangeBtn);

    expect(useEditorStore.getState().inPoint).toBe(2.346);
    expect(useEditorStore.getState().outPoint).toBe(7.469);
    expect(useEditorStore.getState().past).toHaveLength(1);
    expect(useEditorStore.getState().liveAnnouncement).toContain('Set In/Out range to Intro Shot');

    // Repeat call when range already matches -> no-op, no extra history snapshot
    expect(useEditorStore.getState().setInOutToClip('c1')).toBe(false);
    expect(useEditorStore.getState().past).toHaveLength(1);

    // Undo restores previous range; Redo reapplies clip range
    act(() => {
      useEditorStore.getState().undo();
    });
    expect(useEditorStore.getState().inPoint).toBe(0);
    expect(useEditorStore.getState().outPoint).toBe(10);

    act(() => {
      useEditorStore.getState().redo();
    });
    expect(useEditorStore.getState().inPoint).toBe(2.346);
    expect(useEditorStore.getState().outPoint).toBe(7.469);
  });

  it('enableAllDisabledClips re-enables disabled clips on unlocked tracks in a single undo snapshot, skips locked tracks, and renders conditionally in ToolBarOverflowMenu', () => {
    const tracks: Track[] = [
      { id: 'v1', type: 'video', label: 'V1', muted: false, locked: false, height: 64 },
      { id: 'v2', type: 'video', label: 'V2 (Locked)', muted: false, locked: true, height: 64 },
    ];
    const clips: Record<string, Clip> = {
      c1: makeClip({ id: 'c1', trackId: 'v1', label: 'Bypassed 1', disabled: true }),
      c2: makeClip({ id: 'c2', trackId: 'v1', label: 'Bypassed 2', startOnTimeline: 10, disabled: true }),
      cActive: makeClip({ id: 'cActive', trackId: 'v1', label: 'Active', startOnTimeline: 20, disabled: false }),
      cLocked: makeClip({ id: 'cLocked', trackId: 'v2', label: 'Locked Bypassed', disabled: true }),
    };
    useEditorStore.setState({ tracks, clips, past: [], future: [], liveAnnouncement: '' });

    const { rerender } = render(
      <MemoryRouter>
        <DropdownMenu open>
          <ToolBarOverflowMenu
            isCloudAiActive={false}
            onTogglePlay={() => {}}
            onShowImportModal={() => {}}
            onShowProjectsModal={() => {}}
            onShowResetConfirm={() => {}}
          />
        </DropdownMenu>
      </MemoryRouter>,
    );

    // Menu item visible while unlocked disabled clips exist
    expect(screen.getByText('Enable All Bypassed Clips')).toBeTruthy();

    // Re-enables c1 and c2 in single snapshot; keeps cLocked disabled
    act(() => {
      expect(useEditorStore.getState().enableAllDisabledClips()).toBe(2);
    });
    expect(useEditorStore.getState().clips.c1.disabled).toBe(false);
    expect(useEditorStore.getState().clips.c2.disabled).toBe(false);
    expect(useEditorStore.getState().clips.cLocked.disabled).toBe(true);
    expect(useEditorStore.getState().past).toHaveLength(1);
    expect(useEditorStore.getState().liveAnnouncement).toBe('Enabled 2 bypassed clips');

    // No-op when only locked disabled clips remain
    expect(useEditorStore.getState().enableAllDisabledClips()).toBe(0);
    expect(useEditorStore.getState().past).toHaveLength(1);

    rerender(
      <MemoryRouter>
        <DropdownMenu open>
          <ToolBarOverflowMenu
            isCloudAiActive={false}
            onTogglePlay={() => {}}
            onShowImportModal={() => {}}
            onShowProjectsModal={() => {}}
            onShowResetConfirm={() => {}}
          />
        </DropdownMenu>
      </MemoryRouter>,
    );
    expect(screen.queryByText('Enable All Bypassed Clips')).toBeNull();

    // Undo restores bypassed state; Redo re-enables them
    act(() => {
      useEditorStore.getState().undo();
    });
    expect(useEditorStore.getState().clips.c1.disabled).toBe(true);
    expect(useEditorStore.getState().clips.c2.disabled).toBe(true);
    expect(useEditorStore.getState().clips.cLocked.disabled).toBe(true);

    act(() => {
      useEditorStore.getState().redo();
    });
    expect(useEditorStore.getState().clips.c1.disabled).toBe(false);
    expect(useEditorStore.getState().clips.c2.disabled).toBe(false);
    expect(useEditorStore.getState().clips.cLocked.disabled).toBe(true);
  });

  it('EqualizerTool and CompressorTool render 4 accessible aria-pressed presets and polite role="status" live status readouts', () => {
    const file = new File([new Uint8Array(1024)], 'sample.mp4', { type: 'video/mp4' });
    useVideoStore.getState().setFile(file, {
      url: 'blob:http://localhost/sample',
      duration: 12,
      width: 1920,
      height: 1080,
      size: 1024,
      name: 'sample.mp4',
      decodeFailed: false,
    });

    // EqualizerTool
    const eqConfig = AUDIO_CONFIGS.EqualizerTool;
    expect(eqConfig.presets).toHaveLength(4);
    expect(typeof eqConfig.getLiveStatus).toBe('function');

    const { unmount } = render(
      <MemoryRouter>
        <GenericFilterTool config={eqConfig} />
      </MemoryRouter>,
    );

    for (const label of ['Voice Clarity', 'Bass & Sparkle (V-Shape)', 'Warm Radio', 'Flat Neutral']) {
      expect(screen.getByRole('button', { name: label })).toBeTruthy();
    }

    const eqStatus = screen.getByTestId('tool-live-status');
    expect(eqStatus.getAttribute('role')).toBe('status');

    const voiceClarityBtn = screen.getByRole('button', { name: 'Voice Clarity' });
    fireEvent.click(voiceClarityBtn);
    expect(voiceClarityBtn.getAttribute('aria-pressed')).toBe('true');
    expect(eqStatus.textContent).toContain('5-Band EQ (Voice Clarity)');
    expect(eqStatus.textContent).toContain('3.5kHz +4');

    unmount();

    // CompressorTool
    const compConfig = AUDIO_CONFIGS.CompressorTool;
    expect(compConfig.presets).toHaveLength(4);
    expect(typeof compConfig.getLiveStatus).toBe('function');

    render(
      <MemoryRouter>
        <GenericFilterTool config={compConfig} />
      </MemoryRouter>,
    );

    for (const label of ['Vocal Leveler', 'Podcast Broadcast', 'Gentle Master', 'Punchy Limiter']) {
      expect(screen.getByRole('button', { name: label })).toBeTruthy();
    }

    const compStatus = screen.getByTestId('tool-live-status');
    expect(compStatus.getAttribute('role')).toBe('status');

    const punchyBtn = screen.getByRole('button', { name: 'Punchy Limiter' });
    fireEvent.click(punchyBtn);
    expect(punchyBtn.getAttribute('aria-pressed')).toBe('true');
    expect(compStatus.textContent).toContain('Threshold: -24 dB · Ratio: 8:1 (Punchy Limiter)');
  });

  it('registers 4 new non-duplicate Wave 36 SEO guides and reaches 324 routes in public/sitemap.xml', () => {
    const wave36Slugs = [
      'equalize-video-audio-5-band-eq-online-privately',
      'compress-video-audio-dynamic-range-online-privately',
      'set-in-out-export-range-to-single-clip-in-browser',
      're-enable-all-bypassed-clips-in-browser-video-timeline',
    ];
    const allSlugs = programmaticIndex.map((entry) => entry.slug);
    expect(new Set(allSlugs).size).toBe(allSlugs.length);
    for (const slug of wave36Slugs) {
      expect(allSlugs).toContain(slug);
      const jsonPath = path.resolve(process.cwd(), 'src/lib/seo/data/programmatic', `${slug}.json`);
      expect(fs.existsSync(jsonPath)).toBe(true);
    }

    const sitemap = fs.readFileSync(path.resolve(process.cwd(), 'public/sitemap.xml'), 'utf8');
    const urlCount = (sitemap.match(/<url>/g) || []).length;
    expect(urlCount).toBeGreaterThanOrEqual(324);
    for (const slug of wave36Slugs) {
      expect(sitemap).toContain(`/guides/${slug}`);
    }
  });
});
