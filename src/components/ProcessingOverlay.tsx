import { useEffect, useState } from 'react';
import { Card } from '@astryxdesign/core/Card';
import { HStack } from '@astryxdesign/core/HStack';
import { Heading } from '@astryxdesign/core/Heading';
import { Text } from '@astryxdesign/core/Text';
import { VStack } from '@astryxdesign/core/VStack';
import { useShallow } from 'zustand/react/shallow';
import { useVideoStore, type ProcessingStage } from '@/stores/videoStore';
import { cancelActiveJob, retryLastJob } from '@/lib/ffmpeg';
import { ErrorRecoveryBanner } from '@/components/ErrorRecoveryBanner';
import { Button } from '@/components/ui/button';
import { Progress } from '@/components/ui/progress';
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
        <Card
          elevation="high"
          padding={5}
          className="bg-card border border-border rounded-2xl shadow-elevated w-full max-w-md"
        >
          <VStack gap={4}>
            <HStack align="center" justify="between">
              <Heading level={2} weight="semibold" className="text-sm">
                Processing Failed
              </Heading>
              <Button
                variant="ghost"
                size="icon"
                className="h-7 w-7"
                onClick={clearJobError}
                aria-label="Dismiss error"
              >
                <X className="w-4 h-4" aria-hidden="true" />
              </Button>
            </HStack>

            <ErrorRecoveryBanner error={jobError} />

            <HStack align="center" justify="end" gap={2} className="pt-1">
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
                  <RotateCw className="w-3.5 h-3.5" aria-hidden="true" />
                  Retry
                </Button>
              )}
            </HStack>
          </VStack>
        </Card>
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
      <Card
        elevation="high"
        padding={6}
        className="w-full max-w-md rounded-2xl border border-border bg-card shadow-elevated text-center"
      >
        <VStack align="center" gap={5}>
          <div className="w-11 h-11 rounded-full bg-primary/10 flex items-center justify-center mx-auto">
            <Loader2 className="w-5 h-5 text-primary animate-spin" aria-hidden="true" />
          </div>

          <VStack align="center" gap={1} className="w-full">
            <Text as="p" weight="semibold" size="base" color="inherit" className="text-foreground">
              {processingLabel || 'Processing video...'}
            </Text>
            <HStack align="center" justify="center" gap={3} className="text-xs tabular-nums text-muted-foreground">
              <Text weight="medium" size="xsm" color="inherit" className="text-foreground">
                {processingProgress}%
              </Text>
              {processingStartedAt && (
                <span>Elapsed {formatElapsed(elapsedMs)}</span>
              )}
              {etaMs !== null && (
                <span>~{formatElapsed(etaMs)} left</span>
              )}
            </HStack>
          </VStack>

          <Progress
            value={processingProgress}
            max={100}
            aria-label="Processing progress"
            className="w-full"
          />

          {/* 4-stage pipeline indicator */}
          <ol className="w-full grid grid-cols-4 gap-1.5 text-[11px]" aria-label="Processing stages">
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
            <VStack gap={0.5} className="w-full pt-1 text-xs font-mono text-muted-foreground">
              {processingLog.slice(-2).map((l, i) => (
                <p key={i} className="truncate">
                  {l}
                </p>
              ))}
            </VStack>
          )}

          <Button variant="outline" size="sm" onClick={cancelActiveJob}>
            Cancel
          </Button>
        </VStack>
      </Card>
    </div>
  );
}
