import { useState } from 'react';
import { Divider } from '@astryxdesign/core/Divider';
import { HStack } from '@astryxdesign/core/HStack';
import { Heading } from '@astryxdesign/core/Heading';
import { Text } from '@astryxdesign/core/Text';
import { VStack } from '@astryxdesign/core/VStack';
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
    <VStack
      role="alert"
      gap={2}
      className={cn(
        'bg-red-500/10 dark:bg-[#231014] border border-red-500/30 rounded-lg p-3 text-left',
        className
      )}
    >
      <HStack align="start" gap={2}>
        <AlertTriangle className="w-4 h-4 text-red-500 dark:text-red-400 shrink-0 mt-0.5" aria-hidden="true" />
        <VStack gap={0.5} className="min-w-0 flex-1">
          <Heading level={3} weight="semibold" className="text-xs text-red-700 dark:text-red-200 leading-snug">
            {heading}
          </Heading>
          <Text as="p" size="xsm" color="inherit" className="text-2xs text-red-700/80 dark:text-red-200/70 leading-relaxed">
            {error.suggestion}
          </Text>
        </VStack>
      </HStack>

      {logLines.length > 0 && (
        <VStack gap={1.5}>
          <Divider variant="subtle" />
          <button
            type="button"
            aria-expanded={expanded}
            onClick={() => setExpanded((prev) => !prev)}
            className="flex items-center justify-between w-full text-2xs font-medium text-red-700/80 dark:text-red-300/80 hover:text-red-800 dark:hover:text-red-200 transition-colors py-0.5"
          >
            <span>Technical log</span>
            <ChevronDown
              className={cn(
                'w-3.5 h-3.5 transition-transform duration-150',
                expanded && 'rotate-180'
              )}
              aria-hidden="true"
            />
          </button>

          {expanded && (
            <div className="bg-black/5 dark:bg-black/35 border border-red-500/15 rounded px-2.5 py-2 font-mono text-2xs text-red-800/85 dark:text-red-200/80 leading-relaxed max-h-32 overflow-y-auto space-y-0.5 select-text">
              {logLines.map((line, idx) => (
                <div key={idx} className="break-words">
                  {line}
                </div>
              ))}
            </div>
          )}
        </VStack>
      )}
    </VStack>
  );
}
