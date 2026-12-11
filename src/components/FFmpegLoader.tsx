import { useEffect, useState, useCallback } from 'react';
import { loadFFmpeg } from '@/lib/ffmpeg';
import { useVideoStore } from '@/stores/videoStore';
import { ErrorRecoveryBanner } from '@/components/ErrorRecoveryBanner';
import { Button } from '@/components/ui/button';
import { RotateCw } from 'lucide-react';

export function FFmpegLoader({ children }: { children: React.ReactNode }) {
  const { ffmpegLoaded, ffmpegLoading, ffmpegError } = useVideoStore();
  const [hasLoadedOnce, setHasLoadedOnce] = useState(ffmpegLoaded);

  useEffect(() => {
    if (ffmpegLoaded) {
      setHasLoadedOnce(true);
    }
  }, [ffmpegLoaded]);

  const triggerLoad = useCallback(() => {
    Promise.resolve(loadFFmpeg()).catch(() => {
      // Error state is recorded in videoStore.ffmpegError
    });
  }, []);

  useEffect(() => {
    if (!hasLoadedOnce && !ffmpegLoaded && !ffmpegLoading && !ffmpegError) {
      triggerLoad();
    }
  }, [hasLoadedOnce, ffmpegLoaded, ffmpegLoading, ffmpegError, triggerLoad]);

  if (!hasLoadedOnce && !ffmpegLoaded) {
    if (ffmpegError && !ffmpegLoading) {
      return (
        <div className="flex-1 flex flex-col items-center justify-center p-6 md:p-12">
          <div className="w-full max-w-md bg-card border border-border rounded-xl p-6 space-y-4 shadow-cinematic">
            <div className="space-y-1">
              <h2 className="text-base font-semibold">Unable to load video engine</h2>
              <p className="text-xs text-muted-foreground">
                ClipSafe runs FFmpeg directly in your browser and needs to download the ~35MB WebAssembly core once.
              </p>
            </div>

            <ErrorRecoveryBanner error={ffmpegError} />

            <Button onClick={triggerLoad} className="w-full gap-2">
              <RotateCw className="w-4 h-4" />
              Retry Engine Load
            </Button>
          </div>
        </div>
      );
    }

    return (
      <div className="flex-1 flex flex-col items-center justify-center gap-8 p-12">
        <img src="/logo.png" className="w-48 h-48 object-contain animate-pulse mb-8 dark:hidden" alt="Loading Engine" />
        <img src="/logo-white.png" className="w-48 h-48 object-contain animate-pulse mb-8 hidden dark:block" alt="Loading Engine" />
        <div className="text-center max-w-md">
          <p className="font-medium text-lg">Loading video engine...</p>
          <p className="text-sm text-muted-foreground mt-2">
            ClipSafe loads a ~35MB video processing engine the first time. It's cached after that — so next time is instant.
          </p>
        </div>
      </div>
    );
  }

  return <>{children}</>;
}
