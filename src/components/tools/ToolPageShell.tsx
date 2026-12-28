import type { ReactNode } from 'react';
import { FileDropZone } from '@/components/FileDropZone';
import { ProcessingOverlay } from '@/components/ProcessingOverlay';
import { DownloadOutput } from '@/components/DownloadOutput';
import { useVideoStore } from '@/stores/videoStore';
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
  showProcessingOverlay = true,
  showDownloadOutput = true,
  hideHeader = false,
  badge,
  headerAction,
}: ToolPageShellProps) {
  const file = useVideoStore((s) => s.file);
  const outputUrl = useVideoStore((s) => s.outputUrl);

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

      {children}

      {showDownloadOutput && outputUrl && <DownloadOutput />}
      {showProcessingOverlay && <ProcessingOverlay />}
    </div>
  );
}
