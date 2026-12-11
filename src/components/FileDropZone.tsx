import { useCallback, useRef, useState, type ReactNode } from 'react';
import { Upload, Film, X } from 'lucide-react';
import { useVideoStore } from '@/stores/videoStore';
import { formatBytes, formatTime } from '@/lib/ffmpeg';
import { Button } from '@/components/ui/button';
import { cn } from '@/lib/utils';
import { motion } from 'framer-motion';

const ACCEPTED = ['video/mp4', 'video/webm', 'video/quicktime', 'video/x-matroska', 'video/x-msvideo', 'video/x-flv', 'video/3gpp'];

export interface FileDropZoneProps {
  accept?: string;
  multiple?: boolean;
  onFilesSelected?: (files: FileList) => void;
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
  title,
  dragTitle,
  subtitle,
  buttonLabel,
  compact = false,
  icon,
  className,
}: FileDropZoneProps = {}) {
  const { file, fileUrl, fileDuration, fileWidth, fileHeight, fileSize, fileName, setFile, clearFile } = useVideoStore();
  const [dragging, setDragging] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);

  const isCustomMode = Boolean(onFilesSelected);

  const handleVideoFile = useCallback((f: File) => {
    if (!f.type.startsWith('video/') && !ACCEPTED.some(t => f.type === t)) return;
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
    };
    video.src = url;
  }, [setFile]);

  const handleFileList = useCallback((fileList: FileList | null) => {
    if (!fileList || fileList.length === 0) return;
    if (onFilesSelected) {
      onFilesSelected(fileList);
      return;
    }
    const f = fileList[0];
    if (f) handleVideoFile(f);
  }, [onFilesSelected, handleVideoFile]);

  const onDrop = useCallback((e: React.DragEvent) => {
    e.preventDefault();
    setDragging(false);
    handleFileList(e.dataTransfer.files);
  }, [handleFileList]);

  const openFilePicker = useCallback(() => {
    inputRef.current?.click();
  }, []);

  if (!isCustomMode && file && fileUrl) {
    return (
      <div className="rounded-lg bg-card border border-border p-4">
        <div className="flex items-start gap-4">
          <div className="w-40 h-24 rounded-md overflow-hidden bg-muted flex-shrink-0">
            <video src={fileUrl} className="w-full h-full object-cover" muted />
          </div>
          <div className="flex-1 min-w-0">
            <p className="font-medium truncate">{fileName}</p>
            <div className="flex gap-4 mt-1 text-sm text-muted-foreground font-mono">
              <span>{formatTime(fileDuration)}</span>
              <span>{fileWidth}×{fileHeight}</span>
              <span>{formatBytes(fileSize)}</span>
            </div>
          </div>
          <button
            type="button"
            aria-label="Remove video"
            onClick={clearFile}
            className="p-2 rounded-md hover:bg-surface-hover text-muted-foreground hover:text-foreground transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 ring-offset-background"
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
    <motion.div
      initial={{ opacity: 0, y: 8 }}
      animate={{ opacity: 1, y: 0 }}
      className={cn(
        'relative rounded-lg border-2 border-dashed transition-colors cursor-pointer flex flex-col items-center justify-center text-center',
        compact ? 'gap-2.5 p-5' : 'min-h-[280px] gap-4 p-8',
        dragging ? 'border-primary bg-primary/5' : 'border-border hover:border-muted-foreground',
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
      <div className={cn(
        'rounded-full bg-surface-elevated flex items-center justify-center',
        compact ? 'w-10 h-10' : 'w-16 h-16',
      )}>
        {dragging ? (
          <Film className={cn(compact ? 'w-5 h-5' : 'w-8 h-8', 'text-primary')} aria-hidden="true" />
        ) : (
          <Upload className={cn(compact ? 'w-5 h-5' : 'w-8 h-8', 'text-muted-foreground')} aria-hidden="true" />
        )}
      </div>
      <div>
        <p className={cn('font-medium', compact ? 'text-sm' : 'text-lg')}>
          {dragging ? resolvedDragTitle : resolvedTitle}
        </p>
        {resolvedSubtitle && (
          <p className={cn('text-muted-foreground mt-1', compact ? 'text-xs' : 'text-sm')}>
            {resolvedSubtitle}
          </p>
        )}
      </div>
      <Button
        type="button"
        variant="outline"
        size={compact ? 'sm' : 'default'}
        className="gap-2"
        onClick={(e) => {
          e.stopPropagation();
          openFilePicker();
        }}
      >
        {buttonIcon}
        <span>{resolvedButtonLabel}</span>
      </Button>
    </motion.div>
  );
}
