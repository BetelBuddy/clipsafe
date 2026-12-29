import { useState, useCallback, useRef, useEffect } from 'react';
import { useShallow } from 'zustand/react/shallow';
import { Link, useNavigate } from 'react-router-dom';
import { useTheme } from 'next-themes';
import { ThemeToggle } from '@/components/ThemeToggle';
import { useEditorStore } from '@/stores/editorStore';
import { useCaptionsStore } from '@/stores/captionsStore';
import { useKeyframeStore } from '@/stores/keyframeStore';
import { useAiStore, getActiveCloudProviders } from '@/stores/aiStore';
import { useLayoutStore } from '@/stores/layoutStore';
import {
  Undo2, Redo2, Download, Magnet, Play, Pause, SkipBack, SkipForward,
  Scissors, Upload, Sun, Moon, Keyboard, Home, RotateCcw,
  Check, Loader2, AlertTriangle, Shield, Cloud, MoreHorizontal,
  ZoomIn, ZoomOut, ChevronDown, SlidersHorizontal, FolderOpen, Mic, Wand2, Grid2x2,
} from 'lucide-react';
import { Button, IconButton } from '@/components/ui/button';
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip';
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '@/components/ui/alert-dialog';
import {
  DropdownMenu,
  DropdownMenuCheckboxItem,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuShortcut,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { Input } from '@/components/ui/input';
import {
  LazyExportModal,
  LazyMediaImportModal,
  LazyProjectsModal,
  prefetchExportModal,
  prefetchKeyboardShortcutsModal,
  prefetchMediaImportModal,
  prefetchProjectsModal,
} from './lazyPanels';
import { LazyPanelBoundary } from './LazyPanelBoundary';
import { buildMediaFiles, isSubtitleFile, parseSubtitleText } from '@/lib/mediaImport';
import { clearProjectFromIndexedDB } from '@/lib/projectPersistence';
import { cn } from '@/lib/utils';
import { toast } from 'sonner';

const COMPACT_TOOLBAR_REM_THRESHOLD = 68;

export function ToolBar({ onShowShortcuts }: { onShowShortcuts?: () => void }) {
  const { theme, setTheme } = useTheme();
  const navigate = useNavigate();
  const {
    undo, redo, past, future, snapEnabled, toggleSnap,
    isPlaying, setPlaying, setPlayhead, playbackRate, setPlaybackRate,
    projectId, projectName, setProjectName, splitClipAtPlayhead,
    importMediaBatchToTimeline, saveStatus, resetProject,
    zoom, setZoom,
  } = useEditorStore(
    useShallow((s) => ({
      undo: s.undo,
      redo: s.redo,
      past: s.past,
      future: s.future,
      snapEnabled: s.snapEnabled,
      toggleSnap: s.toggleSnap,
      isPlaying: s.isPlaying,
      setPlaying: s.setPlaying,
      setPlayhead: s.setPlayhead,
      playbackRate: s.playbackRate,
      setPlaybackRate: s.setPlaybackRate,
      projectId: s.projectId,
      projectName: s.projectName,
      setProjectName: s.setProjectName,
      splitClipAtPlayhead: s.splitClipAtPlayhead,
      importMediaBatchToTimeline: s.importMediaBatchToTimeline,
      saveStatus: s.saveStatus,
      resetProject: s.resetProject,
      zoom: s.zoom,
      setZoom: s.setZoom,
    }))
  );
  const {
    showMediaBin,
    showProperties,
    showCaptions,
    toggleShowMediaBin,
    toggleShowProperties,
    toggleShowCaptions,
    setActiveMobileTab,
  } = useLayoutStore(
    useShallow((s) => ({
      showMediaBin: s.showMediaBin,
      showProperties: s.showProperties,
      showCaptions: s.showCaptions,
      toggleShowMediaBin: s.toggleShowMediaBin,
      toggleShowProperties: s.toggleShowProperties,
      toggleShowCaptions: s.toggleShowCaptions,
      setActiveMobileTab: s.setActiveMobileTab,
    }))
  );
  const { chatConsent, transcriptionConsent } = useAiStore(
    useShallow((s) => ({
      chatConsent: s.chatConsent,
      transcriptionConsent: s.transcriptionConsent,
    })),
  );
  const activeCloudProviders = getActiveCloudProviders(chatConsent, transcriptionConsent);
  const isCloudAiActive = activeCloudProviders.length > 0;
  const [editingName, setEditingName] = useState(false);
  const [showExport, setShowExport] = useState(false);
  const [showImportModal, setShowImportModal] = useState(false);
  const [showProjectsModal, setShowProjectsModal] = useState(false);
  const [showResetConfirm, setShowResetConfirm] = useState(false);
  const [isCompact, setIsCompact] = useState(false);
  const importRef = useRef<HTMLInputElement>(null);
  const toolbarRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const el = toolbarRef.current;
    if (!el) return;

    const updateCompact = () => {
      if (el.clientWidth === 0) return;
      const rootPx = parseFloat(getComputedStyle(document.documentElement).fontSize) || 16;
      const effectiveRemWidth = el.clientWidth / rootPx;
      setIsCompact(effectiveRemWidth < COMPACT_TOOLBAR_REM_THRESHOLD);
    };

    updateCompact();

    const ro = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(updateCompact) : null;
    ro?.observe(el);

    const mo = typeof MutationObserver !== 'undefined' ? new MutationObserver(updateCompact) : null;
    mo?.observe(document.documentElement, { attributes: true, attributeFilter: ['style', 'class'] });

    window.addEventListener('resize', updateCompact);
    return () => {
      ro?.disconnect();
      mo?.disconnect();
      window.removeEventListener('resize', updateCompact);
    };
  }, []);

  const handleImport = useCallback(
    async (files: FileList | null) => {
      if (!files || files.length === 0) return;
      const mediaInputs: File[] = [];
      for (const file of Array.from(files)) {
        if (isSubtitleFile(file)) {
          const segs = parseSubtitleText(await file.text());
          if (segs.length > 0) {
            useCaptionsStore.getState().setSegments(segs, 'imported-sub');
            toast.success(`Imported captions from ${file.name}`);
          }
        } else {
          mediaInputs.push(file);
        }
      }
      if (mediaInputs.length > 0) {
        const mediaList = await buildMediaFiles(mediaInputs);
        importMediaBatchToTimeline(mediaList);
      }
    },
    [importMediaBatchToTimeline],
  );

  const handleConfirmResetProject = async () => {
    setShowResetConfirm(false);
    await clearProjectFromIndexedDB(projectId);
    useCaptionsStore.getState().clear();
    useKeyframeStore.setState({ keyframes: [] });
    resetProject();
    toast.success('Started a fresh project');
  };

  const handleTogglePlay = () => {
    if (playbackRate < 0) setPlaybackRate(1);
    setPlaying(!isPlaying);
  };

  const desktopOnly = isCompact ? 'hidden' : 'hidden xl:inline-flex';
  const desktopFlexOnly = isCompact ? 'hidden' : 'hidden xl:flex';
  const desktopBlockOnly = isCompact ? 'hidden' : 'hidden xl:block';
  const mdInlineOnly = isCompact ? 'hidden' : 'hidden md:inline-flex';

  return (
    <>
      <div
        ref={toolbarRef}
        className="min-h-11 py-1 border-b border-border flex flex-wrap items-center justify-between px-2 sm:px-2.5 gap-x-1 gap-y-1 sm:gap-x-1.5 bg-card flex-shrink-0 w-full min-w-0"
      >
        {/* Left: Home (Pinned), Project Name (Pinned) & Save Status */}
        <div className="flex items-center gap-1 sm:gap-1.5 min-w-0 flex-1 xl:flex-initial">
          <Link
            to="/"
            className="inline-flex items-center gap-1.5 pr-1 hover:opacity-80 transition-opacity shrink-0"
            title="Back to Home"
            aria-label="Back to Home"
          >
            <Home className="w-3.5 h-3.5 text-primary shrink-0" aria-hidden="true" />
            <span className={cn('text-xs font-bold tracking-tight', isCompact ? 'hidden' : 'hidden xl:inline')}>ClipSafe</span>
          </Link>

          <div className={cn('w-px h-4 bg-border shrink-0', desktopBlockOnly)} />

          {editingName ? (
            <Input
              value={projectName}
              onChange={(e) => setProjectName(e.target.value)}
              onBlur={() => setEditingName(false)}
              onKeyDown={(e) => e.key === 'Enter' && setEditingName(false)}
              aria-label="Project name"
              className="h-7 w-28 sm:w-36 text-xs min-w-0"
              autoFocus
            />
          ) : (
            <button
              type="button"
              className="inline-flex items-center gap-1 text-xs font-medium text-foreground/90 hover:text-foreground hover:bg-muted/60 rounded-md px-1.5 py-1 transition-colors min-w-0 max-w-full xl:max-w-[140px]"
              onClick={() => setEditingName(true)}
              title="Click to rename project"
            >
              <span className="truncate">{projectName}</span>
              <ChevronDown className="w-3 h-3 shrink-0 text-muted-foreground" aria-hidden="true" />
            </button>
          )}

          {saveStatus === 'saved' && (
            <span
              data-testid="save-status-label"
              className={cn(
                'items-center gap-1 text-2xs text-muted-foreground whitespace-nowrap ml-1 shrink-0',
                desktopOnly,
              )}
            >
              <Check className="w-3 h-3 text-emerald-400" aria-hidden="true" />
              Saved locally
            </span>
          )}
          {saveStatus === 'saving' && (
            <span
              data-testid="save-status-label"
              className={cn(
                'items-center gap-1 text-2xs text-muted-foreground whitespace-nowrap ml-1 shrink-0',
                desktopOnly,
              )}
            >
              <Loader2 className="w-3 h-3 animate-spin text-muted-foreground/80" aria-hidden="true" />
              Saving...
            </span>
          )}
          {(saveStatus === 'quota-exceeded' || saveStatus === 'error') && (
            <span
              data-testid="save-status-label"
              className={cn(
                'items-center gap-1 text-2xs text-amber-500 whitespace-nowrap ml-1 shrink-0',
                desktopOnly,
              )}
              title="Browser storage quota reached. Export your project before closing this tab."
            >
              <AlertTriangle className="w-3 h-3" aria-hidden="true" />
              Storage full
            </span>
          )}
        </div>

        {/* Undo/Redo (Pinned) + Desktop Secondary Editing Controls */}
        <div className="flex items-center gap-0.5 sm:gap-1 shrink-0">
          <div className={cn('w-px h-4 bg-border mx-0.5', desktopBlockOnly)} />

          <Tooltip>
            <TooltipTrigger asChild>
              <IconButton variant="ghost" className="h-7 w-7 shrink-0" onClick={undo} disabled={past.length === 0} aria-label="Undo">
                <Undo2 className="w-3.5 h-3.5" aria-hidden="true" />
              </IconButton>
            </TooltipTrigger>
            <TooltipContent>Undo (Cmd+Z)</TooltipContent>
          </Tooltip>
          <Tooltip>
            <TooltipTrigger asChild>
              <IconButton variant="ghost" className="h-7 w-7 shrink-0" onClick={redo} disabled={future.length === 0} aria-label="Redo">
                <Redo2 className="w-3.5 h-3.5" aria-hidden="true" />
              </IconButton>
            </TooltipTrigger>
            <TooltipContent>Redo (Cmd+Shift+Z)</TooltipContent>
          </Tooltip>

          <Tooltip>
            <TooltipTrigger asChild>
              <IconButton variant={snapEnabled ? 'secondary' : 'ghost'} className={cn('h-7 w-7 shrink-0', desktopOnly)} onClick={toggleSnap} aria-label="Snap to edges" aria-pressed={snapEnabled}>
                <Magnet className="w-3.5 h-3.5" aria-hidden="true" />
              </IconButton>
            </TooltipTrigger>
            <TooltipContent>Snap to edges</TooltipContent>
          </Tooltip>

          <Tooltip>
            <TooltipTrigger asChild>
              <IconButton variant="ghost" className={cn('h-7 w-7 shrink-0', desktopOnly)} onClick={splitClipAtPlayhead} aria-label="Split at playhead">
                <Scissors className="w-3.5 h-3.5" aria-hidden="true" />
              </IconButton>
            </TooltipTrigger>
            <TooltipContent>Split at playhead (S)</TooltipContent>
          </Tooltip>
        </div>

        {/* Right: Secondary Actions (md+) + Overflow Menu (Pinned <xl) + Export (Pinned) */}
        <div className="flex items-center gap-1 sm:gap-1.5 shrink-0">
          {/* Import (md+ inline; collapsed into overflow menu below md) */}
          <Tooltip>
            <TooltipTrigger asChild>
              <Button
                variant="outline"
                size="sm"
                className={cn('h-7 px-2 text-xs gap-1 shrink-0', mdInlineOnly)}
                onClick={() => setShowImportModal(true)}
                onPointerEnter={prefetchMediaImportModal}
                onFocus={prefetchMediaImportModal}
              >
                <Upload className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                <span>Import</span>
              </Button>
            </TooltipTrigger>
            <TooltipContent>Import media, links, SRT/VTT &amp; transcripts (I for quick file)</TooltipContent>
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

          {/* Transport Controls (Play/Pause md+ inline; Skip Back/Forward Desktop) */}
          <IconButton
            variant="ghost"
            className={cn('h-7 w-7 shrink-0', desktopOnly)}
            onClick={() => setPlayhead(Math.max(0, useEditorStore.getState().playhead - 5))}
            aria-label="Skip back 5 seconds"
          >
            <SkipBack className="w-3 h-3" aria-hidden="true" />
          </IconButton>
          <IconButton
            variant="ghost"
            className={cn('h-7 w-7 shrink-0', mdInlineOnly)}
            onClick={handleTogglePlay}
            aria-label={isPlaying ? 'Pause' : 'Play'}
          >
            {isPlaying ? <Pause className="w-4 h-4" aria-hidden="true" /> : <Play className="w-4 h-4" aria-hidden="true" />}
          </IconButton>
          <IconButton
            variant="ghost"
            className={cn('h-7 w-7 shrink-0', desktopOnly)}
            onClick={() => setPlayhead(useEditorStore.getState().playhead + 5)}
            aria-label="Skip forward 5 seconds"
          >
            <SkipForward className="w-3 h-3" aria-hidden="true" />
          </IconButton>

          {/* Desktop Right Utilities */}
          <div className={cn('items-center gap-1 shrink-0', desktopFlexOnly)}>
            <Tooltip>
              <TooltipTrigger asChild>
                <span
                  data-testid="privacy-mode-indicator"
                  className={
                    isCloudAiActive
                      ? 'inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-3xs font-medium border border-amber-500/40 bg-amber-500/10 text-amber-500 whitespace-nowrap'
                      : 'inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-3xs font-medium border border-emerald-500/30 bg-emerald-500/10 text-emerald-500 whitespace-nowrap'
                  }
                >
                  {isCloudAiActive ? (
                    <>
                      <Cloud className="w-3 h-3" aria-hidden="true" />
                      Cloud AI Active
                    </>
                  ) : (
                    <>
                      <Shield className="w-3 h-3" aria-hidden="true" />
                      Local Only
                    </>
                  )}
                </span>
              </TooltipTrigger>
              <TooltipContent>
                {isCloudAiActive
                  ? `Opt-in Cloud AI consent active for: ${activeCloudProviders.join(', ')}`
                  : '100% browser-local mode — no media or text sent to cloud AI'}
              </TooltipContent>
            </Tooltip>

            <Tooltip>
              <TooltipTrigger asChild>
                <Button
                  variant="ghost"
                  size="sm"
                  className="h-7 px-2 text-xs gap-1 text-muted-foreground hover:text-foreground"
                  onClick={() => setShowProjectsModal(true)}
                  onPointerEnter={prefetchProjectsModal}
                  onFocus={prefetchProjectsModal}
                  aria-label="Projects"
                >
                  <FolderOpen className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>Projects</span>
                </Button>
              </TooltipTrigger>
              <TooltipContent>Switch, duplicate, or manage local projects</TooltipContent>
            </Tooltip>

            <Tooltip>
              <TooltipTrigger asChild>
                <Button asChild variant="ghost" size="sm" className="h-7 px-2 text-xs gap-1 text-muted-foreground hover:text-foreground">
                  <Link to="/app" aria-label="All Tools">
                    <Grid2x2 className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>All Tools</span>
                  </Link>
                </Button>
              </TooltipTrigger>
              <TooltipContent>Switch to standalone tools (/app)</TooltipContent>
            </Tooltip>

            <Tooltip>
              <TooltipTrigger asChild>
                <IconButton variant="ghost" className="h-7 w-7" onClick={() => setShowResetConfirm(true)} aria-label="New project">
                  <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
                </IconButton>
              </TooltipTrigger>
              <TooltipContent>New blank project</TooltipContent>
            </Tooltip>

            {onShowShortcuts && (
              <Tooltip>
                <TooltipTrigger asChild>
                  <IconButton
                    variant="ghost"
                    className="h-7 w-7"
                    onClick={onShowShortcuts}
                    onPointerEnter={prefetchKeyboardShortcutsModal}
                    onFocus={prefetchKeyboardShortcutsModal}
                    aria-label="Keyboard shortcuts"
                  >
                    <Keyboard className="w-3.5 h-3.5" aria-hidden="true" />
                  </IconButton>
                </TooltipTrigger>
                <TooltipContent>Keyboard shortcuts (?)</TooltipContent>
              </Tooltip>
            )}

            <ThemeToggle className="h-7 w-7" iconClassName="h-3.5 w-3.5" />
          </div>

          {/* Overflow More Menu (Visible on narrow or zoomed viewports) */}
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <IconButton
                variant="ghost"
                className={cn('h-7 w-7 shrink-0', isCompact ? 'inline-flex' : 'inline-flex xl:hidden')}
                aria-label="More editor tools"
              >
                <MoreHorizontal className="w-4 h-4" aria-hidden="true" />
              </IconButton>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" className="w-56">
              <DropdownMenuLabel className="flex items-center justify-between text-xs">
                <span>Editor Tools</span>
                <span className="text-3xs font-normal text-muted-foreground">
                  {isCloudAiActive ? 'Cloud AI Active' : 'Local Only'}
                </span>
              </DropdownMenuLabel>
              <DropdownMenuSeparator />

              <DropdownMenuItem
                onSelect={() => setShowImportModal(true)}
                onPointerEnter={prefetchMediaImportModal}
                onFocus={prefetchMediaImportModal}
              >
                <Upload className="w-3.5 h-3.5 mr-2" aria-hidden="true" />
                Import media
                <DropdownMenuShortcut>I</DropdownMenuShortcut>
              </DropdownMenuItem>
              <DropdownMenuItem onSelect={handleTogglePlay}>
                {isPlaying ? (
                  <Pause className="w-3.5 h-3.5 mr-2" aria-hidden="true" />
                ) : (
                  <Play className="w-3.5 h-3.5 mr-2" aria-hidden="true" />
                )}
                {isPlaying ? 'Pause' : 'Play'}
                <DropdownMenuShortcut>Space</DropdownMenuShortcut>
              </DropdownMenuItem>

              <DropdownMenuSeparator />

              <DropdownMenuItem onSelect={undo} disabled={past.length === 0}>
                <Undo2 className="w-3.5 h-3.5 mr-2" aria-hidden="true" />
                Undo
                <DropdownMenuShortcut>⌘Z</DropdownMenuShortcut>
              </DropdownMenuItem>
              <DropdownMenuItem onSelect={redo} disabled={future.length === 0}>
                <Redo2 className="w-3.5 h-3.5 mr-2" aria-hidden="true" />
                Redo
                <DropdownMenuShortcut>⇧⌘Z</DropdownMenuShortcut>
              </DropdownMenuItem>
              <DropdownMenuCheckboxItem checked={snapEnabled} onCheckedChange={toggleSnap}>
                <Magnet className="w-3.5 h-3.5 mr-2" aria-hidden="true" />
                Snap to edges
              </DropdownMenuCheckboxItem>
              <DropdownMenuItem onSelect={splitClipAtPlayhead}>
                <Scissors className="w-3.5 h-3.5 mr-2" aria-hidden="true" />
                Split at playhead
                <DropdownMenuShortcut>S</DropdownMenuShortcut>
              </DropdownMenuItem>

              <DropdownMenuSeparator />

              <DropdownMenuItem onSelect={() => setPlayhead(Math.max(0, useEditorStore.getState().playhead - 5))}>
                <SkipBack className="w-3.5 h-3.5 mr-2" aria-hidden="true" />
                Skip back 5s
              </DropdownMenuItem>
              <DropdownMenuItem onSelect={() => setPlayhead(useEditorStore.getState().playhead + 5)}>
                <SkipForward className="w-3.5 h-3.5 mr-2" aria-hidden="true" />
                Skip forward 5s
              </DropdownMenuItem>

              <DropdownMenuSeparator />

              <DropdownMenuItem onSelect={() => setZoom(Math.min(200, zoom + 20))}>
                <ZoomIn className="w-3.5 h-3.5 mr-2" aria-hidden="true" />
                Zoom in timeline
                <DropdownMenuShortcut>{Math.round(zoom)}%</DropdownMenuShortcut>
              </DropdownMenuItem>
              <DropdownMenuItem onSelect={() => setZoom(Math.max(20, zoom - 20))}>
                <ZoomOut className="w-3.5 h-3.5 mr-2" aria-hidden="true" />
                Zoom out timeline
              </DropdownMenuItem>

              <DropdownMenuSeparator />

              <DropdownMenuCheckboxItem
                checked={showProperties}
                onCheckedChange={() => {
                  toggleShowProperties();
                  setActiveMobileTab('properties');
                }}
              >
                <SlidersHorizontal className="w-3.5 h-3.5 mr-2" aria-hidden="true" />
                Inspector panel
              </DropdownMenuCheckboxItem>
              <DropdownMenuItem onSelect={() => setActiveMobileTab('tools')}>
                <Wand2 className="w-3.5 h-3.5 mr-2" aria-hidden="true" />
                Effects &amp; Tools
              </DropdownMenuItem>
              <DropdownMenuCheckboxItem
                checked={showMediaBin}
                onCheckedChange={() => {
                  toggleShowMediaBin();
                  setActiveMobileTab('media');
                }}
              >
                <FolderOpen className="w-3.5 h-3.5 mr-2" aria-hidden="true" />
                Media bin
              </DropdownMenuCheckboxItem>
              <DropdownMenuCheckboxItem
                checked={showCaptions}
                onCheckedChange={() => {
                  toggleShowCaptions();
                  setActiveMobileTab('captions');
                }}
              >
                <Mic className="w-3.5 h-3.5 mr-2" aria-hidden="true" />
                Captions panel
              </DropdownMenuCheckboxItem>

              <DropdownMenuSeparator />

              <DropdownMenuItem
                onSelect={() => setShowProjectsModal(true)}
                onPointerEnter={prefetchProjectsModal}
                onFocus={prefetchProjectsModal}
              >
                <FolderOpen className="w-3.5 h-3.5 mr-2" aria-hidden="true" />
                Projects
              </DropdownMenuItem>
              <DropdownMenuItem onSelect={() => setShowResetConfirm(true)}>
                <RotateCcw className="w-3.5 h-3.5 mr-2" aria-hidden="true" />
                New blank project
              </DropdownMenuItem>
              {onShowShortcuts && (
                <DropdownMenuItem
                  onSelect={onShowShortcuts}
                  onPointerEnter={prefetchKeyboardShortcutsModal}
                  onFocus={prefetchKeyboardShortcutsModal}
                >
                  <Keyboard className="w-3.5 h-3.5 mr-2" aria-hidden="true" />
                  Keyboard shortcuts
                  <DropdownMenuShortcut>?</DropdownMenuShortcut>
                </DropdownMenuItem>
              )}
              <DropdownMenuItem onSelect={() => setTheme(theme === 'dark' ? 'light' : 'dark')}>
                {theme === 'dark' ? (
                  <Sun className="w-3.5 h-3.5 mr-2" aria-hidden="true" />
                ) : (
                  <Moon className="w-3.5 h-3.5 mr-2" aria-hidden="true" />
                )}
                Switch to {theme === 'dark' ? 'light' : 'dark'} theme
              </DropdownMenuItem>
              <DropdownMenuItem onSelect={() => navigate('/app')}>
                <Grid2x2 className="w-3.5 h-3.5 mr-2" aria-hidden="true" />
                All Tools
              </DropdownMenuItem>
              <DropdownMenuItem onSelect={() => navigate('/')}>
                <Home className="w-3.5 h-3.5 mr-2" aria-hidden="true" />
                Back to Home
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>

          {/* Export (Pinned right edge) */}
          <Button
            variant="default"
            size="sm"
            className="h-7 px-2.5 text-xs gap-1 shrink-0"
            onClick={() => setShowExport(true)}
            onPointerEnter={prefetchExportModal}
            onFocus={prefetchExportModal}
          >
            <Download className="w-3.5 h-3.5 hidden sm:inline shrink-0" aria-hidden="true" />
            <span>Export</span>
          </Button>
        </div>
      </div>

      {showExport && (
        <LazyPanelBoundary panelName="Export" modal onClose={() => setShowExport(false)}>
          <LazyExportModal onClose={() => setShowExport(false)} />
        </LazyPanelBoundary>
      )}
      {showImportModal && (
        <LazyPanelBoundary panelName="Media Import" modal onClose={() => setShowImportModal(false)}>
          <LazyMediaImportModal open={showImportModal} onOpenChange={setShowImportModal} />
        </LazyPanelBoundary>
      )}
      {showProjectsModal && (
        <LazyPanelBoundary panelName="Projects" modal onClose={() => setShowProjectsModal(false)}>
          <LazyProjectsModal open={showProjectsModal} onOpenChange={setShowProjectsModal} />
        </LazyPanelBoundary>
      )}
      <AlertDialog open={showResetConfirm} onOpenChange={setShowResetConfirm}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Start a new blank project?</AlertDialogTitle>
            <AlertDialogDescription>
              This will permanently clear the current timeline, media bin, captions, keyframes, and locally saved draft.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction onClick={() => { void handleConfirmResetProject(); }}>
              Start Blank Project
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  );
}
