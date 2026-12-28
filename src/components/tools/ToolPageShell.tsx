import { useRef, type ReactNode } from 'react';
import { RefreshCw, X } from 'lucide-react';
import { useShallow } from 'zustand/react/shallow';
import { FileDropZone } from '@/components/FileDropZone';
import { MediaGuardBanner } from '@/components/MediaGuardBanner';
import { ProcessingOverlay } from '@/components/ProcessingOverlay';
import { DownloadOutput } from '@/components/DownloadOutput';
import { Button } from '@/components/ui/button';
import { useVideoStore } from '@/stores/videoStore';
import { loadVideoFileIntoStore } from '@/lib/videoStoreLoader';
import { formatBytes } from '@/lib/formatBytes';
import { cn } from '@/lib/utils';

const MAX_WIDTH_CLASSES = {
  '3xl': 'max-w-3xl',
  '4xl': 'max-w-4xl',
  '5xl': 'max-w-5xl',
  '6xl': 'max-w-6xl',
  '7xl': 'max-w-7xl',
} as const;

export interface ToolPageShellProps {
  title: string;
  description: string;
  children: ReactNode;
  maxWidth?: keyof typeof MAX_WIDTH_CLASSES;
  subtitleSize?: 'sm' | 'base';
  dropZone?: 'always' | 'when-empty' | 'none';
  /** Render a compact Replace/Clear bar when dropZone="when-empty" and a file is loaded. */
  showLoadedFileBar?: boolean;
  showProcessingOverlay?: boolean;
  showDownloadOutput?: boolean;
  hideHeader?: boolean;
  badge?: string;
  headerAction?: ReactNode;
}

export function ToolPageShell({
  title,
  description,
  children,
  maxWidth = '4xl',
  subtitleSize = 'sm',
  dropZone = 'always',
  showLoadedFileBar = false,
  showProcessingOverlay = true,
  showDownloadOutput = true,
  hideHeader = false,
  badge,
  headerAction,
}: ToolPageShellProps) {
  const { file, fileName, fileSize, fileDecodeFailed, outputUrl, clearFile } = useVideoStore(
    useShallow((s) => ({
      file: s.file,
      fileName: s.fileName,
      fileSize: s.fileSize,
      fileDecodeFailed: s.fileDecodeFailed,
      outputUrl: s.outputUrl,
      clearFile: s.clearFile,
    })),
  );
  const replaceInputRef = useRef<HTMLInputElement>(null);

  const subtitleClass =
    subtitleSize === 'sm'
      ? 'text-sm text-muted-foreground mt-1'
      : 'text-muted-foreground mt-1';

  const titleNode = badge ? (
    <div className="flex flex-wrap items-center gap-2 min-w-0">
      <h1 className="text-2xl font-bold break-words">{title}</h1>
      <span className="text-xs px-2 py-0.5 rounded-full bg-primary/15 text-primary font-medium shrink-0">
        {badge}
      </span>
    </div>
  ) : (
    <h1 className="text-2xl font-bold break-words">{title}</h1>
  );

  return (
    <div className={cn('relative mx-auto w-full min-w-0 space-y-6', MAX_WIDTH_CLASSES[maxWidth])}>
      {!hideHeader &&
        (headerAction ? (
          <div className="flex items-start justify-between gap-4 flex-wrap">
            <div>
              {titleNode}
              <p className={subtitleClass}>{description}</p>
            </div>
            {headerAction}
          </div>
        ) : (
          <div>
            {titleNode}
            <p className={subtitleClass}>{description}</p>
          </div>
        ))}

      {dropZone === 'always' && <FileDropZone />}
      {dropZone === 'when-empty' && !file && <FileDropZone />}
      {dropZone === 'when-empty' && file && showLoadedFileBar && (
        <div className="space-y-2.5">
          <div className="flex items-center justify-between gap-3 flex-wrap rounded-xl border border-border bg-card px-3.5 py-2.5 text-xs">
            <div className="flex items-center gap-2 min-w-0">
              <span className="font-mono font-medium text-foreground truncate">{fileName}</span>
              <span className="text-muted-foreground font-mono shrink-0">({formatBytes(fileSize)})</span>
            </div>
            <div className="flex items-center gap-1.5 shrink-0">
              <input
                ref={replaceInputRef}
                type="file"
                accept="video/*"
                tabIndex={-1}
                aria-hidden="true"
                className="hidden"
                onChange={(e) => {
                  const next = e.target.files?.[0];
                  if (next) void loadVideoFileIntoStore(next);
                  e.currentTarget.value = '';
                }}
              />
              <Button
                type="button"
                variant="outline"
                size="sm"
                className="h-7 px-2.5 text-xs gap-1.5"
                onClick={() => replaceInputRef.current?.click()}
              >
                <RefreshCw className="w-3 h-3" aria-hidden="true" />
                <span>Replace File</span>
              </Button>
              <Button
                type="button"
                variant="ghost"
                size="sm"
                className="h-7 px-2 text-xs gap-1 text-muted-foreground hover:text-foreground"
                onClick={clearFile}
              >
                <X className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Clear</span>
              </Button>
            </div>
          </div>
          <MediaGuardBanner file={file} decodeFailed={fileDecodeFailed} />
        </div>
      )}

      {children}

      {showDownloadOutput && outputUrl && <DownloadOutput />}
      {showProcessingOverlay && <ProcessingOverlay />}
    </div>
  );
}
