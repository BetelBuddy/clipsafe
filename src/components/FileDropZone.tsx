import { useCallback, useId, useRef, useState, type ReactNode } from 'react';
import { Upload, Film, X, AlertCircle } from 'lucide-react';
import { useShallow } from 'zustand/react/shallow';
import { useVideoStore } from '@/stores/videoStore';
import { formatBytes, formatTime } from '@/lib/formatBytes';
import {
  formatRejectedFilesMessage,
  isFileAccepted,
  partitionAcceptedFiles,
} from '@/lib/fileAccept';
import { Button } from '@/components/ui/button';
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
  const { file, fileUrl, fileDuration, fileWidth, fileHeight, fileSize, fileName, setFile, clearFile } = useVideoStore(
    useShallow((s) => ({
      file: s.file,
      fileUrl: s.fileUrl,
      fileDuration: s.fileDuration,
      fileWidth: s.fileWidth,
      fileHeight: s.fileHeight,
      fileSize: s.fileSize,
      fileName: s.fileName,
      setFile: s.setFile,
      clearFile: s.clearFile,
    })),
  );
  const errorId = useId();
  const [dragging, setDragging] = useState(false);
  const [rejectedError, setRejectedError] = useState<string | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  const isCustomMode = Boolean(onFilesSelected);

  const handleVideoFile = useCallback((f: File) => {
    if (!isFileAccepted(f, accept)) {
      setRejectedError(formatRejectedFilesMessage([f], accept));
      return;
    }
    setRejectedError(null);
    const url = URL.createObjectURL(f);
    const video = document.createElement('video');
    video.preload = 'metadata';
    video.onloadedmetadata = () => {
      setFile(f, {
        url,
        duration: video.duration,
        width: video.videoWidth,
        height: video.videoHeight,
        size: f.size,
        name: f.name,
      });
      onFileLoaded?.(f);
    };
    video.onerror = () => {
      setFile(f, {
        url,
        duration: 0,
        width: 0,
        height: 0,
        size: f.size,
        name: f.name,
      });
      onFileLoaded?.(f);
    };
    video.src = url;
  }, [accept, setFile, onFileLoaded]);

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
      <div className={cn('rounded-2xl bg-card border border-border p-4 shadow-subtle', className)}>
        <div className="flex items-center gap-4">
          <div className="w-36 h-20 rounded-xl overflow-hidden bg-surface-elevated border border-border/60 flex-shrink-0">
            <video src={fileUrl} className="w-full h-full object-cover" muted />
          </div>
          <div className="flex-1 min-w-0">
            <p className="font-medium text-sm text-foreground truncate">{fileName}</p>
            <div className="flex flex-wrap items-center gap-x-3 gap-y-1 mt-1.5 text-xs text-muted-foreground font-mono">
              <span>{formatTime(fileDuration)}</span>
              <span aria-hidden="true" className="text-border">•</span>
              <span>{fileWidth}×{fileHeight}</span>
              <span aria-hidden="true" className="text-border">•</span>
              <span>{formatBytes(fileSize)}</span>
            </div>
          </div>
          <button
            type="button"
            aria-label="Remove video"
            onClick={clearFile}
            className="p-2 rounded-lg text-muted-foreground hover:text-foreground hover:bg-surface-elevated transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 ring-offset-background"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      </div>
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
      <div className="space-y-1">
        <p className={cn('font-semibold text-foreground tracking-tight', compact ? 'text-base' : 'text-lg')}>
          {dragging ? resolvedDragTitle : resolvedTitle}
        </p>
        {resolvedSubtitle && (
          <p className="text-xs sm:text-sm text-muted-foreground">
            {resolvedSubtitle}
          </p>
        )}
      </div>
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
      {rejectedError && (
        <div
          id={errorId}
          role="alert"
          onClick={(e) => e.stopPropagation()}
          className="mt-1 flex items-start gap-2 rounded-lg border border-destructive/40 bg-destructive/10 px-3 py-2 text-left text-xs text-destructive max-w-md"
        >
          <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" aria-hidden="true" />
          <span>{rejectedError}</span>
        </div>
      )}
    </div>
  );
}
