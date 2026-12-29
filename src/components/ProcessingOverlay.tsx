import { useEffect, useState } from 'react';
import { useShallow } from 'zustand/react/shallow';
import { useVideoStore, type ProcessingStage } from '@/stores/videoStore';
import { cancelActiveJob, retryLastJob } from '@/lib/ffmpeg';
import { ErrorRecoveryBanner } from '@/components/ErrorRecoveryBanner';
import { Button } from '@/components/ui/button';
import { Check, Loader2, RotateCw, X } from 'lucide-react';
import { cn } from '@/lib/utils';

const STAGES: { id: Exclude<ProcessingStage, 'idle'>; label: string }[] = [
  { id: 'loading', label: 'Loading engine' },
  { id: 'staging', label: 'Staging files' },
  { id: 'encoding', label: 'Encoding' },
  { id: 'finalizing', label: 'Finalizing' },
];

function formatElapsed(ms: number): string {
  const totalSec = Math.max(0, Math.floor(ms / 1000));
  const m = Math.floor(totalSec / 60);
  const s = totalSec % 60;
  return `${m}:${s.toString().padStart(2, '0')}`;
}

export function ProcessingOverlay() {
  const { isProcessing, processingProgress, processingLabel, processingLog, processingStage, processingStartedAt, jobStatus, jobError, lastJob, clearJobError } = useVideoStore(
    useShallow((s) => ({
      isProcessing: s.isProcessing,
      processingProgress: s.processingProgress,
      processingLabel: s.processingLabel,
      processingLog: s.processingLog,
      processingStage: s.processingStage,
      processingStartedAt: s.processingStartedAt,
      jobStatus: s.jobStatus,
      jobError: s.jobError,
      lastJob: s.lastJob,
      clearJobError: s.clearJobError,
    })),
  );

  const [now, setNow] = useState(() => Date.now());

  useEffect(() => {
    if (!isProcessing) return;
    setNow(Date.now());
    const id = window.setInterval(() => setNow(Date.now()), 500);
    return () => window.clearInterval(id);
  }, [isProcessing]);

  const showErrorCard = !isProcessing && jobStatus === 'error' && jobError !== null;

  if (!isProcessing && !showErrorCard) return null;

  if (showErrorCard && jobError) {
    return (
      <div
        role="alertdialog"
        aria-modal="true"
        aria-label="Processing Failed"
        className="fixed inset-0 z-50 bg-background/80 backdrop-blur-sm flex items-center justify-center p-4"
      >
        <div className="bg-card border border-border rounded-2xl shadow-elevated w-full max-w-md p-5 space-y-4">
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

  const activeStageIndex = Math.max(
    0,
    STAGES.findIndex((s) => s.id === (processingStage === 'idle' ? 'encoding' : processingStage))
  );
  const elapsedMs = processingStartedAt ? Math.max(0, now - processingStartedAt) : 0;
  const etaMs =
    processingStage === 'encoding' &&
    processingProgress >= 5 &&
    processingProgress < 100 &&
    elapsedMs >= 1000
      ? Math.round((elapsedMs * (100 - processingProgress)) / processingProgress)
      : null;

  return (
    <div
      role="status"
      aria-live="polite"
      className="fixed inset-0 z-50 bg-background/90 backdrop-blur-sm flex items-center justify-center p-6"
    >
      <div className="w-full max-w-md rounded-2xl border border-border bg-card p-6 shadow-elevated text-center space-y-5">
        <div className="w-11 h-11 rounded-full bg-primary/10 flex items-center justify-center mx-auto">
          <Loader2 className="w-5 h-5 text-primary animate-spin" aria-hidden="true" />
        </div>

        <div className="space-y-1">
          <p className="font-semibold text-base text-foreground">
            {processingLabel || 'Processing video...'}
          </p>
          <div className="flex items-center justify-center gap-3 text-xs tabular-nums text-muted-foreground">
            <span className="font-medium text-foreground">{processingProgress}%</span>
            {processingStartedAt && (
              <span>Elapsed {formatElapsed(elapsedMs)}</span>
            )}
            {etaMs !== null && (
              <span>~{formatElapsed(etaMs)} left</span>
            )}
          </div>
        </div>

        <div
          className="w-full h-1.5 rounded-full bg-muted overflow-hidden"
          role="progressbar"
          aria-valuenow={processingProgress}
          aria-valuemin={0}
          aria-valuemax={100}
          aria-label="Processing progress"
        >
          <div
            className="h-full bg-primary rounded-full transition-all duration-300"
            style={{ width: `${Math.max(processingProgress, 2)}%` }}
          />
        </div>

        {/* 4-stage pipeline indicator */}
        <ol className="grid grid-cols-4 gap-1.5 text-[11px]" aria-label="Processing stages">
          {STAGES.map((stage, idx) => {
            const isComplete = idx < activeStageIndex;
            const isCurrent = idx === activeStageIndex;
            return (
              <li
                key={stage.id}
                aria-current={isCurrent ? 'step' : undefined}
                className={cn(
                  'rounded-lg px-1.5 py-1 border transition-colors flex items-center justify-center gap-1 truncate',
                  isComplete
                    ? 'border-emerald-500/30 bg-emerald-500/10 text-emerald-700 dark:text-emerald-400'
                    : isCurrent
                      ? 'border-primary/40 bg-primary/10 text-primary font-medium'
                      : 'border-border/50 bg-muted/30 text-muted-foreground'
                )}
              >
                {isComplete && <Check className="w-3 h-3 shrink-0" aria-hidden="true" />}
                <span className="truncate">{stage.label}</span>
              </li>
            );
          })}
        </ol>

        {processingLog.length > 0 && (
          <div className="pt-1 text-xs font-mono text-muted-foreground space-y-0.5">
            {processingLog.slice(-2).map((l, i) => (
              <p key={i} className="truncate">
                {l}
              </p>
            ))}
          </div>
        )}

        <Button variant="outline" size="sm" onClick={cancelActiveJob}>
          Cancel
        </Button>
      </div>
    </div>
  );
}
