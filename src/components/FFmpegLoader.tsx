import { useCallback, useEffect, useState } from 'react';
import { loadFFmpeg } from '@/lib/ffmpeg';
import { useVideoStore } from '@/stores/videoStore';

export function FFmpegLoader({ children }: { children: React.ReactNode }) {
  const { ffmpegLoaded, ffmpegLoading } = useVideoStore();
  const [loadError, setLoadError] = useState<string | null>(null);

  const initFFmpeg = useCallback(() => {
    setLoadError(null);
    loadFFmpeg().catch((err) => {
      const message = err instanceof Error ? err.message : 'Failed to initialize video engine.';
      setLoadError(message);
    });
  }, []);

  useEffect(() => {
    initFFmpeg();
  }, [initFFmpeg]);

  if (!ffmpegLoaded) {
    return (
      <div className="flex-1 flex flex-col items-center justify-center gap-8 p-12">
        <img src="/logo.png" className="w-48 h-48 object-contain animate-pulse mb-8 dark:hidden" alt="Loading Engine" />
        <img src="/logo-white.png" className="w-48 h-48 object-contain animate-pulse mb-8 hidden dark:block" alt="Loading Engine" />
        <div className="text-center max-w-md">
          {loadError && !ffmpegLoading ? (
            <>
              <p className="font-medium text-lg text-destructive">Failed to load video engine</p>
              <p className="text-sm text-muted-foreground mt-2">{loadError}</p>
              <button
                type="button"
                onClick={initFFmpeg}
                className="mt-4 inline-flex items-center justify-center rounded-md bg-primary px-4 py-2 text-sm font-medium text-primary-foreground hover:bg-primary/90 transition-colors"
              >
                Retry
              </button>
            </>
          ) : (
            <>
              <p className="font-medium text-lg">Loading video engine...</p>
              <p className="text-sm text-muted-foreground mt-2">
                ClipSafe loads a ~35MB video processing engine the first time. It's cached after that — so next time is instant.
              </p>
            </>
          )}
        </div>
      </div>
    );
  }

  return <>{children}</>;
}
