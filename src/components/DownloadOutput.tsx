import { useVideoStore } from '@/stores/videoStore';
import { formatBytes, triggerDownload } from '@/lib/ffmpeg';
import { Download, RotateCcw, CheckCircle2 } from 'lucide-react';
import { Button } from '@/components/ui/button';

export function DownloadOutput() {
  const { outputUrl, outputSize, outputFileName, fileSize, resetOutput } = useVideoStore();

  if (!outputUrl) return null;

  const saved = fileSize > 0 ? Math.round((1 - outputSize / fileSize) * 100) : 0;

  return (
    <div className="rounded-2xl border border-border bg-card p-6 shadow-subtle space-y-5">
      <div className="flex items-center gap-2.5 text-emerald-700 dark:text-emerald-400">
        <CheckCircle2 className="w-5 h-5 flex-shrink-0" />
        <span className="font-semibold text-base">Done — your file is ready</span>
      </div>

      <div className="flex flex-wrap items-center gap-3 text-xs sm:text-sm">
        <div className="px-3 py-1.5 rounded-lg bg-surface-elevated border border-border/60">
          <span className="text-muted-foreground">Original: </span>
          <span className="font-mono font-medium text-foreground">{formatBytes(fileSize)}</span>
        </div>
        <div className="px-3 py-1.5 rounded-lg bg-surface-elevated border border-border/60">
          <span className="text-muted-foreground">Output: </span>
          <span className="font-mono font-medium text-foreground">{formatBytes(outputSize)}</span>
        </div>
        {saved > 0 && (
          <div className="px-3 py-1.5 rounded-lg bg-emerald-500/10 text-emerald-700 dark:text-emerald-400 font-medium">
            Saved {saved}%
          </div>
        )}
      </div>

      <div className="flex flex-col sm:flex-row gap-3">
        <Button
          onClick={() => triggerDownload(outputUrl, outputFileName)}
          size="lg"
          className="flex-1"
        >
          <Download className="w-4 h-4" />
          Download {outputFileName}
        </Button>
        <Button variant="outline" size="lg" onClick={resetOutput}>
          <RotateCcw className="w-4 h-4" />
          Process Again
        </Button>
      </div>
    </div>
  );
}
