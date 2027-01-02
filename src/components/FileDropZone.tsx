import { useCallback, useId, useRef, useState, type ReactNode } from 'react';
import { Card } from '@astryxdesign/core/Card';
import { HStack } from '@astryxdesign/core/HStack';
import { Text } from '@astryxdesign/core/Text';
import { VStack } from '@astryxdesign/core/VStack';
import { Upload, Film, X, AlertCircle, RefreshCw, Sparkles, Loader2 } from 'lucide-react';
import { useShallow } from 'zustand/react/shallow';
import { useVideoStore } from '@/stores/videoStore';
import { loadVideoFileIntoStore } from '@/lib/videoStoreLoader';
import { formatBytes, formatTime } from '@/lib/formatBytes';
import {
  formatRejectedFilesMessage,
  isFileAccepted,
  partitionAcceptedFiles,
} from '@/lib/fileAccept';
import { MediaGuardBanner } from '@/components/MediaGuardBanner';
import { Button, IconButton } from '@/components/ui/button';
import { cn } from '@/lib/utils';

function toFileList(files: File[]): FileList {
  if (typeof DataTransfer !== 'undefined') {
    const dt = new DataTransfer();
    for (const f of files) {
      dt.items.add(f);
    }
    return dt.files;
  }
  const list: Record<number | string, unknown> = {
    length: files.length,
    item: (index: number) => files[index] ?? null,
    [Symbol.iterator]: () => files[Symbol.iterator](),
  };
  files.forEach((f, i) => {
    list[i] = f;
  });
  return list as unknown as FileList;
}

export interface FileDropZoneProps {
  accept?: string;
  multiple?: boolean;
  onFilesSelected?: (files: FileList) => void;
  onFileLoaded?: (file: File) => void;
  title?: string;
  dragTitle?: string;
  subtitle?: string;
  buttonLabel?: string;
  compact?: boolean;
  icon?: ReactNode;
  className?: string;
}

export function FileDropZone({
  accept = 'video/*',
  multiple = false,
  onFilesSelected,
  onFileLoaded,
  title,
  dragTitle,
  subtitle,
  buttonLabel,
  compact = false,
  icon,
  className,
}: FileDropZoneProps = {}) {
  const {
    file,
    fileUrl,
    fileDuration,
    fileWidth,
    fileHeight,
    fileSize,
    fileName,
    fileDecodeFailed,
    clearFile,
  } = useVideoStore(
    useShallow((s) => ({
      file: s.file,
      fileUrl: s.fileUrl,
      fileDuration: s.fileDuration,
      fileWidth: s.fileWidth,
      fileHeight: s.fileHeight,
      fileSize: s.fileSize,
      fileName: s.fileName,
      fileDecodeFailed: s.fileDecodeFailed,
      clearFile: s.clearFile,
    })),
  );
  const errorId = useId();
  const [dragging, setDragging] = useState(false);
  const [rejectedError, setRejectedError] = useState<string | null>(null);
  const [loadingSample, setLoadingSample] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);

  const isCustomMode = Boolean(onFilesSelected);

  const handleVideoFile = useCallback((f: File) => {
    if (!isFileAccepted(f, accept)) {
      setRejectedError(formatRejectedFilesMessage([f], accept));
      return;
    }
    setRejectedError(null);
    void loadVideoFileIntoStore(f, { onFileLoaded });
  }, [accept, onFileLoaded]);

  const handleTrySampleVideo = useCallback(async () => {
    if (loadingSample) return;
    setLoadingSample(true);
    setRejectedError(null);
    try {
      const { generateSampleVideoFile } = await import('@/lib/sampleMedia');
      const sampleFile = await generateSampleVideoFile();
      await loadVideoFileIntoStore(sampleFile, { onFileLoaded });
    } catch {
      setRejectedError('Could not generate the offline sample video in this browser.');
    } finally {
      setLoadingSample(false);
    }
  }, [loadingSample, onFileLoaded]);

  const handleFileList = useCallback((fileList: FileList | null) => {
    if (!fileList || fileList.length === 0) return;
    if (onFilesSelected) {
      const { accepted, rejected } = partitionAcceptedFiles(fileList, accept);
      if (rejected.length > 0) {
        setRejectedError(formatRejectedFilesMessage(rejected, accept));
      } else {
        setRejectedError(null);
      }
      if (accepted.length > 0) {
        onFilesSelected(rejected.length === 0 ? fileList : toFileList(accepted));
      }
      return;
    }
    const f = fileList[0];
    if (f) handleVideoFile(f);
  }, [accept, onFilesSelected, handleVideoFile]);

  const onDrop = useCallback((e: React.DragEvent) => {
    e.preventDefault();
    setDragging(false);
    handleFileList(e.dataTransfer.files);
  }, [handleFileList]);

  const openFilePicker = useCallback(() => {
    inputRef.current?.click();
  }, []);

  if (!isCustomMode && !compact && file && fileUrl) {
    return (
      <VStack gap={3} className={className}>
        <Card padding={4} className="rounded-2xl bg-card border border-border shadow-subtle">
          <input
            ref={inputRef}
            type="file"
            accept={accept}
            tabIndex={-1}
            aria-hidden="true"
            className="hidden"
            onChange={(e) => {
              handleFileList(e.target.files);
              e.currentTarget.value = '';
            }}
          />
          <HStack align="center" gap={4} wrap="wrap" className="sm:flex-nowrap">
            <div className="w-36 h-20 rounded-xl overflow-hidden bg-surface-elevated border border-border/60 flex-shrink-0">
              <video src={fileUrl} className="w-full h-full object-cover" muted />
            </div>
            <VStack gap={1.5} className="flex-1 min-w-0">
              <Text as="p" weight="medium" size="sm" color="inherit" className="text-foreground truncate">
                {fileName}
              </Text>
              <HStack align="center" wrap="wrap" gap={2} className="text-xs text-muted-foreground font-mono">
                <span>{formatTime(fileDuration)}</span>
                <span aria-hidden="true" className="text-border">•</span>
                <span>{fileWidth}×{fileHeight}</span>
                <span aria-hidden="true" className="text-border">•</span>
                <span>{formatBytes(fileSize)}</span>
              </HStack>
            </VStack>
            <HStack align="center" gap={1.5} className="shrink-0">
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={openFilePicker}
                className="h-8 gap-1.5 text-xs"
              >
                <RefreshCw className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Replace File</span>
              </Button>
              <IconButton
                type="button"
                variant="ghost"
                aria-label="Remove video"
                title="Clear file"
                onClick={clearFile}
                className="min-h-6 min-w-6 h-8 w-8 p-2 rounded-lg text-muted-foreground hover:text-foreground hover:bg-surface-elevated"
              >
                <X className="w-4 h-4" aria-hidden="true" />
              </IconButton>
            </HStack>
          </HStack>
          {rejectedError && (
            <HStack
              id={errorId}
              role="alert"
              align="start"
              gap={2}
              className="mt-3 rounded-lg border border-destructive/40 bg-destructive/10 px-3 py-2 text-left text-xs text-destructive"
            >
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" aria-hidden="true" />
              <span>{rejectedError}</span>
            </HStack>
          )}
        </Card>
        <MediaGuardBanner file={file} decodeFailed={fileDecodeFailed} />
      </VStack>
    );
  }

  const resolvedTitle = title ?? 'Drop a video or click to browse';
  const resolvedDragTitle = dragTitle ?? (isCustomMode ? 'Drop your file here' : 'Drop your video here');
  const resolvedSubtitle = subtitle !== undefined
    ? subtitle
    : (!isCustomMode && !compact ? 'MP4, MOV, AVI, MKV, WebM, FLV and more' : undefined);
  const resolvedButtonLabel = buttonLabel ?? 'Choose Video';
  const buttonIcon = icon ?? (accept.includes('video') ? <Film className="w-4 h-4" aria-hidden="true" /> : <Upload className="w-4 h-4" aria-hidden="true" />);

  return (
    <div
      className={cn(
        'group relative rounded-2xl border border-dashed transition-all duration-150 cursor-pointer flex flex-col items-center justify-center text-center',
        compact ? 'min-h-[190px] px-6 py-8 gap-3' : 'min-h-[260px] px-8 py-12 gap-4',
        dragging
          ? 'border-primary bg-primary/[0.04]'
          : 'border-input bg-surface hover:border-primary/60 hover:bg-surface-elevated/70',
        className,
      )}
      onDragOver={(e) => { e.preventDefault(); setDragging(true); }}
      onDragLeave={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget as Node)) {
          setDragging(false);
        }
      }}
      onDrop={onDrop}
      onClick={openFilePicker}
    >
      <input
        ref={inputRef}
        type="file"
        accept={accept}
        multiple={multiple}
        tabIndex={-1}
        aria-hidden="true"
        className="hidden"
        onClick={(e) => e.stopPropagation()}
        onChange={(e) => {
          handleFileList(e.target.files);
          e.currentTarget.value = '';
        }}
      />
      <div
        className={cn(
          'rounded-2xl border border-border bg-background shadow-subtle flex items-center justify-center transition-transform duration-150 group-hover:scale-[1.03]',
          compact ? 'w-12 h-12' : 'w-14 h-14',
        )}
      >
        {dragging ? (
          <Film className="w-6 h-6 text-primary" aria-hidden="true" />
        ) : (
          <Upload className="w-6 h-6 text-primary" aria-hidden="true" />
        )}
      </div>
      <VStack align="center" gap={1}>
        <Text
          as="p"
          weight="semibold"
          color="inherit"
          justify="center"
          className={cn('text-foreground tracking-tight', compact ? 'text-base' : 'text-lg')}
        >
          {dragging ? resolvedDragTitle : resolvedTitle}
        </Text>
        {resolvedSubtitle && (
          <Text as="p" size="xsm" color="secondary" justify="center" className="text-xs sm:text-sm text-muted-foreground">
            {resolvedSubtitle}
          </Text>
        )}
      </VStack>
      <HStack align="center" justify="center" wrap="wrap" gap={2}>
        <Button
          type="button"
          variant="outline"
          size={compact ? 'sm' : 'default'}
          className="gap-2"
          aria-invalid={rejectedError ? 'true' : undefined}
          aria-describedby={rejectedError ? errorId : undefined}
          onClick={(e) => {
            e.stopPropagation();
            openFilePicker();
          }}
        >
          {buttonIcon}
          <span>{resolvedButtonLabel}</span>
        </Button>
        {!isCustomMode && accept.toLowerCase().includes('video') && (
          <Button
            type="button"
            variant="ghost"
            size={compact ? 'sm' : 'default'}
            disabled={loadingSample}
            className="gap-1.5 text-muted-foreground hover:text-foreground"
            onClick={(e) => {
              e.stopPropagation();
              void handleTrySampleVideo();
            }}
          >
            {loadingSample ? (
              <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />
            ) : (
              <Sparkles className="w-4 h-4" aria-hidden="true" />
            )}
            <span>{loadingSample ? 'Creating Sample...' : 'Try with Sample Video'}</span>
          </Button>
        )}
      </HStack>
      {rejectedError && (
        <HStack
          id={errorId}
          role="alert"
          align="start"
          gap={2}
          onClick={(e) => e.stopPropagation()}
          className="mt-1 rounded-lg border border-destructive/40 bg-destructive/10 px-3 py-2 text-left text-xs text-destructive max-w-md"
        >
          <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" aria-hidden="true" />
          <span>{rejectedError}</span>
        </HStack>
      )}
    </div>
  );
}
