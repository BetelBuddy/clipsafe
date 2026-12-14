import { useEffect, useCallback } from 'react';
import { loadFFmpeg } from '@/lib/ffmpeg';
import { useVideoStore } from '@/stores/videoStore';
import { ErrorRecoveryBanner } from '@/components/ErrorRecoveryBanner';
import { Button } from '@/components/ui/button';
import { RotateCw } from 'lucide-react';

export function FFmpegLoader({ children }: { children: React.ReactNode }) {
  const ffmpegLoaded = useVideoStore((s) => s.ffmpegLoaded);
  const ffmpegLoading = useVideoStore((s) => s.ffmpegLoading);
  const ffmpegError = useVideoStore((s) => s.ffmpegError);

  const triggerLoad = useCallback(() => {
    Promise.resolve(loadFFmpeg()).catch(() => {
      // Error state is recorded in videoStore.ffmpegError; retried on demand.
    });
  }, []);

  useEffect(() => {
    if (!ffmpegLoaded && !ffmpegLoading && !ffmpegError) {
      triggerLoad();
    }
  }, [ffmpegLoaded, ffmpegLoading, ffmpegError, triggerLoad]);

  return (
    <>
      {ffmpegError && !ffmpegLoaded && !ffmpegLoading && (
        <div className="px-4 pt-3 max-w-2xl mx-auto w-full">
          <div className="bg-card border border-border rounded-xl p-4 space-y-3 shadow-sm">
            <div className="flex items-start justify-between gap-3">
              <div className="space-y-0.5">
                <h2 className="text-sm font-semibold">Unable to load video engine</h2>
                <p className="text-xs text-muted-foreground">
                  ClipSafe runs FFmpeg directly in your browser and needs to load the WebAssembly core once.
                </p>
              </div>
              <Button onClick={triggerLoad} size="sm" className="gap-1.5 shrink-0">
                <RotateCw className="w-3.5 h-3.5" />
                Retry Engine Load
              </Button>
            </div>
            <ErrorRecoveryBanner error={ffmpegError} />
          </div>
        </div>
      )}
      {children}
    </>
  );
}
