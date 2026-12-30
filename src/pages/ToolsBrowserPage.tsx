import { useState, useMemo, useEffect, useRef } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { Card } from '@astryxdesign/core/Card';
import { HStack } from '@astryxdesign/core/HStack';
import { Heading } from '@astryxdesign/core/Heading';
import { Text } from '@astryxdesign/core/Text';
import { TextInput } from '@astryxdesign/core/TextInput';
import { VStack } from '@astryxdesign/core/VStack';
import {
  TOOLS,
  CATEGORIES,
  searchTools,
  getToolCapabilities,
  type ToolDef,
  type ToolCategory,
  type ToolCapability,
} from '@/lib/toolRegistry';
import { SEOHead } from '@/components/seo/SEOHead';
import corePages from '@/lib/seo/data/corePages.json';
import type { PageSEO } from '@/lib/seo/seoUtils';

const toolsPageSEO: PageSEO = {
  path: corePages.tools.path,
  title: corePages.tools.title,
  description: corePages.tools.description,
  ogType: 'website',
  breadcrumbs: [
    { name: 'Home', path: '/' },
    { name: 'Tools', path: '/tools' },
  ],
};
import { Badge } from '@/components/ui/badge';
import { Button, IconButton } from '@/components/ui/button';
import { ToggleGroup, ToggleGroupItem } from '@/components/ui/toggle-group';
import { BrandLogo } from '@/components/BrandLogo';
import { ToolIcon } from '@/components/ToolIcon';
import { ThemeToggle } from '@/components/ThemeToggle';
import { SkipToContent } from '@/components/SkipToContent';
import { Search, Star, Clock, ChevronRight, Film, Pin } from 'lucide-react';
import { useFavoriteTools } from '@/lib/favoriteTools';
import { cn } from '@/lib/utils';

const RECENTS_KEY = 'clipsafe_recent_tools';

function loadRecents(): string[] {
  try {
    return JSON.parse(localStorage.getItem(RECENTS_KEY) || '[]');
  } catch {
    return [];
  }
}

function addRecent(id: string) {
  const recents = loadRecents().filter((r) => r !== id);
  recents.unshift(id);
  localStorage.setItem(RECENTS_KEY, JSON.stringify(recents.slice(0, 10)));
}

const CAPABILITY_LABELS: Record<ToolCapability, string> = {
  ai: 'AI',
  audio: 'Audio',
  'multi-input': 'Multi-clip',
  analysis: 'Analysis',
  lossless: 'Fast Copy',
  captions: 'Captions',
  social: 'Social',
  batch: 'Batch',
};

function ToolCard({
  tool,
  isFav,
  onToggleFav,
}: {
  tool: ToolDef;
  isFav: boolean;
  onToggleFav: () => void;
}) {
  const badges = useMemo(() => {
    const caps = getToolCapabilities(tool);
    // Prioritize distinctive capabilities first, keeping cards clean (max 2 badges)
    const priority: ToolCapability[] = ['ai', 'multi-input', 'analysis', 'lossless', 'audio', 'captions', 'social'];
    return priority.filter((c) => caps.includes(c)).slice(0, 2);
  }, [tool]);

  return (
    <Card
      padding={0}
      className="group relative rounded-2xl bg-card border border-border shadow-subtle hover:border-primary/40 hover:shadow-elevated transition-all duration-150"
    >
      <Link
        to={tool.route || `/app/${tool.id}`}
        onClick={() => addRecent(tool.id)}
        className="flex items-start gap-3.5 p-4 pr-10"
      >
        <div className="w-10 h-10 rounded-xl bg-surface-elevated border border-border/60 flex items-center justify-center flex-shrink-0 text-foreground group-hover:text-primary group-hover:bg-primary/10 group-hover:border-primary/20 transition-colors">
          <ToolIcon name={tool.icon} className="w-5 h-5" />
        </div>
        <VStack gap={1} className="flex-1 min-w-0">
          <HStack align="center" wrap="wrap" gap={1.5}>
            <Heading level={3} weight="semibold" className="text-sm text-foreground truncate">
              {tool.title}
            </Heading>
            {tool.badge && (
              <Badge
                variant="outline"
                className="px-2 py-0.5 rounded-full text-[10px] font-medium bg-primary/10 text-primary border-primary/20 shrink-0"
              >
                {tool.badge}
              </Badge>
            )}
            <ChevronRight className="w-3.5 h-3.5 text-muted-foreground/50 opacity-0 group-hover:opacity-100 group-hover:text-primary transition-all flex-shrink-0" aria-hidden="true" />
          </HStack>
          <Text as="p" size="xsm" color="secondary" className="text-xs text-muted-foreground line-clamp-2 leading-relaxed">
            {tool.description}
          </Text>
          {badges.length > 0 && (
            <HStack wrap="wrap" gap={1} className="mt-1">
              {badges.map((cap) => (
                <Badge
                  key={cap}
                  variant="secondary"
                  className="px-1.5 py-0.5 rounded-md text-[10px] font-medium bg-surface-elevated text-muted-foreground border-border/60"
                >
                  {CAPABILITY_LABELS[cap]}
                </Badge>
              ))}
            </HStack>
          )}
        </VStack>
      </Link>
      <IconButton
        type="button"
        variant="ghost"
        aria-label={isFav ? `Unpin ${tool.title} from favorites` : `Pin ${tool.title} to favorites`}
        aria-pressed={isFav}
        onClick={(e) => {
          e.preventDefault();
          e.stopPropagation();
          onToggleFav();
        }}
        className={cn(
          'absolute top-3 right-3 h-7 w-7 min-h-[24px] min-w-[24px] p-1.5 rounded-lg transition-colors',
          isFav
            ? 'text-primary bg-primary/10 hover:bg-primary/15'
            : 'text-muted-foreground/40 hover:text-foreground hover:bg-surface-elevated'
        )}
      >
        <Star className={cn('w-3.5 h-3.5', isFav && 'fill-current')} aria-hidden="true" />
      </IconButton>
    </Card>
  );
}

type FilterOption = ToolCategory | 'all' | 'favorites' | 'recent';

export default function ToolsBrowserPage() {
  const [searchParams] = useSearchParams();
  const [query, setQuery] = useState(() => searchParams.get('q') || '');
  const [activeCategory, setActiveCategory] = useState<FilterOption>('all');
  const { favoriteIds: favorites, toggleFavorite: toggleFav } = useFavoriteTools();
  const searchInputRef = useRef<HTMLInputElement>(null);

  const pinnedTools = useMemo(() => {
    if (favorites.length === 0) return [];
    const byId = new Map(TOOLS.map((t) => [t.id, t]));
    return favorites
      .map((id) => byId.get(id))
      .filter((t): t is ToolDef => Boolean(t));
  }, [favorites]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key !== '/' || e.metaKey || e.ctrlKey || e.altKey) return;
      const tag = (e.target as HTMLElement | null)?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || (e.target as HTMLElement | null)?.isContentEditable) {
        return;
      }
      e.preventDefault();
      searchInputRef.current?.focus();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  const filtered = useMemo(() => {
    let tools = query.trim() ? searchTools(query) : TOOLS;
    if (activeCategory === 'favorites') {
      tools = tools.filter((t) => favorites.includes(t.id));
    } else if (activeCategory === 'recent') {
      const recentIds = loadRecents();
      tools = recentIds
        .map((id) => tools.find((t) => t.id === id))
        .filter(Boolean) as ToolDef[];
    } else if (activeCategory !== 'all') {
      tools = tools.filter((t) => t.category === activeCategory);
    }
    return tools;
  }, [query, activeCategory, favorites]);

  const groupedByCategory = useMemo(() => {
    if (activeCategory !== 'all' || query.trim()) return null;
    const groups: Record<string, ToolDef[]> = {};
    CATEGORIES.forEach((c) => {
      groups[c.id] = [];
    });
    TOOLS.forEach((t) => {
      if (groups[t.category]) groups[t.category].push(t);
    });
    return groups;
  }, [activeCategory, query]);

  const resetFilters = () => {
    setQuery('');
    setActiveCategory('all');
  };

  return (
    <VStack minHeight="100vh" className="bg-background text-foreground">
      <SkipToContent />
      <SEOHead seo={toolsPageSEO} />
      {/* Top Navigation */}
      <header className="sticky top-0 z-30 border-b border-border bg-background/95 backdrop-blur-sm">
        <HStack
          align="center"
          justify="between"
          wrap="wrap"
          gap={4}
          className="max-w-6xl mx-auto px-5 sm:px-6 min-h-16 py-2"
        >
          <HStack align="center" gap={2} className="min-w-0">
            <Link to="/" className="flex items-center gap-2.5 font-semibold text-base tracking-tight shrink-0">
              <BrandLogo className="w-8 h-8 object-contain" alt="ClipSafe" />
              <Text weight="semibold" size="base" color="inherit">ClipSafe</Text>
            </Link>
            <Text color="secondary" className="opacity-40" aria-hidden="true">/</Text>
            <Text weight="medium" size="sm" color="secondary" maxLines={1}>Tools</Text>
          </HStack>

          <HStack align="center" wrap="wrap" gap={2}>
            <ThemeToggle />
            <Button asChild size="sm" className="h-9 px-4 gap-1.5">
              <Link to="/editor">
                <Film className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Open Video Editor</span>
              </Link>
            </Button>
          </HStack>
        </HStack>
      </header>

      <main id="main-content" tabIndex={-1} className="w-full max-w-6xl mx-auto px-5 sm:px-6 py-8 md:py-12 outline-none">
        {/* Page Heading & Search */}
        <VStack gap={2} className="max-w-2xl mb-6">
          <Heading level={1} weight="semibold" className="text-3xl sm:text-4xl tracking-tight text-foreground">
            All video tools
          </Heading>
          <Text as="p" color="secondary" className="text-sm sm:text-base text-muted-foreground">
            Every tool runs 100% locally in your browser with zero uploads.
          </Text>
        </VStack>

        <div className="max-w-xl mb-6">
          <TextInput
            ref={searchInputRef}
            type="search"
            label="Search tools"
            isLabelHidden
            value={query}
            onChange={(val) => setQuery(val)}
            placeholder="Search tools (e.g. trim, compress, gif, subtitles)... Press /"
            startIcon={<Search className="w-4 h-4 text-muted-foreground" aria-hidden="true" />}
            hasClear
            size="lg"
            width="100%"
            controlClassName="bg-surface border-control-border rounded-xl"
          />
        </div>

        {/* Category Filter Pills */}
        <ToggleGroup
          type="single"
          variant="unstyled"
          size="none"
          value={activeCategory}
          onValueChange={(v) => {
            if (v) setActiveCategory(v as FilterOption);
          }}
          aria-label="Filter tools by category"
          className="flex items-center justify-start gap-2 overflow-x-auto pb-3 mb-8 -mx-1 px-1"
        >
          <ToggleGroupItem
            value="all"
            className={cn(
              'px-3.5 py-1.5 rounded-full text-xs sm:text-sm font-medium whitespace-nowrap transition-colors border',
              activeCategory === 'all'
                ? 'bg-foreground text-background border-foreground'
                : 'bg-surface text-muted-foreground border-border hover:text-foreground hover:bg-surface-elevated'
            )}
          >
            All ({TOOLS.length})
          </ToggleGroupItem>

          <ToggleGroupItem
            value="favorites"
            className={cn(
              'inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-full text-xs sm:text-sm font-medium whitespace-nowrap transition-colors border',
              activeCategory === 'favorites'
                ? 'bg-foreground text-background border-foreground'
                : 'bg-surface text-muted-foreground border-border hover:text-foreground hover:bg-surface-elevated'
            )}
          >
            <Star className="w-3.5 h-3.5" aria-hidden="true" />
            Favorites{favorites.length > 0 ? ` (${favorites.length})` : ''}
          </ToggleGroupItem>

          <ToggleGroupItem
            value="recent"
            className={cn(
              'inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-full text-xs sm:text-sm font-medium whitespace-nowrap transition-colors border',
              activeCategory === 'recent'
                ? 'bg-foreground text-background border-foreground'
                : 'bg-surface text-muted-foreground border-border hover:text-foreground hover:bg-surface-elevated'
            )}
          >
            <Clock className="w-3.5 h-3.5" aria-hidden="true" />
            Recent
          </ToggleGroupItem>

          {CATEGORIES.map((cat) => (
            <ToggleGroupItem
              key={cat.id}
              value={cat.id}
              className={cn(
                'px-3.5 py-1.5 rounded-full text-xs sm:text-sm font-medium whitespace-nowrap transition-colors border',
                activeCategory === cat.id
                  ? 'bg-foreground text-background border-foreground'
                  : 'bg-surface text-muted-foreground border-border hover:text-foreground hover:bg-surface-elevated'
              )}
            >
              {cat.title}
            </ToggleGroupItem>
          ))}
        </ToggleGroup>

        {/* Tools Grid */}
        {groupedByCategory && !query.trim() ? (
          <VStack gap={10} className="min-w-0">
            {pinnedTools.length > 0 && (
              <VStack as="section" gap={4} aria-labelledby="pinned-tools-heading" data-testid="tools-browser-pinned" className="min-w-0">
                <HStack align="center" gap={2}>
                  <Pin className="w-4 h-4 text-primary shrink-0" aria-hidden="true" />
                  <Heading level={2} id="pinned-tools-heading" weight="semibold" className="text-base text-foreground">
                    Pinned Tools
                  </Heading>
                  <Badge variant="secondary" className="text-xs tabular-nums px-2 py-0">
                    {pinnedTools.length}
                  </Badge>
                </HStack>
                <div className="grid grid-cols-[repeat(auto-fill,minmax(min(100%,18rem),1fr))] gap-4 min-w-0">
                  {pinnedTools.map((tool) => (
                    <ToolCard
                      key={`pinned-${tool.id}`}
                      tool={tool}
                      isFav
                      onToggleFav={() => toggleFav(tool.id)}
                    />
                  ))}
                </div>
              </VStack>
            )}
            {CATEGORIES.map((cat) => {
              const tools = groupedByCategory[cat.id];
              if (!tools || tools.length === 0) return null;
              return (
                <VStack as="section" gap={4} key={cat.id} aria-labelledby={`cat-${cat.id}`} className="min-w-0">
                  <HStack align="center" gap={2}>
                    <ToolIcon name={cat.icon} className="w-4 h-4 text-primary shrink-0" />
                    <Heading level={2} id={`cat-${cat.id}`} weight="semibold" className="text-base text-foreground">
                      {cat.title}
                    </Heading>
                    <Badge variant="secondary" className="text-xs tabular-nums px-2 py-0">
                      {tools.length}
                    </Badge>
                  </HStack>
                  <div className="grid grid-cols-[repeat(auto-fill,minmax(min(100%,18rem),1fr))] gap-4 min-w-0">
                    {tools.map((tool) => (
                      <ToolCard
                        key={tool.id}
                        tool={tool}
                        isFav={favorites.includes(tool.id)}
                        onToggleFav={() => toggleFav(tool.id)}
                      />
                    ))}
                  </div>
                </VStack>
              );
            })}
          </VStack>
        ) : (
          <VStack gap={4} className="min-w-0">
            <Text as="p" size="xsm" weight="medium" color="secondary" className="text-xs text-muted-foreground">
              {filtered.length} {filtered.length === 1 ? 'tool' : 'tools'} found
            </Text>
            {filtered.length > 0 ? (
              <div className="grid grid-cols-[repeat(auto-fill,minmax(min(100%,18rem),1fr))] gap-4 min-w-0">
                {filtered.map((tool) => (
                  <ToolCard
                    key={tool.id}
                    tool={tool}
                    isFav={favorites.includes(tool.id)}
                    onToggleFav={() => toggleFav(tool.id)}
                  />
                ))}
              </div>
            ) : (
              <Card variant="muted" padding={0} className="rounded-2xl border border-border bg-surface py-16 px-6 text-center">
                <VStack align="center" gap={3}>
                  <Search className="w-8 h-8 text-muted-foreground/40" aria-hidden="true" />
                  <VStack align="center" gap={1}>
                    <Text as="p" size="sm" weight="medium" color="inherit" className="text-foreground">
                      {query.trim()
                        ? `No tools found for "${query}"`
                        : activeCategory === 'favorites'
                          ? 'No favorite tools yet'
                          : 'No recently used tools yet'}
                    </Text>
                    <Text as="p" size="xsm" color="secondary" className="text-xs text-muted-foreground">
                      {query.trim()
                        ? 'Try a different keyword or browse all categories.'
                        : 'Star tools or open one to see it here.'}
                    </Text>
                  </VStack>
                  <Button variant="outline" size="sm" onClick={resetFilters}>
                    Show all tools
                  </Button>
                </VStack>
              </Card>
            )}
          </VStack>
        )}
      </main>
    </VStack>
  );
}
