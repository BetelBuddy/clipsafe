import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { TooltipProvider } from '@/components/ui/tooltip';
import { ToolBar } from './ToolBar';
import { DraftRecoveryBanner } from './DraftRecoveryBanner';
import { useEditorStore, type Clip } from '@/stores/editorStore';
import { useDraftAutosave, AUTOSAVE_DEBOUNCE_MS } from '@/hooks/useDraftAutosave';
import * as draftStorage from '@/lib/draftStorage';

vi.mock('@/lib/draftStorage', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/lib/draftStorage')>();
  return {
    ...actual,
    saveDraft: vi.fn(),
    loadDraftSummary: vi.fn(),
    loadHydratedDraft: vi.fn(),
    clearDraft: vi.fn(),
    deleteMediaBlob: vi.fn(),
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
  const { pendingDraft, isRestoring, restoreDraft, discardDraft } = useDraftAutosave();
  return (
    <MemoryRouter>
      <TooltipProvider>
        <ToolBar />
        {pendingDraft && (
          <DraftRecoveryBanner
            draft={pendingDraft}
            isRestoring={isRestoring}
            onRestore={restoreDraft}
            onDiscard={discardDraft}
          />
        )}
      </TooltipProvider>
    </MemoryRouter>
  );
}

describe('Editor draft autosave, toolbar status, recovery banner, and unload guard', () => {
  beforeEach(() => {
    vi.stubGlobal(
      'ResizeObserver',
      class {
        observe() {}
        unobserve() {}
        disconnect() {}
      },
    );
    vi.mocked(draftStorage.loadDraftSummary).mockResolvedValue(null);
    vi.mocked(draftStorage.loadHydratedDraft).mockResolvedValue(null);
    vi.mocked(draftStorage.saveDraft).mockResolvedValue(Date.now());
    vi.mocked(draftStorage.clearDraft).mockResolvedValue(undefined);
    vi.mocked(draftStorage.deleteMediaBlob).mockResolvedValue(undefined);

    useEditorStore.setState({
      projectName: 'Untitled Project',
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

  it('debounces autosave by 1000ms, updates status to Saved locally, and manages beforeunload', async () => {
    vi.useFakeTimers();
    render(<AutosaveHarness />);

    act(() => {
      useEditorStore.getState().addClip(makeClip('c1'));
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

    expect(draftStorage.saveDraft).toHaveBeenCalledTimes(1);
    expect(screen.getByTestId('save-status-label')).toHaveTextContent('Saved locally');

    // Unload guard should no longer block once saved
    const savedEvent = new Event('beforeunload', { cancelable: true });
    window.dispatchEvent(savedEvent);
    expect(savedEvent.defaultPrevented).toBe(false);
  });

  it('shows Storage full and keeps beforeunload active when IndexedDB throws QuotaExceededError', async () => {
    vi.useFakeTimers();
    vi.mocked(draftStorage.saveDraft).mockRejectedValueOnce(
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

  it('shows DraftRecoveryBanner on mount and restores or discards saved drafts', async () => {
    vi.mocked(draftStorage.loadDraftSummary).mockResolvedValue({
      projectName: 'Recovered Edit',
      savedAt: Date.now() - 120_000,
      clipCount: 2,
      mediaCount: 1,
      trackCount: 2,
    });
    vi.mocked(draftStorage.loadHydratedDraft).mockResolvedValue({
      projectName: 'Recovered Edit',
      mediaFiles: [],
      tracks: [{ id: 'v1', type: 'video', label: 'V1', muted: false, locked: false, height: 64 }],
      clips: { c1: makeClip('c1') },
      playhead: 5,
      zoom: 100,
      duration: 60,
      beatMarkers: [],
      bpm: 0,
      rippleMode: false,
    });

    render(<AutosaveHarness />);

    const banner = await screen.findByTestId('draft-recovery-banner');
    expect(banner).toHaveTextContent('Local draft recovered');
    expect(banner).toHaveTextContent('2 clips and media');

    fireEvent.click(screen.getByRole('button', { name: 'Restore Draft' }));

    await waitFor(() => {
      expect(screen.queryByTestId('draft-recovery-banner')).not.toBeInTheDocument();
    });
    expect(useEditorStore.getState().projectName).toBe('Recovered Edit');
    expect(useEditorStore.getState().clips.c1).toBeDefined();
    expect(screen.getByTestId('save-status-label')).toHaveTextContent('Saved locally');
  });

  it('clears draft and hides banner when Discard is clicked', async () => {
    vi.mocked(draftStorage.loadDraftSummary).mockResolvedValue({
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
    expect(draftStorage.clearDraft).toHaveBeenCalledTimes(1);
  });
});
