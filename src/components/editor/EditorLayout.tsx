import { Suspense, useState, type ReactNode } from 'react';
import { ResizablePanelGroup, ResizablePanel, ResizableHandle } from '@/components/ui/resizable';
import { SkipToContent } from '@/components/SkipToContent';
import { PreviewPlayer } from './PreviewPlayer';
import { Timeline } from './Timeline';
import { ToolBar } from './ToolBar';
import {
  LazyAiChat,
  LazyCaptionsPanel,
  LazyDraftAutosaveController,
  LazyKeyboardShortcutsModal,
  LazyMediaBin,
  LazyOfflineMediaBanner,
  LazyPropertiesPanel,
  LazyTimelineSearchModal,
  LazyToolsEffectsPanel,
  prefetchAiChat,
  prefetchCaptionsPanel,
  prefetchMediaBin,
  prefetchPropertiesPanel,
  prefetchToolsEffectsPanel,
} from './lazyPanels';
import { LazyPanelBoundary } from './LazyPanelBoundary';
import { useKeyboardShortcuts } from '@/hooks/useKeyboardShortcuts';
import { useEditorStore, isMediaFileOffline } from '@/stores/editorStore';
import { useLayoutStore, type MobileEditorTab } from '@/stores/layoutStore';
import { useIsMobile } from '@/hooks/use-mobile';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { Film, Layers, Sparkles, FolderOpen, Mic, Wand2, SlidersHorizontal } from 'lucide-react';
import { cn } from '@/lib/utils';
import { SEOHead } from '@/components/seo/SEOHead';
import { editor as editorPageSEO } from '@/lib/seo/data/corePages.json';
import type { PageSEO } from '@/lib/seo/seoUtils';

const editorSEO: PageSEO = {
  path: editorPageSEO.path,
  title: editorPageSEO.title,
  description: editorPageSEO.description,
  ogType: 'website',
  applicationName: 'ClipSafe AI Video Editor',
  applicationDescription: editorPageSEO.description,
  breadcrumbs: [
    { name: 'Home', path: '/' },
    { name: 'AI Video Editor', path: '/editor' },
  ],
};

type LeftTab = 'media' | 'tools' | 'captions';
type RightTab = 'inspector' | 'ai';

const mediaBinFallback = (
  <div className="h-full flex flex-col bg-card">
    <div className="flex items-center justify-between px-3 py-2 border-b border-border gap-1">
      <span className="text-xs font-semibold text-muted-foreground uppercase tracking-wider flex-shrink-0">
        Media Bin
      </span>
    </div>
  </div>
);

function DesktopStudioLayout({
  onShowShortcuts,
  onShowTimelineSearch,
  banner,
}: {
  onShowShortcuts: () => void;
  onShowTimelineSearch: () => void;
  banner: ReactNode;
}) {
  const [leftTab, setLeftTab] = useState<LeftTab>('media');
  const [rightTab, setRightTab] = useState<RightTab>('inspector');

  return (
    <div className="h-screen flex flex-col bg-background overflow-hidden min-w-0">
      <SkipToContent />
      <ToolBar onShowShortcuts={onShowShortcuts} onShowTimelineSearch={onShowTimelineSearch} />
      {banner}

      <main id="main-content" tabIndex={-1} className="flex-1 flex flex-col min-h-0 min-w-0 outline-none">
      <ResizablePanelGroup direction="vertical" className="flex-1 min-h-0">
        {/* Upper Studio Workspace */}
        <ResizablePanel defaultSize={64} minSize={35}>
          <ResizablePanelGroup direction="horizontal" className="h-full">
            {/* Left Docked Rail + Panel (Media / ClipSafe Effects & Tools / Captions) */}
            <ResizablePanel defaultSize={22} minSize={15} maxSize={36}>
              <div className="h-full flex bg-card border-r border-border">
                <div
                  role="tablist"
                  aria-label="Workspace panels"
                  aria-orientation="vertical"
                  className="w-11 flex-shrink-0 border-r border-border bg-muted/20 flex flex-col items-center py-2 gap-1.5"
                >
                  <button
                    id="desktop-left-tab-media"
                    type="button"
                    role="tab"
                    aria-selected={leftTab === 'media'}
                    aria-controls="desktop-left-panel-media"
                    onClick={() => setLeftTab('media')}
                    className={cn(
                      'w-8 h-8 rounded-md flex flex-col items-center justify-center gap-0.5 transition-colors',
                      leftTab === 'media' ? 'bg-primary text-primary-foreground' : 'text-muted-foreground hover:text-foreground hover:bg-muted',
                    )}
                    title="Media Bin"
                    aria-label="Media Bin"
                  >
                    <FolderOpen className="w-3.5 h-3.5" aria-hidden="true" />
                  </button>
                  <button
                    id="desktop-left-tab-tools"
                    type="button"
                    role="tab"
                    aria-selected={leftTab === 'tools'}
                    aria-controls="desktop-left-panel-tools"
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
                    <Wand2 className="w-3.5 h-3.5" aria-hidden="true" />
                  </button>
                  <button
                    id="desktop-left-tab-captions"
                    type="button"
                    role="tab"
                    aria-selected={leftTab === 'captions'}
                    aria-controls="desktop-left-panel-captions"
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
                    <Mic className="w-3.5 h-3.5" aria-hidden="true" />
                  </button>
                </div>

                <div
                  id={`desktop-left-panel-${leftTab}`}
                  role="tabpanel"
                  aria-labelledby={`desktop-left-tab-${leftTab}`}
                  className="flex-1 min-w-0 h-full overflow-hidden"
                >
                  {leftTab === 'media' && (
                    <LazyPanelBoundary panelName="Media Bin" fallback={mediaBinFallback}>
                      <LazyMediaBin />
                    </LazyPanelBoundary>
                  )}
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
                <div
                  role="tablist"
                  aria-label="Inspector and AI panels"
                  className="flex border-b border-border bg-muted/20 p-1 gap-1 flex-shrink-0"
                >
                  <button
                    id="desktop-right-tab-inspector"
                    type="button"
                    role="tab"
                    aria-selected={rightTab === 'inspector'}
                    aria-controls="desktop-right-panel-inspector"
                    onClick={() => setRightTab('inspector')}
                    className={cn(
                      'flex-1 h-7 rounded text-xs font-medium flex items-center justify-center gap-1.5 transition-colors',
                      rightTab === 'inspector' ? 'bg-background text-foreground shadow-sm' : 'text-muted-foreground hover:text-foreground',
                    )}
                  >
                    <SlidersHorizontal className="w-3.5 h-3.5" aria-hidden="true" /> Inspector
                  </button>
                  <button
                    id="desktop-right-tab-ai"
                    type="button"
                    role="tab"
                    aria-selected={rightTab === 'ai'}
                    aria-controls="desktop-right-panel-ai"
                    onClick={() => setRightTab('ai')}
                    onPointerEnter={prefetchAiChat}
                    onFocus={prefetchAiChat}
                    className={cn(
                      'flex-1 h-7 rounded text-xs font-medium flex items-center justify-center gap-1.5 transition-colors',
                      rightTab === 'ai' ? 'bg-background text-foreground shadow-sm' : 'text-muted-foreground hover:text-foreground',
                    )}
                  >
                    <Sparkles className="w-3.5 h-3.5 text-primary" aria-hidden="true" /> AI Copilot
                  </button>
                </div>
                <div
                  id={`desktop-right-panel-${rightTab}`}
                  role="tabpanel"
                  aria-labelledby={`desktop-right-tab-${rightTab}`}
                  className="flex-1 min-h-0 overflow-hidden"
                >
                  {rightTab === 'inspector' ? (
                    <LazyPanelBoundary panelName="Inspector">
                      <LazyPropertiesPanel />
                    </LazyPanelBoundary>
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
      </main>
    </div>
  );
}

function MobileStudioLayout({
  onShowShortcuts,
  onShowTimelineSearch,
  banner,
}: {
  onShowShortcuts: () => void;
  onShowTimelineSearch: () => void;
  banner: ReactNode;
}) {
  const activeMobileTab = useLayoutStore((s) => s.activeMobileTab);
  const setActiveMobileTab = useLayoutStore((s) => s.setActiveMobileTab);
  const hasSelection = useEditorStore((s) => s.selection.length > 0);

  return (
    <div className="min-h-screen flex flex-col bg-background w-full min-w-0">
      <SkipToContent />
      <ToolBar onShowShortcuts={onShowShortcuts} onShowTimelineSearch={onShowTimelineSearch} />
      {banner}
      <main id="main-content" tabIndex={-1} className="flex-1 flex flex-col min-h-0 min-w-0 outline-none">
        <Tabs
          value={activeMobileTab}
          onValueChange={(value) => setActiveMobileTab(value as MobileEditorTab)}
          className="flex-1 flex flex-col min-h-0 min-w-0"
        >
          <div className="flex-1 min-h-0 overflow-y-auto overflow-x-hidden">
            <TabsContent value="preview" className="h-full m-0"><PreviewPlayer /></TabsContent>
            <TabsContent value="timeline" className="h-full m-0"><Timeline /></TabsContent>
            <TabsContent value="media" className="h-full m-0">
              <LazyPanelBoundary panelName="Media Bin" fallback={mediaBinFallback}>
                <LazyMediaBin />
              </LazyPanelBoundary>
            </TabsContent>
            <TabsContent value="tools" className="h-full m-0">
              <LazyPanelBoundary panelName="Effects & Tools">
                <LazyToolsEffectsPanel />
              </LazyPanelBoundary>
            </TabsContent>
            <TabsContent value="properties" className="h-full m-0">
              <LazyPanelBoundary panelName="Inspector">
                <LazyPropertiesPanel />
              </LazyPanelBoundary>
            </TabsContent>
            <TabsContent value="captions" className="h-full m-0">
              <LazyPanelBoundary panelName="Captions">
                <LazyCaptionsPanel />
              </LazyPanelBoundary>
            </TabsContent>
            <TabsContent value="ai" className="h-full m-0">
              <LazyPanelBoundary panelName="AI Copilot">
                <LazyAiChat />
              </LazyPanelBoundary>
            </TabsContent>
          </div>
          <nav
            aria-label="Editor panels"
            className="sticky bottom-0 z-20 relative shrink-0 border-t border-border bg-card safe-bottom"
          >
            <TabsList
              scrollable
              className="rounded-none bg-transparent px-2 py-2 pr-8 h-auto"
            >
              <TabsTrigger scrollable value="preview" className="gap-1.5 text-xs px-3 py-1.5">
                <Film className="w-3.5 h-3.5 shrink-0" aria-hidden="true" /> Preview
              </TabsTrigger>
              <TabsTrigger scrollable value="timeline" className="gap-1.5 text-xs px-3 py-1.5">
                <Layers className="w-3.5 h-3.5 shrink-0" aria-hidden="true" /> Timeline
              </TabsTrigger>
              <TabsTrigger
                scrollable
                value="media"
                className="gap-1.5 text-xs px-3 py-1.5"
                onPointerEnter={prefetchMediaBin}
                onFocus={prefetchMediaBin}
              >
                <FolderOpen className="w-3.5 h-3.5 shrink-0" aria-hidden="true" /> Media
              </TabsTrigger>
              <TabsTrigger
                scrollable
                value="tools"
                className="gap-1.5 text-xs px-3 py-1.5"
                onPointerEnter={prefetchToolsEffectsPanel}
                onFocus={prefetchToolsEffectsPanel}
              >
                <Wand2 className="w-3.5 h-3.5 shrink-0" aria-hidden="true" /> Effects
              </TabsTrigger>
              <TabsTrigger
                scrollable
                value="properties"
                className="gap-1.5 text-xs px-3 py-1.5 relative"
                onPointerEnter={prefetchPropertiesPanel}
                onFocus={prefetchPropertiesPanel}
              >
                <SlidersHorizontal className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                <span>Inspector</span>
                {hasSelection && (
                  <span
                    data-testid="mobile-inspector-selection-dot"
                    aria-hidden="true"
                    className="w-1.5 h-1.5 rounded-full bg-primary shrink-0"
                  />
                )}
              </TabsTrigger>
              <TabsTrigger
                scrollable
                value="captions"
                className="gap-1.5 text-xs px-3 py-1.5"
                onPointerEnter={prefetchCaptionsPanel}
                onFocus={prefetchCaptionsPanel}
              >
                <Mic className="w-3.5 h-3.5 shrink-0" aria-hidden="true" /> Captions
              </TabsTrigger>
              <TabsTrigger
                scrollable
                value="ai"
                className="gap-1.5 text-xs px-3 py-1.5"
                onPointerEnter={prefetchAiChat}
                onFocus={prefetchAiChat}
              >
                <Sparkles className="w-3.5 h-3.5 shrink-0" aria-hidden="true" /> AI
              </TabsTrigger>
            </TabsList>
            <div
              aria-hidden="true"
              className="pointer-events-none absolute inset-y-0 right-0 w-8 bg-gradient-to-l from-card via-card/80 to-transparent"
            />
          </nav>
        </Tabs>
      </main>
    </div>
  );
}

export default function EditorLayout() {
  const isMobile = useIsMobile();
  const liveAnnouncement = useEditorStore((s) => s.liveAnnouncement);
  const offlineMediaCount = useEditorStore(
    (s) => s.mediaFiles.filter((m) => isMediaFileOffline(m)).length,
  );
  const { showHelp, setShowHelp, showTimelineSearch, setShowTimelineSearch } = useKeyboardShortcuts();

  const banner = (
    <>
      <Suspense fallback={null}>
        <LazyDraftAutosaveController />
      </Suspense>
      {offlineMediaCount > 0 && (
        <Suspense fallback={null}>
          <LazyOfflineMediaBanner offlineMediaCount={offlineMediaCount} />
        </Suspense>
      )}
    </>
  );

  return (
    <>
      <SEOHead seo={editorSEO} />
      {isMobile ? (
        <MobileStudioLayout
          onShowShortcuts={() => setShowHelp(true)}
          onShowTimelineSearch={() => setShowTimelineSearch(true)}
          banner={banner}
        />
      ) : (
        <DesktopStudioLayout
          onShowShortcuts={() => setShowHelp(true)}
          onShowTimelineSearch={() => setShowTimelineSearch(true)}
          banner={banner}
        />
      )}
      {showHelp && (
        <LazyPanelBoundary panelName="Keyboard Shortcuts" modal onClose={() => setShowHelp(false)}>
          <LazyKeyboardShortcutsModal open={showHelp} onOpenChange={setShowHelp} />
        </LazyPanelBoundary>
      )}
      {showTimelineSearch && (
        <LazyPanelBoundary panelName="Find Clip or Chapter" modal onClose={() => setShowTimelineSearch(false)}>
          <LazyTimelineSearchModal open={showTimelineSearch} onOpenChange={setShowTimelineSearch} />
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
