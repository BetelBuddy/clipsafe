import { formatDistanceToNow } from 'date-fns';
import { History, Loader2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import type { DraftSummary } from '@/lib/draftStorage';

interface DraftRecoveryBannerProps {
  draft: DraftSummary;
  isRestoring: boolean;
  onRestore: () => void;
  onDiscard: () => void;
}

export function DraftRecoveryBanner({
  draft,
  isRestoring,
  onRestore,
  onDiscard,
}: DraftRecoveryBannerProps) {
  const clipLabel = draft.clipCount === 1 ? '1 clip' : `${draft.clipCount} clips`;
  const mediaPart = draft.mediaCount > 0 ? ' and media' : '';
  const relativeTime = formatDistanceToNow(draft.savedAt, { addSuffix: true });

  return (
    <div
      role="status"
      aria-live="polite"
      data-testid="draft-recovery-banner"
      className="w-full bg-surface-elevated border-b border-border px-3 py-1.5 flex items-center justify-between gap-3 flex-shrink-0"
    >
      <div className="flex items-center gap-2 min-w-0 text-xs text-foreground/90">
        <History className="w-3.5 h-3.5 text-muted-foreground flex-shrink-0" />
        <span className="truncate">
          Local draft recovered — {clipLabel}
          {mediaPart} ready from {relativeTime}.
        </span>
      </div>
      <div className="flex items-center gap-2 flex-shrink-0">
        <Button
          variant="ghost"
          size="sm"
          className="h-7 px-2.5 text-xs text-muted-foreground hover:text-foreground"
          onClick={onDiscard}
          disabled={isRestoring}
        >
          Discard
        </Button>
        <Button
          variant="default"
          size="sm"
          className="h-7 px-3 text-xs gap-1.5"
          onClick={onRestore}
          disabled={isRestoring}
        >
          {isRestoring && <Loader2 className="w-3 h-3 animate-spin" />}
          Restore Draft
        </Button>
      </div>
    </div>
  );
}
