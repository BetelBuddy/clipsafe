import { useState, useMemo } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { Search, Film, Grid2x2, Keyboard, ChevronDown, Sun, Moon, Github } from 'lucide-react';
import { useTheme } from 'next-themes';
import { TOOLS, CATEGORIES } from '@/lib/toolRegistry';
import { ToolIcon } from '@/components/ToolIcon';
import { cn } from '@/lib/utils';
import { Input } from '@/components/ui/input';
import { BrandLogo } from '@/components/BrandLogo';
import {
  Sidebar,
  SidebarContent,
  SidebarHeader,
  SidebarFooter,
  SidebarMenu,
  SidebarMenuItem,
  SidebarMenuButton,
  useSidebar,
} from '@/components/ui/sidebar';
import {
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
} from '@/components/ui/collapsible';

interface AppSidebarProps {
  onShortcutsClick?: () => void;
  onSearchClick?: () => void;
}

export function AppSidebar({ onShortcutsClick, onSearchClick }: AppSidebarProps) {
  const { resolvedTheme, setTheme } = useTheme();
  const [search, setSearch] = useState('');
  const location = useLocation();
  const { state } = useSidebar();
  const collapsed = state === 'collapsed';

  const currentToolId = location.pathname.replace('/app/', '');
  const isDark = resolvedTheme === 'dark';

  const filteredTools = useMemo(() => {
    if (!search.trim()) return TOOLS;
    const q = search.toLowerCase();
    return TOOLS.filter(
      (t) =>
        t.title.toLowerCase().includes(q) ||
        t.description.toLowerCase().includes(q) ||
        t.keywords.some((k) => k.toLowerCase().includes(q))
    );
  }, [search]);

  const toolsByCategory = useMemo(() => {
    const grouped: Record<string, typeof TOOLS> = {};
    for (const cat of CATEGORIES) {
      grouped[cat.id] = filteredTools.filter((t) => t.category === cat.id);
    }
    return grouped;
  }, [filteredTools]);

  const activeTool = TOOLS.find((t) => t.id === currentToolId);
  const activeCategory = activeTool?.category;

  return (
    <Sidebar collapsible="icon" className="border-r border-sidebar-border bg-sidebar">
      <SidebarHeader className="border-b border-sidebar-border p-3 space-y-3">
        <Link
          to="/"
          className="flex items-center gap-2.5 px-1 py-0.5 rounded-lg hover:opacity-80 transition-opacity"
        >
          <BrandLogo className="w-7 h-7 object-contain flex-shrink-0" alt="ClipSafe" />
          {!collapsed && (
            <span className="font-semibold text-[0.9375rem] tracking-tight text-foreground">ClipSafe</span>
          )}
        </Link>

        {!collapsed && (
          <div className="space-y-1.5">
            <div className="relative">
              <Search className="absolute left-2.5 top-1/2 -translate-y-1/2 w-3.5 h-3.5 text-muted-foreground" aria-hidden="true" />
              <Input
                type="text"
                placeholder="Filter tools..."
                aria-label="Filter tools in sidebar"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                className="pl-8 pr-12 h-8 text-xs bg-background"
              />
              {onSearchClick && (
                <button
                  type="button"
                  onClick={onSearchClick}
                  aria-label="⌘K Open command search"
                  aria-keyshortcuts="Meta+K Control+K"
                  className="absolute right-1.5 top-1/2 -translate-y-1/2 px-1.5 py-0.5 rounded text-3xs font-medium text-muted-foreground bg-muted hover:text-foreground transition-colors"
                >
                  <kbd className="font-sans">⌘K</kbd>
                </button>
              )}
            </div>

            <div className="grid grid-cols-2 gap-1.5 pt-0.5">
              <Link
                to="/editor"
                className="flex items-center justify-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-medium bg-background border border-border text-foreground hover:bg-surface-elevated transition-colors"
              >
                <Film className="w-3.5 h-3.5 text-primary" />
                <span>Editor</span>
              </Link>
              <Link
                to="/tools"
                className="flex items-center justify-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-medium bg-background border border-border text-foreground hover:bg-surface-elevated transition-colors"
              >
                <Grid2x2 className="w-3.5 h-3.5 text-muted-foreground" />
                <span>All Tools</span>
              </Link>
            </div>
          </div>
        )}
      </SidebarHeader>

      <SidebarContent className="overflow-y-auto px-2 py-2">
        {CATEGORIES.map((cat) => {
          const catTools = toolsByCategory[cat.id];
          if (catTools.length === 0) return null;

          const isActiveCategory = activeCategory === cat.id;

          return (
            <Collapsible
              key={cat.id}
              defaultOpen={isActiveCategory || search.length > 0}
              className="group/collapsible mb-0.5"
            >
              <CollapsibleTrigger className="w-full" aria-label={collapsed ? cat.title : undefined}>
                <div
                  className={cn(
                    'flex items-center gap-2 px-2.5 py-1.5 rounded-lg text-xs font-medium transition-colors hover:bg-sidebar-accent',
                    isActiveCategory ? 'text-foreground' : 'text-muted-foreground hover:text-foreground'
                  )}
                >
                  <ToolIcon name={cat.icon} className={cn('w-3.5 h-3.5 flex-shrink-0', isActiveCategory && 'text-primary')} aria-hidden="true" />
                  {!collapsed && (
                    <>
                      <span className="flex-1 text-left truncate">{cat.title}</span>
                      <span className="text-2xs tabular-nums text-muted-foreground/70">
                        {catTools.length}
                      </span>
                      <ChevronDown className="w-3.5 h-3.5 text-muted-foreground/70 transition-transform group-data-[state=open]/collapsible:rotate-180" />
                    </>
                  )}
                </div>
              </CollapsibleTrigger>

              <CollapsibleContent>
                <SidebarMenu className="pl-3 mt-0.5 space-y-0.5">
                  {catTools.map((tool) => {
                    const isActive = tool.id === currentToolId;
                    return (
                      <SidebarMenuItem key={tool.id}>
                        <SidebarMenuButton asChild isActive={isActive}>
                          <Link
                            to={tool.route || `/app/${tool.id}`}
                            aria-label={collapsed ? tool.title : undefined}
                            className={cn(
                              'flex items-center gap-2 px-2.5 py-1.5 rounded-lg text-[0.8125rem] transition-colors',
                              isActive
                                ? 'bg-primary/10 text-primary font-medium'
                                : 'text-muted-foreground hover:text-foreground hover:bg-sidebar-accent'
                            )}
                          >
                            <ToolIcon name={tool.icon} className="w-3.5 h-3.5 flex-shrink-0" aria-hidden="true" />
                            {!collapsed && <span className="truncate">{tool.title}</span>}
                          </Link>
                        </SidebarMenuButton>
                      </SidebarMenuItem>
                    );
                  })}
                </SidebarMenu>
              </CollapsibleContent>
            </Collapsible>
          );
        })}
      </SidebarContent>

      <SidebarFooter className="border-t border-sidebar-border p-2 space-y-0.5">
        <button
          type="button"
          onClick={() => setTheme(isDark ? 'light' : 'dark')}
          aria-label={collapsed ? (isDark ? 'Light Mode' : 'Dark Mode') : undefined}
          className="flex items-center gap-2.5 px-2.5 py-1.5 text-xs font-medium text-muted-foreground hover:text-foreground hover:bg-sidebar-accent transition-colors w-full rounded-lg"
        >
          {isDark ? (
            <Sun className="h-3.5 w-3.5 flex-shrink-0" aria-hidden="true" />
          ) : (
            <Moon className="h-3.5 w-3.5 flex-shrink-0" aria-hidden="true" />
          )}
          {!collapsed && <span>{isDark ? 'Light Mode' : 'Dark Mode'}</span>}
        </button>

        <button
          type="button"
          onClick={onShortcutsClick}
          aria-label={collapsed ? 'Keyboard Shortcuts' : undefined}
          className="flex items-center gap-2.5 px-2.5 py-1.5 text-xs font-medium text-muted-foreground hover:text-foreground hover:bg-sidebar-accent transition-colors w-full rounded-lg"
        >
          <Keyboard className="w-3.5 h-3.5 flex-shrink-0" aria-hidden="true" />
          {!collapsed && <span>Keyboard Shortcuts</span>}
        </button>

        {!collapsed && (
          <div className="mt-1 pt-2 px-2.5 border-t border-sidebar-border/60 flex items-center justify-between text-2xs text-muted-foreground">
            <span>100% Local</span>
            <a
              href="https://github.com/BetelBuddy/clipsafe"
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1 hover:text-foreground transition-colors"
            >
              <Github className="w-3 h-3" />
              <span>GitHub</span>
            </a>
          </div>
        )}
      </SidebarFooter>
    </Sidebar>
  );
}
