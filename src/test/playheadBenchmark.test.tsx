import { Profiler } from 'react';
import { describe, it, expect, beforeEach, vi } from 'vitest';
import { render, act } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { TooltipProvider } from '@/components/ui/tooltip';
import { useEditorStore, type Track, type Clip, type MediaFile } from '@/stores/editorStore';
import { useCaptionsStore, type CaptionSegment } from '@/stores/captionsStore';
import { ToolBar } from '@/components/editor/ToolBar';
import { MediaBin } from '@/components/editor/MediaBin';
import { PropertiesPanel } from '@/components/editor/PropertiesPanel';
import { Timeline } from '@/components/editor/Timeline';
import { PreviewPlayer } from '@/components/editor/PreviewPlayer';
import { CaptionsPanel } from '@/components/editor/CaptionsPanel';

if (typeof globalThis.ResizeObserver === 'undefined') {
  globalThis.ResizeObserver = class ResizeObserver {
    observe() {}
    unobserve() {}
    disconnect() {}
  };
}
Object.defineProperty(HTMLMediaElement.prototype, 'pause', {
  configurable: true,
  value: vi.fn(),
});
Object.defineProperty(HTMLMediaElement.prototype, 'play', {
  configurable: true,
  value: vi.fn().mockResolvedValue(undefined),
});

function seedBenchmarkProject() {
  const media: MediaFile = {
    id: 'bench-media',
    file: new File(['video'], 'bench.mp4', { type: 'video/mp4' }),
    url: 'blob:bench-video',
    name: 'bench.mp4',
    duration: 300,
    width: 1920,
    height: 1080,
    size: 50 * 1024 * 1024,
    type: 'video',
    addedAt: 1000,
  };

  const tracks: Track[] = Array.from({ length: 10 }, (_, i) => ({
    id: `track-${i + 1}`,
    type: i % 2 === 0 ? 'video' : 'audio',
    label: i % 2 === 0 ? `V${Math.floor(i / 2) + 1}` : `A${Math.floor(i / 2) + 1}`,
    muted: false,
    locked: false,
    height: 56,
  }));

  const clips: Record<string, Clip> = {};
  for (let i = 0; i < 50; i++) {
    const track = tracks[i % 10];
    const id = `bench-clip-${i + 1}`;
    clips[id] = {
      id,
      trackId: track.id,
      sourceFileId: media.id,
      sourceFileName: media.name,
      startOnTimeline: Math.floor(i / 10) * 12,
      trimStart: 0,
      trimEnd: 10,
      duration: 10,
      filters: [],
      color: 'hsl(210 100% 56%)',
      label: `Clip ${i + 1}`,
      opacity: 1,
      volume: 1,
      speed: 1,
    };
  }

  const words = Array.from({ length: 200 }, (_, i) => ({
    id: `w-${i + 1}`,
    text: `word${i + 1}`,
    start: i * 0.5,
    end: (i + 1) * 0.5,
    confidence: 0.95,
    type: 'word' as const,
    deleted: false,
  }));

  const segments: CaptionSegment[] = [
    {
      id: 'bench-seg-1',
      speaker: 'Speaker 1',
      start: 0,
      end: 100,
      words,
    },
  ];

  useEditorStore.setState({
    mediaFiles: [media],
    tracks,
    clips,
    playhead: 0,
    zoom: 40,
    duration: 120,
    selection: ['bench-clip-1'],
    isPlaying: false,
  });

  useCaptionsStore.setState({
    segments,
    loading: false,
    error: null,
    sourceClipId: 'bench-clip-1',
  });
}

function UnselectedSubscriber({ label, onRender }: { label: string; onRender: () => void }) {
  useEditorStore();
  onRender();
  return <div data-baseline={label} />;
}

/**
 * Mirrors the pre-fix architecture where ToolBar, MediaBin, PropertiesPanel,
 * Timeline, TimeRuler, 10 TrackRows, CaptionTrackRow, PreviewPlayer, and CaptionsPanel
 * all subscribed to the full root useEditorStore() without selectors.
 */
function BaselineWorkspace({ onComponentRender }: { onComponentRender: () => void }) {
  const tracks = useEditorStore((s) => s.tracks);
  return (
    <div>
      <UnselectedSubscriber label="ToolBar" onRender={onComponentRender} />
      <UnselectedSubscriber label="MediaBin" onRender={onComponentRender} />
      <UnselectedSubscriber label="PropertiesPanel" onRender={onComponentRender} />
      <UnselectedSubscriber label="Timeline" onRender={onComponentRender} />
      <UnselectedSubscriber label="TimeRuler" onRender={onComponentRender} />
      {tracks.map((t) => (
        <UnselectedSubscriber key={t.id} label={`TrackRow-${t.id}`} onRender={onComponentRender} />
      ))}
      <UnselectedSubscriber label="CaptionTrackRow" onRender={onComponentRender} />
      <UnselectedSubscriber label="PreviewPlayer" onRender={onComponentRender} />
      <UnselectedSubscriber label="CaptionsPanel" onRender={onComponentRender} />
    </div>
  );
}

describe('Playhead tick render benchmark (10 tracks, 50 clips, 200 words)', () => {
  beforeEach(() => {
    seedBenchmarkProject();
  });

  it('reduces total component renders by at least 80% across 100 simulated playhead ticks', () => {
    // 1. Baseline measurement (18 unselected full-store subscribers across 100 discrete ticks)
    let baselineRenders = 0;
    const baseline = render(
      <BaselineWorkspace onComponentRender={() => { baselineRenders++; }} />
    );
    baselineRenders = 0; // exclude initial mount

    const baselineStart = performance.now();
    for (let i = 1; i <= 100; i++) {
      act(() => {
        useEditorStore.getState().setPlayhead(i * 0.04); // 0.04s .. 4.00s across 8 word windows
      });
    }
    const baselineMs = performance.now() - baselineStart;
    baseline.unmount();

    // Reset playhead for post-fix run
    useEditorStore.setState({ playhead: 0 });

    // 2. Post-fix measurement using React.Profiler on all 6 mounted workspace panels
    const panelCommits: Record<string, number> = {
      ToolBar: 0,
      MediaBin: 0,
      PropertiesPanel: 0,
      Timeline: 0,
      PreviewPlayer: 0,
      CaptionsPanel: 0,
    };

    const onPostFixRender = (id: string, phase: 'mount' | 'update' | 'nested-update') => {
      if (phase !== 'mount') {
        panelCommits[id] = (panelCommits[id] ?? 0) + 1;
      }
    };

    const postFix = render(
      <MemoryRouter>
        <TooltipProvider>
          <Profiler id="ToolBar" onRender={onPostFixRender}>
            <ToolBar />
          </Profiler>
          <Profiler id="MediaBin" onRender={onPostFixRender}>
            <MediaBin />
          </Profiler>
          <Profiler id="PropertiesPanel" onRender={onPostFixRender}>
            <PropertiesPanel />
          </Profiler>
          <Profiler id="Timeline" onRender={onPostFixRender}>
            <Timeline />
          </Profiler>
          <Profiler id="PreviewPlayer" onRender={onPostFixRender}>
            <PreviewPlayer />
          </Profiler>
          <Profiler id="CaptionsPanel" onRender={onPostFixRender}>
            <CaptionsPanel />
          </Profiler>
        </TooltipProvider>
      </MemoryRouter>
    );

    // Reset counters after initial mount layout effects
    for (const key of Object.keys(panelCommits)) {
      panelCommits[key] = 0;
    }

    const postFixStart = performance.now();
    for (let i = 1; i <= 100; i++) {
      act(() => {
        useEditorStore.getState().setPlayhead(i * 0.04);
      });
    }
    const postFixMs = performance.now() - postFixStart;
    postFix.unmount();

    const totalPostFixCommits = Object.values(panelCommits).reduce((sum, n) => sum + n, 0);
    const reductionPercent = ((baselineRenders - totalPostFixCommits) / baselineRenders) * 100;

    console.info(
      `[Playhead Benchmark] Baseline: ${baselineRenders} renders (${baselineMs.toFixed(2)}ms) | ` +
      `Post-fix: ${totalPostFixCommits} subtree commits (${postFixMs.toFixed(2)}ms, breakdown=${JSON.stringify(panelCommits)}) | ` +
      `Reduction: ${reductionPercent.toFixed(1)}%`
    );

    // Baseline: 18 unselected components * 100 ticks = 1800 renders
    expect(baselineRenders).toBe(1800);
    // Unrelated panels record 0 commits
    expect(panelCommits.ToolBar).toBe(0);
    expect(panelCommits.MediaBin).toBe(0);
    expect(panelCommits.PropertiesPanel).toBe(0);
    // CaptionsPanel only commits on the ~8 word boundary transitions out of 100 ticks
    expect(panelCommits.CaptionsPanel).toBeLessThanOrEqual(10);
    // Post-fix total commits (~100 Timeline PlayheadCursor + ~100 PreviewPlayer timecode leaves + ~8 CaptionsPanel word flips = ~208) => ~88% drop
    expect(reductionPercent).toBeGreaterThanOrEqual(80);
  });
});
