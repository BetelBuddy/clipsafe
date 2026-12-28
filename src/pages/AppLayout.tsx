import { Outlet, Link, useLocation } from 'react-router-dom';
import { Film, Menu, Search, Keyboard, ChevronDown, Sun, Moon, Grid2x2 } from 'lucide-react';
import { useTheme } from 'next-themes';
import { FFmpegLoader } from '@/components/FFmpegLoader';
import { Button, IconButton } from '@/components/ui/button';
import { KeyboardShortcutsModal } from '@/components/KeyboardShortcutsModal';
import { CommandSearch } from '@/components/CommandSearch';
import { useKeyboardShortcuts } from '@/hooks/useKeyboardShortcuts';
import { AppSidebar } from '@/components/AppSidebar';
import { BrandLogo } from '@/components/BrandLogo';
import { cn } from '@/lib/utils';
import { useState, useMemo, useEffect, useRef } from 'react';
import { useVideoStore } from '@/stores/videoStore';
import { TOOLS, CATEGORIES } from '@/lib/toolRegistry';
import { ToolIcon } from '@/components/ToolIcon';
import { SEOHead } from '@/components/seo/SEOHead';
import { SEOToolContent } from '@/components/seo/SEOToolContent';
import { getToolAEOContent } from '@/lib/seo/seoUtils';
import { SidebarProvider, SidebarTrigger } from '@/components/ui/sidebar';
import {
  Sheet,
  SheetContent,
  SheetHeader,
  SheetTitle,
  SheetTrigger,
} from '@/components/ui/sheet';
import { Input } from '@/components/ui/input';
import {
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
} from '@/components/ui/collapsible';

function MobileNavSheet() {
  const [open, setOpen] = useState(false);
  const [search, setSearch] = useState('');
  const location = useLocation();

  const currentToolId = location.pathname.replace('/app/', '');

  const filteredTools = useMemo(() => {
    if (!search.trim()) return TOOLS;
    const q = search.toLowerCase();
    return TOOLS.filter(
      (t) =>
        t.title.toLowerCase().includes(q) ||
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
    <Sheet open={open} onOpenChange={setOpen}>
      <SheetTrigger asChild>
        <IconButton variant="ghost" aria-label="Open navigation menu" className="h-9 w-9">
          <Menu className="w-5 h-5" aria-hidden="true" />
        </IconButton>
      </SheetTrigger>
      <SheetContent side="left" className="w-[300px] p-0 flex flex-col bg-sidebar">
        <SheetHeader className="p-4 border-b border-border space-y-3">
          <SheetTitle className="flex items-center gap-2.5 text-base font-semibold">
            <BrandLogo className="w-7 h-7 object-contain" alt="ClipSafe" />
            <span>ClipSafe</span>
          </SheetTitle>

          <div className="grid grid-cols-2 gap-2">
            <Link
              to="/editor"
              onClick={() => setOpen(false)}
              className="flex items-center justify-center gap-1.5 px-3 py-2 rounded-lg text-xs font-medium bg-background border border-border text-foreground hover:bg-surface-elevated transition-colors"
            >
              <Film className="w-3.5 h-3.5 text-primary" aria-hidden="true" />
              <span>Video Editor</span>
            </Link>
            <Link
              to="/tools"
              onClick={() => setOpen(false)}
              className="flex items-center justify-center gap-1.5 px-3 py-2 rounded-lg text-xs font-medium bg-background border border-border text-foreground hover:bg-surface-elevated transition-colors"
            >
              <Grid2x2 className="w-3.5 h-3.5 text-muted-foreground" aria-hidden="true" />
              <span>All Tools</span>
            </Link>
          </div>

          <div className="relative">
            <Search className="absolute left-2.5 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground" aria-hidden="true" />
            <Input
              type="text"
              placeholder="Filter tools..."
              aria-label="Filter tools"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              className="pl-8 h-9 text-sm bg-background"
            />
          </div>
        </SheetHeader>

        <div className="flex-1 overflow-y-auto py-2 px-2">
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
                <CollapsibleTrigger className="w-full">
                  <div
                    className={cn(
                      'flex items-center gap-2 px-3 py-2 rounded-lg text-xs font-medium transition-colors hover:bg-surface-elevated',
                      isActiveCategory ? 'text-foreground' : 'text-muted-foreground'
                    )}
                  >
                    <ToolIcon name={cat.icon} className={cn('w-4 h-4 flex-shrink-0', isActiveCategory && 'text-primary')} />
                    <span className="flex-1 text-left truncate">{cat.title}</span>
                    <span className="text-2xs tabular-nums text-muted-foreground/70">
                      {catTools.length}
                    </span>
                    <ChevronDown className="w-3.5 h-3.5 transition-transform group-data-[state=open]/collapsible:rotate-180" />
                  </div>
                </CollapsibleTrigger>

                <CollapsibleContent>
                  <div className="pl-4 mt-0.5 space-y-0.5">
                    {catTools.map((tool) => {
                      const isActive = tool.id === currentToolId;
                      return (
                        <Link
                          key={tool.id}
                          to={tool.route || `/app/${tool.id}`}
                          onClick={() => setOpen(false)}
                          aria-current={isActive ? 'page' : undefined}
                          className={cn(
                            'flex items-center gap-2 px-3 py-1.5 rounded-lg text-sm transition-colors',
                            isActive
                              ? 'bg-primary/10 text-primary font-medium'
                              : 'text-muted-foreground hover:text-foreground hover:bg-surface-elevated'
                          )}
                        >
                          <ToolIcon name={tool.icon} className="w-4 h-4 flex-shrink-0" />
                          <span className="truncate">{tool.title}</span>
                        </Link>
                      );
                    })}
                  </div>
                </CollapsibleContent>
              </Collapsible>
            );
          })}
        </div>
      </SheetContent>
    </Sheet>
  );
}

export default function AppLayout() {
  const { resolvedTheme, setTheme } = useTheme();
  const { showHelp, setShowHelp } = useKeyboardShortcuts();
  const [searchOpen, setSearchOpen] = useState(false);
  const location = useLocation();

  const isDark = resolvedTheme === 'dark';
  const prevPathRef = useRef(location.pathname);

  useEffect(() => {
    if (prevPathRef.current !== location.pathname) {
      prevPathRef.current = location.pathname;
      if (useVideoStore.getState().outputUrl) {
        useVideoStore.getState().resetOutput();
      }
    }
  }, [location.pathname]);

  const currentToolId = location.pathname.replace(/^\/app\/?/, '').split('/')[0];
  const activeTool = useMemo(
    () => TOOLS.find((t) => t.id === currentToolId),
    [currentToolId],
  );
  const activeToolSEO = useMemo(
    () => (activeTool ? getToolAEOContent(activeTool).seo : null),
    [activeTool],
  );

  return (
    <SidebarProvider>
      {activeToolSEO && <SEOHead seo={activeToolSEO} />}
      <div className="min-h-screen bg-background flex w-full">
        {/* Desktop Sidebar */}
        <div className="hidden md:block">
          <AppSidebar
            onShortcutsClick={() => setShowHelp(true)}
            onSearchClick={() => setSearchOpen(true)}
          />
        </div>

        {/* Main Content */}
        <div className="flex-1 flex flex-col min-w-0">
          {/* Mobile Header */}
          <header className="md:hidden flex items-center gap-2 min-h-14 py-1.5 px-3 border-b border-border bg-background sticky top-0 w-full z-20">
            <MobileNavSheet />
            <Link to="/" className="flex items-center gap-2 min-w-0">
              <BrandLogo className="w-7 h-7 object-contain flex-shrink-0" alt="ClipSafe" />
              <span className="font-semibold text-sm truncate">
                {activeTool ? activeTool.title : 'ClipSafe'}
              </span>
            </Link>
            <div className="ml-auto flex items-center gap-1">
              <IconButton
                variant="ghost"
                aria-label="Search tools"
                onClick={() => setSearchOpen(true)}
                className="h-9 w-9"
              >
                <Search className="h-4 w-4" aria-hidden="true" />
              </IconButton>
              <IconButton
                variant="ghost"
                aria-label="Toggle theme"
                onClick={() => setTheme(isDark ? 'light' : 'dark')}
                className="h-9 w-9"
              >
                {isDark ? <Sun className="h-4 w-4" aria-hidden="true" /> : <Moon className="h-4 w-4" aria-hidden="true" />}
              </IconButton>
            </div>
          </header>

          {/* Desktop Header */}
          <header className="hidden md:flex items-center justify-between min-h-14 py-1.5 px-5 border-b border-border bg-background sticky top-0 z-20 gap-3">
            <div className="flex items-center gap-3 min-w-0">
              <SidebarTrigger className="h-8 w-8 text-muted-foreground hover:text-foreground" />
              <div className="w-px h-4 bg-border" />
              <nav aria-label="Breadcrumb" className="flex items-center gap-2 text-sm min-w-0">
                <Link to="/tools" className="text-muted-foreground hover:text-foreground transition-colors">
                  Tools
                </Link>
                {activeTool && (
                  <>
                    <span className="text-muted-foreground/50">/</span>
                    <span className="font-medium text-foreground truncate">{activeTool.title}</span>
                  </>
                )}
              </nav>
            </div>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setSearchOpen(true)}
                className="flex items-center gap-2.5 h-8 px-3 rounded-lg border border-border bg-surface text-xs text-muted-foreground hover:text-foreground hover:border-input transition-colors"
              >
                <Search className="w-3.5 h-3.5" />
                <span>Search tools...</span>
                <kbd className="ml-2 px-1.5 py-0.5 text-3xs font-medium bg-background border border-border rounded text-muted-foreground">
                  ⌘K
                </kbd>
              </button>

              <Button asChild variant="outline" size="sm" className="h-8 gap-1.5">
                <Link to="/editor">
                  <Film className="w-3.5 h-3.5 text-primary" />
                  <span>Video Editor</span>
                </Link>
              </Button>

              <Button
                variant="ghost"
                size="icon"
                aria-label="Keyboard shortcuts"
                onClick={() => setShowHelp(true)}
                className="h-8 w-8 text-muted-foreground hover:text-foreground"
              >
                <Keyboard className="h-4 w-4" />
              </Button>

              <Button
                variant="ghost"
                size="icon"
                aria-label="Toggle theme"
                onClick={() => setTheme(isDark ? 'light' : 'dark')}
                className="h-8 w-8 text-muted-foreground hover:text-foreground"
              >
                {isDark ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
              </Button>
            </div>

          </header>

          {/* Main Area */}
          <main className="flex-1 overflow-y-auto scroll-pt-[calc(var(--app-header-height)+1rem)]">
            <FFmpegLoader>
              <div className="max-w-5xl mx-auto p-4 sm:p-5 md:p-8 w-full min-w-0">
                <Outlet />
              </div>
            </FFmpegLoader>
            {activeTool && (
              <div className="px-4 md:px-6 pb-12">
                <SEOToolContent tool={activeTool} />
              </div>
            )}
          </main>
        </div>

        <CommandSearch open={searchOpen} onOpenChange={setSearchOpen} />
        <KeyboardShortcutsModal open={showHelp} onOpenChange={setShowHelp} />
      </div>
    </SidebarProvider>
  );
}
