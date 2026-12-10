import { useVideoStore } from '@/stores/videoStore';
import { Loader2 } from 'lucide-react';

export function ProcessingOverlay() {
  const { isProcessing, processingProgress, processingLabel, processingLog } = useVideoStore();

  if (!isProcessing) return null;

  return (
    <div
      role="status"
      aria-live="polite"
      className="absolute inset-0 z-50 bg-background/95 flex items-center justify-center p-6 rounded-2xl"
    >
      <div className="w-full max-w-sm rounded-2xl border border-border bg-card p-6 shadow-elevated text-center space-y-5">
        <div className="w-11 h-11 rounded-full bg-primary/10 flex items-center justify-center mx-auto">
          <Loader2 className="w-5 h-5 text-primary animate-spin" />
        </div>

        <div className="space-y-1">
          <p className="font-semibold text-base text-foreground">
            {processingLabel || 'Processing video...'}
          </p>
          <p className="text-sm tabular-nums text-muted-foreground">{processingProgress}%</p>
        </div>

        <div className="w-full h-1.5 rounded-full bg-muted overflow-hidden">
          <div
            className="h-full bg-primary rounded-full transition-all duration-300"
            style={{ width: `${Math.max(processingProgress, 2)}%` }}
          />
        </div>

        {processingLog.length > 0 && (
          <div className="pt-1 text-xs font-mono text-muted-foreground space-y-0.5">
            {processingLog.slice(-2).map((l, i) => (
              <p key={i} className="truncate">
                {l}
              </p>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
