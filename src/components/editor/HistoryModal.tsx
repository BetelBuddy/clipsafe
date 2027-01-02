import { History, Undo2, Redo2, CheckCircle2, Clock } from 'lucide-react';
import { useShallow } from 'zustand/react/shallow';
import { HStack } from '@astryxdesign/core/HStack';
import { Text } from '@astryxdesign/core/Text';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { useEditorStore } from '@/stores/editorStore';
import { cn } from '@/lib/utils';

export interface HistoryModalProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}

export function HistoryModal({ open, onOpenChange }: HistoryModalProps) {
  const { past, future, tracks, clips, undo, redo, jumpToHistory } = useEditorStore(
    useShallow((s) => ({
      past: s.past,
      future: s.future,
      tracks: s.tracks,
      clips: s.clips,
      undo: s.undo,
      redo: s.redo,
      jumpToHistory: s.jumpToHistory,
    })),
  );

  const currentClipCount = Object.keys(clips).length;
  const currentTrackCount = tracks.length;

  // Order future entries chronologically: next redo step first (future.length - 1 down to 0)
  const orderedFuture = future
    .map((entry, originalIndex) => ({ entry, originalIndex }))
    .reverse();

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-md max-h-[80vh] flex flex-col">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2 text-base">
            <History className="w-4 h-4 text-primary" aria-hidden="true" />
            Edit History
          </DialogTitle>
          <DialogDescription className="text-xs">
            Jump directly to any past or redoable state without losing undo/redo continuity.
            {' '}
            <span className="font-mono text-foreground/80">
              ({past.length} undo · {future.length} redo)
            </span>
          </DialogDescription>
        </DialogHeader>

        <HStack align="center" gap={2} className="pb-1">
          <Button
            type="button"
            variant="outline"
            size="sm"
            className="h-7 text-xs gap-1.5 flex-1"
            disabled={past.length === 0}
            onClick={undo}
          >
            <Undo2 className="w-3.5 h-3.5" aria-hidden="true" />
            Undo
          </Button>
          <Button
            type="button"
            variant="outline"
            size="sm"
            className="h-7 text-xs gap-1.5 flex-1"
            disabled={future.length === 0}
            onClick={redo}
          >
            <Redo2 className="w-3.5 h-3.5" aria-hidden="true" />
            Redo
          </Button>
        </HStack>

        <div
          role="list"
          aria-label="Edit history states"
          className="flex-1 overflow-y-auto space-y-1.5 pr-1 min-h-[160px] max-h-[380px]"
        >
          {past.length === 0 && future.length === 0 ? (
            <div className="rounded-lg border border-dashed border-border p-6 text-center text-xs text-muted-foreground">
              <Text as="p" className="text-xs text-muted-foreground">
                No edit history yet. Make a change on the timeline to record undoable snapshots.
              </Text>
            </div>
          ) : (
            <>
              {past.map((entry, idx) => {
                const clipCount = Object.keys(entry.clips).length;
                const trackCount = entry.tracks.length;
                return (
                  <div key={`past-${idx}`} role="listitem">
                    <button
                      type="button"
                      data-testid={`history-past-${idx}`}
                      onClick={() => jumpToHistory('past', idx)}
                      className={cn(
                        'w-full min-h-9 rounded-md border border-border/70 bg-muted/20 hover:bg-accent/60 px-3 py-2 text-left transition-colors',
                        'flex items-center justify-between gap-2 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
                      )}
                    >
                      <div className="flex items-center gap-2 min-w-0">
                        <Clock className="w-3.5 h-3.5 text-muted-foreground shrink-0" aria-hidden="true" />
                        <div className="min-w-0">
                          <div className="text-xs font-medium truncate">
                            Before: {entry.description}
                          </div>
                          <div className="text-3xs text-muted-foreground font-mono">
                            {clipCount} {clipCount === 1 ? 'clip' : 'clips'} · {trackCount} {trackCount === 1 ? 'track' : 'tracks'}
                          </div>
                        </div>
                      </div>
                      <span className="text-3xs font-mono text-muted-foreground shrink-0">
                        -{past.length - idx}
                      </span>
                    </button>
                  </div>
                );
              })}

              <div
                role="listitem"
                aria-current="step"
                data-testid="history-current-state"
                className="rounded-md border border-primary/50 bg-primary/10 px-3 py-2 flex items-center justify-between gap-2"
              >
                <div className="flex items-center gap-2 min-w-0">
                  <CheckCircle2 className="w-3.5 h-3.5 text-primary shrink-0" aria-hidden="true" />
                  <div className="min-w-0">
                    <div className="text-xs font-semibold text-primary">Current State</div>
                    <div className="text-3xs text-muted-foreground font-mono">
                      {currentClipCount} {currentClipCount === 1 ? 'clip' : 'clips'} · {currentTrackCount} {currentTrackCount === 1 ? 'track' : 'tracks'}
                    </div>
                  </div>
                </div>
                <span className="text-3xs font-semibold uppercase tracking-wide text-primary shrink-0">
                  Now
                </span>
              </div>

              {orderedFuture.map(({ entry, originalIndex }, displayIdx) => {
                const clipCount = Object.keys(entry.clips).length;
                const trackCount = entry.tracks.length;
                return (
                  <div key={`future-${originalIndex}`} role="listitem">
                    <button
                      type="button"
                      data-testid={`history-future-${originalIndex}`}
                      onClick={() => jumpToHistory('future', originalIndex)}
                      className={cn(
                        'w-full min-h-9 rounded-md border border-dashed border-border/80 bg-muted/10 hover:bg-accent/50 px-3 py-2 text-left transition-colors opacity-85 hover:opacity-100',
                        'flex items-center justify-between gap-2 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
                      )}
                    >
                      <div className="flex items-center gap-2 min-w-0">
                        <Redo2 className="w-3.5 h-3.5 text-muted-foreground shrink-0" aria-hidden="true" />
                        <div className="min-w-0">
                          <div className="text-xs font-medium truncate">
                            Redo: {entry.description}
                          </div>
                          <div className="text-3xs text-muted-foreground font-mono">
                            {clipCount} {clipCount === 1 ? 'clip' : 'clips'} · {trackCount} {trackCount === 1 ? 'track' : 'tracks'}
                          </div>
                        </div>
                      </div>
                      <span className="text-3xs font-mono text-muted-foreground shrink-0">
                        +{displayIdx + 1}
                      </span>
                    </button>
                  </div>
                );
              })}
            </>
          )}
        </div>

        <div className="flex justify-end pt-1">
          <Button type="button" variant="secondary" size="sm" className="h-7 text-xs" onClick={() => onOpenChange(false)}>
            Close
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
