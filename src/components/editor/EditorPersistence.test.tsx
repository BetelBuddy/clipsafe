import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { TooltipProvider } from '@/components/ui/tooltip';
import { ToolBar } from './ToolBar';
import { DraftRecoveryBanner } from './DraftRecoveryBanner';
import { useEditorStore, type Clip } from '@/stores/editorStore';
import { useKeyframeStore } from '@/stores/keyframeStore';
import { useCaptionsStore } from '@/stores/captionsStore';
import { useDraftAutosave, AUTOSAVE_DEBOUNCE_MS } from '@/hooks/useDraftAutosave';
import * as projectPersistence from '@/lib/projectPersistence';

vi.mock('@/lib/projectPersistence', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/lib/projectPersistence')>();
  return {
    ...actual,
    saveProjectToIndexedDB: vi.fn(),
    loadProjectSummary: vi.fn(),
    loadProjectFromIndexedDB: vi.fn(),
    clearProjectFromIndexedDB: vi.fn(),
    deleteProjectMediaBlob: vi.fn(),
    migrateLegacyDraftIfNeeded: vi.fn(),
  };
});

function makeClip(id = 'c1'): Clip {
  return {
    id,
    trackId: 'v1',
    sourceFileId: 'm1',
    sourceFileName: 'demo.mp4',
    startOnTimeline: 0,
    trimStart: 0,
    trimEnd: 10,
    duration: 10,
    filters: [],
    color: 'hsl(0 100% 62%)',
    label: 'demo',
    opacity: 1,
    volume: 1,
    speed: 1,
  };
}

function AutosaveHarness() {
  const {
    pendingDraft,
    hasLiveHandoff,
    isRestoring,
    restoreDraft,
    discardDraft,
    keepCurrentHandoff,
  } = useDraftAutosave();
  return (
    <MemoryRouter>
      <TooltipProvider>
        <ToolBar />
        {pendingDraft && (
          <DraftRecoveryBanner
            draft={pendingDraft}
            hasLiveHandoff={hasLiveHandoff}
            isRestoring={isRestoring}
            onRestore={restoreDraft}
            onDiscard={discardDraft}
            onKeepHandoff={keepCurrentHandoff}
          />
        )}
      </TooltipProvider>
    </MemoryRouter>
  );
}

describe('Editor unified autosave, handoff guard, reset confirmation, and unload guard', () => {
  beforeEach(() => {
    vi.stubGlobal(
      'ResizeObserver',
      class {
        observe() {}
        unobserve() {}
        disconnect() {}
      },
    );
    vi.mocked(projectPersistence.migrateLegacyDraftIfNeeded).mockResolvedValue(false);
    vi.mocked(projectPersistence.loadProjectSummary).mockResolvedValue(null);
    vi.mocked(projectPersistence.loadProjectFromIndexedDB).mockResolvedValue(null);
    vi.mocked(projectPersistence.saveProjectToIndexedDB).mockResolvedValue(Date.now());
    vi.mocked(projectPersistence.clearProjectFromIndexedDB).mockResolvedValue(undefined);
    vi.mocked(projectPersistence.deleteProjectMediaBlob).mockResolvedValue(undefined);

    useKeyframeStore.setState({ keyframes: [] });
    useCaptionsStore.getState().clear();
    useEditorStore.setState({
      projectId: 'default-project',
      projectName: 'Untitled Project',
      aspectRatio: '16:9',
      fps: 30,
      mediaFiles: [],
      tracks: [
        { id: 'v1', type: 'video', label: 'V1', muted: false, locked: false, height: 64 },
        { id: 'a1', type: 'audio', label: 'A1', muted: false, locked: false, height: 48 },
      ],
      clips: {},
      playhead: 0,
      zoom: 80,
      duration: 60,
      selection: [],
      isPlaying: false,
      snapEnabled: true,
      playbackRate: 1,
      past: [],
      future: [],
      activeHistoryTransaction: null,
      saveStatus: 'idle',
      hasUnsavedChanges: false,
      lastSavedAt: null,
      beatMarkers: [],
      bpm: 0,
      rippleMode: false,
    });
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.clearAllMocks();
  });

  it('binds ToolBar Undo/Redo disabled states to past and future stacks', () => {
    render(
      <MemoryRouter>
        <TooltipProvider>
          <ToolBar />
        </TooltipProvider>
      </MemoryRouter>,
    );

    const undoBtn = screen.getByRole('button', { name: 'Undo' });
    const redoBtn = screen.getByRole('button', { name: 'Redo' });

    expect(undoBtn).toBeDisabled();
    expect(redoBtn).toBeDisabled();

    act(() => {
      useEditorStore.getState().addClip(makeClip('c1'));
    });

    expect(undoBtn).toBeEnabled();
    expect(redoBtn).toBeDisabled();

    fireEvent.click(undoBtn);
    expect(undoBtn).toBeDisabled();
    expect(redoBtn).toBeEnabled();

    fireEvent.click(redoBtn);
    expect(undoBtn).toBeEnabled();
    expect(redoBtn).toBeDisabled();
  });

  it('debounces unified autosave by 1000ms, persists complete schema, updates status to Saved locally, and manages beforeunload', async () => {
    vi.useFakeTimers();
    render(<AutosaveHarness />);

    act(() => {
      useEditorStore.getState().addClip(makeClip('c1'));
      useEditorStore.getState().setAspectRatio('9:16');
      useEditorStore.getState().setFps(60);
      useEditorStore.getState().toggleRippleMode();
    });

    expect(screen.getByTestId('save-status-label')).toHaveTextContent('Saving...');

    // Unload guard should be active while saving
    const pendingEvent = new Event('beforeunload', { cancelable: true });
    window.dispatchEvent(pendingEvent);
    expect(pendingEvent.defaultPrevented).toBe(true);

    // Advance past 1000ms debounce
    await act(async () => {
      await vi.advanceTimersByTimeAsync(AUTOSAVE_DEBOUNCE_MS + 50);
    });

    expect(projectPersistence.saveProjectToIndexedDB).toHaveBeenCalledTimes(1);
    const savedStateArg = vi.mocked(projectPersistence.saveProjectToIndexedDB).mock.calls[0][1];
    expect(savedStateArg).toMatchObject({
      aspectRatio: '9:16',
      fps: 60,
      rippleMode: true,
      playhead: 0,
      zoom: 80,
    });
    expect(screen.getByTestId('save-status-label')).toHaveTextContent('Saved locally');

    // Unload guard should no longer block once saved
    const savedEvent = new Event('beforeunload', { cancelable: true });
    window.dispatchEvent(savedEvent);
    expect(savedEvent.defaultPrevented).toBe(false);
  });

  it('shows Storage full and keeps beforeunload active when IndexedDB throws QuotaExceededError', async () => {
    vi.useFakeTimers();
    vi.mocked(projectPersistence.saveProjectToIndexedDB).mockRejectedValueOnce(
      new DOMException('Quota exceeded', 'QuotaExceededError'),
    );

    render(<AutosaveHarness />);

    act(() => {
      useEditorStore.getState().setProjectName('Huge Video Project');
    });

    await act(async () => {
      await vi.advanceTimersByTimeAsync(AUTOSAVE_DEBOUNCE_MS + 50);
    });

    expect(screen.getByTestId('save-status-label')).toHaveTextContent('Storage full');

    const unloadEvent = new Event('beforeunload', { cancelable: true });
    window.dispatchEvent(unloadEvent);
    expect(unloadEvent.defaultPrevented).toBe(true);
  });

  it('runs legacy migration on mount and restores saved project including keyframes and captions', async () => {
    vi.mocked(projectPersistence.loadProjectSummary).mockResolvedValue({
      projectName: 'Recovered Edit',
      savedAt: Date.now() - 120_000,
      clipCount: 2,
      mediaCount: 1,
      trackCount: 2,
      captionCount: 1,
    });
    vi.mocked(projectPersistence.loadProjectFromIndexedDB).mockResolvedValue({
      state: {
        projectName: 'Recovered Edit',
        aspectRatio: '9:16',
        fps: 60,
        tracks: [{ id: 'v1', type: 'video', label: 'V1', muted: false, locked: false, height: 64 }],
        clips: { c1: makeClip('c1') },
        playhead: 5,
        zoom: 100,
        duration: 60,
        beatMarkers: [],
        bpm: 120,
        rippleMode: true,
        updatedAt: Date.now() - 120_000,
      },
      mediaFiles: [],
      keyframes: [
        { id: 'kf1', clipId: 'c1', property: 'opacity', time: 1, value: 0.5, easing: 'linear' },
      ],
      captions: [
        {
          id: 'cap1',
          speaker: 'Speaker 1',
          start: 0,
          end: 2,
          words: [{ id: 'w1', text: 'Hello', start: 0, end: 1, confidence: 1, type: 'word', deleted: false }],
        },
      ],
      captionSourceClipId: 'c1',
    });

    render(<AutosaveHarness />);

    const banner = await screen.findByTestId('draft-recovery-banner');
    expect(projectPersistence.migrateLegacyDraftIfNeeded).toHaveBeenCalledWith('default-project');
    expect(banner).toHaveTextContent('Local draft recovered');
    expect(banner).toHaveTextContent('2 clips and media');

    fireEvent.click(screen.getByRole('button', { name: 'Restore Draft' }));

    await waitFor(() => {
      expect(screen.queryByTestId('draft-recovery-banner')).not.toBeInTheDocument();
    });
    expect(useEditorStore.getState().projectName).toBe('Recovered Edit');
    expect(useEditorStore.getState().aspectRatio).toBe('9:16');
    expect(useEditorStore.getState().fps).toBe(60);
    expect(useEditorStore.getState().rippleMode).toBe(true);
    expect(useEditorStore.getState().clips.c1).toBeDefined();
    expect(useKeyframeStore.getState().keyframes).toHaveLength(1);
    expect(useCaptionsStore.getState().segments).toHaveLength(1);
    expect(screen.getByTestId('save-status-label')).toHaveTextContent('Saved locally');
  });

  it('guards live cross-route handoff from automatic overwrite and lets user keep new media', async () => {
    // Simulate handoff from VideoLinkTranscriptPage or DownloadOutput already in store before Editor mounts
    useEditorStore.setState({
      projectName: 'Incoming Handoff',
      clips: { handoffClip: makeClip('handoffClip') },
    });
    vi.mocked(projectPersistence.loadProjectSummary).mockResolvedValue({
      projectName: 'Older Saved Edit',
      savedAt: Date.now() - 300_000,
      clipCount: 3,
      mediaCount: 2,
      trackCount: 2,
    });

    render(<AutosaveHarness />);

    const banner = await screen.findByTestId('draft-recovery-banner');
    expect(banner).toHaveTextContent('Previously saved project "Older Saved Edit"');
    // Live handoff state must NOT be overwritten on mount
    expect(useEditorStore.getState().projectName).toBe('Incoming Handoff');
    expect(useEditorStore.getState().clips.handoffClip).toBeDefined();
    expect(projectPersistence.loadProjectFromIndexedDB).not.toHaveBeenCalled();

    fireEvent.click(screen.getByRole('button', { name: 'Keep New Media' }));

    await waitFor(() => {
      expect(screen.queryByTestId('draft-recovery-banner')).not.toBeInTheDocument();
    });
    expect(useEditorStore.getState().projectName).toBe('Incoming Handoff');
    expect(useEditorStore.getState().clips.handoffClip).toBeDefined();
  });

  it('clears saved project and hides banner when Discard is clicked', async () => {
    vi.mocked(projectPersistence.loadProjectSummary).mockResolvedValue({
      projectName: 'Old Draft',
      savedAt: Date.now() - 60_000,
      clipCount: 1,
      mediaCount: 1,
      trackCount: 1,
    });

    render(<AutosaveHarness />);
    await screen.findByTestId('draft-recovery-banner');

    fireEvent.click(screen.getByRole('button', { name: 'Discard' }));

    await waitFor(() => {
      expect(screen.queryByTestId('draft-recovery-banner')).not.toBeInTheDocument();
    });
    expect(projectPersistence.clearProjectFromIndexedDB).toHaveBeenCalledWith('default-project');
  });

  it('requires AlertDialog confirmation before resetting project in ToolBar and shows only one save status indicator', async () => {
    useEditorStore.setState({
      projectName: 'Active Edit',
      clips: { c1: makeClip('c1') },
      saveStatus: 'idle',
      lastSavedAt: Date.now(),
    });
    useCaptionsStore.getState().setSegments(
      [
        {
          id: 'cap1',
          speaker: 'Speaker 1',
          start: 0,
          end: 2,
          words: [{ id: 'w1', text: 'Hi', start: 0, end: 1, confidence: 1, type: 'word', deleted: false }],
        },
      ],
      'c1',
    );

    render(<AutosaveHarness />);

    // No duplicate "Saved" badge when saveStatus is idle
    expect(screen.queryByTestId('save-status-label')).not.toBeInTheDocument();
    expect(screen.queryByText(/^Saved$/)).not.toBeInTheDocument();

    // Clicking "New project" opens confirmation dialog instead of deleting immediately
    fireEvent.click(screen.getByRole('button', { name: 'New project' }));
    expect(await screen.findByText('Start a new blank project?')).toBeInTheDocument();
    expect(useEditorStore.getState().clips.c1).toBeDefined();
    expect(projectPersistence.clearProjectFromIndexedDB).not.toHaveBeenCalled();

    // Cancelling leaves project intact
    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));
    await waitFor(() => {
      expect(screen.queryByText('Start a new blank project?')).not.toBeInTheDocument();
    });
    expect(useEditorStore.getState().clips.c1).toBeDefined();

    // Confirming clears IndexedDB and resets editor + captions
    fireEvent.click(screen.getByRole('button', { name: 'New project' }));
    fireEvent.click(await screen.findByRole('button', { name: 'Start Blank Project' }));

    await waitFor(() => {
      expect(projectPersistence.clearProjectFromIndexedDB).toHaveBeenCalledWith('default-project');
    });
    expect(useEditorStore.getState().projectName).toBe('Untitled Project');
    expect(Object.keys(useEditorStore.getState().clips)).toHaveLength(0);
    expect(useCaptionsStore.getState().segments).toHaveLength(0);
  });
});
