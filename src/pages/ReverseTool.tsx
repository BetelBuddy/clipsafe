import { useState } from 'react';
import { FileDropZone } from '@/components/FileDropZone';
import { ProcessingOverlay } from '@/components/ProcessingOverlay';
import { DownloadOutput } from '@/components/DownloadOutput';
import { useVideoStore } from '@/stores/videoStore';
import { runFFmpegCommand, formatTime } from '@/lib/ffmpeg';
import { buildReverseArgs, type ReverseMode } from '@/lib/standaloneToolBuilders';
import { Button } from '@/components/ui/button';
import { cn } from '@/lib/utils';
import { AlertTriangle } from 'lucide-react';

export default function ReverseTool() {
  const { file, fileDuration, outputUrl, isProcessing } = useVideoStore();
  const [includeAudio, setIncludeAudio] = useState(true);
  const [mode, setMode] = useState<ReverseMode>('reverse');

  const isLongClip = fileDuration > 30;

  const handleReverse = async () => {
    if (!file) return;
    const { args, outputFileName } = buildReverseArgs({ includeAudio, mode });
    await runFFmpegCommand(file, args, outputFileName, {
      label: mode === 'boomerang' ? 'Creating boomerang clip...' : 'Reversing video...',
    });
  };

  return (
    <div className="max-w-3xl mx-auto space-y-6 relative">
      <ProcessingOverlay />
      <div>
        <h1 className="text-2xl font-bold">Reverse Video</h1>
        <p className="text-muted-foreground mt-1">
          Play your video backwards with synced reversed audio or create a smooth boomerang
        </p>
      </div>

      <FileDropZone />

      {file && !outputUrl && (
        <div className="space-y-4 rounded-lg bg-card border border-border p-6">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
            <button
              type="button"
              onClick={() => setMode('reverse')}
              className={cn(
                'text-left rounded-md border p-3 transition-colors',
                mode === 'reverse'
                  ? 'border-primary bg-primary/10 text-foreground'
                  : 'border-border text-muted-foreground hover:text-foreground'
              )}
            >
              <p className="text-sm font-semibold">Reverse Playback</p>
              <p className="text-xs opacity-80">Play clip from end to start</p>
            </button>
            <button
              type="button"
              onClick={() => setMode('boomerang')}
              className={cn(
                'text-left rounded-md border p-3 transition-colors',
                mode === 'boomerang'
                  ? 'border-primary bg-primary/10 text-foreground'
                  : 'border-border text-muted-foreground hover:text-foreground'
              )}
            >
              <p className="text-sm font-semibold">Boomerang (Forward + Reverse)</p>
              <p className="text-xs opacity-80">Play forward then immediately backwards</p>
            </button>
          </div>

          {mode === 'reverse' && (
            <label className="flex items-center gap-3 cursor-pointer">
              <input
                type="checkbox"
                checked={includeAudio}
                onChange={(e) => setIncludeAudio(e.target.checked)}
                className="w-4 h-4 rounded border-border accent-primary"
              />
              <span className="text-sm">
                Reverse audio too (automatically skipped if video has no audio track)
              </span>
            </label>
          )}

          {isLongClip && (
            <div className="rounded-md border border-amber-500/40 bg-amber-500/10 p-3 text-xs text-amber-700 dark:text-amber-300 flex items-center gap-2">
              <AlertTriangle className="w-4 h-4 shrink-0" />
              <span>
                Your video is {formatTime(fileDuration)} long. Reversing buffers decoded frames in browser RAM — consider trimming under 30s for best speed.
              </span>
            </div>
          )}

          <Button onClick={handleReverse} disabled={isProcessing} className="w-full bg-primary hover:bg-primary/90 text-primary-foreground">
            {mode === 'boomerang' ? 'Create Boomerang' : 'Reverse Video'}
          </Button>
        </div>
      )}

      <DownloadOutput />
    </div>
  );
}
