import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { render, screen, fireEvent, waitFor, act } from '@testing-library/react';
import { useEditorStore, type Clip, type Track } from '@/stores/editorStore';
import { useCaptionsStore } from '@/stores/captionsStore';
import { buildExportArgs } from '@/lib/exportPipeline';
import { serializeProjectBackup, parseAndValidateProjectBackup } from '@/lib/projectBackup';
import { HistoryModal } from '@/components/editor/HistoryModal';
import { Timeline } from '@/components/editor/Timeline';
import { BatchQueuePanel } from '@/components/tools/BatchQueuePanel';
import programmaticIndex from '@/lib/seo/data/programmaticIndex.json';

const mockRunFFmpegCommand = vi.fn();
const mockTriggerDownload = vi.fn();

vi.mock('@/lib/ffmpeg', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/lib/ffmpeg')>();
  return {
    ...actual,
    runFFmpegCommand: (...args: unknown[]) => mockRunFFmpegCommand(...args),
    triggerDownload: (...args: unknown[]) => mockTriggerDownload(...args),
    cancelActiveJob: vi.fn(),
  };
});

function makeClip(overrides: Partial<Clip> = {}): Clip {
  return {
    id: overrides.id ?? 'clip-1',
    trackId: overrides.trackId ?? 'v1',
    type: overrides.type ?? 'video',
    sourceFileId: overrides.sourceFileId ?? 'media-1',
    sourceFileName: overrides.sourceFileName ?? 'sample.mp4',
    startOnTimeline: overrides.startOnTimeline ?? 0,
    trimStart: overrides.trimStart ?? 0,
    trimEnd: overrides.trimEnd ?? 5,
    duration: overrides.duration ?? 5,
    sourceDuration: overrides.sourceDuration ?? 5,
    filters: overrides.filters ?? [],
    color: overrides.color ?? '#3b82f6',
    label: overrides.label ?? 'Sample Clip',
    opacity: overrides.opacity ?? 1,
    volume: overrides.volume ?? 1,
    speed: overrides.speed ?? 1,
    ...overrides,
  };
}

describe('Wave 22 — Track Mixer, History Jump, Batch Queue & SEO Guides', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    window.localStorage.clear();
    useEditorStore.getState().resetProject();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('renameTrack and setTrackVolume enforce validation, clamping, and undo/redo', () => {
    const store = useEditorStore.getState();
    const trackId = store.tracks[0].id;
    const originalLabel = store.tracks[0].label;

    // Empty or unchanged names are ignored without pushing history
    store.renameTrack(trackId, '   ');
    store.renameTrack(trackId, originalLabel);
    expect(useEditorStore.getState().past.length).toBe(0);

    // Valid rename trims and caps at 60 chars
    const longName = `  ${'Dialogue Main '.repeat(10)}  `;
    store.renameTrack(trackId, longName);
    const renamed = useEditorStore.getState().tracks.find((t) => t.id === trackId)!;
    expect(renamed.label.length).toBe(60);
    expect(renamed.label.startsWith('Dialogue Main')).toBe(true);
    expect(useEditorStore.getState().past.length).toBe(1);

    // Undo restores original label; redo re-applies
    useEditorStore.getState().undo();
    expect(useEditorStore.getState().tracks.find((t) => t.id === trackId)?.label).toBe(originalLabel);
    useEditorStore.getState().redo();
    expect(useEditorStore.getState().tracks.find((t) => t.id === trackId)?.label).toBe(renamed.label);

    // setTrackVolume clamps [0, 2], rounds to 2 decimals, ignores NaN/unchanged
    useEditorStore.getState().setTrackVolume(trackId, Number.NaN);
    useEditorStore.getState().setTrackVolume(trackId, 1);
    expect(useEditorStore.getState().past.length).toBe(1);

    useEditorStore.getState().setTrackVolume(trackId, 2.75);
    expect(useEditorStore.getState().tracks.find((t) => t.id === trackId)?.volume).toBe(2);
    expect(useEditorStore.getState().past.length).toBe(2);

    useEditorStore.getState().setTrackVolume(trackId, -0.5);
    expect(useEditorStore.getState().tracks.find((t) => t.id === trackId)?.volume).toBe(0);

    useEditorStore.getState().setTrackVolume(trackId, 1.337);
    expect(useEditorStore.getState().tracks.find((t) => t.id === trackId)?.volume).toBe(1.34);

    useEditorStore.getState().undo();
    expect(useEditorStore.getState().tracks.find((t) => t.id === trackId)?.volume).toBe(0);
  });

  it('projectBackup preserves, clamps, and validates track.volume with backwards compatibility', () => {
    const tracks: Track[] = [
      { id: 'v1', type: 'video', label: 'Main Cam', muted: false, locked: false, height: 64, volume: 1.456 },
      { id: 'a1', type: 'audio', label: 'Music', muted: false, locked: false, height: 52 },
    ];
    const json = serializeProjectBackup({
      projectName: 'Mixer Test',
      aspectRatio: '16:9',
      fps: 30,
      tracks,
      clips: {},
      duration: 30,
    });
    const parsed = parseAndValidateProjectBackup(json);
    expect(parsed.tracks[0].volume).toBe(1.46);
    expect(parsed.tracks[1].volume).toBeUndefined();

    // Rejects non-numeric track.volume
    const invalidObj = JSON.parse(json) as { tracks: Array<Record<string, unknown>> };
    invalidObj.tracks[0].volume = 'loud';
    expect(() => parseAndValidateProjectBackup(JSON.stringify(invalidObj))).toThrow(/invalid "volume"/i);
  });

  it('exportPipeline multiplies clip volume by track.volume for both MP4 and MP3 exports', () => {
    const tracks: Track[] = [
      { id: 'v1', type: 'video', label: 'V1', muted: false, locked: false, height: 64, volume: 1.5 },
    ];
    const clip = makeClip({ id: 'c1', trackId: 'v1', volume: 0.8 });

    const mp4 = buildExportArgs({
      clips: [clip],
      tracks,
      format: 'mp4',
      quality: 'medium',
      resolution: '1280x720',
      burnCaptions: false,
      captions: [],
      captionStyle: useCaptionsStore.getState().captionStyle,
    });
    const mp4AfIndex = mp4.args.indexOf('-af');
    expect(mp4AfIndex).toBeGreaterThan(-1);
    expect(mp4.args[mp4AfIndex + 1]).toContain('volume=1.20');

    const mp3 = buildExportArgs({
      clips: [clip],
      tracks,
      format: 'mp3',
      quality: 'medium',
      resolution: '1280x720',
      burnCaptions: false,
      captions: [],
      captionStyle: useCaptionsStore.getState().captionStyle,
    });
    const mp3AfIndex = mp3.args.indexOf('-af');
    expect(mp3AfIndex).toBeGreaterThan(-1);
    expect(mp3.args[mp3AfIndex + 1]).toContain('volume=1.20');
  });

  it('Timeline persists track height density and supports inline track renaming', () => {
    render(<Timeline />);

    const firstTrack = useEditorStore.getState().tracks[0];
    const densityBtn = screen.getByTestId('timeline-density-toggle');
    expect(densityBtn).toHaveAttribute('aria-label', expect.stringContaining('standard'));

    // Cycle standard -> tall -> compact and verify localStorage persistence
    fireEvent.click(densityBtn);
    expect(window.localStorage.getItem('clipsafe-timeline-density')).toBe('tall');
    const rowEl = screen.getByTestId(`track-row-${firstTrack.id}`);
    expect(rowEl.style.height).toBe(`${Math.min(128, Math.round(firstTrack.height * 1.38))}px`);

    fireEvent.click(densityBtn);
    expect(window.localStorage.getItem('clipsafe-timeline-density')).toBe('compact');

    // Inline track rename via button + Enter
    const renameBtn = screen.getByRole('button', { name: `Rename track ${firstTrack.label}` });
    fireEvent.click(renameBtn);
    const input = screen.getByRole('textbox', { name: `Rename track ${firstTrack.label}` });
    fireEvent.change(input, { target: { value: 'Voiceover A1' } });
    fireEvent.keyDown(input, { key: 'Enter' });

    expect(useEditorStore.getState().tracks[0].label).toBe('Voiceover A1');
  });

  it('jumpToHistory preserves full undo/redo continuity and HistoryModal jumps on click', () => {
    const store = useEditorStore.getState();
    const v1 = store.tracks[0].id;

    // Create 3 distinct undoable states
    store.renameTrack(v1, 'Step 1');
    store.renameTrack(v1, 'Step 2');
    store.renameTrack(v1, 'Step 3');

    expect(useEditorStore.getState().tracks[0].label).toBe('Step 3');
    expect(useEditorStore.getState().past.length).toBe(3);
    expect(useEditorStore.getState().future.length).toBe(0);

    // Jump directly back to past[0] (original state before Step 1)
    useEditorStore.getState().jumpToHistory('past', 0);
    expect(useEditorStore.getState().tracks[0].label).toBe('V1');
    expect(useEditorStore.getState().past.length).toBe(0);
    expect(useEditorStore.getState().future.length).toBe(3);

    // Step forward via redo one by one to verify full lossless continuity
    useEditorStore.getState().redo();
    expect(useEditorStore.getState().tracks[0].label).toBe('Step 1');
    useEditorStore.getState().redo();
    expect(useEditorStore.getState().tracks[0].label).toBe('Step 2');

    // Render HistoryModal and click the remaining future state (Step 3)
    const onOpenChange = vi.fn();
    render(<HistoryModal open={true} onOpenChange={onOpenChange} />);

    expect(screen.getByTestId('history-current-state')).toHaveTextContent('Current State');
    fireEvent.click(screen.getByTestId('history-future-0'));

    expect(useEditorStore.getState().tracks[0].label).toBe('Step 3');
    expect(useEditorStore.getState().past.length).toBe(3);
    expect(useEditorStore.getState().future.length).toBe(0);
  });

  it('BatchQueuePanel supports staggered safe Download All and Clear Completed with live status', async () => {
    const revokeSpy = vi.fn();
    Object.defineProperty(URL, 'revokeObjectURL', {
      configurable: true,
      writable: true,
      value: revokeSpy,
    });

    mockRunFFmpegCommand
      .mockResolvedValueOnce({ url: 'blob:https://clipsafe.test/out-1', size: 1024 })
      .mockResolvedValueOnce({ url: 'blob:https://clipsafe.test/out-2', size: 2048 });

    render(
      <BatchQueuePanel
        toolTitle="Compress"
        values={{ crf: 28 }}
        buildArgs={() => ({ args: ['-i', 'in.mp4', 'out.mp4'], outputFileName: 'compressed.mp4' })}
      />,
    );

    const fileInput = screen.getByLabelText('Add files to batch queue') as HTMLInputElement;
    const f1 = new File(['aaa'], 'clip1.mp4', { type: 'video/mp4' });
    const f2 = new File(['bbb'], 'clip2.mp4', { type: 'video/mp4' });
    fireEvent.change(fileInput, { target: { files: [f1, f2] } });

    fireEvent.click(screen.getByRole('button', { name: /Process Batch \(2 files\)/i }));

    await waitFor(() => {
      expect(screen.getByRole('button', { name: /Download All \(2\)/i })).toBeInTheDocument();
    });
    expect(screen.getByRole('button', { name: /Clear Completed/i })).toBeInTheDocument();

    // Test staggered Download All
    vi.useFakeTimers();
    fireEvent.click(screen.getByRole('button', { name: /Download All \(2\)/i }));
    expect(mockTriggerDownload).toHaveBeenCalledTimes(1);
    expect(mockTriggerDownload).toHaveBeenCalledWith('blob:https://clipsafe.test/out-1', 'clip1_compressed.mp4');

    act(() => {
      vi.advanceTimersByTime(160);
    });
    expect(mockTriggerDownload).toHaveBeenCalledTimes(2);
    expect(mockTriggerDownload).toHaveBeenLastCalledWith('blob:https://clipsafe.test/out-2', 'clip2_compressed.mp4');
    expect(screen.getByRole('status')).toHaveTextContent(/Downloading 2 completed files/i);

    vi.useRealTimers();

    // Test Clear Completed revokes URLs and announces status
    fireEvent.click(screen.getByRole('button', { name: /Clear Completed/i }));
    expect(revokeSpy).toHaveBeenCalledWith('blob:https://clipsafe.test/out-1');
    expect(revokeSpy).toHaveBeenCalledWith('blob:https://clipsafe.test/out-2');
    expect(screen.queryByRole('button', { name: /Download All/i })).not.toBeInTheDocument();
    expect(screen.getByRole('status')).toHaveTextContent(/Cleared 2 completed items/i);
  });

  it('registers all 4 new Wave 22 /guides/* routes in programmaticIndex.json without duplicates', () => {
    const paths = programmaticIndex.map((entry) => entry.path);
    const uniquePaths = new Set(paths);
    expect(uniquePaths.size).toBe(paths.length);

    const expectedWave22Routes = [
      '/guides/mix-multiple-audio-tracks-in-video-browser',
      '/guides/boost-or-lower-video-volume-online-free',
      '/guides/batch-compress-or-convert-videos-offline',
      '/guides/convert-m4v-or-flv-to-mp4-in-browser',
    ];
    for (const route of expectedWave22Routes) {
      expect(uniquePaths.has(route)).toBe(true);
    }
  });
});
