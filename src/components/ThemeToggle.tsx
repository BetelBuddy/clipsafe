import { Sun, Moon } from 'lucide-react';
import { useTheme } from 'next-themes';
import { Button, IconButton } from '@/components/ui/button';
import { cn } from '@/lib/utils';

export interface ThemeToggleProps {
  /** 'icon' for header/toolbar icon button; 'sidebar' for full-width sidebar footer row */
  variant?: 'icon' | 'sidebar';
  /** When variant='sidebar', hide the text label while collapsed */
  collapsed?: boolean;
  className?: string;
  iconClassName?: string;
}

export function ThemeToggle({
  variant = 'icon',
  collapsed = false,
  className,
  iconClassName,
}: ThemeToggleProps) {
  const { resolvedTheme, theme, setTheme } = useTheme();
  const isDark = (resolvedTheme ?? theme) === 'dark';
  const label = isDark ? 'Toggle theme (switch to light mode)' : 'Toggle theme (switch to dark mode)';

  const handleToggle = () => {
    setTheme(isDark ? 'light' : 'dark');
  };

  if (variant === 'sidebar') {
    return (
      <Button
        variant="ghost"
        size="sm"
        onClick={handleToggle}
        aria-label={label}
        aria-pressed={isDark}
        title={label}
        className={cn(
          'justify-start gap-2.5 min-h-8 h-auto min-w-6 px-2.5 py-1.5 text-xs font-medium text-muted-foreground hover:text-foreground hover:bg-sidebar-accent w-full rounded-lg',
          className,
        )}
      >
        {isDark ? (
          <Sun className={cn('h-3.5 w-3.5 flex-shrink-0', iconClassName)} aria-hidden="true" />
        ) : (
          <Moon className={cn('h-3.5 w-3.5 flex-shrink-0', iconClassName)} aria-hidden="true" />
        )}
        {!collapsed && <span>{isDark ? 'Light Mode' : 'Dark Mode'}</span>}
      </Button>
    );
  }

  return (
    <IconButton
      variant="ghost"
      aria-label={label}
      aria-pressed={isDark}
      title={label}
      onClick={handleToggle}
      className={cn('min-h-6 min-w-6 text-muted-foreground hover:text-foreground', className)}
    >
      {isDark ? (
        <Sun className={cn('h-4 w-4', iconClassName)} aria-hidden="true" />
      ) : (
        <Moon className={cn('h-4 w-4', iconClassName)} aria-hidden="true" />
      )}
    </IconButton>
  );
}
