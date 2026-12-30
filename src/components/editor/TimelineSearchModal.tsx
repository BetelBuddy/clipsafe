import { useEffect, useMemo, useRef, useState } from 'react';
import { useShallow } from 'zustand/react/shallow';
import { Bookmark, Film, Search } from 'lucide-react';
import { VStack } from '@astryxdesign/core/VStack';
import { HStack } from '@astryxdesign/core/HStack';
import { Text } from '@astryxdesign/core/Text';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { useEditorStore } from '@/stores/editorStore';
import {
  searchTimelineItems,
  type TimelineSearchFilter,
  type TimelineSearchResult,
} from '@/lib/timelineSearch';
import { cn } from '@/lib/utils';

export interface TimelineSearchModalProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}

const FILTER_OPTIONS: ReadonlyArray<{ id: TimelineSearchFilter; label: string }> = [
  { id: 'all', label: 'All' },
  { id: 'clips', label: 'Clips' },
  { id: 'chapters', label: 'Chapters' },
];

export function TimelineSearchModal({ open, onOpenChange }: TimelineSearchModalProps) {
  const { clips, tracks, chapters, selectClip, setPlayhead } = useEditorStore(
    useShallow((s) => ({
      clips: s.clips,
      tracks: s.tracks,
      chapters: s.chapters,
      selectClip: s.selectClip,
      setPlayhead: s.setPlayhead,
    })),
  );

  const [query, setQuery] = useState('');
  const [filter, setFilter] = useState<TimelineSearchFilter>('all');
  const [activeIndex, setActiveIndex] = useState(0);
  const inputRef = useRef<HTMLInputElement>(null);

  const results = useMemo(
    () => searchTimelineItems(Object.values(clips), tracks, chapters, query, filter),
    [clips, tracks, chapters, query, filter],
  );

  useEffect(() => {
    if (open) {
      setActiveIndex(0);
      // Defer focus slightly to ensure Radix Dialog content is mounted
      const timer = window.setTimeout(() => {
        inputRef.current?.focus();
      }, 0);
      return () => window.clearTimeout(timer);
    }
    return undefined;
  }, [open]);

  useEffect(() => {
    setActiveIndex((prev) => {
      if (results.length === 0) return 0;
      return Math.min(prev, results.length - 1);
    });
  }, [results.length]);

  const handleSelectResult = (result: TimelineSearchResult) => {
    if (result.kind === 'clip') {
      selectClip(result.id);
    }
    setPlayhead(result.time);
    onOpenChange(false);
  };

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === 'Escape') {
      e.preventDefault();
      onOpenChange(false);
      return;
    }
    if (results.length === 0) return;

    if (e.key === 'ArrowDown') {
      e.preventDefault();
      setActiveIndex((prev) => (prev + 1) % results.length);
      return;
    }
    if (e.key === 'ArrowUp') {
      e.preventDefault();
      setActiveIndex((prev) => (prev - 1 + results.length) % results.length);
      return;
    }
    if (e.key === 'Enter') {
      e.preventDefault();
      const target = results[activeIndex];
      if (target) {
        handleSelectResult(target);
      }
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        className="sm:max-w-lg bg-card border-border p-4 gap-3"
        onKeyDown={handleKeyDown}
        data-testid="timeline-search-modal"
      >
        <DialogHeader className="space-y-1">
          <DialogTitle className="text-sm font-semibold flex items-center gap-2">
            <Search className="w-4 h-4 text-primary" aria-hidden="true" />
            Find Clip or Chapter
          </DialogTitle>
          <DialogDescription className="text-xs text-muted-foreground">
            Jump to any timeline clip or chapter marker. Use ↑/↓ and Enter to jump.
          </DialogDescription>
        </DialogHeader>

        <VStack gap={2}>
          <div className="relative">
            <Search
              className="w-3.5 h-3.5 text-muted-foreground absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none"
              aria-hidden="true"
            />
            <Input
              ref={inputRef}
              value={query}
              onChange={(e) => {
                setQuery(e.target.value);
                setActiveIndex(0);
              }}
              placeholder="Search by clip name, file, track, color, or chapter..."
              aria-label="Search timeline clips and chapters"
              className="h-8 pl-8 text-xs"
              autoFocus
            />
          </div>

          <HStack align="center" justify="between" gap={2}>
            <HStack align="center" gap={1} role="group" aria-label="Filter search results">
              {FILTER_OPTIONS.map((opt) => {
                const isPressed = filter === opt.id;
                return (
                  <button
                    key={opt.id}
                    type="button"
                    aria-pressed={isPressed}
                    onClick={() => {
                      setFilter(opt.id);
                      setActiveIndex(0);
                    }}
                    className={cn(
                      'min-h-[24px] min-w-[24px] px-2.5 py-0.5 rounded border text-3xs font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
                      isPressed
                        ? 'border-primary bg-primary text-primary-foreground'
                        : 'border-border bg-background text-muted-foreground hover:border-primary/50 hover:text-foreground',
                    )}
                  >
                    {opt.label}
                  </button>
                );
              })}
            </HStack>
            <Text as="span" className="text-3xs text-muted-foreground tabular-nums" role="status" aria-live="polite">
              {results.length} {results.length === 1 ? 'result' : 'results'}
            </Text>
          </HStack>
        </VStack>

        <div
          role="listbox"
          aria-label="Timeline search results"
          className="max-h-72 overflow-y-auto divide-y divide-border/50 rounded-md border border-border bg-background"
        >
          {results.length === 0 ? (
            <div className="px-3 py-6 text-center text-xs text-muted-foreground">
              <Text as="p" className="text-xs text-muted-foreground">
                No matching clips or chapters found.
              </Text>
            </div>
          ) : (
            results.map((item, idx) => {
              const isActive = idx === activeIndex;
              return (
                <button
                  key={`${item.kind}-${item.id}`}
                  type="button"
                  role="option"
                  aria-selected={isActive}
                  onMouseEnter={() => setActiveIndex(idx)}
                  onClick={() => handleSelectResult(item)}
                  className={cn(
                    'w-full min-h-[36px] px-3 py-2 text-left flex items-center justify-between gap-2 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
                    isActive ? 'bg-accent text-accent-foreground' : 'hover:bg-muted/50 text-foreground',
                  )}
                >
                  <div className="flex items-center gap-2 min-w-0">
                    {item.colorDot ? (
                      <span
                        className="w-2.5 h-2.5 rounded-full shrink-0"
                        style={{ backgroundColor: item.colorDot }}
                        aria-hidden="true"
                      />
                    ) : item.kind === 'chapter' ? (
                      <Bookmark className="w-3.5 h-3.5 text-amber-500 shrink-0" aria-hidden="true" />
                    ) : (
                      <Film className="w-3.5 h-3.5 text-muted-foreground shrink-0" aria-hidden="true" />
                    )}
                    <div className="min-w-0">
                      <div className="text-xs font-medium truncate flex items-center gap-1.5">
                        <span className="truncate">{item.title}</span>
                        {item.disabled && (
                          <span className="text-3xs text-muted-foreground">(Disabled)</span>
                        )}
                      </div>
                      <div className="text-3xs text-muted-foreground truncate">
                        {item.subtitle}
                      </div>
                    </div>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    <span className="px-1.5 py-0.5 rounded bg-muted text-3xs font-medium text-muted-foreground">
                      {item.badge}
                    </span>
                    <span className="text-xs font-mono text-muted-foreground tabular-nums">
                      {item.formattedTime}
                    </span>
                  </div>
                </button>
              );
            })
          )}
        </div>
      </DialogContent>
    </Dialog>
  );
}
