import { Outlet, Link, useLocation } from 'react-router-dom';
import { Film, Menu, Search, Keyboard, ChevronDown, Grid2x2 } from 'lucide-react';
import { HStack } from '@astryxdesign/core/HStack';
import { VStack } from '@astryxdesign/core/VStack';
import { Divider } from '@astryxdesign/core/Divider';
import { Text } from '@astryxdesign/core/Text';
import { Kbd } from '@astryxdesign/core/Kbd';
import { FFmpegLoader } from '@/components/FFmpegLoader';
import { Button, IconButton } from '@/components/ui/button';
import { KeyboardShortcutsModal } from '@/components/KeyboardShortcutsModal';
import { CommandSearch } from '@/components/CommandSearch';
import { useKeyboardShortcuts } from '@/hooks/useKeyboardShortcuts';
import { AppSidebar } from '@/components/AppSidebar';
import { BrandLogo } from '@/components/BrandLogo';
import { ThemeToggle } from '@/components/ThemeToggle';
import { SkipToContent } from '@/components/SkipToContent';
import { cn } from '@/lib/utils';
import { useState, useMemo, useEffect, useRef } from 'react';
import { useVideoStore } from '@/stores/videoStore';
import { TOOLS, CATEGORIES } from '@/lib/toolRegistry';
import {
  APP_QUICK_NAV_LINKS,
  filterTools,
  getCurrentToolId,
  groupToolsByCategory,
} from '@/lib/appNavigation';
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

  const currentToolId = getCurrentToolId(location.pathname);

  const filteredTools = useMemo(() => filterTools(search, false), [search]);

  const toolsByCategory = useMemo(() => groupToolsByCategory(filteredTools), [filteredTools]);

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
            {APP_QUICK_NAV_LINKS.map((item) => (
              <Link
                key={item.to}
                to={item.to}
                onClick={() => setOpen(false)}
                className="flex items-center justify-center gap-1.5 px-3 py-2 rounded-lg text-xs font-medium bg-background border border-border text-foreground hover:bg-surface-elevated transition-colors"
              >
                {item.icon === 'editor' ? (
                  <Film className="w-3.5 h-3.5 text-primary" aria-hidden="true" />
                ) : (
                  <Grid2x2 className="w-3.5 h-3.5 text-muted-foreground" aria-hidden="true" />
                )}
                <span>{item.label}</span>
              </Link>
            ))}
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
  const { showHelp, setShowHelp } = useKeyboardShortcuts();
  const [searchOpen, setSearchOpen] = useState(false);
  const location = useLocation();

  const prevPathRef = useRef(location.pathname);

  useEffect(() => {
    if (prevPathRef.current !== location.pathname) {
      prevPathRef.current = location.pathname;
      if (useVideoStore.getState().outputUrl) {
        useVideoStore.getState().resetOutput();
      }
    }
  }, [location.pathname]);

  const currentToolId = getCurrentToolId(location.pathname);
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
      <SkipToContent />
      {activeToolSEO && <SEOHead seo={activeToolSEO} />}
      <HStack minHeight="100vh" width="100%" align="stretch" className="bg-background">
        {/* Desktop Sidebar */}
        <div className="hidden md:block">
          <AppSidebar
            onShortcutsClick={() => setShowHelp(true)}
            onSearchClick={() => setSearchOpen(true)}
          />
        </div>

        {/* Main Content */}
        <VStack className="flex-1 min-w-0">
          {/* Mobile Header */}
          <HStack
            as="header"
            align="center"
            gap={2}
            width="100%"
            className="md:hidden min-h-14 py-1.5 px-3 border-b border-border bg-background sticky top-0 z-20"
          >
            <MobileNavSheet />
            <Link to="/" className="flex items-center gap-2 min-w-0">
              <BrandLogo className="w-7 h-7 object-contain flex-shrink-0" alt="ClipSafe" />
              <Text weight="semibold" size="sm" color="inherit" maxLines={1}>
                {activeTool ? activeTool.title : 'ClipSafe'}
              </Text>
            </Link>
            <HStack align="center" gap={1} className="ml-auto">
              <IconButton
                variant="ghost"
                aria-label="Search tools"
                onClick={() => setSearchOpen(true)}
                className="h-9 w-9"
              >
                <Search className="h-4 w-4" aria-hidden="true" />
              </IconButton>
              <ThemeToggle className="h-9 w-9" />
            </HStack>
          </HStack>

          {/* Desktop Header */}
          <HStack
            as="header"
            align="center"
            justify="between"
            gap={3}
            className="hidden md:flex min-h-14 py-1.5 px-5 border-b border-border bg-background sticky top-0 z-20"
          >
            <HStack align="center" gap={3} className="min-w-0">
              <SidebarTrigger className="h-8 w-8 text-muted-foreground hover:text-foreground" />
              <Divider orientation="vertical" className="h-4" />
              <HStack as="nav" aria-label="Breadcrumb" align="center" gap={2} className="text-sm min-w-0">
                <Link to="/tools" className="text-muted-foreground hover:text-foreground transition-colors">
                  Tools
                </Link>
                {activeTool && (
                  <>
                    <Text color="secondary" className="opacity-50" aria-hidden="true">/</Text>
                    <Text weight="medium" color="inherit" maxLines={1} className="text-foreground">
                      {activeTool.title}
                    </Text>
                  </>
                )}
              </HStack>
            </HStack>

            <HStack align="center" gap={2}>
              <Button
                variant="outline"
                size="sm"
                onClick={() => setSearchOpen(true)}
                aria-label="Search tools"
                className="h-8 gap-2.5 px-3 bg-surface text-xs text-muted-foreground hover:text-foreground"
              >
                <Search className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Search tools...</span>
                <Kbd keys="⌘K" className="ml-1" />
              </Button>

              <Button asChild variant="outline" size="sm" className="h-8 gap-1.5">
                <Link to="/editor">
                  <Film className="w-3.5 h-3.5 text-primary" aria-hidden="true" />
                  <span>Video Editor</span>
                </Link>
              </Button>

              <IconButton
                variant="ghost"
                aria-label="Keyboard shortcuts"
                onClick={() => setShowHelp(true)}
                className="h-8 w-8 text-muted-foreground hover:text-foreground"
              >
                <Keyboard className="h-4 w-4" aria-hidden="true" />
              </IconButton>

              <ThemeToggle className="h-8 w-8" />
            </HStack>
          </HStack>

          {/* Main Area */}
          <main id="main-content" tabIndex={-1} className="flex-1 overflow-y-auto scroll-pt-[calc(var(--app-header-height)+1rem)] outline-none">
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
        </VStack>

        <CommandSearch open={searchOpen} onOpenChange={setSearchOpen} />
        <KeyboardShortcutsModal open={showHelp} onOpenChange={setShowHelp} />
      </HStack>
    </SidebarProvider>
  );
}
