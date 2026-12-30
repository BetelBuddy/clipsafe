import { useEffect, useCallback } from 'react';
import { VStack } from '@astryxdesign/core/VStack';
import { HStack } from '@astryxdesign/core/HStack';
import { Card } from '@astryxdesign/core/Card';
import { Heading } from '@astryxdesign/core/Heading';
import { Text } from '@astryxdesign/core/Text';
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
          <Card padding={0} className="bg-card border-border rounded-xl p-4 shadow-sm">
            <VStack gap={3}>
              <HStack align="start" justify="between" gap={3}>
                <VStack gap={1}>
                  <Heading level={2} className="text-sm font-semibold">
                    Unable to load video engine
                  </Heading>
                  <Text as="p" className="text-xs text-muted-foreground">
                    ClipSafe runs FFmpeg directly in your browser and needs to load the WebAssembly core once.
                  </Text>
                </VStack>
                <Button onClick={triggerLoad} size="sm" className="gap-1.5 shrink-0">
                  <RotateCw className="w-3.5 h-3.5" />
                  Retry Engine Load
                </Button>
              </HStack>
              <ErrorRecoveryBanner error={ffmpegError} />
            </VStack>
          </Card>
        </div>
      )}
      {children}
    </>
  );
}
