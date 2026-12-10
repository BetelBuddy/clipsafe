import { useState, useCallback, useRef } from 'react';
import { Link } from 'react-router-dom';
import { useTheme } from 'next-themes';
import { useEditorStore } from '@/stores/editorStore';
import { useCaptionsStore } from '@/stores/captionsStore';
import {
  Undo2, Redo2, Download, Magnet, Play, Pause, SkipBack, SkipForward,
  Scissors, Upload, Sun, Moon, Keyboard, Home, HardDrive, RotateCcw,
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip';
import { Input } from '@/components/ui/input';
import { Badge } from '@/components/ui/badge';
import { ExportModal } from './ExportModal';
import { buildMediaFile, isSubtitleFile, parseSubtitleText } from '@/lib/mediaImport';
import { clearProjectFromIndexedDB } from '@/lib/projectPersistence';
import { toast } from 'sonner';

export function ToolBar({ onShowShortcuts }: { onShowShortcuts?: () => void }) {
  const { theme, setTheme } = useTheme();
  const {
    undo, redo, history, future, snapEnabled, toggleSnap,
    isPlaying, setPlaying, playhead, setPlayhead,
    projectId, projectName, setProjectName, splitClipAtPlayhead,
    importAndAddToTimeline, lastSavedAt, resetProject,
  } = useEditorStore();
  const [editingName, setEditingName] = useState(false);
  const [showExport, setShowExport] = useState(false);
  const importRef = useRef<HTMLInputElement>(null);

  const handleImport = useCallback(
    async (files: FileList | null) => {
      if (!files) return;
      for (const file of Array.from(files)) {
        if (isSubtitleFile(file)) {
          const segs = parseSubtitleText(await file.text());
          if (segs.length > 0) {
            useCaptionsStore.getState().setSegments(segs, 'imported-sub');
            toast.success(`Imported captions from ${file.name}`);
          }
          continue;
        }
        const media = await buildMediaFile(file);
        importAndAddToTimeline(media);
      }
    },
    [importAndAddToTimeline],
  );

  const handleResetProject = async () => {
    await clearProjectFromIndexedDB(projectId);
    useCaptionsStore.getState().clear();
    resetProject();
    toast.success('Started a fresh project');
  };

  return (
    <>
      <div className="h-11 border-b border-border flex items-center px-2.5 gap-1.5 bg-card flex-shrink-0">
        {/* Brand & Project Name */}
        <Link to="/" className="flex items-center gap-1.5 pr-1 hover:opacity-80 transition-opacity" title="Back to Home">
          <Home className="w-3.5 h-3.5 text-primary" />
          <span className="text-xs font-bold tracking-tight hidden sm:inline">ClipSafe</span>
        </Link>

        <div className="w-px h-4 bg-border" />

        {editingName ? (
          <Input
            value={projectName}
            onChange={(e) => setProjectName(e.target.value)}
            onBlur={() => setEditingName(false)}
            onKeyDown={(e) => e.key === 'Enter' && setEditingName(false)}
            className="h-6 w-36 text-xs"
            autoFocus
          />
        ) : (
          <button
            type="button"
            className="text-xs font-medium text-foreground/90 hover:text-foreground transition-colors truncate max-w-[140px]"
            onClick={() => setEditingName(true)}
            title="Click to rename project"
          >
            {projectName}
          </button>
        )}

        {lastSavedAt && (
          <Badge variant="outline" className="h-5 px-1.5 text-[9px] gap-1 text-muted-foreground hidden md:inline-flex">
            <HardDrive className="w-2.5 h-2.5 text-emerald-400" /> Saved
          </Badge>
        )}

        <div className="w-px h-4 bg-border mx-0.5" />

        {/* Import */}
        <Tooltip>
          <TooltipTrigger asChild>
            <Button variant="outline" size="sm" className="h-7 text-xs gap-1.5" onClick={() => importRef.current?.click()}>
              <Upload className="w-3.5 h-3.5" /> <span className="hidden sm:inline">Import</span>
            </Button>
          </TooltipTrigger>
          <TooltipContent>Import media or SRT/VTT (I)</TooltipContent>
        </Tooltip>
        <input
          id="editor-file-import"
          ref={importRef}
          type="file"
          multiple
          accept="video/*,audio/*,image/*,.srt,.vtt"
          className="hidden"
          onChange={(e) => { handleImport(e.target.files); e.currentTarget.value = ''; }}
        />

        {/* Undo / Redo */}
        <Tooltip>
          <TooltipTrigger asChild>
            <Button variant="ghost" size="icon" className="h-7 w-7" onClick={undo} disabled={history.length === 0} aria-label="Undo">
              <Undo2 className="w-3.5 h-3.5" />
            </Button>
          </TooltipTrigger>
          <TooltipContent>Undo (Cmd+Z)</TooltipContent>
        </Tooltip>
        <Tooltip>
          <TooltipTrigger asChild>
            <Button variant="ghost" size="icon" className="h-7 w-7" onClick={redo} disabled={future.length === 0} aria-label="Redo">
              <Redo2 className="w-3.5 h-3.5" />
            </Button>
          </TooltipTrigger>
          <TooltipContent>Redo (Cmd+Shift+Z)</TooltipContent>
        </Tooltip>

        <Tooltip>
          <TooltipTrigger asChild>
            <Button variant={snapEnabled ? 'secondary' : 'ghost'} size="icon" className="h-7 w-7" onClick={toggleSnap} aria-label="Toggle snap">
              <Magnet className="w-3.5 h-3.5" />
            </Button>
          </TooltipTrigger>
          <TooltipContent>Snap to edges</TooltipContent>
        </Tooltip>

        <Tooltip>
          <TooltipTrigger asChild>
            <Button variant="ghost" size="icon" className="h-7 w-7" onClick={splitClipAtPlayhead} aria-label="Split clip">
              <Scissors className="w-3.5 h-3.5" />
            </Button>
          </TooltipTrigger>
          <TooltipContent>Split at playhead (S)</TooltipContent>
        </Tooltip>

        {/* Center transport quick buttons */}
        <div className="flex-1 flex items-center justify-center gap-0.5">
          <Button variant="ghost" size="icon" className="h-7 w-7" onClick={() => setPlayhead(Math.max(0, playhead - 5))} aria-label="Seek back">
            <SkipBack className="w-3 h-3" />
          </Button>
          <Button variant="ghost" size="icon" className="h-7 w-7" onClick={() => setPlaying(!isPlaying)} aria-label="Play or pause">
            {isPlaying ? <Pause className="w-4 h-4" /> : <Play className="w-4 h-4" />}
          </Button>
          <Button variant="ghost" size="icon" className="h-7 w-7" onClick={() => setPlayhead(playhead + 5)} aria-label="Seek forward">
            <SkipForward className="w-3 h-3" />
          </Button>
        </div>

        {/* Right actions */}
        <div className="flex items-center gap-1">
          <Tooltip>
            <TooltipTrigger asChild>
              <Button variant="ghost" size="icon" className="h-7 w-7" onClick={handleResetProject} aria-label="New project">
                <RotateCcw className="w-3.5 h-3.5" />
              </Button>
            </TooltipTrigger>
            <TooltipContent>New blank project</TooltipContent>
          </Tooltip>

          {onShowShortcuts && (
            <Tooltip>
              <TooltipTrigger asChild>
                <Button variant="ghost" size="icon" className="h-7 w-7" onClick={onShowShortcuts} aria-label="Keyboard shortcuts">
                  <Keyboard className="w-3.5 h-3.5" />
                </Button>
              </TooltipTrigger>
              <TooltipContent>Keyboard shortcuts (?)</TooltipContent>
            </Tooltip>
          )}

          <Button
            variant="ghost"
            size="icon"
            className="h-7 w-7"
            onClick={() => setTheme(theme === 'dark' ? 'light' : 'dark')}
            aria-label="Toggle theme"
          >
            <Sun className="h-3.5 w-3.5 rotate-0 scale-100 transition-all dark:-rotate-90 dark:scale-0" />
            <Moon className="absolute h-3.5 w-3.5 rotate-90 scale-0 transition-all dark:rotate-0 dark:scale-100" />
          </Button>

          <Button variant="default" size="sm" className="h-7 text-xs gap-1.5 ml-1" onClick={() => setShowExport(true)}>
            <Download className="w-3.5 h-3.5" /> Export
          </Button>
        </div>
      </div>

      {showExport && <ExportModal onClose={() => setShowExport(false)} />}
    </>
  );
}
