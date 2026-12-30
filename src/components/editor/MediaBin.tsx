import { useState, useMemo, useRef, useCallback, Suspense } from 'react';
import { useShallow } from 'zustand/react/shallow';
import { VStack } from '@astryxdesign/core/VStack';
import { HStack } from '@astryxdesign/core/HStack';
import { Text } from '@astryxdesign/core/Text';
import { useEditorStore, isMediaFileOffline } from '@/stores/editorStore';
import { Plus, Film, Music, Image, Trash2, Search, LayoutGrid, List, Upload, Link2, Type, Subtitles, Sparkles, Loader2, AlertTriangle, RefreshCw } from 'lucide-react';
import { Button, IconButton } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { ScrollArea } from '@/components/ui/scroll-area';
import { formatBytes, formatTime } from '@/lib/ffmpeg';
import {
  filterAndSortMediaFiles,
  type MediaBinSortBy,
  type MediaBinTypeFilter,
} from '@/lib/mediaBinFilter';
import { LazyMediaBinGuardBanner, LazyMediaImportModal, prefetchMediaImportModal } from './lazyPanels';
import { LazyPanelBoundary } from './LazyPanelBoundary';
import { toast } from 'sonner';

const MEDIA_TYPE_FILTERS: readonly { value: MediaBinTypeFilter; label: string }[] = [
  { value: 'all', label: 'All' },
  { value: 'video', label: 'Video' },
  { value: 'audio', label: 'Audio' },
  { value: 'image', label: 'Image' },
];

export function MediaBin() {
  const {
    mediaFiles,
    removeMediaFile,
    relinkMediaFile,
    relinkMediaFiles,
    importMediaBatchToTimeline,
    addMediaToTimeline,
    addTextClip,
  } = useEditorStore(
    useShallow((s) => ({
      mediaFiles: s.mediaFiles,
      removeMediaFile: s.removeMediaFile,
      relinkMediaFile: s.relinkMediaFile,
      relinkMediaFiles: s.relinkMediaFiles,
      importMediaBatchToTimeline: s.importMediaBatchToTimeline,
      addMediaToTimeline: s.addMediaToTimeline,
      addTextClip: s.addTextClip,
    }))
  );
  const inputRef = useRef<HTMLInputElement>(null);
  const relinkSingleInputRef = useRef<HTMLInputElement>(null);
  const relinkAllInputRef = useRef<HTMLInputElement>(null);
  const relinkTargetIdRef = useRef<string | null>(null);
  const [search, setSearch] = useState('');
  const [typeFilter, setTypeFilter] = useState<MediaBinTypeFilter>('all');
  const [sortBy, setSortBy] = useState<MediaBinSortBy>('recent');
  const [gridView, setGridView] = useState(true);
  const [showImportModal, setShowImportModal] = useState(false);
  const [loadingSample, setLoadingSample] = useState(false);
  const [relinkStatus, setRelinkStatus] = useState<string>('');

  const offlineMedia = useMemo(
    () => mediaFiles.filter((m) => isMediaFileOffline(m)),
    [mediaFiles],
  );

  const handleRelinkSingle = useCallback(
    async (files: FileList | null) => {
      const targetId = relinkTargetIdRef.current;
      relinkTargetIdRef.current = null;
      if (!targetId || !files || files.length === 0) return;
      const file = files[0];
      const ok = await relinkMediaFile(targetId, file);
      if (ok) {
        const msg = `Relinked "${file.name}"`;
        setRelinkStatus(msg);
        toast.success(msg);
      } else {
        toast.error(`Could not relink "${file.name}"`);
      }
    },
    [relinkMediaFile],
  );

  const handleRelinkAll = useCallback(
    async (files: FileList | null) => {
      if (!files || files.length === 0) return;
      const list = Array.from(files);
      const { relinkedIds, unmatchedFiles } = await relinkMediaFiles(list);
      if (relinkedIds.length > 0) {
        const msg = `Relinked ${relinkedIds.length} missing media ${relinkedIds.length === 1 ? 'file' : 'files'}`;
        setRelinkStatus(msg);
        toast.success(msg);
      } else if (unmatchedFiles.length > 0) {
        const msg = 'No selected files matched the missing media filenames. Use "Relink File" on an item to pick any replacement.';
        setRelinkStatus(msg);
        toast.warning(msg);
      }
    },
    [relinkMediaFiles],
  );

  const handleTrySampleVideo = useCallback(async () => {
    if (loadingSample) return;
    setLoadingSample(true);
    try {
      const { generateSampleVideoFile } = await import('@/lib/sampleMedia');
      const { buildMediaFiles } = await import('@/lib/mediaImport');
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
    const { importEditorFiles } = await import('@/lib/editorFileImport');
    await importEditorFiles(files, {
      importMediaBatchToTimeline,
      subtitleSource: 'imported-srt',
      showMediaGuards: true,
    });
  }, [importMediaBatchToTimeline]);

  const filtered = useMemo(
    () => filterAndSortMediaFiles(mediaFiles, { query: search, typeFilter, sortBy }),
    [mediaFiles, search, typeFilter, sortBy],
  );
  const hasActiveFilters = search.trim().length > 0 || typeFilter !== 'all';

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
      <HStack align="center" justify="between" gap={1} className="px-3 py-2 border-b border-border">
        <Text as="span" className="text-xs font-semibold text-muted-foreground uppercase tracking-wider flex-shrink-0">
          Media Bin
        </Text>
        <HStack align="center" gap={1}>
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
        </HStack>
        <input
          ref={inputRef}
          type="file"
          multiple
          accept="video/*,audio/*,image/*,.srt,.vtt"
          className="hidden"
          onChange={(e) => { handleFiles(e.target.files); e.currentTarget.value = ''; }}
        />
        <input
          ref={relinkSingleInputRef}
          data-testid="relink-single-media-input"
          type="file"
          accept="video/*,audio/*,image/*"
          className="hidden"
          onChange={(e) => { void handleRelinkSingle(e.target.files); e.currentTarget.value = ''; }}
        />
        <input
          ref={relinkAllInputRef}
          data-testid="relink-all-media-input"
          type="file"
          multiple
          accept="video/*,audio/*,image/*"
          className="hidden"
          onChange={(e) => { void handleRelinkAll(e.target.files); e.currentTarget.value = ''; }}
        />
      </HStack>

      {offlineMedia.length > 0 && (
        <HStack
          align="center"
          justify="between"
          gap={2}
          data-testid="media-bin-missing-banner"
          className="px-2.5 py-2 border-b border-amber-500/30 bg-amber-500/10"
        >
          <HStack align="center" gap={1} className="min-w-0 text-amber-700 dark:text-amber-300">
            <AlertTriangle className="w-3.5 h-3.5 flex-shrink-0" aria-hidden="true" />
            <Text as="span" className="text-3xs font-semibold truncate">
              Missing Media ({offlineMedia.length})
            </Text>
          </HStack>
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => relinkAllInputRef.current?.click()}
            className="min-h-6 h-6 px-2 text-3xs gap-1 flex-shrink-0 border-amber-500/40"
          >
            <RefreshCw className="w-3 h-3" aria-hidden="true" />
            Relink All...
          </Button>
        </HStack>
      )}

      {relinkStatus && (
        <div
          role="status"
          aria-live="polite"
          data-testid="relink-status-message"
          className="px-2.5 py-1 border-b border-border bg-muted/30 text-3xs text-foreground"
        >
          {relinkStatus}
        </div>
      )}

      {mediaFiles.length > 0 && (
        <div className="px-2 py-1.5 space-y-1.5 border-b border-border">
          <div className="flex gap-1">
            <div className="relative flex-1">
              <Search className="absolute left-2 top-1/2 -translate-y-1/2 w-3 h-3 text-muted-foreground" aria-hidden="true" />
              <Input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search media..." aria-label="Search media" className="h-6 text-3xs pl-6" />
            </div>
            <select
              value={sortBy}
              onChange={(e) => setSortBy(e.target.value as MediaBinSortBy)}
              aria-label="Sort media files"
              className="h-6 text-3xs bg-transparent border border-border rounded px-1 text-muted-foreground"
            >
              <option value="recent">Recent</option>
              <option value="name">Name</option>
              <option value="duration">Duration</option>
              <option value="size">Size</option>
            </select>
          </div>
          <div role="group" aria-label="Filter media by type" className="flex flex-wrap gap-1">
            {MEDIA_TYPE_FILTERS.map((opt) => {
              const active = typeFilter === opt.value;
              return (
                <button
                  key={opt.value}
                  type="button"
                  aria-pressed={active}
                  onClick={() => setTypeFilter(opt.value)}
                  className={`min-h-6 min-w-6 px-2 rounded text-3xs border transition-colors ${
                    active
                      ? 'border-primary bg-primary/10 text-foreground font-medium'
                      : 'border-border text-muted-foreground hover:text-foreground'
                  }`}
                >
                  {opt.label}
                </button>
              );
            })}
          </div>
        </div>
      )}

      {mediaFiles.length > 0 && (
        <Suspense fallback={null}>
          <LazyMediaBinGuardBanner mediaFiles={mediaFiles} />
        </Suspense>
      )}

      <ScrollArea className="flex-1">
        {filtered.length === 0 ? (
          mediaFiles.length > 0 && hasActiveFilters ? (
            <VStack
              align="center"
              justify="center"
              gap={2}
              data-testid="media-bin-no-matches"
              className="min-h-44 w-full text-muted-foreground text-xs p-4 text-center"
            >
              <Text as="span" className="font-medium text-foreground">
                No matching media
              </Text>
              <Text as="span" className="text-3xs opacity-75">
                Try a different search term or type filter.
              </Text>
              <Button
                type="button"
                variant="outline"
                size="sm"
                className="h-7 text-3xs"
                onClick={() => {
                  setSearch('');
                  setTypeFilter('all');
                }}
              >
                Clear filters
              </Button>
            </VStack>
          ) : (
            <VStack align="center" justify="center" gap={2} className="min-h-44 w-full text-muted-foreground text-xs p-4">
              <button
                type="button"
                onClick={() => inputRef.current?.click()}
                className="flex flex-col items-center justify-center w-full rounded-lg gap-2.5 p-3 hover:bg-accent/30 transition-colors cursor-pointer"
              >
                <div className="w-12 h-12 rounded-xl bg-muted/50 flex items-center justify-center">
                  <Upload className="w-5 h-5 opacity-60" aria-hidden="true" />
                </div>
                <Text as="span" weight="medium">
                  Import Media &amp; Captions
                </Text>
                <Text as="span" className="text-3xs opacity-70 text-center">
                  Video, Audio, Images, SRT/VTT
                </Text>
              </button>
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
            </VStack>
          )
        ) : gridView ? (
          <div className="p-2 grid grid-cols-2 gap-1.5">
            {filtered.map((f) => {
              const offline = isMediaFileOffline(f);
              return (
              <div
                key={f.id}
                className={`rounded-md border overflow-hidden transition-colors group relative bg-background/40 ${
                  offline
                    ? 'border-amber-500/60 bg-amber-500/5'
                    : 'border-border cursor-grab hover:border-primary/50'
                }`}
                draggable={!offline}
                onDragStart={(e) => { if (!offline) e.dataTransfer.setData('media-id', f.id); }}
              >
                <div className="aspect-video bg-surface-elevated flex items-center justify-center overflow-hidden relative">
                  {offline ? (
                    <div className="flex flex-col items-center justify-center gap-1 px-1 text-amber-600 dark:text-amber-300">
                      <AlertTriangle className="w-4 h-4" aria-hidden="true" />
                      <span
                        data-testid={`media-offline-badge-${f.id}`}
                        className="text-3xs font-semibold uppercase tracking-wide"
                      >
                        Missing
                      </span>
                    </div>
                  ) : f.thumbnailUrl ? (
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
                    className="absolute top-1.5 right-1.5 h-6 w-6 rounded bg-background/80 hover:bg-background/95 text-destructive hover:text-destructive opacity-0 group-hover:opacity-100 group-focus-within:opacity-100 focus-visible:opacity-100 [&_svg]:size-2.5"
                  >
                    <Trash2 aria-hidden="true" />
                  </Button>
                </div>
                <div className="px-1.5 py-1 flex items-center gap-1">
                  <span className="text-3xs truncate flex-1" title={f.name}>{f.name}</span>
                  {offline ? (
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      className="min-h-6 h-6 px-1.5 text-3xs gap-1 flex-shrink-0 border-amber-500/50"
                      aria-label={`Relink ${f.name}`}
                      title={`Relink ${f.name}`}
                      onClick={(e) => {
                        e.stopPropagation();
                        relinkTargetIdRef.current = f.id;
                        relinkSingleInputRef.current?.click();
                      }}
                    >
                      <RefreshCw className="w-2.5 h-2.5" aria-hidden="true" />
                      Relink File
                    </Button>
                  ) : (
                    <IconButton
                      variant="secondary"
                      className="h-6 w-6 flex-shrink-0 hover:bg-primary hover:text-primary-foreground"
                      aria-label={`Add ${f.name} to timeline`}
                      title="Add to timeline"
                      onClick={(e) => { e.stopPropagation(); addMediaToTimeline(f.id); }}
                    >
                      <Plus className="w-3 h-3" aria-hidden="true" />
                    </IconButton>
                  )}
                </div>
              </div>
              );
            })}
          </div>
        ) : (
          <div className="p-2 space-y-0.5">
            {filtered.map((f) => {
              const offline = isMediaFileOffline(f);
              return (
              <div
                key={f.id}
                className={`flex items-center gap-1.5 px-2 py-1.5 rounded-md text-xs transition-colors group min-w-0 ${
                  offline ? 'bg-amber-500/10 border border-amber-500/40' : 'hover:bg-muted/50 cursor-grab'
                }`}
                draggable={!offline}
                onDragStart={(e) => { if (!offline) e.dataTransfer.setData('media-id', f.id); }}
              >
                <span className="flex-shrink-0">
                  {offline ? (
                    <AlertTriangle className="w-3.5 h-3.5 text-amber-500" aria-hidden="true" />
                  ) : (
                    <TypeIcon type={f.type} />
                  )}
                </span>
                <span className="truncate flex-1 min-w-0 w-0" title={f.name}>{f.name}</span>
                {offline && (
                  <span
                    data-testid={`media-offline-badge-${f.id}`}
                    className="text-3xs font-semibold uppercase text-amber-700 dark:text-amber-300 flex-shrink-0"
                  >
                    Missing
                  </span>
                )}
                {f.duration > 0 && <span className="text-muted-foreground font-mono text-3xs flex-shrink-0 whitespace-nowrap">{formatTime(f.duration)}</span>}
                {!offline && <span className="text-muted-foreground text-3xs flex-shrink-0 whitespace-nowrap">{formatBytes(f.size)}</span>}
                {offline ? (
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    className="min-h-6 h-6 px-2 text-3xs gap-1 flex-shrink-0 border-amber-500/50"
                    aria-label={`Relink ${f.name}`}
                    title={`Relink ${f.name}`}
                    onClick={(e) => {
                      e.stopPropagation();
                      relinkTargetIdRef.current = f.id;
                      relinkSingleInputRef.current?.click();
                    }}
                  >
                    <RefreshCw className="w-2.5 h-2.5" aria-hidden="true" />
                    Relink File
                  </Button>
                ) : (
                  <IconButton
                    variant="secondary"
                    className="h-6 w-6 flex-shrink-0 hover:bg-primary hover:text-primary-foreground"
                    aria-label={`Add ${f.name} to timeline`}
                    title="Add to timeline"
                    onClick={(e) => { e.stopPropagation(); addMediaToTimeline(f.id); }}
                  >
                    <Plus className="w-3 h-3" aria-hidden="true" />
                  </IconButton>
                )}
                <Button
                  type="button"
                  variant="ghost"
                  size="icon"
                  onClick={(e) => { e.stopPropagation(); removeMediaFile(f.id); }}
                  aria-label={`Remove ${f.name}`}
                  title={`Remove ${f.name}`}
                  className="h-6 w-6 flex-shrink-0 rounded text-destructive hover:text-destructive opacity-0 group-hover:opacity-100 group-focus-within:opacity-100 focus-visible:opacity-100 [&_svg]:size-3"
                >
                  <Trash2 aria-hidden="true" />
                </Button>
              </div>
              );
            })}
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
