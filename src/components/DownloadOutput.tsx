import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Card } from '@astryxdesign/core/Card';
import { HStack } from '@astryxdesign/core/HStack';
import { Text } from '@astryxdesign/core/Text';
import { VStack } from '@astryxdesign/core/VStack';
import { useShallow } from 'zustand/react/shallow';
import { useVideoStore } from '@/stores/videoStore';
import { useEditorStore } from '@/stores/editorStore';
import { buildMediaFile } from '@/lib/mediaImport';
import { loadVideoFileIntoStore } from '@/lib/videoStoreLoader';
import { formatBytes, formatTime, getMimeType, triggerDownload } from '@/lib/ffmpeg';
import {
  Download, RotateCcw, CheckCircle2, Film, Loader2, Columns2,
  ArrowRight, ChevronDown, Grid2x2,
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { toast } from 'sonner';
import { cn } from '@/lib/utils';

type CompareMode = 'after' | 'split' | 'before';

const CHAIN_DESTINATIONS = [
  { label: 'Compress', path: '/app/compress' },
  { label: 'Trim', path: '/app/trim' },
  { label: 'Resize', path: '/app/resize' },
  { label: 'Auto-Reframe', path: '/app/auto-reframe' },
  { label: 'Burn Subtitles', path: '/app/subtitles' },
  { label: 'Convert', path: '/app/convert' },
  { label: 'Audio Extract', path: '/app/audio' },
] as const;

function formatProcessingDuration(ms: number): string {
  if (ms < 1000) return `${ms} ms`;
  return `${(ms / 1000).toFixed(1)}s`;
}

export function DownloadOutput() {
  const { fileUrl, outputUrl, outputSize, outputFileName, outputDuration, outputFramePreviews, outputFrameCount, outputProcessingMs, fileSize, fileDuration, resetOutput } = useVideoStore(
    useShallow((s) => ({
      fileUrl: s.fileUrl,
      outputUrl: s.outputUrl,
      outputSize: s.outputSize,
      outputFileName: s.outputFileName,
      outputDuration: s.outputDuration,
      outputFramePreviews: s.outputFramePreviews,
      outputFrameCount: s.outputFrameCount,
      outputProcessingMs: s.outputProcessingMs,
      fileSize: s.fileSize,
      fileDuration: s.fileDuration,
      resetOutput: s.resetOutput,
    })),
  );
  const navigate = useNavigate();
  const [openingEditor, setOpeningEditor] = useState(false);
  const [chainingTool, setChainingTool] = useState(false);
  const [compareMode, setCompareMode] = useState<CompareMode>('after');

  if (!outputUrl) return null;

  const mime = getMimeType(outputFileName);
  const isVideo = mime.startsWith('video/');
  const isAudio = mime.startsWith('audio/');
  const isImage = mime.startsWith('image/');
  const isZip = mime === 'application/zip';
  const canOpenInEditor = isVideo || isAudio || isImage;
  const canCompare = Boolean(fileUrl) && (isVideo || isImage);

  const sizeDeltaPct = fileSize > 0 ? Math.round(((outputSize - fileSize) / fileSize) * 100) : 0;

  const handleOpenInEditor = async () => {
    if (!outputUrl || !canOpenInEditor) return;
    setOpeningEditor(true);
    try {
      const resp = await fetch(outputUrl);
      const blob = await resp.blob();
      const file = new File([blob], outputFileName || 'output.mp4', { type: mime });
      const mediaFile = await buildMediaFile(file);
      useEditorStore.getState().importAndAddToTimeline(mediaFile);
      navigate('/editor');
    } finally {
      setOpeningEditor(false);
    }
  };

  const handleChainToTool = async (targetPath: string) => {
    if (!outputUrl || !canOpenInEditor || chainingTool) return;
    setChainingTool(true);
    try {
      const resp = await fetch(outputUrl);
      const blob = await resp.blob();
      const file = new File([blob], outputFileName || 'output.mp4', { type: mime });
      await loadVideoFileIntoStore(file);
      navigate(targetPath);
    } catch {
      toast.error('Could not hand off the processed file to the next tool.');
    } finally {
      setChainingTool(false);
    }
  };

  return (
    <Card padding={6} className="rounded-2xl border border-border bg-card shadow-subtle">
      <VStack gap={5}>
        <HStack align="center" justify="between" wrap="wrap" gap={2}>
          <HStack align="center" gap={2} className="text-emerald-700 dark:text-emerald-400">
            <CheckCircle2 className="w-5 h-5 flex-shrink-0" aria-hidden="true" />
            <Text weight="semibold" size="base" color="inherit">
              {isZip && outputFrameCount > 0
                ? `Done — extracted ${outputFrameCount} frames into ZIP`
                : 'Done — your file is ready'}
            </Text>
          </HStack>
          <HStack align="center" wrap="wrap" gap={2}>
            {canCompare && (
              <div
                role="group"
                aria-label="Before and after comparison view"
                className="inline-flex items-center rounded-lg border border-border bg-muted/40 p-0.5 text-xs"
              >
                {(
                  [
                    { id: 'after', label: 'Processed' },
                    { id: 'split', label: 'Side-by-Side' },
                    { id: 'before', label: 'Original' },
                  ] as const
                ).map((mode) => (
                  <button
                    key={mode.id}
                    type="button"
                    aria-pressed={compareMode === mode.id}
                    onClick={() => setCompareMode(mode.id)}
                    className={cn(
                      'px-2.5 py-1 rounded-md font-medium transition-colors inline-flex items-center gap-1',
                      compareMode === mode.id
                        ? 'bg-background text-foreground shadow-sm'
                        : 'text-muted-foreground hover:text-foreground'
                    )}
                  >
                    {mode.id === 'split' && <Columns2 className="w-3 h-3" aria-hidden="true" />}
                    {mode.label}
                  </button>
                ))}
              </div>
            )}
            <Text size="xsm" color="secondary" className="text-xs font-mono text-muted-foreground">
              {outputFileName}
            </Text>
          </HStack>
        </HStack>

      {/* Inline Output Preview / Before-After Comparison */}
      {isVideo && compareMode === 'split' && fileUrl ? (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
          <div className="rounded-xl overflow-hidden border border-border bg-background">
            <div className="px-3 py-1.5 text-[11px] font-medium text-muted-foreground border-b border-border/60 bg-muted/30">
              Original
            </div>
            <video src={fileUrl} controls className="w-full max-h-64 object-contain" aria-label="Original video preview" />
          </div>
          <div className="rounded-xl overflow-hidden border border-primary/40 bg-background">
            <div className="px-3 py-1.5 text-[11px] font-medium text-primary border-b border-border/60 bg-primary/5">
              Processed
            </div>
            <video src={outputUrl} controls className="w-full max-h-64 object-contain" aria-label="Processed video preview" />
          </div>
        </div>
      ) : isVideo && compareMode === 'before' && fileUrl ? (
        <div className="rounded-xl overflow-hidden border border-border bg-background">
          <div className="px-3 py-1.5 text-[11px] font-medium text-muted-foreground border-b border-border/60 bg-muted/30">
            Original
          </div>
          <video src={fileUrl} controls className="w-full max-h-72 object-contain" aria-label="Original video preview" />
        </div>
      ) : isVideo ? (
        <div className="rounded-xl overflow-hidden border border-border bg-background">
          <video src={outputUrl} controls className="w-full max-h-72 object-contain" aria-label="Processed video preview" />
        </div>
      ) : null}

      {isAudio && (
        <div className="rounded-xl border border-border bg-background p-3">
          <audio src={outputUrl} controls className="w-full" />
        </div>
      )}

      {isImage && compareMode === 'split' && fileUrl ? (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
          <div className="rounded-xl overflow-hidden border border-border bg-background flex flex-col">
            <div className="px-3 py-1.5 text-[11px] font-medium text-muted-foreground border-b border-border/60 bg-muted/30">
              Original
            </div>
            <video src={fileUrl} controls className="w-full max-h-64 object-contain" aria-label="Original video preview" />
          </div>
          <div className="rounded-xl overflow-hidden border border-primary/40 bg-background flex flex-col">
            <div className="px-3 py-1.5 text-[11px] font-medium text-primary border-b border-border/60 bg-primary/5">
              Processed
            </div>
            <div className="flex justify-center p-2">
              <img src={outputUrl} alt={outputFileName} className="max-h-64 object-contain rounded" />
            </div>
          </div>
        </div>
      ) : isImage && compareMode === 'before' && fileUrl ? (
        <div className="rounded-xl overflow-hidden border border-border bg-background">
          <div className="px-3 py-1.5 text-[11px] font-medium text-muted-foreground border-b border-border/60 bg-muted/30">
            Original
          </div>
          <video src={fileUrl} controls className="w-full max-h-72 object-contain" aria-label="Original video preview" />
        </div>
      ) : isImage ? (
        <div className="rounded-xl overflow-hidden border border-border bg-background flex justify-center p-2">
          <img src={outputUrl} alt={outputFileName} className="max-h-72 object-contain rounded" />
        </div>
      ) : null}

      {isZip && outputFramePreviews.length > 0 && (
        <div className="space-y-2">
          <p className="text-xs text-muted-foreground">
            Preview ({outputFramePreviews.length} of {outputFrameCount} frames)
          </p>
          <div className="grid grid-cols-3 sm:grid-cols-4 md:grid-cols-6 gap-2">
            {outputFramePreviews.map((src, idx) => (
              <div key={idx} className="rounded-lg overflow-hidden border border-border bg-background aspect-video">
                <img src={src} alt={`Frame ${idx + 1}`} className="w-full h-full object-cover" />
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Before / After Comparison Stats */}
      <div className="grid grid-cols-2 sm:grid-cols-5 gap-3 text-sm bg-surface-elevated rounded-xl p-3 border border-border/60">
        <div>
          <span className="text-xs text-muted-foreground block">Original Size</span>
          <span className="font-mono font-medium">{formatBytes(fileSize)}</span>
        </div>
        <div>
          <span className="text-xs text-muted-foreground block">Output Size</span>
          <span className="font-mono font-medium">{formatBytes(outputSize)}</span>
          {fileSize > 0 && (
            <span className={`ml-1.5 text-xs font-medium ${sizeDeltaPct <= 0 ? 'text-emerald-700 dark:text-emerald-400' : 'text-amber-600 dark:text-amber-400'}`}>
              ({sizeDeltaPct <= 0 ? `${Math.abs(sizeDeltaPct)}% smaller` : `+${sizeDeltaPct}%`})
            </span>
          )}
        </div>
        {fileDuration > 0 && (
          <div>
            <span className="text-xs text-muted-foreground block">Original Duration</span>
            <span className="font-mono font-medium">{formatTime(fileDuration)}</span>
          </div>
        )}
        {outputDuration !== null && outputDuration > 0 && (
          <div>
            <span className="text-xs text-muted-foreground block">Output Duration</span>
            <span className="font-mono font-medium">{formatTime(outputDuration)}</span>
          </div>
        )}
        {outputProcessingMs !== null && outputProcessingMs >= 0 && (
          <div>
            <span className="text-xs text-muted-foreground block">Processing Time</span>
            <span className="font-mono font-medium">{formatProcessingDuration(outputProcessingMs)}</span>
          </div>
        )}
      </div>

      {/* Actions */}
      <HStack wrap="wrap" gap={3}>
        <Button
          onClick={() => triggerDownload(outputUrl, outputFileName)}
          size="lg"
          className="flex-1 min-w-[160px]"
        >
          <Download className="w-4 h-4" aria-hidden="true" />
          Download {outputFileName}
        </Button>

        {canOpenInEditor && (
          <Button
            variant="secondary"
            size="lg"
            onClick={handleOpenInEditor}
            disabled={openingEditor || chainingTool}
            className="min-w-[160px]"
          >
            {openingEditor ? (
              <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />
            ) : (
              <Film className="w-4 h-4" aria-hidden="true" />
            )}
            Open Result in Editor
          </Button>
        )}

        {canOpenInEditor && (
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button
                variant="outline"
                size="lg"
                disabled={chainingTool || openingEditor}
                className="min-w-[160px] gap-1.5"
              >
                {chainingTool ? (
                  <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />
                ) : (
                  <ArrowRight className="w-4 h-4" aria-hidden="true" />
                )}
                <span>Continue in Tool...</span>
                <ChevronDown className="w-3.5 h-3.5 opacity-70" aria-hidden="true" />
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" className="w-52">
              <DropdownMenuLabel className="text-xs">Send output to tool</DropdownMenuLabel>
              <DropdownMenuSeparator />
              {CHAIN_DESTINATIONS.map((dest) => (
                <DropdownMenuItem
                  key={dest.path}
                  onSelect={() => {
                    void handleChainToTool(dest.path);
                  }}
                >
                  <ArrowRight className="w-3.5 h-3.5 mr-2 text-muted-foreground" aria-hidden="true" />
                  <span>{dest.label}</span>
                </DropdownMenuItem>
              ))}
              <DropdownMenuSeparator />
              <DropdownMenuItem
                onSelect={() => {
                  void handleChainToTool('/tools');
                }}
              >
                <Grid2x2 className="w-3.5 h-3.5 mr-2 text-muted-foreground" aria-hidden="true" />
                <span>All Tools</span>
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
        )}

        <Button variant="outline" size="lg" onClick={resetOutput}>
          <RotateCcw className="w-4 h-4" aria-hidden="true" />
          Process Again
        </Button>
      </HStack>
      </VStack>
    </Card>
  );
}
