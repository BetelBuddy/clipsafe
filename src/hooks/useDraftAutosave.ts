import { useCallback, useEffect, useRef, useState } from 'react';
import { useEditorStore } from '@/stores/editorStore';
import {
  clearDraft,
  isQuotaExceededError,
  loadDraftSummary,
  loadHydratedDraft,
  saveDraft,
  type DraftSummary,
} from '@/lib/draftStorage';

export const AUTOSAVE_DEBOUNCE_MS = 1000;

export function useDraftAutosave() {
  const [pendingDraft, setPendingDraft] = useState<DraftSummary | null>(null);
  const [isRestoring, setIsRestoring] = useState(false);

  const saveStatus = useEditorStore((s) => s.saveStatus);
  const hasUnsavedChanges = useEditorStore((s) => s.hasUnsavedChanges);

  const isHydratingRef = useRef(false);
  const debounceTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const saveVersionRef = useRef(0);

  // Detect any existing draft on mount without blocking editor rendering
  useEffect(() => {
    let cancelled = false;

    const checkExistingDraft = async () => {
      const summary = await loadDraftSummary();
      if (cancelled || !summary) return;

      // Only show recovery banner if the current in-memory workspace is empty
      const current = useEditorStore.getState();
      const hasLiveContent =
        current.mediaFiles.length > 0 || Object.keys(current.clips).length > 0;
      if (!hasLiveContent) {
        setPendingDraft(summary);
      }
    };

    void checkExistingDraft();

    return () => {
      cancelled = true;
    };
  }, []);

  // Debounced autosave subscription on persisted editor fields
  useEffect(() => {
    const unsubscribe = useEditorStore.subscribe((state, prevState) => {
      if (isHydratingRef.current) return;

      const persistedChanged =
        state.projectName !== prevState.projectName ||
        state.mediaFiles !== prevState.mediaFiles ||
        state.tracks !== prevState.tracks ||
        state.clips !== prevState.clips ||
        state.playhead !== prevState.playhead ||
        state.zoom !== prevState.zoom ||
        state.duration !== prevState.duration ||
        state.beatMarkers !== prevState.beatMarkers ||
        state.bpm !== prevState.bpm ||
        state.rippleMode !== prevState.rippleMode;

      if (!persistedChanged) return;

      // User started editing a new session; dismiss any stale recovery banner
      setPendingDraft(null);

      // Avoid extra store writes during 60 fps dragging if already marked saving/dirty
      if (state.saveStatus !== 'saving') {
        state.setSaveStatus('saving');
      }
      if (!state.hasUnsavedChanges) {
        state.setHasUnsavedChanges(true);
      }

      saveVersionRef.current += 1;
      const version = saveVersionRef.current;

      if (debounceTimerRef.current) {
        clearTimeout(debounceTimerRef.current);
      }

      debounceTimerRef.current = setTimeout(async () => {
        const latest = useEditorStore.getState();
        try {
          await saveDraft({
            projectName: latest.projectName,
            mediaFiles: latest.mediaFiles,
            tracks: latest.tracks,
            clips: latest.clips,
            playhead: latest.playhead,
            zoom: latest.zoom,
            duration: latest.duration,
            beatMarkers: latest.beatMarkers,
            bpm: latest.bpm,
            rippleMode: latest.rippleMode,
          });
          if (saveVersionRef.current === version) {
            const after = useEditorStore.getState();
            after.setSaveStatus('saved');
            after.setHasUnsavedChanges(false);
          }
        } catch (err) {
          if (saveVersionRef.current === version) {
            const after = useEditorStore.getState();
            after.setSaveStatus(isQuotaExceededError(err) ? 'quota-exceeded' : 'error');
            after.setHasUnsavedChanges(true);
          }
        }
      }, AUTOSAVE_DEBOUNCE_MS);
    });

    return () => {
      unsubscribe();
      if (debounceTimerRef.current) {
        clearTimeout(debounceTimerRef.current);
        debounceTimerRef.current = null;
      }
    };
  }, []);

  // Register beforeunload guard whenever unsaved changes exist or storage has failed
  useEffect(() => {
    const shouldWarnBeforeUnload =
      hasUnsavedChanges ||
      saveStatus === 'saving' ||
      saveStatus === 'quota-exceeded' ||
      saveStatus === 'error';

    if (!shouldWarnBeforeUnload) return;

    const handleBeforeUnload = (event: BeforeUnloadEvent) => {
      event.preventDefault();
      event.returnValue = '';
    };

    window.addEventListener('beforeunload', handleBeforeUnload);
    return () => window.removeEventListener('beforeunload', handleBeforeUnload);
  }, [hasUnsavedChanges, saveStatus]);

  const restoreDraft = useCallback(async () => {
    setIsRestoring(true);
    try {
      const hydrated = await loadHydratedDraft();
      if (!hydrated) {
        setPendingDraft(null);
        return;
      }

      if (debounceTimerRef.current) {
        clearTimeout(debounceTimerRef.current);
        debounceTimerRef.current = null;
      }

      isHydratingRef.current = true;
      useEditorStore.getState().hydrateDraft(hydrated);
      isHydratingRef.current = false;
      setPendingDraft(null);
    } finally {
      isHydratingRef.current = false;
      setIsRestoring(false);
    }
  }, []);

  const discardDraft = useCallback(async () => {
    if (debounceTimerRef.current) {
      clearTimeout(debounceTimerRef.current);
      debounceTimerRef.current = null;
    }
    await clearDraft();
    setPendingDraft(null);
    const store = useEditorStore.getState();
    store.setSaveStatus('idle');
    store.setHasUnsavedChanges(false);
  }, []);

  return {
    pendingDraft,
    isRestoring,
    restoreDraft,
    discardDraft,
  };
}
