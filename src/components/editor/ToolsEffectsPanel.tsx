import { useState, useMemo, Suspense } from 'react';
import { TOOLS, CATEGORIES, type ToolDef, type ToolCategory } from '@/lib/toolRegistry';
import { ToolIcon } from '@/components/ToolIcon';
import { useEditorStore, type FilterConfig } from '@/stores/editorStore';
import { useShallow } from 'zustand/react/shallow';
import { useVideoStore } from '@/stores/videoStore';
import { buildMediaFile } from '@/lib/mediaImport';
import { Input } from '@/components/ui/input';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { ScrollArea } from '@/components/ui/scroll-area';
import { Search, Sparkles, Wand2, ExternalLink, X, CheckCircle2, Loader2, Type } from 'lucide-react';
import { TEXT_PRESETS } from '@/lib/textPresets';
import { cn } from '@/lib/utils';
import { toast } from 'sonner';

const EDITOR_TOOL_CATEGORIES: ToolCategory[] = [
  'color-filters',
  'pro-color',
  'audio',
  'transform',
  'speed-time',
  'transitions',
  'captions',
  'stabilize-fix',
  'text-overlay',
  'cut-trim',
];

/**
 * Map a ClipSafe tool ID to a non-destructive live preview filter/property preset
 * so users can apply effects directly onto the selected timeline clip with 1 click.
 */
// eslint-disable-next-line react-refresh/only-export-components
export function getDirectEffectForTool(tool: ToolDef): {
  filter?: Omit<FilterConfig, 'id'>;
  speed?: number;
  volume?: number;
  flipH?: boolean;
  flipV?: boolean;
  rotationDelta?: number;
  transitionIn?: string;
  transitionDuration?: number;
} | null {
  switch (tool.id) {
    case 'blur':
      return { filter: { type: 'blur', label: tool.title, params: { intensity: 5 } } };
    case 'sharpen':
      return { filter: { type: 'sharpen', label: tool.title, params: { intensity: 3 } } };
    case 'vignette':
      return { filter: { type: 'vignette', label: tool.title, params: { intensity: 0.55 } } };
    case 'vintage':
    case 'kodachrome':
    case 'kodak-portra':
    case 'film-print':
      return { filter: { type: 'vintage', label: tool.title, params: {} } };
    case 'black-white':
    case 'grayscale':
      return { filter: { type: 'grayscale', label: tool.title, params: {} } };
    case 'sepia':
      return { filter: { type: 'sepia', label: tool.title, params: {} } };
    case 'invert':
      return { filter: { type: 'invert', label: tool.title, params: {} } };
    case 'hue-shift':
      return { filter: { type: 'hue-shift', label: tool.title, params: { value: 45 } } };
    case 'color':
    case 'cinematic-lut':
    case 'fuji-velvia':
    case 'auto-enhance':
    case 'white-balance-auto':
      return {
        filter: {
          type: 'color-adjust',
          label: tool.title,
          params: { brightness: 0.02, contrast: 1.18, saturation: 1.15 },
        },
      };
    case 'denoise':
    case 'video-stabilize':
    case 'shake-reduce':
      return { filter: { type: 'denoise', label: tool.title, params: { strength: 'medium' } } };
    case 'film-grain':
      return { filter: { type: 'film-grain', label: tool.title, params: { amount: 18 } } };
    case 'pixelate':
      return { filter: { type: 'pixelate', label: tool.title, params: { size: 8 } } };
    case 'fade':
    case 'crossfade':
      return { transitionIn: 'dissolve', transitionDuration: 0.5 };
    case 'fade-black':
    case 'fade-black-transition':
      return { transitionIn: 'fade-black', transitionDuration: 0.5 };
    case 'fade-white-transition':
      return { transitionIn: 'fade-white', transitionDuration: 0.5 };
    case 'wipe-left-transition':
      return { transitionIn: 'wipe-left', transitionDuration: 0.5 };
    case 'wipe-right-transition':
      return { transitionIn: 'wipe-right', transitionDuration: 0.5 };
    case 'circle-wipe-transition':
    case 'iris-in-transition':
      return { transitionIn: 'circle-open', transitionDuration: 0.5 };
    case 'slide-left-transition':
    case 'push-transition':
      return { transitionIn: 'slide-left', transitionDuration: 0.5 };
    case 'slide-right-transition':
      return { transitionIn: 'slide-right', transitionDuration: 0.5 };
    case 'slide-up-transition':
      return { transitionIn: 'slide-up', transitionDuration: 0.5 };
    case 'slide-down-transition':
      return { transitionIn: 'slide-down', transitionDuration: 0.5 };
    case 'zoom-in-transition':
    case 'cross-zoom-transition':
      return { transitionIn: 'zoom-in', transitionDuration: 0.5 };
    case 'zoom-out-transition':
      return { transitionIn: 'zoom-out', transitionDuration: 0.5 };
    case 'slow-motion':
      return { speed: 0.5 };
    case 'timelapse':
    case 'speed-change':
      return { speed: 2.0 };
    case 'flip':
    case 'mirror':
      return { flipH: true };
    case 'rotate':
      return { rotationDelta: 90 };
    case 'mute':
      return { volume: 0 };
    case 'volume-normalize':
    case 'loudnorm':
      return { volume: 1.25 };
    default:
      return null;
  }
}

function ToolRunnerModal({
  tool,
  clipId,
  onClose,
}: {
  tool: ToolDef;
  clipId: string;
  onClose: () => void;
}) {
  const { outputUrl, outputFileName, resetOutput } = useVideoStore(
    useShallow((s) => ({
      outputUrl: s.outputUrl,
      outputFileName: s.outputFileName,
      resetOutput: s.resetOutput,
    })),
  );
  const { clips, updateClip, addMediaFile } = useEditorStore();
  const [importingBack, setImportingBack] = useState(false);

  const ToolComponent = tool.component;

  const handleBringBackToTimeline = async () => {
    if (!outputUrl) return;
    setImportingBack(true);
    try {
      const resp = await fetch(outputUrl);
      const blob = await resp.blob();
      const fileName = outputFileName || `${tool.id}-processed.mp4`;
      const processedFile = new File([blob], fileName, { type: blob.type || 'video/mp4' });
      const media = await buildMediaFile(processedFile);
      addMediaFile(media);

      const targetClip = clips[clipId];
      if (targetClip) {
        updateClip(clipId, {
          sourceFileId: media.id,
          sourceFileName: media.name,
          label: `${targetClip.label} (${tool.title})`,
          sourceDuration: media.duration || targetClip.duration,
          duration: media.duration > 0 ? media.duration : targetClip.duration,
          trimStart: 0,
          trimEnd: media.duration > 0 ? media.duration : targetClip.duration,
        });
      }
      resetOutput();
      toast.success(`Brought "${tool.title}" output back onto the timeline!`);
      onClose();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Failed to import processed output back to timeline');
    } finally {
      setImportingBack(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-background/85 backdrop-blur-sm flex items-center justify-center p-4">
      <div className="bg-card border border-border rounded-xl shadow-2xl w-full max-w-4xl max-h-[88vh] flex flex-col overflow-hidden">
        <div className="flex items-center justify-between px-4 py-3 border-b border-border bg-muted/30">
          <div className="flex items-center gap-2">
            <ToolIcon name={tool.icon} className="w-4 h-4 text-primary" />
            <span className="text-sm font-semibold">ClipSafe Tool: {tool.title}</span>
            <Badge variant="secondary" className="text-3xs">Round-Trip Mode</Badge>
          </div>
          <div className="flex items-center gap-2">
            {outputUrl && (
              <Button size="sm" className="h-7 text-xs gap-1.5" onClick={handleBringBackToTimeline} disabled={importingBack}>
                {importingBack ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <CheckCircle2 className="w-3.5 h-3.5" />}
                Bring Result Back to Timeline
              </Button>
            )}
            <Button variant="ghost" size="icon" className="h-7 w-7" aria-label="Close tool modal" onClick={onClose}>
              <X className="w-4 h-4" />
            </Button>
          </div>
        </div>
        <div className="flex-1 overflow-y-auto p-4">
          <Suspense
            fallback={
              <div className="h-48 flex items-center justify-center gap-2 text-xs text-muted-foreground">
                <Loader2 className="w-4 h-4 animate-spin" /> Loading {tool.title}...
              </div>
            }
          >
            <ToolComponent />
          </Suspense>
        </div>
      </div>
    </div>
  );
}

export function ToolsEffectsPanel() {
  const {
    selection,
    clips,
    mediaFiles,
    addFilterToClip,
    setClipSpeed,
    setClipVolume,
    setClipTransition,
    updateClipTransform,
    addTextPresetClip,
  } = useEditorStore();
  const [search, setSearch] = useState('');
  const [activeCategory, setActiveCategory] = useState<ToolCategory | 'all'>('all');
  const [runningTool, setRunningTool] = useState<ToolDef | null>(null);

  const selectedClip = selection.length === 1 ? clips[selection[0]] : Object.values(clips)[0] || null;

  const visibleCategories = useMemo(
    () => CATEGORIES.filter((c) => EDITOR_TOOL_CATEGORIES.includes(c.id)),
    [],
  );

  const filteredTools = useMemo(() => {
    const q = search.trim().toLowerCase();
    return TOOLS.filter((t) => {
      if (activeCategory !== 'all' && t.category !== activeCategory) return false;
      if (!q) return true;
      return (
        t.title.toLowerCase().includes(q) ||
        t.description.toLowerCase().includes(q) ||
        t.keywords.some((k) => k.toLowerCase().includes(q))
      );
    });
  }, [search, activeCategory]);

  const handleApplyDirect = (tool: ToolDef) => {
    if (!selectedClip) {
      toast.error('Select or import a clip on the timeline first.');
      return;
    }
    const effect = getDirectEffectForTool(tool);
    if (!effect) {
      handleRunInToolModal(tool);
      return;
    }

    if (effect.transitionIn) {
      setClipTransition(selectedClip.id, 'in', effect.transitionIn, effect.transitionDuration);
    }
    if (effect.filter) {
      addFilterToClip(selectedClip.id, {
        id: crypto.randomUUID(),
        ...effect.filter,
      });
    }
    if (effect.speed !== undefined) {
      setClipSpeed(selectedClip.id, effect.speed);
    }
    if (effect.volume !== undefined) {
      setClipVolume(selectedClip.id, effect.volume);
    }
    if (effect.flipH) {
      updateClipTransform(selectedClip.id, { flipH: !(selectedClip.transform?.flipH ?? false) });
    }
    if (effect.rotationDelta) {
      const curr = selectedClip.transform?.rotation ?? 0;
      updateClipTransform(selectedClip.id, { rotation: (curr + effect.rotationDelta) % 360 });
    }
    toast.success(`Applied "${tool.title}" to "${selectedClip.label}"`);
  };

  const handleRunInToolModal = (tool: ToolDef) => {
    if (!selectedClip) {
      toast.error('Select a clip on the timeline to process with ClipSafe tools.');
      return;
    }
    const media = mediaFiles.find((m) => m.id === selectedClip.sourceFileId);
    if (!media || !media.file) {
      toast.error('Relink this clip’s missing source media in the Media Bin before running FFmpeg tools.');
      return;
    }
    useVideoStore.getState().setFile(media.file, {
      url: media.url,
      duration: media.duration,
      width: media.width,
      height: media.height,
      size: media.size,
      name: media.name,
    });
    setRunningTool(tool);
  };

  return (
    <div className="h-full flex flex-col bg-card">
      <div className="px-3 py-2 border-b border-border flex items-center justify-between">
        <span className="text-xs font-semibold text-muted-foreground uppercase tracking-wider flex items-center gap-1.5">
          <Wand2 className="w-3.5 h-3.5 text-primary" />
          Effects & Tools
        </span>
        <Badge variant="secondary" className="text-3xs px-1.5 h-4">
          {filteredTools.length}
        </Badge>
      </div>

      {/* Search */}
      <div className="p-2 border-b border-border space-y-2">
        <div className="relative">
          <Search className="absolute left-2 top-1/2 -translate-y-1/2 w-3 h-3 text-muted-foreground" />
          <Input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search all ClipSafe tools..."
            className="h-7 text-xs pl-7"
          />
        </div>

        {/* Category filter chips */}
        <div
          role="group"
          aria-label="Filter effects by category"
          className="flex gap-1 overflow-x-auto pb-1 no-scrollbar"
        >
          <button
            type="button"
            aria-pressed={activeCategory === 'all'}
            onClick={() => setActiveCategory('all')}
            className={cn(
              'px-2 py-0.5 rounded-full text-3xs whitespace-nowrap border transition-colors',
              activeCategory === 'all'
                ? 'bg-primary text-primary-foreground border-primary'
                : 'border-border text-muted-foreground hover:text-foreground',
            )}
          >
            All
          </button>
          {visibleCategories.map((cat) => (
            <button
              key={cat.id}
              type="button"
              aria-pressed={activeCategory === cat.id}
              onClick={() => setActiveCategory(cat.id)}
              className={cn(
                'px-2 py-0.5 rounded-full text-3xs whitespace-nowrap border transition-colors',
                activeCategory === cat.id
                  ? 'bg-primary text-primary-foreground border-primary'
                  : 'border-border text-muted-foreground hover:text-foreground',
              )}
            >
              {cat.title}
            </button>
          ))}
        </div>
      </div>

      {/* Quick-Add Text & Title Presets */}
      <div className="px-2.5 py-2 border-b border-border space-y-1.5 bg-muted/20">
        <div className="flex items-center justify-between">
          <span className="text-3xs font-semibold uppercase tracking-wider text-muted-foreground flex items-center gap-1">
            <Type className="w-3 h-3 text-primary" aria-hidden="true" />
            Quick-Add Titles
          </span>
        </div>
        <div
          role="group"
          aria-label="Quick-add text presets"
          className="flex flex-wrap gap-1"
        >
          {TEXT_PRESETS.map((preset) => (
            <button
              key={preset.id}
              type="button"
              data-testid={`quick-add-text-${preset.id}`}
              aria-label={`Add ${preset.label} text preset`}
              title={preset.description}
              onClick={() => {
                const insertedId = addTextPresetClip(preset.id);
                if (insertedId) {
                  toast.success(`Added "${preset.label}" at playhead`);
                }
              }}
              className="min-h-[24px] min-w-[24px] px-2 py-0.5 rounded border border-border bg-background hover:border-primary/50 hover:text-foreground text-3xs font-medium text-muted-foreground transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              {preset.label}
            </button>
          ))}
        </div>
      </div>

      {/* Active clip target banner */}
      <div className="px-2.5 py-1.5 bg-muted/30 border-b border-border text-3xs text-muted-foreground flex items-center justify-between">
        <span className="truncate">
          Target: <strong className="text-foreground">{selectedClip ? selectedClip.label : 'No clip selected'}</strong>
        </span>
      </div>

      {/* Tool list */}
      <ScrollArea className="flex-1">
        <div className="p-2 space-y-1.5">
          {filteredTools.map((tool) => {
            const hasDirect = Boolean(getDirectEffectForTool(tool));
            return (
              <div
                key={tool.id}
                className="p-2 rounded-md border border-border/70 bg-background/40 hover:border-primary/40 transition-colors space-y-1.5"
              >
                <div className="flex items-start gap-2">
                  <div className="w-6 h-6 rounded bg-primary/10 flex items-center justify-center flex-shrink-0 mt-0.5">
                    <ToolIcon name={tool.icon} className="w-3.5 h-3.5 text-primary" />
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="text-xs font-medium truncate">{tool.title}</div>
                    <p className="text-3xs text-muted-foreground line-clamp-1">{tool.description}</p>
                  </div>
                </div>
                <div className="flex items-center gap-1">
                  {hasDirect && (
                    <Button
                      type="button"
                      size="sm"
                      variant="secondary"
                      className="h-6 text-3xs flex-1 gap-1"
                      onClick={() => handleApplyDirect(tool)}
                    >
                      <Sparkles className="w-2.5 h-2.5" /> Apply to Clip
                    </Button>
                  )}
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    className={cn('h-6 text-3xs gap-1', hasDirect ? 'px-2' : 'flex-1')}
                    onClick={() => handleRunInToolModal(tool)}
                    title="Process clip in full ClipSafe tool and bring result back to timeline"
                  >
                    <ExternalLink className="w-2.5 h-2.5" /> {hasDirect ? 'Pro Tool' : 'Process Clip'}
                  </Button>
                </div>
              </div>
            );
          })}
          {filteredTools.length === 0 && (
            <div className="text-center text-xs text-muted-foreground py-8">
              No ClipSafe tools matched "{search}".
            </div>
          )}
        </div>
      </ScrollArea>

      {runningTool && selectedClip && (
        <ToolRunnerModal
          tool={runningTool}
          clipId={selectedClip.id}
          onClose={() => setRunningTool(null)}
        />
      )}
    </div>
  );
}
