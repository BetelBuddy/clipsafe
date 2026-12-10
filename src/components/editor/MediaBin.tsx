import { useState, useMemo, useRef, useCallback } from 'react';
import { useEditorStore, getNextClipColor, type TrackType } from '@/stores/editorStore';
import { useCaptionsStore } from '@/stores/captionsStore';
import { Plus, Film, Music, Image, Trash2, Search, LayoutGrid, List, Upload, Type, Subtitles } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { ScrollArea } from '@/components/ui/scroll-area';
import { formatBytes, formatTime } from '@/lib/ffmpeg';
import { buildMediaFile, isSubtitleFile, parseSubtitleText } from '@/lib/mediaImport';
import { toast } from 'sonner';

type SortMode = 'name' | 'date' | 'size' | 'duration';

export function MediaBin() {
  const { mediaFiles, removeMediaFile, importAndAddToTimeline, addClip, addTextClip, tracks, addTrack, playhead } = useEditorStore();
  const inputRef = useRef<HTMLInputElement>(null);
  const [search, setSearch] = useState('');
  const [sortBy, setSortBy] = useState<SortMode>('date');
  const [gridView, setGridView] = useState(true);

  const handleFiles = useCallback(
    async (files: FileList | null) => {
      if (!files) return;
      for (const file of Array.from(files)) {
        if (isSubtitleFile(file)) {
          const text = await file.text();
          const segs = parseSubtitleText(text);
          if (segs.length > 0) {
            useCaptionsStore.getState().setSegments(segs, 'imported-srt');
            toast.success(`Loaded captions from ${file.name}`);
          } else {
            toast.error(`No subtitle cues found in ${file.name}`);
          }
          continue;
        }
        const media = await buildMediaFile(file);
        importAndAddToTimeline(media);
      }
    },
    [importAndAddToTimeline],
  );

  const handleAddMediaToTimeline = (mediaId: string) => {
    const media = mediaFiles.find((m) => m.id === mediaId);
    if (!media) return;
    const trackType: TrackType = media.type === 'audio' ? 'audio' : 'video';
    let track = tracks.find((t) => t.type === trackType && !t.locked);
    if (!track) {
      const id = addTrack(trackType);
      track = useEditorStore.getState().tracks.find((t) => t.id === id)!;
    }
    const dur = media.duration || 5;
    addClip({
      id: crypto.randomUUID(),
      trackId: track.id,
      type: media.type,
      sourceFileId: media.id,
      sourceFileName: media.name,
      startOnTimeline: playhead,
      trimStart: 0,
      trimEnd: dur,
      duration: dur,
      sourceDuration: dur,
      filters: [],
      color: getNextClipColor(),
      label: media.name.replace(/\.[^/.]+$/, ''),
      opacity: 1,
      volume: 1,
      speed: 1,
    });
    toast.success(`Added "${media.name}" to timeline`);
  };

  const filtered = useMemo(() => {
    let items = [...mediaFiles];
    if (search) items = items.filter((f) => f.name.toLowerCase().includes(search.toLowerCase()));
    items.sort((a, b) => {
      switch (sortBy) {
        case 'name': return a.name.localeCompare(b.name);
        case 'size': return b.size - a.size;
        case 'duration': return b.duration - a.duration;
        default: return b.addedAt - a.addedAt;
      }
    });
    return items;
  }, [mediaFiles, search, sortBy]);

  const TypeIcon = ({ type }: { type: string }) => {
    if (type === 'video') return <Film className="w-3.5 h-3.5 text-blue-400" />;
    if (type === 'audio') return <Music className="w-3.5 h-3.5 text-emerald-400" />;
    return <Image className="w-3.5 h-3.5 text-amber-400" />;
  };

  return (
    <div
      className="h-full flex flex-col bg-card"
      onDrop={(e) => { e.preventDefault(); handleFiles(e.dataTransfer.files); }}
      onDragOver={(e) => e.preventDefault()}
    >
      <div className="flex items-center justify-between px-3 py-2 border-b border-border gap-1">
        <span className="text-xs font-semibold text-muted-foreground uppercase tracking-wider flex-shrink-0">Media Bin</span>
        <div className="flex items-center gap-1">
          <Button variant="ghost" size="icon" className="h-6 w-6" title="Add text clip" onClick={() => addTextClip('New Title')}>
            <Type className="w-3 h-3" />
          </Button>
          <Button variant="ghost" size="icon" className="h-6 w-6" onClick={() => setGridView(!gridView)}>
            {gridView ? <List className="w-3 h-3" /> : <LayoutGrid className="w-3 h-3" />}
          </Button>
          <Button variant="ghost" size="icon" className="h-6 w-6" onClick={() => inputRef.current?.click()} title="Import media or SRT/VTT">
            <Plus className="w-3.5 h-3.5" />
          </Button>
        </div>
        <input
          ref={inputRef}
          type="file"
          multiple
          accept="video/*,audio/*,image/*,.srt,.vtt"
          className="hidden"
          onChange={(e) => { handleFiles(e.target.files); e.currentTarget.value = ''; }}
        />
      </div>

      {mediaFiles.length > 0 && (
        <div className="px-2 py-1.5 flex gap-1 border-b border-border">
          <div className="relative flex-1">
            <Search className="absolute left-2 top-1/2 -translate-y-1/2 w-3 h-3 text-muted-foreground" />
            <Input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search..." className="h-6 text-[10px] pl-6" />
          </div>
          <select
            value={sortBy}
            onChange={(e) => setSortBy(e.target.value as SortMode)}
            className="h-6 text-[10px] bg-transparent border border-border rounded px-1 text-muted-foreground"
          >
            <option value="date">Recent</option>
            <option value="name">Name</option>
            <option value="size">Size</option>
            <option value="duration">Length</option>
          </select>
        </div>
      )}

      <ScrollArea className="flex-1">
        {filtered.length === 0 ? (
          <button
            type="button"
            onClick={() => inputRef.current?.click()}
            className="flex flex-col items-center justify-center h-44 w-full text-muted-foreground text-xs gap-2.5 p-4 hover:bg-accent/30 transition-colors cursor-pointer"
          >
            <div className="w-12 h-12 rounded-xl bg-muted/50 flex items-center justify-center">
              <Upload className="w-5 h-5 opacity-60" />
            </div>
            <span className="font-medium">{search ? 'No results' : 'Import Media & Captions'}</span>
            {!search && (
              <span className="text-[10px] opacity-70 text-center">
                Video, Audio, Images, SRT/VTT
              </span>
            )}
          </button>
        ) : gridView ? (
          <div className="p-2 grid grid-cols-2 gap-1.5">
            {filtered.map((f) => (
              <div
                key={f.id}
                className="rounded-md border border-border overflow-hidden cursor-grab hover:border-primary/50 transition-colors group relative bg-background/40"
                draggable
                onDragStart={(e) => e.dataTransfer.setData('media-id', f.id)}
              >
                <div className="aspect-video bg-muted/40 flex items-center justify-center overflow-hidden relative">
                  {f.thumbnailUrl ? (
                    <img src={f.thumbnailUrl} className="w-full h-full object-cover" alt={f.name} />
                  ) : f.waveform && f.waveform.length > 0 ? (
                    <div className="w-full h-full px-2 py-2 flex items-end gap-px">
                      {f.waveform.slice(0, 24).map((p, i) => (
                        <div key={i} className="flex-1 bg-emerald-400/70 rounded-t-sm" style={{ height: `${Math.max(15, p * 100)}%` }} />
                      ))}
                    </div>
                  ) : (
                    <TypeIcon type={f.type} />
                  )}
                  <button
                    type="button"
                    onClick={() => handleAddMediaToTimeline(f.id)}
                    className="absolute bottom-1 right-1 opacity-0 group-hover:opacity-100 bg-primary text-primary-foreground rounded p-0.5 transition-opacity"
                    title="Add to timeline"
                  >
                    <Plus className="w-3 h-3" />
                  </button>
                </div>
                {f.duration > 0 && (
                  <span className="absolute top-1 right-1 bg-background/85 text-[9px] font-mono text-muted-foreground px-1 rounded">
                    {formatTime(f.duration)}
                  </span>
                )}
                <div className="px-1.5 py-1 flex items-center gap-1">
                  <span className="text-[10px] truncate flex-1">{f.name}</span>
                  <button type="button" onClick={() => removeMediaFile(f.id)} className="opacity-0 group-hover:opacity-100 text-destructive flex-shrink-0">
                    <Trash2 className="w-2.5 h-2.5" />
                  </button>
                </div>
              </div>
            ))}
          </div>
        ) : (
          <div className="p-2 space-y-0.5">
            {filtered.map((f) => (
              <div
                key={f.id}
                className="flex items-center gap-2 px-2 py-1.5 rounded-md text-xs hover:bg-muted/50 transition-colors group cursor-grab"
                draggable
                onDragStart={(e) => e.dataTransfer.setData('media-id', f.id)}
              >
                <TypeIcon type={f.type} />
                <span className="truncate flex-1">{f.name}</span>
                {f.duration > 0 && <span className="text-muted-foreground font-mono text-[10px]">{formatTime(f.duration)}</span>}
                <span className="text-muted-foreground text-[10px]">{formatBytes(f.size)}</span>
                <button type="button" onClick={() => handleAddMediaToTimeline(f.id)} className="opacity-0 group-hover:opacity-100 text-primary">
                  <Plus className="w-3 h-3" />
                </button>
                <button type="button" onClick={() => removeMediaFile(f.id)} className="opacity-0 group-hover:opacity-100 text-destructive">
                  <Trash2 className="w-3 h-3" />
                </button>
              </div>
            ))}
          </div>
        )}
      </ScrollArea>

      <div className="p-2 border-t border-border flex gap-1.5">
        <Button variant="outline" size="sm" className="h-6 text-[10px] flex-1 gap-1" onClick={() => inputRef.current?.click()}>
          <Subtitles className="w-3 h-3" /> Import Media / SRT
        </Button>
      </div>
    </div>
  );
}
