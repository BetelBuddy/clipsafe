import { useEffect, useRef, useState } from 'react';
import {
  cancelActiveJob,
  formatBytes,
  runFFmpegCommand,
  triggerDownload,
} from '@/lib/ffmpeg';
import { toSafeBlobUrl } from '@/lib/videoStoreLoader';
import { useVideoStore } from '@/stores/videoStore';
import { Button } from '@/components/ui/button';
import { toast } from 'sonner';
import {
  CheckCircle2,
  Download,
  Loader2,
  Plus,
  Trash2,
  XCircle,
  Zap,
  StopCircle,
  Layers,
} from 'lucide-react';
import type { BuildArgsContext, BuildArgsResult, ParamRecord } from './GenericFilterTool';

export type BatchItemStatus = 'pending' | 'processing' | 'done' | 'error' | 'cancelled';

export interface BatchQueueItem {
  id: string;
  file: File;
  status: BatchItemStatus;
  progress: number;
  outputUrl?: string;
  outputFileName?: string;
  outputSize?: number;
  error?: string;
}

interface BatchQueuePanelProps {
  toolTitle: string;
  values: ParamRecord;
  buildArgs: (params: ParamRecord, inputExt: string, ctx?: Partial<BuildArgsContext>) => BuildArgsResult;
  validate?: (params: ParamRecord, ctx: BuildArgsContext) => string | null;
}

function buildBatchOutputName(inputFileName: string, templateOutput: string): string {
  const baseName = inputFileName.replace(/\.[^.]+$/, '') || 'clip';
  const outExt = templateOutput.split('.').pop() || 'mp4';
  const outStem = templateOutput.replace(/\.[^.]+$/, '');
  return `${baseName}_${outStem}.${outExt}`;
}

export function BatchQueuePanel({
  toolTitle,
  values,
  buildArgs,
  validate,
}: BatchQueuePanelProps) {
  const [items, setItems] = useState<BatchQueueItem[]>([]);
  const [isRunning, setIsRunning] = useState(false);
  const [dragging, setDragging] = useState(false);
  const [batchError, setBatchError] = useState<string | null>(null);
  const [statusMessage, setStatusMessage] = useState('');
  const cancelRequestedRef = useRef(false);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const downloadTimersRef = useRef<number[]>([]);

  useEffect(() => {
    return () => {
      for (const timer of downloadTimersRef.current) {
        window.clearTimeout(timer);
      }
      downloadTimersRef.current = [];
    };
  }, []);

  const addFiles = (fileList: FileList | null) => {
    if (!fileList || fileList.length === 0) return;
    const added: BatchQueueItem[] = Array.from(fileList).map((f, idx) => ({
      id: `${f.name}-${f.size}-${Date.now()}-${idx}`,
      file: f,
      status: 'pending',
      progress: 0,
    }));
    setItems((prev) => [...prev, ...added]);
    setBatchError(null);
  };

  const removeItem = (id: string) => {
    setItems((prev) => {
      const target = prev.find((i) => i.id === id);
      if (target?.outputUrl) {
        URL.revokeObjectURL(target.outputUrl);
      }
      return prev.filter((i) => i.id !== id);
    });
  };

  const clearQueue = () => {
    for (const item of items) {
      if (item.outputUrl) URL.revokeObjectURL(item.outputUrl);
    }
    setItems([]);
    setBatchError(null);
  };

  const handleCancelBatch = () => {
    cancelRequestedRef.current = true;
    cancelActiveJob();
  };

  const handleProcessBatch = async () => {
    if (items.length === 0 || isRunning) return;
    setBatchError(null);

    if (validate) {
      const validationError = validate(values, {
        duration: 10,
        width: 1280,
        height: 720,
        extraVideoCount: 0,
        extraVideoNames: [],
        hasExtraFile: false,
        hasAudio: true,
      });
      if (validationError) {
        setBatchError(validationError);
        return;
      }
    }

    cancelRequestedRef.current = false;
    setIsRunning(true);

    // Subscribe to FFmpeg progress updates for the currently processing item
    let activeItemId: string | null = null;
    const unsubscribe = useVideoStore.subscribe((state) => {
      if (!activeItemId) return;
      const pct = state.processingProgress;
      setItems((prev) =>
        prev.map((it) => (it.id === activeItemId && it.status === 'processing' ? { ...it, progress: pct } : it))
      );
    });

    try {
      const snapshot = [...items];
      for (const item of snapshot) {
        if (item.status === 'done') continue;
        if (cancelRequestedRef.current) {
          setItems((prev) =>
            prev.map((it) => (it.id === item.id ? { ...it, status: 'cancelled' } : it))
          );
          continue;
        }

        activeItemId = item.id;
        setItems((prev) =>
          prev.map((it) =>
            it.id === item.id ? { ...it, status: 'processing', progress: 0, error: undefined } : it
          )
        );

        const ext = item.file.name.split('.').pop()?.toLowerCase() || 'mp4';
        const built = buildArgs(values, ext, {
          duration: 10,
          width: 1280,
          height: 720,
          extraVideoCount: 0,
          extraVideoNames: [],
          hasExtraFile: false,
          hasAudio: true,
        });
        const downloadName = buildBatchOutputName(item.file.name, built.outputFileName);

        try {
          const res = await runFFmpegCommand(item.file, built.args, downloadName, {
            label: `Batch ${toolTitle}: ${item.file.name}`,
            extraInputs: built.extraInputs,
            outputPattern: built.outputPattern,
            showOverlay: false,
            updateStoreOutput: false,
          });

          if (!res || cancelRequestedRef.current) {
            setItems((prev) =>
              prev.map((it) => (it.id === item.id ? { ...it, status: 'cancelled', progress: 0 } : it))
            );
            break;
          }

          setItems((prev) =>
            prev.map((it) =>
              it.id === item.id
                ? {
                    ...it,
                    status: 'done',
                    progress: 100,
                    outputUrl: res.url,
                    outputFileName: downloadName,
                    outputSize: res.size,
                  }
                : it
            )
          );
        } catch (err) {
          const msg = err instanceof Error ? err.message : 'Processing failed';
          setItems((prev) =>
            prev.map((it) =>
              it.id === item.id ? { ...it, status: 'error', progress: 0, error: msg } : it
            )
          );
        }
      }
    } finally {
      activeItemId = null;
      unsubscribe();
      setIsRunning(false);
    }
  };

  const completedItems = items.filter(
    (i) => i.status === 'done' && Boolean(i.outputUrl && toSafeBlobUrl(i.outputUrl)) && Boolean(i.outputFileName),
  );
  const doneCount = items.filter((i) => i.status === 'done').length;
  const pendingOrErrorCount = items.filter((i) => i.status !== 'done').length;

  const handleDownloadAll = () => {
    const downloadable = completedItems
      .map((item) => ({
        safeUrl: item.outputUrl ? toSafeBlobUrl(item.outputUrl) : null,
        fileName: item.outputFileName,
      }))
      .filter((entry): entry is { safeUrl: string; fileName: string } => Boolean(entry.safeUrl && entry.fileName));

    if (downloadable.length === 0) return;

    for (const timer of downloadTimersRef.current) {
      window.clearTimeout(timer);
    }
    downloadTimersRef.current = [];

    downloadable.forEach((entry, idx) => {
      if (idx === 0) {
        triggerDownload(entry.safeUrl, entry.fileName);
        return;
      }
      const id = window.setTimeout(() => {
        triggerDownload(entry.safeUrl, entry.fileName);
      }, idx * 150);
      downloadTimersRef.current.push(id);
    });

    const msg = `Downloading ${downloadable.length} completed ${downloadable.length === 1 ? 'file' : 'files'}`;
    setStatusMessage(msg);
    toast.success(msg);
  };

  const handleClearCompleted = () => {
    const completed = items.filter((i) => i.status === 'done');
    if (completed.length === 0) return;
    for (const item of completed) {
      if (item.outputUrl) URL.revokeObjectURL(item.outputUrl);
    }
    setItems((prev) => prev.filter((i) => i.status !== 'done'));
    const msg = `Cleared ${completed.length} completed ${completed.length === 1 ? 'item' : 'items'}`;
    setStatusMessage(msg);
    toast.success(msg);
  };

  return (
    <div className="rounded-xl border border-border bg-card p-5 space-y-4">
      <div className="flex items-center justify-between flex-wrap gap-2">
        <div className="flex items-center gap-2">
          <Layers className="w-4 h-4 text-primary" aria-hidden="true" />
          <h2 className="text-sm font-semibold">Batch Queue</h2>
          <span className="text-xs text-muted-foreground font-mono">
            ({completedItems.length}/{items.length} done)
          </span>
        </div>
        <div className="flex items-center gap-2">
          <Button
            type="button"
            variant="outline"
            size="sm"
            disabled={isRunning}
            onClick={() => fileInputRef.current?.click()}
          >
            <Plus className="w-3.5 h-3.5 mr-1" />
            Add Files
          </Button>
          {items.length > 0 && !isRunning && (
            <Button type="button" variant="ghost" size="sm" onClick={clearQueue}>
              Clear
            </Button>
          )}
          <input
            ref={fileInputRef}
            type="file"
            accept="video/*,audio/*"
            multiple
            className="hidden"
            aria-label="Add files to batch queue"
            onChange={(e) => {
              addFiles(e.target.files);
              e.target.value = '';
            }}
          />
        </div>
      </div>

      {/* Drop area */}
      <div
        onDragOver={(e) => {
          e.preventDefault();
          setDragging(true);
        }}
        onDragLeave={() => setDragging(false)}
        onDrop={(e) => {
          e.preventDefault();
          setDragging(false);
          if (!isRunning) addFiles(e.dataTransfer.files);
        }}
        onClick={() => !isRunning && fileInputRef.current?.click()}
        className={`rounded-xl border border-dashed p-5 text-center cursor-pointer transition-colors ${
          dragging ? 'border-primary bg-primary/5' : 'border-border/80 bg-muted/20 hover:border-primary/50'
        }`}
      >
        <p className="text-sm font-medium text-foreground">
          Drop multiple files here or click to add to queue
        </p>
        <p className="text-xs text-muted-foreground mt-0.5">
          Files will be processed sequentially in your browser using the current settings.
        </p>
      </div>

      {batchError && (
        <p role="alert" className="text-xs text-destructive">
          {batchError}
        </p>
      )}

      {/* Queue list */}
      {items.length > 0 && (
        <ul className="space-y-2" aria-label="Batch files">
          {items.map((item) => {
            const deltaPct =
              item.outputSize !== undefined && item.file.size > 0
                ? Math.round(((item.outputSize - item.file.size) / item.file.size) * 100)
                : null;
            return (
              <li
                key={item.id}
                className="rounded-lg border border-border/70 bg-muted/25 px-3 py-2.5 space-y-1.5"
              >
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2 min-w-0">
                    {item.status === 'processing' && (
                      <Loader2 className="w-3.5 h-3.5 text-primary animate-spin shrink-0" aria-hidden="true" />
                    )}
                    {item.status === 'done' && (
                      <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400 shrink-0" aria-hidden="true" />
                    )}
                    {item.status === 'error' && (
                      <XCircle className="w-3.5 h-3.5 text-destructive shrink-0" aria-hidden="true" />
                    )}
                    <span className="text-xs font-mono truncate">{item.file.name}</span>
                    <span className="text-[11px] text-muted-foreground font-mono shrink-0">
                      {formatBytes(item.file.size)}
                      {item.outputSize !== undefined && ` → ${formatBytes(item.outputSize)}`}
                      {deltaPct !== null && ` (${deltaPct <= 0 ? `${deltaPct}%` : `+${deltaPct}%`})`}
                    </span>
                  </div>

                  <div className="flex items-center gap-1.5 shrink-0">
                    {item.status === 'processing' && (
                      <span className="text-[11px] font-mono text-primary tabular-nums">
                        {item.progress}%
                      </span>
                    )}
                    {item.status === 'done' && item.outputUrl && item.outputFileName && (
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        className="h-7 px-2 text-xs"
                        onClick={() => triggerDownload(item.outputUrl!, item.outputFileName!)}
                      >
                        <Download className="w-3 h-3 mr-1" />
                        Download
                      </Button>
                    )}
                    {!isRunning && (
                      <Button
                        type="button"
                        variant="ghost"
                        size="icon"
                        className="h-7 w-7"
                        aria-label={`Remove ${item.file.name}`}
                        onClick={() => removeItem(item.id)}
                      >
                        <Trash2 className="w-3.5 h-3.5 text-muted-foreground hover:text-destructive" />
                      </Button>
                    )}
                  </div>
                </div>

                {item.status === 'processing' && (
                  <div className="w-full h-1 rounded-full bg-muted overflow-hidden">
                    <div
                      className="h-full bg-primary transition-all duration-200"
                      style={{ width: `${Math.max(item.progress, 5)}%` }}
                    />
                  </div>
                )}

                {item.status === 'error' && item.error && (
                  <p className="text-[11px] text-destructive">{item.error}</p>
                )}
              </li>
            );
          })}
        </ul>
      )}

      {/* Batch actions */}
      {items.length > 0 && (
        <div className="flex flex-wrap items-center gap-2 pt-1">
          {isRunning ? (
            <Button type="button" variant="destructive" size="sm" onClick={handleCancelBatch}>
              <StopCircle className="w-4 h-4 mr-1.5" />
              Cancel Batch
            </Button>
          ) : (
            <Button
              type="button"
              size="sm"
              disabled={pendingOrErrorCount === 0}
              onClick={handleProcessBatch}
            >
              <Zap className="w-3.5 h-3.5 mr-1.5" />
              Process Batch ({pendingOrErrorCount} {pendingOrErrorCount === 1 ? 'file' : 'files'})
            </Button>
          )}

          {completedItems.length > 0 && !isRunning && (
            <Button
              type="button"
              variant="secondary"
              size="sm"
              className="min-h-7"
              onClick={handleDownloadAll}
            >
              <Download className="w-3.5 h-3.5 mr-1.5" aria-hidden="true" />
              Download All ({completedItems.length})
            </Button>
          )}

          {doneCount > 0 && !isRunning && (
            <Button
              type="button"
              variant="outline"
              size="sm"
              className="min-h-7"
              onClick={handleClearCompleted}
            >
              <Trash2 className="w-3.5 h-3.5 mr-1.5" aria-hidden="true" />
              Clear Completed
            </Button>
          )}
        </div>
      )}

      <div role="status" aria-live="polite" className="sr-only">
        {statusMessage}
      </div>
    </div>
  );
}
