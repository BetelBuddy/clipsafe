import { useState, useMemo, useRef, useCallback } from 'react';
import { useShallow } from 'zustand/react/shallow';
import { useEditorStore } from '@/stores/editorStore';
import { useCaptionsStore } from '@/stores/captionsStore';
import { Plus, Film, Music, Image, Trash2, Search, LayoutGrid, List, Upload, Link2, Type, Subtitles, Sparkles, Loader2 } from 'lucide-react';
import { Button, IconButton } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { ScrollArea } from '@/components/ui/scroll-area';
import { formatBytes, formatTime } from '@/lib/ffmpeg';
import { buildMediaFiles, isSubtitleFile, parseSubtitleText } from '@/lib/mediaImport';
import { evaluateFileSizeGuard, evaluateFormatDecodeGuidance } from '@/lib/mediaGuards';
import { MediaGuardBanner } from '@/components/MediaGuardBanner';
import { LazyMediaImportModal, prefetchMediaImportModal } from './lazyPanels';
import { LazyPanelBoundary } from './LazyPanelBoundary';
import { toast } from 'sonner';

type SortMode = 'name' | 'date' | 'size' | 'duration';

export function MediaBin() {
  const { mediaFiles, removeMediaFile, importMediaBatchToTimeline, addMediaToTimeline, addTextClip } = useEditorStore(
    useShallow((s) => ({
      mediaFiles: s.mediaFiles,
      removeMediaFile: s.removeMediaFile,
      importMediaBatchToTimeline: s.importMediaBatchToTimeline,
      addMediaToTimeline: s.addMediaToTimeline,
      addTextClip: s.addTextClip,
    }))
  );
  const inputRef = useRef<HTMLInputElement>(null);
  const [search, setSearch] = useState('');
  const [sortBy, setSortBy] = useState<SortMode>('date');
  const [gridView, setGridView] = useState(true);
  const [showImportModal, setShowImportModal] = useState(false);
  const [loadingSample, setLoadingSample] = useState(false);

  const handleTrySampleVideo = useCallback(async () => {
    if (loadingSample) return;
    setLoadingSample(true);
    try {
      const { generateSampleVideoFile } = await import('@/lib/sampleMedia');
      const sampleFile = await generateSampleVideoFile();
      const mediaList = await buildMediaFiles([sampleFile]);
      importMediaBatchToTimeline(mediaList);
      toast.success('Loaded offline sample video');
    } catch {
      toast.error('Could not create sample video in this browser');
    } finally {
      setLoadingSample(false);
    }
  }, [loadingSample, importMediaBatchToTimeline]);

  const handleFiles = useCallback(async (files: FileList | null) => {
    if (!files || files.length === 0) return;
    const mediaInputs: File[] = [];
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
      } else {
        mediaInputs.push(file);
      }
    }
    if (mediaInputs.length > 0) {
      const mediaList = await buildMediaFiles(mediaInputs);
      importMediaBatchToTimeline(mediaList);
      for (const item of mediaList) {
        const sizeWarn = evaluateFileSizeGuard(item);
        if (sizeWarn) toast.warning(sizeWarn.title, { description: sizeWarn.message });
        const decodeFailed = item.type === 'video' && item.duration === 0 && item.width === 0;
        const fmtGuide = evaluateFormatDecodeGuidance(item, { decodeFailed });
        if (fmtGuide) toast.warning(fmtGuide.title, { description: fmtGuide.message });
      }
    }
  }, [importMediaBatchToTimeline]);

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

  const guardCandidate = useMemo(() => {
    for (const item of mediaFiles) {
      const decodeFailed = item.type === 'video' && item.duration === 0 && item.width === 0;
      if (evaluateFileSizeGuard(item) || evaluateFormatDecodeGuidance(item, { decodeFailed })) {
        return { item, decodeFailed };
      }
    }
    return null;
  }, [mediaFiles]);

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
          <IconButton variant="ghost" className="h-6 w-6" title="Add text clip" aria-label="Add text clip" onClick={() => addTextClip('New Title')}>
            <Type className="w-3 h-3" aria-hidden="true" />
          </IconButton>
          <IconButton variant="ghost" className="h-6 w-6" onClick={() => setGridView(!gridView)} aria-label={gridView ? 'Switch to list view' : 'Switch to grid view'}>
            {gridView ? <List className="w-3 h-3" aria-hidden="true" /> : <LayoutGrid className="w-3 h-3" aria-hidden="true" />}
          </IconButton>
          <IconButton
            variant="ghost"
            className="h-6 w-6"
            title="Import from Video Link / Transcript Studio"
            aria-label="Import from Video Link or Transcript Studio"
            onClick={() => setShowImportModal(true)}
            onPointerEnter={prefetchMediaImportModal}
            onFocus={prefetchMediaImportModal}
          >
            <Link2 className="w-3.5 h-3.5" aria-hidden="true" />
          </IconButton>
          <IconButton variant="ghost" className="h-6 w-6" onClick={() => inputRef.current?.click()} title="Import media or SRT/VTT" aria-label="Import media">
            <Plus className="w-3.5 h-3.5" aria-hidden="true" />
          </IconButton>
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
            <Search className="absolute left-2 top-1/2 -translate-y-1/2 w-3 h-3 text-muted-foreground" aria-hidden="true" />
            <Input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search..." aria-label="Search media" className="h-6 text-3xs pl-6" />
          </div>
          <select
            value={sortBy}
            onChange={(e) => setSortBy(e.target.value as SortMode)}
            aria-label="Sort media by"
            className="h-6 text-3xs bg-transparent border border-border rounded px-1 text-muted-foreground"
          >
            <option value="date">Recent</option>
            <option value="name">Name</option>
            <option value="size">Size</option>
            <option value="duration">Length</option>
          </select>
        </div>
      )}

      {guardCandidate && (
        <div className="px-2 pt-2">
          <MediaGuardBanner
            file={guardCandidate.item}
            decodeFailed={guardCandidate.decodeFailed}
            compact
          />
        </div>
      )}

      <ScrollArea className="flex-1">
        {filtered.length === 0 ? (
          <div className="flex flex-col items-center justify-center min-h-44 w-full text-muted-foreground text-xs gap-2 p-4">
            <button
              type="button"
              onClick={() => inputRef.current?.click()}
              className="flex flex-col items-center justify-center w-full rounded-lg gap-2.5 p-3 hover:bg-accent/30 transition-colors cursor-pointer"
            >
              <div className="w-12 h-12 rounded-xl bg-muted/50 flex items-center justify-center">
                <Upload className="w-5 h-5 opacity-60" aria-hidden="true" />
              </div>
              <span className="font-medium">{search ? 'No results' : 'Import Media & Captions'}</span>
              {!search && (
                <span className="text-3xs opacity-70 text-center">
                  Video, Audio, Images, SRT/VTT
                </span>
              )}
            </button>
            {!search && (
              <Button
                type="button"
                variant="outline"
                size="sm"
                disabled={loadingSample}
                onClick={() => {
                  void handleTrySampleVideo();
                }}
                className="h-7 text-3xs gap-1.5"
              >
                {loadingSample ? (
                  <Loader2 className="w-3 h-3 animate-spin" aria-hidden="true" />
                ) : (
                  <Sparkles className="w-3 h-3" aria-hidden="true" />
                )}
                <span>{loadingSample ? 'Creating Sample...' : 'Try with Sample Video'}</span>
              </Button>
            )}
          </div>
        ) : gridView ? (
          <div className="p-2 grid grid-cols-2 gap-1.5">
            {filtered.map((f) => (
              <div
                key={f.id}
                className="rounded-md border border-border overflow-hidden cursor-grab hover:border-primary/50 transition-colors group relative bg-background/40"
                draggable
                onDragStart={(e) => e.dataTransfer.setData('media-id', f.id)}
              >
                <div className="aspect-video bg-surface-elevated flex items-center justify-center overflow-hidden relative">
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
                  {f.duration > 0 && (
                    <span className="absolute bottom-1 right-1 bg-background/85 backdrop-blur-sm text-3xs font-mono text-muted-foreground px-1 rounded">
                      {formatTime(f.duration)}
                    </span>
                  )}
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon"
                    onClick={(e) => { e.stopPropagation(); removeMediaFile(f.id); }}
                    aria-label={`Remove ${f.name}`}
                    title={`Remove ${f.name}`}
                    className="absolute top-1.5 right-1.5 h-5 w-5 rounded bg-background/80 hover:bg-background/95 text-destructive hover:text-destructive opacity-0 group-hover:opacity-100 group-focus-within:opacity-100 focus-visible:opacity-100 [&_svg]:size-2.5"
                  >
                    <Trash2 aria-hidden="true" />
                  </Button>
                </div>
                <div className="px-1.5 py-1 flex items-center gap-1">
                  <span className="text-3xs truncate flex-1" title={f.name}>{f.name}</span>
                  <IconButton
                    variant="secondary"
                    className="h-5 w-5 flex-shrink-0 hover:bg-primary hover:text-primary-foreground"
                    aria-label={`Add ${f.name} to timeline`}
                    title="Add to timeline"
                    onClick={(e) => { e.stopPropagation(); addMediaToTimeline(f.id); }}
                  >
                    <Plus className="w-3 h-3" aria-hidden="true" />
                  </IconButton>
                </div>
              </div>
            ))}
          </div>
        ) : (
          <div className="p-2 space-y-0.5">
            {filtered.map((f) => (
              <div
                key={f.id}
                className="flex items-center gap-1.5 px-2 py-1.5 rounded-md text-xs hover:bg-muted/50 transition-colors group cursor-grab min-w-0"
                draggable
                onDragStart={(e) => e.dataTransfer.setData('media-id', f.id)}
              >
                <span className="flex-shrink-0"><TypeIcon type={f.type} /></span>
                <span className="truncate flex-1 min-w-0 w-0" title={f.name}>{f.name}</span>
                {f.duration > 0 && <span className="text-muted-foreground font-mono text-3xs flex-shrink-0 whitespace-nowrap">{formatTime(f.duration)}</span>}
                <span className="text-muted-foreground text-3xs flex-shrink-0 whitespace-nowrap">{formatBytes(f.size)}</span>
                <IconButton
                  variant="secondary"
                  className="h-5 w-5 flex-shrink-0 hover:bg-primary hover:text-primary-foreground"
                  aria-label={`Add ${f.name} to timeline`}
                  title="Add to timeline"
                  onClick={(e) => { e.stopPropagation(); addMediaToTimeline(f.id); }}
                >
                  <Plus className="w-3 h-3" aria-hidden="true" />
                </IconButton>
                <Button
                  type="button"
                  variant="ghost"
                  size="icon"
                  onClick={(e) => { e.stopPropagation(); removeMediaFile(f.id); }}
                  aria-label={`Remove ${f.name}`}
                  title={`Remove ${f.name}`}
                  className="h-5 w-5 flex-shrink-0 rounded text-destructive hover:text-destructive opacity-0 group-hover:opacity-100 group-focus-within:opacity-100 focus-visible:opacity-100 [&_svg]:size-3"
                >
                  <Trash2 aria-hidden="true" />
                </Button>
              </div>
            ))}
          </div>
        )}
      </ScrollArea>
      <div className="p-2 border-t border-border flex gap-1.5">
        <Button variant="outline" size="sm" className="h-6 text-3xs flex-1 gap-1" onClick={() => inputRef.current?.click()}>
          <Subtitles className="w-3 h-3" aria-hidden="true" /> Import Media / SRT
        </Button>
      </div>
      {showImportModal && (
        <LazyPanelBoundary panelName="Media Import" modal onClose={() => setShowImportModal(false)}>
          <LazyMediaImportModal open={showImportModal} onOpenChange={setShowImportModal} />
        </LazyPanelBoundary>
      )}
    </div>
  );
}
