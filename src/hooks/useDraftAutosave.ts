import { useCallback, useEffect, useRef, useState } from 'react';
import { useEditorStore } from '@/stores/editorStore';
import { useKeyframeStore } from '@/stores/keyframeStore';
import { useCaptionsStore } from '@/stores/captionsStore';
import {
  clearProjectFromIndexedDB,
  isQuotaExceededError,
  loadProjectFromIndexedDB,
  loadProjectSummary,
  migrateLegacyDraftIfNeeded,
  saveProjectToIndexedDB,
  type ProjectSummary,
} from '@/lib/projectPersistence';

export const AUTOSAVE_DEBOUNCE_MS = 1000;

function hasLiveWorkspaceContent(): boolean {
  const editor = useEditorStore.getState();
  const captions = useCaptionsStore.getState();
  return (
    editor.mediaFiles.length > 0 ||
    Object.keys(editor.clips).length > 0 ||
    captions.segments.length > 0
  );
}

function isBlankDefaultWorkspace(): boolean {
  const editor = useEditorStore.getState();
  const keyframes = useKeyframeStore.getState().keyframes;
  const captions = useCaptionsStore.getState().segments;
  return (
    editor.projectName === 'Untitled Project' &&
    editor.mediaFiles.length === 0 &&
    Object.keys(editor.clips).length === 0 &&
    keyframes.length === 0 &&
    captions.length === 0 &&
    editor.beatMarkers.length === 0 &&
    editor.chapters.length === 0 &&
    editor.inPoint === null &&
    editor.outPoint === null &&
    editor.bpm === 0
  );
}

export function useDraftAutosave() {
  const [pendingDraft, setPendingDraft] = useState<ProjectSummary | null>(null);
  const [hasLiveHandoff, setHasLiveHandoff] = useState(false);
  const [isRestoring, setIsRestoring] = useState(false);

  const saveStatus = useEditorStore((s) => s.saveStatus);
  const hasUnsavedChanges = useEditorStore((s) => s.hasUnsavedChanges);

  const isHydratingRef = useRef(false);
  const debounceTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const saveVersionRef = useRef(0);

  const persistCurrentWorkspace = useCallback(async (version: number) => {
    const latest = useEditorStore.getState();
    const kfs = useKeyframeStore.getState().keyframes;
    const cap = useCaptionsStore.getState();
    const now = Date.now();
    const activeId = latest.activeProjectId || latest.projectId;
    try {
      const savedAt = await saveProjectToIndexedDB(
        activeId,
        {
          projectName: latest.projectName,
          aspectRatio: latest.aspectRatio,
          fps: latest.fps,
          tracks: latest.tracks,
          clips: latest.clips,
          duration: latest.duration,
          playhead: latest.playhead,
          zoom: latest.zoom,
          beatMarkers: latest.beatMarkers,
          bpm: latest.bpm,
          rippleMode: latest.rippleMode,
          chapters: latest.chapters,
          inPoint: latest.inPoint,
          outPoint: latest.outPoint,
          updatedAt: now,
        },
        latest.mediaFiles,
        kfs,
        cap.segments,
        cap.sourceClipId,
      );
      if (saveVersionRef.current === version) {
        const after = useEditorStore.getState();
        if (savedAt !== null) {
          after.setSaveStatus('saved');
          after.setHasUnsavedChanges(false);
          after.setLastSavedAt(savedAt);
        } else {
          after.setSaveStatus('idle');
          after.setHasUnsavedChanges(false);
        }
      }
    } catch (err) {
      if (saveVersionRef.current === version) {
        const after = useEditorStore.getState();
        after.setSaveStatus(isQuotaExceededError(err) ? 'quota-exceeded' : 'error');
        after.setHasUnsavedChanges(true);
      }
    }
  }, []);

  const scheduleAutosave = useCallback(() => {
    if (isHydratingRef.current) return;

    // Do not persist an empty freshly-reset workspace back over cleared storage
    const state = useEditorStore.getState();
    if (state.saveStatus === 'idle' && !state.hasUnsavedChanges && isBlankDefaultWorkspace()) {
      if (debounceTimerRef.current) {
        clearTimeout(debounceTimerRef.current);
        debounceTimerRef.current = null;
      }
      return;
    }

    // User started editing; dismiss any stale recovery banner
    setPendingDraft(null);
    setHasLiveHandoff(false);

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

    debounceTimerRef.current = setTimeout(() => {
      void persistCurrentWorkspace(version);
    }, AUTOSAVE_DEBOUNCE_MS);
  }, [persistCurrentWorkspace]);

  // One-time legacy migration + non-destructive saved project detection on mount
  useEffect(() => {
    let cancelled = false;

    const checkExistingProject = async () => {
      const store = useEditorStore.getState();
      const projectId = store.activeProjectId || store.projectId;
      await migrateLegacyDraftIfNeeded(projectId);
      if (cancelled) return;

      const summary = await loadProjectSummary(projectId);
      if (cancelled || !summary) return;

      // Guard mount hydration: never silently overwrite live handoff media/clips/captions
      const liveHandoff = hasLiveWorkspaceContent();
      setHasLiveHandoff(liveHandoff);
      setPendingDraft(summary);
    };

    void checkExistingProject();

    return () => {
      cancelled = true;
    };
  }, []);

  // Debounced autosave subscription across editor, keyframe, and captions stores
  useEffect(() => {
    const unsubEditor = useEditorStore.subscribe((state, prevState) => {
      if (isHydratingRef.current) return;

      // Project switched or reset to a new project ID: cancel any stale debounce timer
      if (state.activeProjectId !== prevState.activeProjectId || state.projectId !== prevState.projectId) {
        if (debounceTimerRef.current) {
          clearTimeout(debounceTimerRef.current);
          debounceTimerRef.current = null;
        }
        saveVersionRef.current += 1;
        setPendingDraft(null);
        setHasLiveHandoff(false);
        return;
      }

      const persistedChanged =
        state.projectName !== prevState.projectName ||
        state.aspectRatio !== prevState.aspectRatio ||
        state.fps !== prevState.fps ||
        state.mediaFiles !== prevState.mediaFiles ||
        state.tracks !== prevState.tracks ||
        state.clips !== prevState.clips ||
        state.playhead !== prevState.playhead ||
        state.zoom !== prevState.zoom ||
        state.duration !== prevState.duration ||
        state.beatMarkers !== prevState.beatMarkers ||
        state.bpm !== prevState.bpm ||
        state.rippleMode !== prevState.rippleMode ||
        state.chapters !== prevState.chapters ||
        state.inPoint !== prevState.inPoint ||
        state.outPoint !== prevState.outPoint;

      if (!persistedChanged) return;
      scheduleAutosave();
    });

    const unsubKeyframes = useKeyframeStore.subscribe((state, prevState) => {
      if (isHydratingRef.current) return;
      if (state.keyframes === prevState.keyframes) return;
      scheduleAutosave();
    });

    const unsubCaptions = useCaptionsStore.subscribe((state, prevState) => {
      if (isHydratingRef.current) return;
      if (
        state.segments === prevState.segments &&
        state.sourceClipId === prevState.sourceClipId
      ) {
        return;
      }
      scheduleAutosave();
    });

    return () => {
      unsubEditor();
      unsubKeyframes();
      unsubCaptions();
      if (debounceTimerRef.current) {
        clearTimeout(debounceTimerRef.current);
        debounceTimerRef.current = null;
      }
    };
  }, [scheduleAutosave]);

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
      const store = useEditorStore.getState();
      const projectId = store.activeProjectId || store.projectId;
      const loaded = await loadProjectFromIndexedDB(projectId);
      if (!loaded) {
        setPendingDraft(null);
        setHasLiveHandoff(false);
        return;
      }

      if (debounceTimerRef.current) {
        clearTimeout(debounceTimerRef.current);
        debounceTimerRef.current = null;
      }

      isHydratingRef.current = true;
      useEditorStore.getState().hydrateProject(loaded.state, loaded.mediaFiles);
      useKeyframeStore.setState({ keyframes: loaded.keyframes });
      if (loaded.captions.length > 0) {
        useCaptionsStore.getState().setSegments(loaded.captions, loaded.captionSourceClipId || 'restored');
      } else {
        useCaptionsStore.getState().clear();
      }
      isHydratingRef.current = false;
      setPendingDraft(null);
      setHasLiveHandoff(false);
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
    const store = useEditorStore.getState();
    const projectId = store.activeProjectId || store.projectId;
    await clearProjectFromIndexedDB(projectId);
    setPendingDraft(null);
    setHasLiveHandoff(false);
    store.setSaveStatus('idle');
    store.setHasUnsavedChanges(false);
    store.setLastSavedAt(null);
  }, []);

  const keepCurrentHandoff = useCallback(() => {
    setPendingDraft(null);
    setHasLiveHandoff(false);
    scheduleAutosave();
  }, [scheduleAutosave]);

  return {
    pendingDraft,
    hasLiveHandoff,
    isRestoring,
    restoreDraft,
    discardDraft,
    keepCurrentHandoff,
  };
}

export const useProjectAutosave = useDraftAutosave;
