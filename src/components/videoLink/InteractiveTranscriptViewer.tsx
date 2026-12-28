import { useState, useMemo } from 'react';
import {
  Search,
  Edit3,
  Check,
  X,
  Scissors,
  Clock,
  User,
  Trash2,
  Play,
} from 'lucide-react';
import { Input } from '@/components/ui/input';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { ScrollArea } from '@/components/ui/scroll-area';
import { cn } from '@/lib/utils';
import {
  formatDisplayTime,
  type TranscriptSegment,
} from '@/lib/videoLink/transcriptParser';

interface InteractiveTranscriptViewerProps {
  segments: TranscriptSegment[];
  currentTime: number;
  clipRange: { start: number; end: number } | null;
  onSeek: (seconds: number) => void;
  onUpdateSegment: (id: string, updates: Partial<Pick<TranscriptSegment, 'text' | 'speaker'>>) => void;
  onDeleteSegment: (id: string) => void;
  onSetClipStart: (seconds: number) => void;
  onSetClipEnd: (seconds: number) => void;
}

function highlightMatches(text: string, query: string): React.ReactNode {
  if (!query.trim()) return text;
  const escaped = query.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const parts = text.split(new RegExp(`(${escaped})`, 'gi'));
  return parts.map((part, idx) =>
    part.toLowerCase() === query.toLowerCase() ? (
      <mark key={idx} className="bg-primary/25 text-foreground rounded px-0.5 font-medium">
        {part}
      </mark>
    ) : (
      <span key={idx}>{part}</span>
    ),
  );
}

export function InteractiveTranscriptViewer({
  segments,
  currentTime,
  clipRange,
  onSeek,
  onUpdateSegment,
  onDeleteSegment,
  onSetClipStart,
  onSetClipEnd,
}: InteractiveTranscriptViewerProps) {
  const [searchQuery, setSearchQuery] = useState('');
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editText, setEditText] = useState('');
  const [editSpeaker, setEditSpeaker] = useState('');

  const filteredSegments = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return segments;
    return segments.filter(
      (s) =>
        s.text.toLowerCase().includes(q) ||
        (s.speaker && s.speaker.toLowerCase().includes(q)),
    );
  }, [segments, searchQuery]);

  const startEdit = (seg: TranscriptSegment) => {
    setEditingId(seg.id);
    setEditText(seg.text);
    setEditSpeaker(seg.speaker || '');
  };

  const commitEdit = (id: string) => {
    const trimmed = editText.trim();
    if (trimmed) {
      onUpdateSegment(id, {
        text: trimmed,
        speaker: editSpeaker.trim() || undefined,
      });
    }
    setEditingId(null);
  };

  const cancelEdit = () => {
    setEditingId(null);
    setEditText('');
    setEditSpeaker('');
  };

  const totalWords = useMemo(
    () => segments.reduce((sum, s) => sum + s.text.split(/\s+/).filter(Boolean).length, 0),
    [segments],
  );

  return (
    <div className="flex flex-col h-full rounded-xl border border-border bg-card overflow-hidden">
      {/* Toolbar */}
      <div className="flex flex-wrap items-center gap-2 px-3 py-2.5 border-b border-border bg-surface/60">
        <div className="relative flex-1 min-w-[180px]">
          <Search className="w-3.5 h-3.5 text-muted-foreground absolute left-2.5 top-1/2 -translate-y-1/2" />
          <Input
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search transcript or speaker..."
            aria-label="Search transcript"
            className="h-8 pl-8 text-xs bg-background"
          />
        </div>
        <div className="flex items-center gap-1.5 text-2xs text-muted-foreground">
          <Badge variant="secondary" className="text-3xs font-mono">
            {filteredSegments.length}/{segments.length} cues
          </Badge>
          <Badge variant="outline" className="text-3xs font-mono">
            {totalWords} words
          </Badge>
        </div>
      </div>

      {/* Transcript list */}
      {segments.length === 0 ? (
        <div className="flex-1 flex flex-col items-center justify-center p-10 text-center text-muted-foreground gap-2">
          <Clock className="w-8 h-8 opacity-30" />
          <p className="text-sm font-medium text-foreground">No transcript loaded yet</p>
          <p className="text-xs max-w-sm">
            Transcribe a direct media URL or local file with Local Whisper AI, fetch YouTube captions via a BYO instance, capture tab audio, or paste SRT/VTT/raw text.
          </p>
        </div>
      ) : filteredSegments.length === 0 ? (
        <div className="flex-1 flex flex-col items-center justify-center p-10 text-center text-muted-foreground gap-2">
          <Search className="w-7 h-7 opacity-30" />
          <p className="text-sm">No segments matching &ldquo;{searchQuery}&rdquo;</p>
          <Button variant="ghost" size="sm" onClick={() => setSearchQuery('')}>
            Clear search
          </Button>
        </div>
      ) : (
        <ScrollArea className="flex-1 max-h-[540px]">
          <div className="divide-y divide-border/60">
            {filteredSegments.map((seg) => {
              const isActive = currentTime >= seg.start && currentTime < seg.end;
              const isInClipRange =
                clipRange !== null &&
                seg.end >= clipRange.start &&
                seg.start <= clipRange.end;
              const isEditing = editingId === seg.id;

              return (
                <div
                  key={seg.id}
                  className={cn(
                    'group px-3.5 py-2.5 transition-colors',
                    isActive && 'bg-primary/10 border-l-2 border-l-primary',
                    !isActive && isInClipRange && 'bg-secondary/10 border-l-2 border-l-secondary',
                    !isActive && !isInClipRange && 'hover:bg-surface-elevated/60',
                  )}
                >
                  <div className="flex items-start gap-2.5">
                    {/* Timestamp Seek Button */}
                    <button
                      type="button"
                      onClick={() => onSeek(seg.start)}
                      title={`Seek to ${formatDisplayTime(seg.start)}`}
                      className={cn(
                        'mt-0.5 px-1.5 py-0.5 rounded font-mono text-2xs flex items-center gap-1 flex-shrink-0 transition-colors',
                        isActive
                          ? 'bg-primary text-primary-foreground font-semibold'
                          : 'bg-muted text-muted-foreground hover:bg-primary/20 hover:text-primary',
                      )}
                    >
                      <Play className="w-2.5 h-2.5 fill-current" />
                      {formatDisplayTime(seg.start)}
                    </button>

                    {/* Content */}
                    <div className="flex-1 min-w-0">
                      {isEditing ? (
                        <div className="space-y-2">
                          <div className="flex items-center gap-2">
                            <User className="w-3.5 h-3.5 text-muted-foreground flex-shrink-0" />
                            <Input
                              value={editSpeaker}
                              onChange={(e) => setEditSpeaker(e.target.value)}
                              placeholder="Speaker (optional)"
                              aria-label="Edit speaker"
                              className="h-7 text-xs max-w-[180px]"
                            />
                          </div>
                          <textarea
                            value={editText}
                            onChange={(e) => setEditText(e.target.value)}
                            rows={2}
                            aria-label="Edit segment text"
                            className="w-full rounded-md border border-input bg-background px-2.5 py-1.5 text-xs focus:outline-none focus:ring-1 focus:ring-primary"
                          />
                          <div className="flex items-center gap-1.5">
                            <Button size="sm" className="h-6 text-2xs gap-1" onClick={() => commitEdit(seg.id)}>
                              <Check className="w-3 h-3" /> Save
                            </Button>
                            <Button size="sm" variant="ghost" className="h-6 text-2xs gap-1" onClick={cancelEdit}>
                              <X className="w-3 h-3" /> Cancel
                            </Button>
                          </div>
                        </div>
                      ) : (
                        <div
                          onClick={() => onSeek(seg.start)}
                          className="cursor-pointer space-y-0.5"
                        >
                          {seg.speaker && (
                            <span className="inline-flex items-center gap-1 text-3xs font-semibold uppercase tracking-wide text-secondary mr-1.5">
                              <User className="w-2.5 h-2.5" />
                              {highlightMatches(seg.speaker, searchQuery)}
                            </span>
                          )}
                          <p className="text-xs sm:text-sm leading-relaxed text-foreground/95 break-words">
                            {highlightMatches(seg.text, searchQuery)}
                          </p>
                        </div>
                      )}
                    </div>

                    {/* Row Actions */}
                    {!isEditing && (
                      <div className="flex items-center gap-0.5 opacity-80 sm:opacity-0 sm:group-hover:opacity-100 sm:group-focus-within:opacity-100 sm:focus-within:opacity-100 transition-opacity flex-shrink-0">
                        <Button
                          type="button"
                          variant="ghost"
                          size="sm"
                          className="h-6 px-1.5 text-3xs focus:opacity-100"
                          title="Set as clip start"
                          onClick={() => onSetClipStart(seg.start)}
                        >
                          <Scissors className="w-3 h-3 mr-0.5" aria-hidden="true" /> In
                        </Button>
                        <Button
                          type="button"
                          variant="ghost"
                          size="sm"
                          className="h-6 px-1.5 text-3xs focus:opacity-100"
                          title="Set as clip end"
                          onClick={() => onSetClipEnd(seg.end)}
                        >
                          Out
                        </Button>
                        <Button
                          type="button"
                          variant="ghost"
                          size="icon"
                          className="h-6 w-6 focus:opacity-100"
                          title="Edit segment"
                          aria-label={`Edit segment at ${formatDisplayTime(seg.start)}`}
                          onClick={() => startEdit(seg)}
                        >
                          <Edit3 className="w-3 h-3" />
                        </Button>
                        <Button
                          type="button"
                          variant="ghost"
                          size="icon"
                          className="h-6 w-6 text-muted-foreground hover:text-destructive"
                          title="Delete segment"
                          aria-label={`Delete segment at ${formatDisplayTime(seg.start)}`}
                          onClick={() => onDeleteSegment(seg.id)}
                        >
                          <Trash2 className="w-3 h-3" />
                        </Button>
                      </div>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </ScrollArea>
      )}
    </div>
  );
}
