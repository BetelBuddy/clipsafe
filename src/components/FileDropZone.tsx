import { useCallback, useRef, useState } from 'react';
import { Upload, Film, X } from 'lucide-react';
import { useVideoStore } from '@/stores/videoStore';
import { formatBytes, formatTime } from '@/lib/ffmpeg';
import { cn } from '@/lib/utils';

const ACCEPTED = [
  'video/mp4',
  'video/webm',
  'video/quicktime',
  'video/x-matroska',
  'video/x-msvideo',
  'video/x-flv',
  'video/3gpp',
];

interface FileDropZoneProps {
  onFileLoaded?: (file: File) => void;
  compact?: boolean;
  className?: string;
}

export function FileDropZone({ onFileLoaded, compact = false, className }: FileDropZoneProps) {
  const { file, fileUrl, fileDuration, fileWidth, fileHeight, fileSize, fileName, setFile, clearFile } =
    useVideoStore();
  const [dragging, setDragging] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);

  const handleFile = useCallback(
    (f: File) => {
      if (!f.type.startsWith('video/') && !ACCEPTED.some((t) => f.type === t)) return;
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
    },
    [setFile, onFileLoaded]
  );

  const onDrop = useCallback(
    (e: React.DragEvent) => {
      e.preventDefault();
      setDragging(false);
      const f = e.dataTransfer.files[0];
      if (f) handleFile(f);
    },
    [handleFile]
  );

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault();
      inputRef.current?.click();
    }
  };

  if (file && fileUrl && !compact) {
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
            onClick={clearFile}
            aria-label="Remove video"
            className="p-2 rounded-lg text-muted-foreground hover:text-foreground hover:bg-surface-elevated transition-colors"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      </div>
    );
  }

  return (
    <div
      role="button"
      tabIndex={0}
      aria-label="Drop a video file or click to browse"
      onKeyDown={handleKeyDown}
      onDragOver={(e) => {
        e.preventDefault();
        setDragging(true);
      }}
      onDragLeave={() => setDragging(false)}
      onDrop={onDrop}
      onClick={() => inputRef.current?.click()}
      className={cn(
        'group relative rounded-2xl border border-dashed transition-all duration-150 cursor-pointer flex flex-col items-center justify-center text-center focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2',
        compact ? 'min-h-[190px] px-6 py-8 gap-3' : 'min-h-[260px] px-8 py-12 gap-4',
        dragging
          ? 'border-primary bg-primary/[0.04]'
          : 'border-input bg-surface hover:border-primary/60 hover:bg-surface-elevated/70',
        className
      )}
    >
      <input
        ref={inputRef}
        type="file"
        accept="video/*"
        aria-hidden="true"
        tabIndex={-1}
        className="hidden"
        onChange={(e) => {
          const f = e.target.files?.[0];
          if (f) handleFile(f);
        }}
      />
      <div
        className={cn(
          'rounded-2xl border border-border bg-background shadow-subtle flex items-center justify-center transition-transform duration-150 group-hover:scale-[1.03]',
          compact ? 'w-12 h-12' : 'w-14 h-14'
        )}
      >
        {dragging ? (
          <Film className="w-6 h-6 text-primary" />
        ) : (
          <Upload className="w-6 h-6 text-primary" />
        )}
      </div>
      <div className="space-y-1">
        <p className={cn('font-semibold text-foreground tracking-tight', compact ? 'text-base' : 'text-lg')}>
          {dragging ? 'Drop your video to begin' : 'Drop a video here, or click to browse'}
        </p>
        <p className="text-xs sm:text-sm text-muted-foreground">
          MP4, MOV, WebM, MKV, AVI — stays 100% on your device
        </p>
      </div>
    </div>
  );
}
