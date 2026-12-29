import { useDraftAutosave } from '@/hooks/useDraftAutosave';
import { LazyDraftRecoveryBanner } from './lazyPanels';
import { LazyPanelBoundary } from './LazyPanelBoundary';

export function DraftAutosaveController() {
  const { pendingDraft, hasLiveHandoff, isRestoring, restoreDraft, discardDraft, keepCurrentHandoff } =
    useDraftAutosave();

  if (!pendingDraft) return null;

  return (
    <LazyPanelBoundary panelName="Draft Recovery">
      <LazyDraftRecoveryBanner
        draft={pendingDraft}
        hasLiveHandoff={hasLiveHandoff}
        isRestoring={isRestoring}
        onRestore={restoreDraft}
        onDiscard={discardDraft}
        onKeepHandoff={keepCurrentHandoff}
      />
    </LazyPanelBoundary>
  );
}
