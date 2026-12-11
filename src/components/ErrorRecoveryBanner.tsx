import { useState } from 'react';
import { AlertTriangle, ChevronDown } from 'lucide-react';
import type { ClassifiedFFmpegError } from '@/lib/ffmpegErrors';
import { cn } from '@/lib/utils';

interface ErrorRecoveryBannerProps {
  error: ClassifiedFFmpegError;
  titlePrefix?: string;
  defaultExpanded?: boolean;
  className?: string;
}

export function ErrorRecoveryBanner({
  error,
  titlePrefix,
  defaultExpanded = false,
  className,
}: ErrorRecoveryBannerProps) {
  const [expanded, setExpanded] = useState(defaultExpanded);

  const heading = titlePrefix ? `${titlePrefix}: ${error.title}` : error.title;
  const logLines = error.technicalLogs.length > 0 ? error.technicalLogs : [error.rawError];

  return (
    <div
      role="alert"
      className={cn(
        'bg-red-500/10 dark:bg-[#231014] border border-red-500/30 rounded-lg p-3 space-y-2 text-left',
        className
      )}
    >
      <div className="flex items-start gap-2.5">
        <AlertTriangle className="w-4 h-4 text-red-500 dark:text-red-400 shrink-0 mt-0.5" />
        <div className="min-w-0 flex-1">
          <h3 className="text-xs font-semibold text-red-700 dark:text-red-200 leading-snug">
            {heading}
          </h3>
          <p className="text-[11px] text-red-700/80 dark:text-red-200/70 mt-0.5 leading-relaxed">
            {error.suggestion}
          </p>
        </div>
      </div>

      {logLines.length > 0 && (
        <div className="pt-1 border-t border-red-500/15">
          <button
            type="button"
            aria-expanded={expanded}
            onClick={() => setExpanded((prev) => !prev)}
            className="flex items-center justify-between w-full text-[11px] font-medium text-red-700/80 dark:text-red-300/80 hover:text-red-800 dark:hover:text-red-200 transition-colors py-0.5"
          >
            <span>Technical log</span>
            <ChevronDown
              className={cn(
                'w-3.5 h-3.5 transition-transform duration-150',
                expanded && 'rotate-180'
              )}
            />
          </button>

          {expanded && (
            <div className="mt-1.5 bg-black/5 dark:bg-black/35 border border-red-500/15 rounded px-2.5 py-2 font-mono text-[11px] text-red-800/85 dark:text-red-200/80 leading-relaxed max-h-32 overflow-y-auto space-y-0.5 select-text">
              {logLines.map((line, idx) => (
                <div key={idx} className="break-words">
                  {line}
                </div>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
