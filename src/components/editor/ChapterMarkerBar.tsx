import { memo, useState, useCallback, useEffect, useRef } from 'react';
import { useShallow } from 'zustand/react/shallow';
import { Bookmark, Check, Copy, Pencil, Trash2, X } from 'lucide-react';
import { useEditorStore, type TimelineChapter } from '@/stores/editorStore';
import { formatChapterTimestamp, formatYouTubeChapters } from '@/lib/chapters';
import { Button, IconButton } from '@/components/ui/button';
import { cn } from '@/lib/utils';
import { toast } from 'sonner';

const TRACK_HEADER_WIDTH = 148;

interface ChapterMarkerBarProps {
  zoom: number;
  duration: number;
}

/**
 * Render-isolated timeline ruler bar displaying named chapter marker pins.
 *
 * - Each pin is an accessible `>= 24×24px` `<button>` that seeks the playhead.
 * - Editing/renaming/deleting opens a clean sibling editor bar (never nested
 *   inside the pin button) to uphold WCAG 2.2 AA zero-nested-interactive rules.
 */
export const ChapterMarkerBar = memo(function ChapterMarkerBar({
  zoom,
  duration,
}: ChapterMarkerBarProps) {
  const { chapters, setPlayhead, updateChapter, removeChapter, announce } = useEditorStore(
    useShallow((s) => ({
      chapters: s.chapters,
      setPlayhead: s.setPlayhead,
      updateChapter: s.updateChapter,
      removeChapter: s.removeChapter,
      announce: s.announce,
    })),
  );

  const [editingId, setEditingId] = useState<string | null>(null);
  const [draftLabel, setDraftLabel] = useState('');
  const [draftTime, setDraftTime] = useState('');
  const inputRef = useRef<HTMLInputElement>(null);

  const editingChapter: TimelineChapter | null =
    editingId ? chapters.find((c) => c.id === editingId) ?? null : null;

  useEffect(() => {
    if (editingChapter) {
      inputRef.current?.focus();
      inputRef.current?.select();
    }
  }, [editingChapter]);

  const openEditor = useCallback((chapter: TimelineChapter) => {
    setEditingId(chapter.id);
    setDraftLabel(chapter.label);
    setDraftTime(chapter.time.toFixed(2));
  }, []);

  const closeEditor = useCallback(() => {
    setEditingId(null);
  }, []);

  const handleSaveEdit = useCallback(
    (e: React.FormEvent) => {
      e.preventDefault();
      if (!editingChapter) return;
      const parsedTime = Number(draftTime);
      const nextTime = Number.isFinite(parsedTime) ? Math.max(0, parsedTime) : editingChapter.time;
      const nextLabel = draftLabel.trim() || editingChapter.label;
      updateChapter(editingChapter.id, { label: nextLabel, time: nextTime });
      announce(`Updated chapter ${nextLabel} at ${formatChapterTimestamp(nextTime)}`);
      setEditingId(null);
    },
    [editingChapter, draftLabel, draftTime, updateChapter, announce],
  );

  const handleDeleteEdit = useCallback(() => {
    if (!editingChapter) return;
    removeChapter(editingChapter.id);
    setEditingId(null);
  }, [editingChapter, removeChapter]);

  if (chapters.length === 0) return null;

  return (
    <div
      className="relative flex border-b border-border/80 bg-muted/20 flex-shrink-0"
      data-testid="timeline-chapter-bar"
      onClick={(e) => e.stopPropagation()}
    >
      <div
        className="flex-shrink-0 border-r border-border px-2 flex items-center gap-1 text-3xs font-mono text-muted-foreground"
        style={{ width: TRACK_HEADER_WIDTH }}
      >
        <Bookmark className="w-3 h-3 text-amber-500 flex-shrink-0" aria-hidden="true" />
        <span className="truncate">CHAPTERS ({chapters.length})</span>
      </div>

      <div
        className="h-7 relative flex-shrink-0"
        style={{ width: Math.max(duration * zoom, 1) }}
        role="group"
        aria-label="Timeline chapter markers"
      >
        {chapters.map((chapter) => {
          const isEditing = editingId === chapter.id;
          const pinColor = chapter.color || '#f59e0b';
          const ts = formatChapterTimestamp(chapter.time);
          return (
            <div
              key={chapter.id}
              className="absolute top-0.5 flex items-center gap-0.5"
              style={{ left: Math.max(0, chapter.time * zoom - 12) }}
            >
              <button
                type="button"
                data-testid={`chapter-pin-${chapter.id}`}
                aria-label={`Chapter ${chapter.label} at ${ts}. Click to seek playhead.`}
                title={`${ts} — ${chapter.label} (click to seek)`}
                onClick={(e) => {
                  e.stopPropagation();
                  setPlayhead(chapter.time);
                  announce(`Jumped to chapter ${chapter.label} at ${ts}`);
                }}
                onDoubleClick={(e) => {
                  e.stopPropagation();
                  openEditor(chapter);
                }}
                className={cn(
                  'min-w-[24px] min-h-[24px] h-6 px-1.5 inline-flex items-center gap-1 rounded border text-3xs font-medium transition-colors',
                  'bg-card/95 hover:bg-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
                  isEditing ? 'border-primary ring-1 ring-primary/40' : 'border-border',
                )}
              >
                <span
                  className="w-2 h-2 rounded-full flex-shrink-0"
                  style={{ backgroundColor: pinColor }}
                  aria-hidden="true"
                />
                <span className="max-w-[96px] truncate text-foreground">{chapter.label}</span>
              </button>
              <button
                type="button"
                aria-label={`Edit chapter ${chapter.label}`}
                title={`Edit or delete chapter ${chapter.label}`}
                onClick={(e) => {
                  e.stopPropagation();
                  if (isEditing) {
                    closeEditor();
                  } else {
                    openEditor(chapter);
                  }
                }}
                className="min-w-[24px] min-h-[24px] h-6 w-6 inline-flex items-center justify-center rounded border border-transparent text-muted-foreground hover:text-foreground hover:bg-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              >
                <Pencil className="w-3 h-3" aria-hidden="true" />
              </button>
            </div>
          );
        })}
      </div>

      {/* Sibling inline popover for renaming / adjusting / deleting the active chapter */}
      {editingChapter && (
        <form
          role="dialog"
          aria-label={`Edit chapter ${editingChapter.label}`}
          data-testid="chapter-editor-popover"
          onSubmit={handleSaveEdit}
          onKeyDown={(e) => {
            if (e.key === 'Escape') {
              e.stopPropagation();
              closeEditor();
            }
          }}
          className="fixed bottom-4 right-4 z-50 flex flex-wrap items-center gap-2 rounded-lg border border-border bg-popover p-2.5 shadow-xl text-xs"
        >
          <label className="sr-only" htmlFor="chapter-edit-label">
            Chapter label
          </label>
          <input
            ref={inputRef}
            id="chapter-edit-label"
            type="text"
            value={draftLabel}
            onChange={(e) => setDraftLabel(e.target.value)}
            maxLength={120}
            placeholder="Chapter title"
            className="h-7 w-40 rounded border border-border bg-background px-2 text-xs text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          />
          <label className="sr-only" htmlFor="chapter-edit-time">
            Chapter time in seconds
          </label>
          <input
            id="chapter-edit-time"
            type="number"
            min={0}
            step={0.1}
            value={draftTime}
            onChange={(e) => setDraftTime(e.target.value)}
            className="h-7 w-20 rounded border border-border bg-background px-2 font-mono text-xs text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          />
          <Button type="submit" size="sm" className="h-7 px-2.5 text-xs">
            Save
          </Button>
          <IconButton
            type="button"
            variant="ghost"
            className="h-7 w-7 text-destructive hover:text-destructive"
            aria-label={`Delete chapter ${editingChapter.label}`}
            onClick={handleDeleteEdit}
          >
            <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
          </IconButton>
          <IconButton
            type="button"
            variant="ghost"
            className="h-7 w-7"
            aria-label="Close chapter editor"
            onClick={closeEditor}
          >
            <X className="w-3.5 h-3.5" aria-hidden="true" />
          </IconButton>
        </form>
      )}
    </div>
  );
});

interface CopyChaptersButtonProps {
  className?: string;
  compact?: boolean;
}

/**
 * Render-isolated button that copies YouTube-formatted chapter timestamps to the
 * clipboard and exposes `role="status"` feedback alongside a toast notification.
 */
export const CopyChaptersButton = memo(function CopyChaptersButton({
  className,
  compact = false,
}: CopyChaptersButtonProps) {
  const chapters = useEditorStore((s) => s.chapters);
  const [statusMessage, setStatusMessage] = useState('');
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    if (!copied) return;
    const timer = setTimeout(() => {
      setCopied(false);
      setStatusMessage('');
    }, 2500);
    return () => clearTimeout(timer);
  }, [copied]);

  const handleCopy = useCallback(async () => {
    const formatted = formatYouTubeChapters(chapters);
    if (!formatted) return;

    try {
      if (navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
        await navigator.clipboard.writeText(formatted);
      }
      const lineCount = formatted.split('\n').length;
      const msg = `Copied ${lineCount} YouTube ${lineCount === 1 ? 'chapter' : 'chapters'} to clipboard`;
      setCopied(true);
      setStatusMessage(msg);
      toast.success(msg);
    } catch {
      const msg = 'Could not copy chapters to clipboard';
      setStatusMessage(msg);
      toast.error(msg);
    }
  }, [chapters]);

  if (chapters.length === 0) return null;

  return (
    <span className="inline-flex items-center gap-1">
      <Button
        type="button"
        variant="outline"
        size="sm"
        data-testid="copy-chapters-btn"
        onClick={() => {
          void handleCopy();
        }}
        className={cn(
          compact ? 'h-6 min-h-[24px] px-2 text-3xs gap-1' : 'h-8 min-h-[32px] px-2.5 text-xs gap-1.5',
          className,
        )}
      >
        {copied ? (
          <Check className="w-3 h-3 text-emerald-500" aria-hidden="true" />
        ) : (
          <Copy className="w-3 h-3" aria-hidden="true" />
        )}
        <span>{copied ? 'Copied Chapters' : 'Copy Chapters'}</span>
      </Button>
      <span role="status" aria-live="polite" className="sr-only">
        {statusMessage}
      </span>
    </span>
  );
});
