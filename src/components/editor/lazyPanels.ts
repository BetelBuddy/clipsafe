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
