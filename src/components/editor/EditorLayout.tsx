import { Suspense, useState, useEffect, useRef, type ReactNode } from 'react';
import { ResizablePanelGroup, ResizablePanel, ResizableHandle } from '@/components/ui/resizable';
import { MediaBin } from './MediaBin';
import { PreviewPlayer } from './PreviewPlayer';
import { PropertiesPanel } from './PropertiesPanel';
import { Timeline } from './Timeline';
import { ToolBar } from './ToolBar';
import {
  LazyAiChat,
  LazyCaptionsPanel,
  LazyDraftRecoveryBanner,
  LazyKeyboardShortcutsModal,
  LazyToolsEffectsPanel,
  prefetchAiChat,
  prefetchCaptionsPanel,
  prefetchToolsEffectsPanel,
} from './lazyPanels';
import { LazyPanelBoundary } from './LazyPanelBoundary';
import { useKeyboardShortcuts } from '@/hooks/useKeyboardShortcuts';
import { useDraftAutosave } from '@/hooks/useDraftAutosave';
import { useEditorStore } from '@/stores/editorStore';
import { useKeyframeStore } from '@/stores/keyframeStore';
import { useCaptionsStore } from '@/stores/captionsStore';
import { saveProjectToIndexedDB, loadProjectFromIndexedDB } from '@/lib/projectPersistence';
import { useIsMobile } from '@/hooks/use-mobile';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { Film, Layers, Sparkles, FolderOpen, Mic, Wand2, SlidersHorizontal } from 'lucide-react';
import { cn } from '@/lib/utils';
import { SEOHead } from '@/components/seo/SEOHead';
import { CORE_PAGES, type PageSEO } from '@/lib/seo/seoUtils';

const editorSEO: PageSEO = {
  path: CORE_PAGES.editor.path,
  title: CORE_PAGES.editor.title,
  description: CORE_PAGES.editor.description,
  ogType: 'website',
  applicationName: 'ClipSafe AI Video Editor',
  applicationDescription: CORE_PAGES.editor.description,
  breadcrumbs: [
    { name: 'Home', path: '/' },
    { name: 'AI Video Editor', path: '/editor' },
  ],
};

type LeftTab = 'media' | 'tools' | 'captions';
type RightTab = 'inspector' | 'ai';

function useProjectAutoSave() {
  const hydratedRef = useRef(false);

  // Restore saved project from IndexedDB on mount
  useEffect(() => {
    let cancelled = false;
    const projectId = useEditorStore.getState().projectId;
    loadProjectFromIndexedDB(projectId).then((saved) => {
      if (cancelled) return;
      hydratedRef.current = true;
      if (saved && (Object.keys(saved.state.clips).length > 0 || saved.mediaFiles.length > 0)) {
        useEditorStore.getState().hydrateProject(saved.state, saved.mediaFiles);
        if (saved.keyframes.length > 0) {
          useKeyframeStore.setState({ keyframes: saved.keyframes });
        }
        if (saved.captions.length > 0) {
          useCaptionsStore.getState().setSegments(saved.captions, saved.captionSourceClipId || 'restored');
        }
      }
    });
    return () => { cancelled = true; };
  }, []);

  // Debounced auto-save whenever project state changes
  useEffect(() => {
    let timer: number | undefined;
    const scheduleSave = () => {
      if (!hydratedRef.current) return;
      window.clearTimeout(timer);
      timer = window.setTimeout(async () => {
        const s = useEditorStore.getState();
        const kfs = useKeyframeStore.getState().keyframes;
        const cap = useCaptionsStore.getState();
        const now = Date.now();
        const ok = await saveProjectToIndexedDB(
          s.projectId,
          {
            projectName: s.projectName,
            aspectRatio: s.aspectRatio,
            fps: s.fps,
            tracks: s.tracks,
            clips: s.clips,
            duration: s.duration,
            updatedAt: now,
          },
          s.mediaFiles,
          kfs,
          cap.segments,
          cap.sourceClipId,
        );
        if (ok) s.setLastSavedAt(now);
      }, 900);
    };

    const unsubEditor = useEditorStore.subscribe(scheduleSave);
    const unsubKf = useKeyframeStore.subscribe(scheduleSave);
    const unsubCap = useCaptionsStore.subscribe(scheduleSave);

    return () => {
      window.clearTimeout(timer);
      unsubEditor();
      unsubKf();
      unsubCap();
    };
  }, []);
}

function DesktopStudioLayout({ onShowShortcuts, banner }: { onShowShortcuts: () => void; banner: ReactNode }) {
  const [leftTab, setLeftTab] = useState<LeftTab>('media');
  const [rightTab, setRightTab] = useState<RightTab>('inspector');

  return (
    <div className="h-screen flex flex-col bg-background overflow-hidden">
      <ToolBar onShowShortcuts={onShowShortcuts} />
      {banner}

      <ResizablePanelGroup direction="vertical" className="flex-1 min-h-0">
        {/* Upper Studio Workspace */}
        <ResizablePanel defaultSize={64} minSize={35}>
          <ResizablePanelGroup direction="horizontal" className="h-full">
            {/* Left Docked Rail + Panel (Media / ClipSafe Effects & Tools / Captions) */}
            <ResizablePanel defaultSize={22} minSize={15} maxSize={36}>
              <div className="h-full flex bg-card border-r border-border">
                <div className="w-11 flex-shrink-0 border-r border-border bg-muted/20 flex flex-col items-center py-2 gap-1.5">
                  <button
                    type="button"
                    onClick={() => setLeftTab('media')}
                    className={cn(
                      'w-8 h-8 rounded-md flex flex-col items-center justify-center gap-0.5 transition-colors',
                      leftTab === 'media' ? 'bg-primary text-primary-foreground' : 'text-muted-foreground hover:text-foreground hover:bg-muted',
                    )}
                    title="Media Bin"
                    aria-label="Media Bin"
                  >
                    <FolderOpen className="w-3.5 h-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => setLeftTab('tools')}
                    onPointerEnter={prefetchToolsEffectsPanel}
                    onFocus={prefetchToolsEffectsPanel}
                    className={cn(
                      'w-8 h-8 rounded-md flex flex-col items-center justify-center gap-0.5 transition-colors',
                      leftTab === 'tools' ? 'bg-primary text-primary-foreground' : 'text-muted-foreground hover:text-foreground hover:bg-muted',
                    )}
                    title="ClipSafe Effects & Tools"
                    aria-label="Effects & Tools"
                  >
                    <Wand2 className="w-3.5 h-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => setLeftTab('captions')}
                    onPointerEnter={prefetchCaptionsPanel}
                    onFocus={prefetchCaptionsPanel}
                    className={cn(
                      'w-8 h-8 rounded-md flex flex-col items-center justify-center gap-0.5 transition-colors',
                      leftTab === 'captions' ? 'bg-primary text-primary-foreground' : 'text-muted-foreground hover:text-foreground hover:bg-muted',
                    )}
                    title="Captions & Subtitles"
                    aria-label="Captions"
                  >
                    <Mic className="w-3.5 h-3.5" />
                  </button>
                </div>

                <div className="flex-1 min-w-0 h-full overflow-hidden">
                  {leftTab === 'media' && <MediaBin />}
                  {leftTab === 'tools' && (
                    <LazyPanelBoundary panelName="Effects & Tools">
                      <LazyToolsEffectsPanel />
                    </LazyPanelBoundary>
                  )}
                  {leftTab === 'captions' && (
                    <LazyPanelBoundary panelName="Captions">
                      <LazyCaptionsPanel />
                    </LazyPanelBoundary>
                  )}
                </div>
              </div>
            </ResizablePanel>

            <ResizableHandle withHandle />

            {/* Center Real-Time Canvas/Video Preview */}
            <ResizablePanel defaultSize={52} minSize={30}>
              <PreviewPlayer />
            </ResizablePanel>

            <ResizableHandle withHandle />

            {/* Right Docked Inspector & Multi-AI Copilot */}
            <ResizablePanel defaultSize={26} minSize={18} maxSize={42}>
              <div className="h-full flex flex-col bg-card border-l border-border">
                <div className="flex border-b border-border bg-muted/20 p-1 gap-1 flex-shrink-0">
                  <button
                    type="button"
                    onClick={() => setRightTab('inspector')}
                    className={cn(
                      'flex-1 h-7 rounded text-xs font-medium flex items-center justify-center gap-1.5 transition-colors',
                      rightTab === 'inspector' ? 'bg-background text-foreground shadow-sm' : 'text-muted-foreground hover:text-foreground',
                    )}
                  >
                    <SlidersHorizontal className="w-3.5 h-3.5" /> Inspector
                  </button>
                  <button
                    type="button"
                    onClick={() => setRightTab('ai')}
                    onPointerEnter={prefetchAiChat}
                    onFocus={prefetchAiChat}
                    className={cn(
                      'flex-1 h-7 rounded text-xs font-medium flex items-center justify-center gap-1.5 transition-colors',
                      rightTab === 'ai' ? 'bg-background text-foreground shadow-sm' : 'text-muted-foreground hover:text-foreground',
                    )}
                  >
                    <Sparkles className="w-3.5 h-3.5 text-primary" /> AI Copilot
                  </button>
                </div>
                <div className="flex-1 min-h-0 overflow-hidden">
                  {rightTab === 'inspector' ? (
                    <PropertiesPanel />
                  ) : (
                    <LazyPanelBoundary panelName="AI Copilot">
                      <LazyAiChat />
                    </LazyPanelBoundary>
                  )}
                </div>
              </div>
            </ResizablePanel>
          </ResizablePanelGroup>
        </ResizablePanel>

        <ResizableHandle withHandle />

        {/* Bottom Multi-Track Timeline */}
        <ResizablePanel defaultSize={36} minSize={18} maxSize={60}>
          <Timeline />
        </ResizablePanel>
      </ResizablePanelGroup>
    </div>
  );
}

function MobileStudioLayout({ onShowShortcuts, banner }: { onShowShortcuts: () => void; banner: ReactNode }) {
  const [tab, setTab] = useState('preview');

  return (
    <div className="h-screen flex flex-col bg-background">
      <ToolBar onShowShortcuts={onShowShortcuts} />
      {banner}
      <div className="flex-1 overflow-hidden">
        <Tabs value={tab} onValueChange={setTab} className="h-full flex flex-col">
          <div className="flex-1 overflow-hidden">
            <TabsContent value="preview" className="h-full m-0"><PreviewPlayer /></TabsContent>
            <TabsContent value="timeline" className="h-full m-0"><Timeline /></TabsContent>
            <TabsContent value="media" className="h-full m-0"><MediaBin /></TabsContent>
            <TabsContent value="tools" className="h-full m-0">
              <LazyPanelBoundary panelName="Effects & Tools">
                <LazyToolsEffectsPanel />
              </LazyPanelBoundary>
            </TabsContent>
            <TabsContent value="ai" className="h-full m-0">
              <LazyPanelBoundary panelName="AI Copilot">
                <LazyAiChat />
              </LazyPanelBoundary>
            </TabsContent>
          </div>
          <TabsList className="w-full rounded-none h-12 bg-card border-t border-border">
            <TabsTrigger value="preview" className="flex-1 gap-1 text-[10px]"><Film className="w-3.5 h-3.5" /> Preview</TabsTrigger>
            <TabsTrigger value="timeline" className="flex-1 gap-1 text-[10px]"><Layers className="w-3.5 h-3.5" /> Tracks</TabsTrigger>
            <TabsTrigger value="media" className="flex-1 gap-1 text-[10px]"><FolderOpen className="w-3.5 h-3.5" /> Media</TabsTrigger>
            <TabsTrigger
              value="tools"
              className="flex-1 gap-1 text-[10px]"
              onPointerEnter={prefetchToolsEffectsPanel}
              onFocus={prefetchToolsEffectsPanel}
            >
              <Wand2 className="w-3.5 h-3.5" /> Tools
            </TabsTrigger>
            <TabsTrigger
              value="ai"
              className="flex-1 gap-1 text-[10px]"
              onPointerEnter={prefetchAiChat}
              onFocus={prefetchAiChat}
            >
              <Sparkles className="w-3.5 h-3.5" /> AI
            </TabsTrigger>
          </TabsList>
        </Tabs>
      </div>
    </div>
  );
}

export default function EditorLayout() {
  const isMobile = useIsMobile();
  const liveAnnouncement = useEditorStore((s) => s.liveAnnouncement);
  const { showHelp, setShowHelp } = useKeyboardShortcuts();
  const { pendingDraft, isRestoring, restoreDraft, discardDraft } = useDraftAutosave();
  useProjectAutoSave();

  const banner = pendingDraft ? (
    <Suspense fallback={null}>
      <LazyDraftRecoveryBanner
        draft={pendingDraft}
        isRestoring={isRestoring}
        onRestore={restoreDraft}
        onDiscard={discardDraft}
      />
    </Suspense>
  ) : null;

  return (
    <>
      <SEOHead seo={editorSEO} />
      {isMobile ? (
        <MobileStudioLayout onShowShortcuts={() => setShowHelp(true)} banner={banner} />
      ) : (
        <DesktopStudioLayout onShowShortcuts={() => setShowHelp(true)} banner={banner} />
      )}
      {showHelp && (
        <LazyPanelBoundary panelName="Keyboard Shortcuts" modal onClose={() => setShowHelp(false)}>
          <LazyKeyboardShortcutsModal open={showHelp} onOpenChange={setShowHelp} />
        </LazyPanelBoundary>
      )}
      <div
        role="status"
        aria-live="polite"
        aria-atomic="true"
        className="sr-only"
      >
        {liveAnnouncement}
      </div>
    </>
  );
}
