import { useEffect } from 'react';
import { loadFFmpeg } from '@/lib/ffmpeg';

export function FFmpegLoader({ children }: { children: React.ReactNode }) {
  useEffect(() => {
    loadFFmpeg().catch(() => {
      // Background warmup failure is non-fatal; retried on demand when processing starts.
    });
  }, []);

  return <>{children}</>;
}
