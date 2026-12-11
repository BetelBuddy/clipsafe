import { useVideoStore } from '@/stores/videoStore';
import { cancelActiveJob, retryLastJob } from '@/lib/ffmpeg';
import { ErrorRecoveryBanner } from '@/components/ErrorRecoveryBanner';
import { Button } from '@/components/ui/button';
import { Loader2, RotateCw, X } from 'lucide-react';

export function ProcessingOverlay() {
  const {
    isProcessing,
    processingProgress,
    processingLabel,
    processingLog,
    jobStatus,
    jobError,
    lastJob,
    clearJobError,
  } = useVideoStore();

  const showErrorCard = !isProcessing && jobStatus === 'error' && jobError !== null;

  if (!isProcessing && !showErrorCard) return null;

  if (showErrorCard && jobError) {
    return (
      <div className="fixed inset-0 z-50 bg-background/80 backdrop-blur-sm flex items-center justify-center p-4">
        <div className="bg-card border border-border rounded-xl shadow-cinematic w-full max-w-md p-5 space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-semibold">Processing Failed</h2>
            <Button
              variant="ghost"
              size="icon"
              className="h-7 w-7"
              onClick={clearJobError}
              aria-label="Dismiss error"
            >
              <X className="w-4 h-4" />
            </Button>
          </div>

          <ErrorRecoveryBanner error={jobError} />

          <div className="flex items-center justify-end gap-2 pt-1">
            <Button variant="outline" size="sm" onClick={clearJobError}>
              Dismiss
            </Button>
            {lastJob && (
              <Button
                size="sm"
                onClick={() => {
                  void retryLastJob();
                }}
                className="gap-1.5"
              >
                <RotateCw className="w-3.5 h-3.5" />
                Retry
              </Button>
            )}
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="fixed inset-0 z-50 bg-background/90 backdrop-blur-sm flex flex-col items-center justify-center gap-6 p-6">
      <Loader2 className="w-10 h-10 text-primary animate-spin" />
      <div className="text-center">
        <p className="font-medium text-lg">{processingLabel || 'Processing...'}</p>
        <p className="text-sm text-muted-foreground mt-1">{processingProgress}%</p>
      </div>
      <div className="w-64 h-2 rounded-full bg-muted overflow-hidden">
        <div
          className="h-full bg-primary rounded-full transition-all duration-300"
          style={{ width: `${Math.max(processingProgress, 2)}%` }}
        />
      </div>
      {processingLog.length > 0 && (
        <div className="max-w-sm text-xs font-mono text-muted-foreground text-center line-clamp-3">
          {processingLog.slice(-2).map((l, i) => <p key={i} className="truncate">{l}</p>)}
        </div>
      )}
      <Button variant="outline" size="sm" onClick={cancelActiveJob}>
        Cancel
      </Button>
    </div>
  );
}
