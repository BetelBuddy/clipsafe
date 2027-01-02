import { useState, useCallback, useRef, useEffect, Suspense } from 'react';
import { useShallow } from 'zustand/react/shallow';
import { Link } from 'react-router-dom';
import { HStack } from '@astryxdesign/core/HStack';
import { Divider } from '@astryxdesign/core/Divider';
import { Text } from '@astryxdesign/core/Text';
import { ThemeToggle } from '@/components/ThemeToggle';
import { useEditorStore } from '@/stores/editorStore';
import { useCaptionsStore } from '@/stores/captionsStore';
import { useKeyframeStore } from '@/stores/keyframeStore';
import { useAiStore, getActiveCloudProviders } from '@/stores/aiStore';
import {
  Undo2, Redo2, History, Download, Magnet, Play, Pause, SkipBack, SkipForward,
  Scissors, Upload, Keyboard, Home, RotateCcw,
  Check, Loader2, AlertTriangle, Shield, Cloud, MoreHorizontal,
  ChevronDown, FolderOpen, Grid2x2, SlidersHorizontal, Search,
} from 'lucide-react';
import { Button, IconButton } from '@/components/ui/button';
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip';
import {
  DropdownMenu,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { Input } from '@/components/ui/input';
import {
  LazyExportModal,
  LazyHistoryModal,
  LazyMediaImportModal,
  LazyProjectSettingsModal,
  LazyProjectsModal,
  LazyResetProjectDialog,
  LazyToolBarOverflowMenu,
  prefetchExportModal,
  prefetchHistoryModal,
  prefetchKeyboardShortcutsModal,
  prefetchMediaImportModal,
  prefetchProjectSettingsModal,
  prefetchProjectsModal,
  prefetchResetProjectDialog,
  prefetchTimelineSearchModal,
  prefetchToolBarOverflowMenu,
} from './lazyPanels';
import { LazyPanelBoundary } from './LazyPanelBoundary';
import { clearProjectFromIndexedDB } from '@/lib/projectPersistence';
import { cn } from '@/lib/utils';
import { toast } from 'sonner';

const COMPACT_TOOLBAR_REM_THRESHOLD = 68;

export function ToolBar({
  onShowShortcuts,
  onShowTimelineSearch,
}: {
  onShowShortcuts?: () => void;
  onShowTimelineSearch?: () => void;
}) {
  const {
    undo, redo, past, future, snapEnabled, toggleSnap,
    isPlaying, setPlaying, setPlayhead, playbackRate, setPlaybackRate,
    projectId, projectName, setProjectName, splitClipAtPlayhead,
    importMediaBatchToTimeline, saveStatus, resetProject,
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
  const [showHistoryModal, setShowHistoryModal] = useState(false);
  const [showSettingsModal, setShowSettingsModal] = useState(false);
  const [showResetConfirm, setShowResetConfirm] = useState(false);
  const [overflowOpen, setOverflowOpen] = useState(false);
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
      const { importEditorFiles } = await import('@/lib/editorFileImport');
      await importEditorFiles(files, {
        importMediaBatchToTimeline,
        subtitleSource: 'imported-sub',
      });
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
        <HStack align="center" gap={1} className="sm:gap-1.5 min-w-0 flex-1 xl:flex-initial">
          <Link
            to="/"
            className="inline-flex items-center gap-1.5 pr-1 hover:opacity-80 transition-opacity shrink-0"
            title="Back to Home"
            aria-label="Back to Home"
          >
            <Home className="w-3.5 h-3.5 text-primary shrink-0" aria-hidden="true" />
            <Text as="span" className={cn('text-xs font-bold tracking-tight', isCompact ? 'hidden' : 'hidden xl:inline')}>
              ClipSafe
            </Text>
          </Link>

          <Divider orientation="vertical" className={cn('h-4 shrink-0', desktopBlockOnly)} />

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
        </HStack>

        {/* Undo/Redo (Pinned) + Desktop Secondary Editing Controls */}
        <div className="flex items-center gap-0.5 sm:gap-1 shrink-0">
          <Divider orientation="vertical" className={cn('h-4 mx-0.5', desktopBlockOnly)} />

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
              <IconButton
                variant="ghost"
                className="h-7 w-7 shrink-0"
                onClick={() => setShowHistoryModal(true)}
                onPointerEnter={prefetchHistoryModal}
                onFocus={prefetchHistoryModal}
                disabled={past.length === 0 && future.length === 0}
                aria-label="Open edit history"
              >
                <History className="w-3.5 h-3.5" aria-hidden="true" />
              </IconButton>
            </TooltipTrigger>
            <TooltipContent>Edit history</TooltipContent>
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

            {onShowTimelineSearch && (
              <Tooltip>
                <TooltipTrigger asChild>
                  <IconButton
                    variant="ghost"
                    className="h-7 w-7"
                    onClick={onShowTimelineSearch}
                    onPointerEnter={prefetchTimelineSearchModal}
                    onFocus={prefetchTimelineSearchModal}
                    aria-label="Find clip or chapter"
                  >
                    <Search className="w-3.5 h-3.5" aria-hidden="true" />
                  </IconButton>
                </TooltipTrigger>
                <TooltipContent>Find clip or chapter (Ctrl/Cmd+Shift+F)</TooltipContent>
              </Tooltip>
            )}

            <Tooltip>
              <TooltipTrigger asChild>
                <IconButton
                  variant="ghost"
                  className="h-7 w-7"
                  onClick={() => setShowSettingsModal(true)}
                  onPointerEnter={prefetchProjectSettingsModal}
                  onFocus={prefetchProjectSettingsModal}
                  aria-label="Project settings"
                >
                  <SlidersHorizontal className="w-3.5 h-3.5" aria-hidden="true" />
                </IconButton>
              </TooltipTrigger>
              <TooltipContent>Project settings (FPS &amp; aspect ratio)</TooltipContent>
            </Tooltip>

            <Tooltip>
              <TooltipTrigger asChild>
                <IconButton
                  variant="ghost"
                  className="h-7 w-7"
                  onClick={() => setShowResetConfirm(true)}
                  onPointerEnter={prefetchResetProjectDialog}
                  onFocus={prefetchResetProjectDialog}
                  aria-label="New project"
                >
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

          {/* Overflow More Menu (Visible on narrow or zoomed viewports, lazy-loaded on open) */}
          <DropdownMenu open={overflowOpen} onOpenChange={setOverflowOpen}>
            <DropdownMenuTrigger asChild>
              <IconButton
                variant="ghost"
                className={cn('h-7 w-7 shrink-0', isCompact ? 'inline-flex' : 'inline-flex xl:hidden')}
                aria-label="More editor tools"
                onPointerEnter={prefetchToolBarOverflowMenu}
                onFocus={prefetchToolBarOverflowMenu}
              >
                <MoreHorizontal className="w-4 h-4" aria-hidden="true" />
              </IconButton>
            </DropdownMenuTrigger>
            {overflowOpen && (
              <Suspense fallback={null}>
                <LazyToolBarOverflowMenu
                  isCloudAiActive={isCloudAiActive}
                  onTogglePlay={handleTogglePlay}
                  onShowImportModal={() => setShowImportModal(true)}
                  onShowProjectsModal={() => setShowProjectsModal(true)}
                  onShowHistoryModal={() => setShowHistoryModal(true)}
                  onShowSettingsModal={() => setShowSettingsModal(true)}
                  onShowResetConfirm={() => setShowResetConfirm(true)}
                  onShowShortcuts={onShowShortcuts}
                  onShowTimelineSearch={onShowTimelineSearch}
                />
              </Suspense>
            )}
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
      {showHistoryModal && (
        <LazyPanelBoundary panelName="Edit History" modal onClose={() => setShowHistoryModal(false)}>
          <LazyHistoryModal open={showHistoryModal} onOpenChange={setShowHistoryModal} />
        </LazyPanelBoundary>
      )}
      {showSettingsModal && (
        <LazyPanelBoundary panelName="Project Settings" modal onClose={() => setShowSettingsModal(false)}>
          <LazyProjectSettingsModal open={showSettingsModal} onOpenChange={setShowSettingsModal} />
        </LazyPanelBoundary>
      )}
      {showResetConfirm && (
        <LazyPanelBoundary panelName="New Project" modal onClose={() => setShowResetConfirm(false)}>
          <LazyResetProjectDialog
            open={showResetConfirm}
            onOpenChange={setShowResetConfirm}
            onConfirm={() => { void handleConfirmResetProject(); }}
          />
        </LazyPanelBoundary>
      )}
    </>
  );
}
