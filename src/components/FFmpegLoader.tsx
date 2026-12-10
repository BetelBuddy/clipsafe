import { useEffect } from 'react';
import { loadFFmpeg } from '@/lib/ffmpeg';
import { useVideoStore } from '@/stores/videoStore';
import { Loader2 } from 'lucide-react';

export function FFmpegLoader({ children }: { children: React.ReactNode }) {
  const { ffmpegLoaded } = useVideoStore();

  useEffect(() => {
    loadFFmpeg();
  }, []);

  if (!ffmpegLoaded) {
    return (
      <div className="flex-1 flex flex-col items-center justify-center gap-5 p-12 min-h-[60vh]">
        <div className="w-14 h-14 rounded-2xl border border-border bg-card shadow-subtle flex items-center justify-center">
          <Loader2 className="w-6 h-6 text-primary animate-spin" />
        </div>
        <div className="text-center max-w-sm space-y-1.5">
          <p className="font-semibold text-base text-foreground">Loading local video engine...</p>
          <p className="text-sm text-muted-foreground leading-relaxed">
            ClipSafe downloads the FFmpeg WebAssembly engine (~35 MB) once and caches it locally for instant offline use.
          </p>
        </div>
      </div>
    );
  }

  return <>{children}</>;
}
