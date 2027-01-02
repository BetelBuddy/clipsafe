import { Link, useInRouterContext } from 'react-router-dom';
import { AlertTriangle, Info, ArrowRight } from 'lucide-react';
import { VStack } from '@astryxdesign/core/VStack';
import { HStack } from '@astryxdesign/core/HStack';
import { Text } from '@astryxdesign/core/Text';
import {
  evaluateFileSizeGuard,
  evaluateFormatDecodeGuidance,
} from '@/lib/mediaGuards';
import { cn } from '@/lib/utils';

export interface MediaGuardBannerProps {
  file: { name: string; size: number; type?: string } | null;
  decodeFailed?: boolean;
  /** Optional compact styling for narrow containers like the Editor Media Bin. */
  compact?: boolean;
  /** Set to false to hide the Convert to MP4 action link. */
  showConvertLink?: boolean;
  className?: string;
}

export function MediaGuardBanner({
  file,
  decodeFailed = false,
  compact = false,
  showConvertLink = true,
  className,
}: MediaGuardBannerProps) {
  const inRouter = useInRouterContext();
  if (!file) return null;

  const sizeWarning = evaluateFileSizeGuard(file);
  const formatGuidance = evaluateFormatDecodeGuidance(file, { decodeFailed });

  if (!sizeWarning && !formatGuidance) return null;

  return (
    <VStack gap={2} className={cn(className)}>
      {sizeWarning && (
        <HStack
          align="start"
          gap={2}
          role={sizeWarning.role}
          data-testid="large-file-guard-banner"
          className={cn(
            'rounded-xl border text-left',
            compact ? 'px-2.5 py-2 text-2xs' : 'px-3.5 py-2.5 text-xs',
            sizeWarning.severity === 'critical'
              ? 'border-destructive/40 bg-destructive/10 text-destructive'
              : 'border-amber-500/40 bg-amber-500/10 text-amber-800 dark:text-amber-300',
          )}
        >
          <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" aria-hidden="true" />
          <VStack gap={0} className="space-y-0.5 min-w-0">
            <Text as="p" weight="semibold">{sizeWarning.title}</Text>
            <Text as="p" className="opacity-90 leading-relaxed">{sizeWarning.message}</Text>
          </VStack>
        </HStack>
      )}

      {formatGuidance && (
        <HStack
          align="start"
          gap={2}
          role="status"
          data-testid="format-guidance-banner"
          className={cn(
            'rounded-xl border border-amber-500/40 bg-amber-500/10 text-amber-800 dark:text-amber-300 text-left',
            compact ? 'px-2.5 py-2 text-2xs' : 'px-3.5 py-2.5 text-xs',
          )}
        >
          <Info className="w-4 h-4 shrink-0 mt-0.5" aria-hidden="true" />
          <VStack gap={1} className="min-w-0 flex-1">
            <Text as="p" weight="semibold">{formatGuidance.title}</Text>
            <Text as="p" className="opacity-90 leading-relaxed">{formatGuidance.message}</Text>
            {showConvertLink && (
              inRouter ? (
                <Link
                  to={formatGuidance.suggestedToolPath}
                  className="inline-flex items-center gap-1 font-medium underline underline-offset-2 hover:opacity-80"
                >
                  <span>{formatGuidance.suggestedToolLabel}</span>
                  <ArrowRight className="w-3 h-3" aria-hidden="true" />
                </Link>
              ) : (
                <a
                  href={formatGuidance.suggestedToolPath}
                  className="inline-flex items-center gap-1 font-medium underline underline-offset-2 hover:opacity-80"
                >
                  <span>{formatGuidance.suggestedToolLabel}</span>
                  <ArrowRight className="w-3 h-3" aria-hidden="true" />
                </a>
              )
            )}
          </VStack>
        </HStack>
      )}
    </VStack>
  );
}
