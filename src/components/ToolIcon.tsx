import { memo, useSyncExternalStore } from 'react';
import type { LucideIcon, LucideProps } from 'lucide-react';
import type { ToolIconName } from '@/lib/toolIcons';
import { cn } from '@/lib/utils';

type ToolIconMap = Record<ToolIconName, LucideIcon>;

let cachedIconMap: ToolIconMap | null = null;
let iconMapPromise: Promise<ToolIconMap> | null = null;
const listeners = new Set<() => void>();

function ensureToolIconMapLoaded(): void {
  if (cachedIconMap || iconMapPromise) return;
  iconMapPromise = import('@/lib/toolIcons').then((mod) => {
    cachedIconMap = mod.TOOL_ICON_MAP;
    for (const listener of listeners) listener();
    return cachedIconMap;
  });
}

function subscribe(listener: () => void): () => void {
  if (cachedIconMap) return () => {};
  listeners.add(listener);
  ensureToolIconMapLoaded();
  return () => {
    listeners.delete(listener);
  };
}

function getSnapshot(): ToolIconMap | null {
  return cachedIconMap;
}

export interface ToolIconProps extends Omit<LucideProps, 'name'> {
  name: ToolIconName;
}

export const ToolIcon = memo(function ToolIcon({
  name,
  className,
  'aria-hidden': ariaHidden = true,
  ...rest
}: ToolIconProps) {
  const iconMap = useSyncExternalStore(subscribe, getSnapshot, getSnapshot);

  if (!iconMap) {
    return <span className={cn('inline-block shrink-0', className)} aria-hidden={ariaHidden} />;
  }

  const Icon = iconMap[name];
  if (!Icon) {
    return <span className={cn('inline-block shrink-0', className)} aria-hidden={ariaHidden} />;
  }

  return <Icon className={className} aria-hidden={ariaHidden} {...rest} />;
});
