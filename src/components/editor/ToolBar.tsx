import { useState, useCallback, useRef } from 'react';
import { useShallow } from 'zustand/react/shallow';
import { useEditorStore } from '@/stores/editorStore';
import { useLayoutStore } from '@/stores/layoutStore';
import { useAiStore } from '@/stores/aiStore';
import {
  Undo2, Redo2, Download, Magnet, Sparkles, Play, Pause, SkipBack, SkipForward,
  ZoomIn, ZoomOut, PanelLeft, PanelRight, Scissors, Upload, Mic, Maximize2
} from 'lucide-react';
import { Button, IconButton } from '@/components/ui/button';
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip';
import { Slider } from '@/components/ui/slider';
import { Input } from '@/components/ui/input';
import { Badge } from '@/components/ui/badge';
import { ExportModal } from './ExportModal';
import { MediaImportModal } from './MediaImportModal';
import { buildMediaFiles } from '@/lib/mediaImport';

export function ToolBar() {
  const {
    undo, redo, historyIndex, history, snapEnabled, toggleSnap,
    isPlaying, setPlaying, setPlayhead, zoom, setZoom,
    projectName, setProjectName, splitClipAtPlayhead, selection,
    importMediaBatchToTimeline,
  } = useEditorStore(
    useShallow((s) => ({
      undo: s.undo,
      redo: s.redo,
      historyIndex: s.historyIndex,
      history: s.history,
      snapEnabled: s.snapEnabled,
      toggleSnap: s.toggleSnap,
      isPlaying: s.isPlaying,
      setPlaying: s.setPlaying,
      setPlayhead: s.setPlayhead,
      zoom: s.zoom,
      setZoom: s.setZoom,
      projectName: s.projectName,
      setProjectName: s.setProjectName,
      splitClipAtPlayhead: s.splitClipAtPlayhead,
      selection: s.selection,
      importMediaBatchToTimeline: s.importMediaBatchToTimeline,
    }))
  );
  const { toggleShowMediaBin, showMediaBin, toggleShowProperties, showProperties, toggleShowCaptions, showCaptions, toggleTheaterMode, theaterMode } = useLayoutStore();
  const isPanelOpen = useAiStore((s) => s.isPanelOpen);
  const togglePanel = useAiStore((s) => s.togglePanel);
  const [editingName, setEditingName] = useState(false);
  const [showExport, setShowExport] = useState(false);
  const [showImportModal, setShowImportModal] = useState(false);
  const importRef = useRef<HTMLInputElement>(null);

  const handleImport = useCallback(async (files: FileList | null) => {
    if (!files || files.length === 0) return;
    const mediaList = await buildMediaFiles(files);
    importMediaBatchToTimeline(mediaList);
  }, [importMediaBatchToTimeline]);

  return (
    <>
      <div className="h-10 border-b border-border flex items-center px-2 gap-1 bg-card flex-shrink-0">
        {/* Left: project name + undo/redo */}
        {editingName ? (
          <Input
            value={projectName}
            onChange={(e) => setProjectName(e.target.value)}
            onBlur={() => setEditingName(false)}
            onKeyDown={(e) => e.key === 'Enter' && setEditingName(false)}
            aria-label="Project name"
            className="h-6 w-36 text-xs"
            autoFocus
          />
        ) : (
          <div className="flex items-center gap-1.5 px-1 truncate max-w-[180px]">
            <button
              className="text-xs font-semibold text-foreground/90 hover:text-foreground transition-colors truncate"
              onClick={() => setEditingName(true)}
            >
              {projectName}
            </button>
            <Badge variant="outline" className="h-4 px-1 text-[8px] font-mono border-primary/20 text-primary/80">BETA</Badge>
          </div>
        )}

        <div className="w-px h-5 bg-border mx-1" />

        {/* Import button */}
        <Tooltip>
          <TooltipTrigger asChild>
            <Button variant="outline" size="sm" className="h-7 text-xs gap-1.5" onClick={() => setShowImportModal(true)}>
              <Upload className="w-3.5 h-3.5" /> Import
            </Button>
          </TooltipTrigger>
          <TooltipContent>Import media, links &amp; transcripts (I for quick file)</TooltipContent>
        </Tooltip>
        <input id="editor-file-import" ref={importRef} type="file" multiple accept="video/*,audio/*,image/*" className="hidden" onChange={(e) => { handleImport(e.target.files); e.currentTarget.value = ''; }} />

        <div className="w-px h-5 bg-border mx-1" />

        <Tooltip>
          <TooltipTrigger asChild>
            <IconButton variant="ghost" className="h-7 w-7" onClick={undo} disabled={historyIndex < 0} aria-label="Undo">
              <Undo2 className="w-3.5 h-3.5" aria-hidden="true" />
            </IconButton>
          </TooltipTrigger>
          <TooltipContent>Undo (Ctrl+Z)</TooltipContent>
        </Tooltip>
        <Tooltip>
          <TooltipTrigger asChild>
            <IconButton variant="ghost" className="h-7 w-7" onClick={redo} disabled={historyIndex >= history.length - 1} aria-label="Redo">
              <Redo2 className="w-3.5 h-3.5" aria-hidden="true" />
            </IconButton>
          </TooltipTrigger>
          <TooltipContent>Redo (Ctrl+Y)</TooltipContent>
        </Tooltip>

        <Tooltip>
          <TooltipTrigger asChild>
            <IconButton variant={snapEnabled ? 'secondary' : 'ghost'} className="h-7 w-7" onClick={toggleSnap} aria-label="Snap to edges" aria-pressed={snapEnabled}>
              <Magnet className="w-3.5 h-3.5" aria-hidden="true" />
            </IconButton>
          </TooltipTrigger>
          <TooltipContent>Snap to edges</TooltipContent>
        </Tooltip>

        <Tooltip>
          <TooltipTrigger asChild>
            <IconButton variant="ghost" className="h-7 w-7" onClick={splitClipAtPlayhead} disabled={selection.length !== 1} aria-label="Split at playhead">
              <Scissors className="w-3.5 h-3.5" aria-hidden="true" />
            </IconButton>
          </TooltipTrigger>
          <TooltipContent>Split at playhead (S)</TooltipContent>
        </Tooltip>

        {/* Center: playback controls */}
        <div className="flex-1 flex items-center justify-center gap-0.5">
          <IconButton variant="ghost" className="h-7 w-7" onClick={() => setPlayhead(Math.max(0, useEditorStore.getState().playhead - 5))} aria-label="Skip back 5 seconds">
            <SkipBack className="w-3 h-3" aria-hidden="true" />
          </IconButton>
          <IconButton variant="ghost" className="h-8 w-8" onClick={() => setPlaying(!isPlaying)} aria-label={isPlaying ? 'Pause' : 'Play'}>
            {isPlaying ? <Pause className="w-4 h-4" aria-hidden="true" /> : <Play className="w-4 h-4" aria-hidden="true" />}
          </IconButton>
          <IconButton variant="ghost" className="h-7 w-7" onClick={() => setPlayhead(useEditorStore.getState().playhead + 5)} aria-label="Skip forward 5 seconds">
            <SkipForward className="w-3 h-3" aria-hidden="true" />
          </IconButton>
        </div>

        {/* Right: zoom, view toggles, export */}
        <div className="flex items-center gap-1">
          <IconButton variant="ghost" className="h-6 w-6" onClick={() => setZoom(zoom * 0.75)} aria-label="Zoom out">
            <ZoomOut className="w-3 h-3" aria-hidden="true" />
          </IconButton>
          <div className="w-16">
            <Slider
              value={[zoom]}
              onValueChange={([v]) => setZoom(v)}
              min={10}
              max={500}
              step={5}
              aria-label="Timeline zoom"
              aria-valuetext={`${Math.round(zoom)}%`}
            />
          </div>
          <IconButton variant="ghost" className="h-6 w-6" onClick={() => setZoom(zoom * 1.33)} aria-label="Zoom in">
            <ZoomIn className="w-3 h-3" aria-hidden="true" />
          </IconButton>

          <div className="w-px h-5 bg-border mx-1" />

          <Tooltip>
            <TooltipTrigger asChild>
              <IconButton variant={theaterMode ? 'secondary' : 'ghost'} className="h-7 w-7" onClick={toggleTheaterMode} aria-label="Theater Mode" aria-pressed={theaterMode}>
                <Maximize2 className="w-3.5 h-3.5" aria-hidden="true" />
              </IconButton>
            </TooltipTrigger>
            <TooltipContent>Theater Mode</TooltipContent>
          </Tooltip>

          <Tooltip>
            <TooltipTrigger asChild>
              <IconButton variant={showMediaBin ? 'secondary' : 'ghost'} className="h-7 w-7" onClick={toggleShowMediaBin} aria-label="Media Bin" aria-pressed={showMediaBin}>
                <PanelLeft className="w-3.5 h-3.5" aria-hidden="true" />
              </IconButton>
            </TooltipTrigger>
            <TooltipContent>Media Bin</TooltipContent>
          </Tooltip>

          <Tooltip>
            <TooltipTrigger asChild>
              <IconButton variant={showProperties ? 'secondary' : 'ghost'} className="h-7 w-7" onClick={toggleShowProperties} aria-label="Properties" aria-pressed={showProperties}>
                <PanelRight className="w-3.5 h-3.5" aria-hidden="true" />
              </IconButton>
            </TooltipTrigger>
            <TooltipContent>Properties</TooltipContent>
          </Tooltip>

          <Tooltip>
            <TooltipTrigger asChild>
              <IconButton variant={showCaptions ? 'secondary' : 'ghost'} className="h-7 w-7" onClick={toggleShowCaptions} aria-label="Captions" aria-pressed={showCaptions}>
                <Mic className="w-3.5 h-3.5" aria-hidden="true" />
              </IconButton>
            </TooltipTrigger>
            <TooltipContent>Captions</TooltipContent>
          </Tooltip>

          <Tooltip>
            <TooltipTrigger asChild>
              <IconButton variant={isPanelOpen ? 'secondary' : 'ghost'} className="h-7 w-7" onClick={togglePanel} aria-label="AI Assistant" aria-pressed={isPanelOpen}>
                <Sparkles className="w-3.5 h-3.5" aria-hidden="true" />
              </IconButton>
            </TooltipTrigger>
            <TooltipContent>AI Assistant</TooltipContent>
          </Tooltip>

          <Tooltip>
            <TooltipTrigger asChild>
              <Button variant="default" size="sm" className="h-7 text-xs gap-1" onClick={() => setShowExport(true)}>
                <Download className="w-3 h-3" /> Export
              </Button>
            </TooltipTrigger>
            <TooltipContent>Export project</TooltipContent>
          </Tooltip>
        </div>
      </div>

      {showExport && <ExportModal onClose={() => setShowExport(false)} />}
      <MediaImportModal open={showImportModal} onOpenChange={setShowImportModal} />
    </>
  );
}
