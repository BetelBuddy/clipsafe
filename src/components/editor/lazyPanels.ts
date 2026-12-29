import { createContext, createElement, lazy, useContext, type ComponentType } from 'react';

export const PanelRetryContext = createContext(0);

type ModuleWithDefault<P extends object> = { default: ComponentType<P> };

export interface LazyPanelHandle<P extends object> {
  Component: ComponentType<P>;
  prefetch: () => Promise<ModuleWithDefault<P> | undefined>;
}

/**
 * Wraps a dynamic import factory into a React.lazy-backed component with
 * idempotent prefetching and automatic recovery after transient chunk errors.
 */
export function createLazyPanel<P extends object>(
  loader: () => Promise<ModuleWithDefault<P>>,
): LazyPanelHandle<P> {
  let cachedPromise: Promise<ModuleWithDefault<P>> | null = null;
  let cachedPrefetchPromise: Promise<ModuleWithDefault<P> | undefined> | null = null;

  const load = (): Promise<ModuleWithDefault<P>> => {
    if (!cachedPromise) {
      cachedPromise = loader().catch((err) => {
        cachedPromise = null;
        cachedPrefetchPromise = null;
        throw err;
      });
    }
    return cachedPromise;
  };

  let CurrentLazy = lazy(load);
  let lastRetryCount = 0;

  const prefetch = (): Promise<ModuleWithDefault<P> | undefined> => {
    if (!cachedPrefetchPromise) {
      cachedPrefetchPromise = load().catch(() => undefined);
    }
    return cachedPrefetchPromise;
  };

  function LazyPanelComponent(props: P) {
    const retryCount = useContext(PanelRetryContext);
    if (retryCount !== lastRetryCount) {
      lastRetryCount = retryCount;
      CurrentLazy = lazy(load);
    }
    return createElement(CurrentLazy as unknown as ComponentType<P>, props);
  }

  return {
    Component: LazyPanelComponent,
    prefetch,
  };
}

const aiChatPanel = createLazyPanel(() =>
  import('@/components/ai/AiChat').then((m) => ({ default: m.AiChat })),
);

const captionsPanel = createLazyPanel(() =>
  import('./CaptionsPanel').then((m) => ({ default: m.CaptionsPanel })),
);

const exportModalPanel = createLazyPanel(() =>
  import('./ExportModal').then((m) => ({ default: m.ExportModal })),
);

const batchExportModalPanel = createLazyPanel(() =>
  import('./BatchExportModal').then((m) => ({ default: m.BatchExportModal })),
);

const toolsEffectsPanel = createLazyPanel(() =>
  import('./ToolsEffectsPanel').then((m) => ({ default: m.ToolsEffectsPanel })),
);

const mediaImportModalPanel = createLazyPanel(() =>
  import('./MediaImportModal').then((m) => ({ default: m.MediaImportModal })),
);

const keyboardShortcutsModalPanel = createLazyPanel(() =>
  import('@/components/KeyboardShortcutsModal').then((m) => ({
    default: m.KeyboardShortcutsModal,
  })),
);

const draftRecoveryBannerPanel = createLazyPanel(() =>
  import('./DraftRecoveryBanner').then((m) => ({ default: m.DraftRecoveryBanner })),
);

const captionPropertiesPanel = createLazyPanel(() =>
  import('./CaptionPropertiesPanel').then((m) => ({
    default: m.CaptionPropertiesPanel,
  })),
);

const propertiesPanel = createLazyPanel(() =>
  import('./PropertiesPanel').then((m) => ({
    default: m.PropertiesPanel,
  })),
);

const projectsModalPanel = createLazyPanel(() =>
  import('./ProjectsModal').then((m) => ({
    default: m.ProjectsModal,
  })),
);

const resetProjectDialogPanel = createLazyPanel(() =>
  import('./ResetProjectDialog').then((m) => ({
    default: m.ResetProjectDialog,
  })),
);

const chapterMarkerBarPanel = createLazyPanel(() =>
  import('./ChapterMarkerBar').then((m) => ({
    default: m.ChapterMarkerBar,
  })),
);

const copyChaptersButtonPanel = createLazyPanel(() =>
  import('./ChapterMarkerBar').then((m) => ({
    default: m.CopyChaptersButton,
  })),
);

const clipKeyframeDiamondsPanel = createLazyPanel(() =>
  import('./KeyframeTimeline').then((m) => ({
    default: m.ClipKeyframeDiamonds,
  })),
);

const clipWaveformPanel = createLazyPanel(() =>
  import('./ClipWaveform').then((m) => ({
    default: m.ClipWaveform,
  })),
);

const toolBarOverflowMenuPanel = createLazyPanel(() =>
  import('./ToolBarOverflowMenu').then((m) => ({
    default: m.ToolBarOverflowMenu,
  })),
);

const captionTrackRowPanel = createLazyPanel(() =>
  import('./TimelineOverlays').then((m) => ({
    default: m.CaptionTrackRow,
  })),
);

const beatMarkersPanel = createLazyPanel(() =>
  import('./TimelineOverlays').then((m) => ({
    default: m.BeatMarkers,
  })),
);

const transitionSeamDialogPanel = createLazyPanel(() =>
  import('./TransitionSeamDialog').then((m) => ({
    default: m.TransitionSeamDialog,
  })),
);

const offlineMediaBannerPanel = createLazyPanel(() =>
  import('./OfflineMediaBanner').then((m) => ({
    default: m.OfflineMediaBanner,
  })),
);

const draftAutosaveControllerPanel = createLazyPanel(() =>
  import('./DraftAutosaveController').then((m) => ({
    default: m.DraftAutosaveController,
  })),
);

const mediaBinGuardBannerPanel = createLazyPanel(() =>
  import('./MediaBinGuardBanner').then((m) => ({
    default: m.MediaBinGuardBanner,
  })),
);

const silenceRemovalModalPanel = createLazyPanel(() =>
  import('./SilenceRemovalModal').then((m) => ({
    default: m.SilenceRemovalModal,
  })),
);

const previewGuideOverlayPanel = createLazyPanel(() =>
  import('./PreviewGuideOverlay').then((m) => ({
    default: m.PreviewGuideOverlay,
  })),
);

const historyModalPanel = createLazyPanel(() =>
  import('./HistoryModal').then((m) => ({
    default: m.HistoryModal,
  })),
);

const trackVolumePopoverPanel = createLazyPanel(() =>
  import('./TrackVolumePopover').then((m) => ({
    default: m.TrackVolumePopover,
  })),
);

const projectSettingsModalPanel = createLazyPanel(() =>
  import('./ProjectSettingsModal').then((m) => ({
    default: m.ProjectSettingsModal,
  })),
);

const mediaBinPanel = createLazyPanel(() =>
  import('./MediaBin').then((m) => ({
    default: m.MediaBin,
  })),
);

const timelineSearchModalPanel = createLazyPanel(() =>
  import('./TimelineSearchModal').then((m) => ({
    default: m.TimelineSearchModal,
  })),
);

const videoScopesPanel = createLazyPanel(() =>
  import('./VideoScopesPanel').then((m) => ({
    default: m.VideoScopesPanel,
  })),
);

const audioMeterBarPanel = createLazyPanel(() =>
  import('./AudioMeterBar').then((m) => ({
    default: m.AudioMeterBar,
  })),
);

const keyframeGraphPanel = createLazyPanel(() =>
  import('./KeyframeGraphPanel').then((m) => ({
    default: m.KeyframeGraphPanel,
  })),
);

const audioMixerPanel = createLazyPanel(() =>
  import('./AudioMixerPanel').then((m) => ({
    default: m.AudioMixerPanel,
  })),
);

export const LazyAiChat = aiChatPanel.Component;
export const prefetchAiChat = aiChatPanel.prefetch;

export const LazyCaptionsPanel = captionsPanel.Component;
export const prefetchCaptionsPanel = captionsPanel.prefetch;

export const LazyExportModal = exportModalPanel.Component;
export const prefetchExportModal = exportModalPanel.prefetch;

export const LazyBatchExportModal = batchExportModalPanel.Component;
export const prefetchBatchExportModal = batchExportModalPanel.prefetch;

export const LazyToolsEffectsPanel = toolsEffectsPanel.Component;
export const prefetchToolsEffectsPanel = toolsEffectsPanel.prefetch;

export const LazyMediaImportModal = mediaImportModalPanel.Component;
export const prefetchMediaImportModal = mediaImportModalPanel.prefetch;

export const LazyKeyboardShortcutsModal = keyboardShortcutsModalPanel.Component;
export const prefetchKeyboardShortcutsModal = keyboardShortcutsModalPanel.prefetch;

export const LazyDraftRecoveryBanner = draftRecoveryBannerPanel.Component;
export const prefetchDraftRecoveryBanner = draftRecoveryBannerPanel.prefetch;

export const LazyCaptionPropertiesPanel = captionPropertiesPanel.Component;
export const prefetchCaptionPropertiesPanel = captionPropertiesPanel.prefetch;

export const LazyPropertiesPanel = propertiesPanel.Component;
export const prefetchPropertiesPanel = propertiesPanel.prefetch;

export const LazyProjectsModal = projectsModalPanel.Component;
export const prefetchProjectsModal = projectsModalPanel.prefetch;

export const LazyResetProjectDialog = resetProjectDialogPanel.Component;
export const prefetchResetProjectDialog = resetProjectDialogPanel.prefetch;

export const LazyChapterMarkerBar = chapterMarkerBarPanel.Component;
export const LazyCopyChaptersButton = copyChaptersButtonPanel.Component;
export const LazyClipKeyframeDiamonds = clipKeyframeDiamondsPanel.Component;
export const LazyClipWaveform = clipWaveformPanel.Component;
export const LazyToolBarOverflowMenu = toolBarOverflowMenuPanel.Component;
export const prefetchToolBarOverflowMenu = toolBarOverflowMenuPanel.prefetch;
export const LazyCaptionTrackRow = captionTrackRowPanel.Component;
export const LazyBeatMarkers = beatMarkersPanel.Component;
export const LazyTransitionSeamDialog = transitionSeamDialogPanel.Component;
export const LazyOfflineMediaBanner = offlineMediaBannerPanel.Component;
export const LazyDraftAutosaveController = draftAutosaveControllerPanel.Component;
export const LazyMediaBinGuardBanner = mediaBinGuardBannerPanel.Component;
export const LazySilenceRemovalModal = silenceRemovalModalPanel.Component;
export const prefetchSilenceRemovalModal = silenceRemovalModalPanel.prefetch;
export const LazyPreviewGuideOverlay = previewGuideOverlayPanel.Component;
export const prefetchPreviewGuideOverlay = previewGuideOverlayPanel.prefetch;
export const LazyHistoryModal = historyModalPanel.Component;
export const prefetchHistoryModal = historyModalPanel.prefetch;
export const LazyTrackVolumePopover = trackVolumePopoverPanel.Component;
export const prefetchTrackVolumePopover = trackVolumePopoverPanel.prefetch;
export const LazyProjectSettingsModal = projectSettingsModalPanel.Component;
export const prefetchProjectSettingsModal = projectSettingsModalPanel.prefetch;
export const LazyMediaBin = mediaBinPanel.Component;
export const prefetchMediaBin = mediaBinPanel.prefetch;
export const LazyTimelineSearchModal = timelineSearchModalPanel.Component;
export const prefetchTimelineSearchModal = timelineSearchModalPanel.prefetch;
export const LazyVideoScopesPanel = videoScopesPanel.Component;
export const prefetchVideoScopesPanel = videoScopesPanel.prefetch;
export const LazyAudioMeterBar = audioMeterBarPanel.Component;
export const prefetchAudioMeterBar = audioMeterBarPanel.prefetch;
export const LazyKeyframeGraphPanel = keyframeGraphPanel.Component;
export const prefetchKeyframeGraphPanel = keyframeGraphPanel.prefetch;
export const LazyAudioMixerPanel = audioMixerPanel.Component;
export const prefetchAudioMixerPanel = audioMixerPanel.prefetch;
