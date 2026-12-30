import { useState, useMemo } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { Search, Film, Grid2x2, Keyboard, ChevronDown, Github, Pin } from 'lucide-react';
import { VStack } from '@astryxdesign/core/VStack';
import { HStack } from '@astryxdesign/core/HStack';
import { Text } from '@astryxdesign/core/Text';
import { Kbd } from '@astryxdesign/core/Kbd';
import { Divider } from '@astryxdesign/core/Divider';
import { TOOLS, CATEGORIES } from '@/lib/toolRegistry';
import { useFavoriteTools } from '@/lib/favoriteTools';
import {
  APP_QUICK_NAV_LINKS,
  filterTools,
  getCurrentToolId,
  groupToolsByCategory,
} from '@/lib/appNavigation';
import { ToolIcon } from '@/components/ToolIcon';
import { ThemeToggle } from '@/components/ThemeToggle';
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
  const [search, setSearch] = useState('');
  const location = useLocation();
  const { state } = useSidebar();
  const collapsed = state === 'collapsed';

  const currentToolId = getCurrentToolId(location.pathname);

  const filteredTools = useMemo(() => filterTools(search, true), [search]);

  const toolsByCategory = useMemo(() => groupToolsByCategory(filteredTools), [filteredTools]);
  const { favoriteIds } = useFavoriteTools();
  const pinnedTools = useMemo(() => {
    if (favoriteIds.length === 0) return [];
    const byId = new Map(filteredTools.map((t) => [t.id, t]));
    return favoriteIds
      .map((id) => byId.get(id))
      .filter((t): t is (typeof TOOLS)[number] => Boolean(t));
  }, [favoriteIds, filteredTools]);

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
          <VStack gap={2}>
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
                  className="absolute right-1 top-1/2 -translate-y-1/2 inline-flex items-center justify-center min-h-6 min-w-6 px-1.5 rounded text-3xs font-medium text-muted-foreground bg-muted hover:text-foreground transition-colors"
                >
                  <Kbd keys="⌘K" className="font-sans" />
                </button>
              )}
            </div>

            <div className="grid grid-cols-2 gap-1.5 pt-0.5">
              {APP_QUICK_NAV_LINKS.map((item) => (
                <Link
                  key={item.to}
                  to={item.to}
                  className="flex items-center justify-center gap-1.5 min-h-7 px-2.5 py-1.5 rounded-lg text-xs font-medium bg-background border border-border text-foreground hover:bg-surface-elevated transition-colors"
                >
                  {item.icon === 'editor' ? (
                    <Film className="w-3.5 h-3.5 text-primary" aria-hidden="true" />
                  ) : (
                    <Grid2x2 className="w-3.5 h-3.5 text-muted-foreground" aria-hidden="true" />
                  )}
                  <Text as="span">{item.compactLabel}</Text>
                </Link>
              ))}
            </div>
          </VStack>
        )}
      </SidebarHeader>

      <SidebarContent className="overflow-y-auto px-2 py-2">
        {pinnedTools.length > 0 && (
          <div className="mb-2 pb-2 border-b border-sidebar-border/70" data-testid="sidebar-pinned-tools">
            {!collapsed && (
              <HStack align="center" gap={1} className="px-2.5 py-1 text-2xs font-semibold uppercase tracking-wider text-muted-foreground">
                <Pin className="w-3 h-3 text-primary" aria-hidden="true" />
                <Text as="span">Pinned Tools</Text>
                <span className="ml-auto tabular-nums text-muted-foreground/70">{pinnedTools.length}</span>
              </HStack>
            )}
            <SidebarMenu className="space-y-0.5">
              {pinnedTools.map((tool) => {
                const isActive = tool.id === currentToolId;
                return (
                  <SidebarMenuItem key={`pinned-${tool.id}`}>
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
          </div>
        )}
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
        <ThemeToggle variant="sidebar" collapsed={collapsed} />

        <button
          type="button"
          onClick={onShortcutsClick}
          aria-label={collapsed ? 'Keyboard Shortcuts' : undefined}
          className="flex items-center gap-2.5 min-h-8 min-w-6 px-2.5 py-1.5 text-xs font-medium text-muted-foreground hover:text-foreground hover:bg-sidebar-accent transition-colors w-full rounded-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        >
          <Keyboard className="w-3.5 h-3.5 flex-shrink-0" aria-hidden="true" />
          {!collapsed && <span>Keyboard Shortcuts</span>}
        </button>

        {!collapsed && (
          <>
            <Divider className="my-1 opacity-60" />
            <HStack align="center" justify="between" className="pt-1 px-2.5 text-2xs text-muted-foreground">
              <Text as="span">100% Local</Text>
              <a
                href="https://github.com/BetelBuddy/clipsafe"
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1 hover:text-foreground transition-colors"
              >
                <Github className="w-3 h-3" />
                <span>GitHub</span>
              </a>
            </HStack>
          </>
        )}
      </SidebarFooter>
    </Sidebar>
  );
}
