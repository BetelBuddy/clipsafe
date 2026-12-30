import { Suspense, type ReactNode } from 'react';
import { HStack } from '@astryxdesign/core/HStack';
import { Text } from '@astryxdesign/core/Text';
import { VStack } from '@astryxdesign/core/VStack';
import { SkipToContent } from '@/components/SkipToContent';
import { PreviewPlayer } from './PreviewPlayer';
import { Timeline } from './Timeline';
import { ToolBar } from './ToolBar';
import { StudioWorkspace } from './StudioWorkspace';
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

const mediaBinFallback = (
  <VStack gap={0} className="h-full bg-card">
    <HStack
      align="center"
      justify="between"
      gap={1}
      className="px-3 py-2 border-b border-border"
    >
      <Text
        as="span"
        weight="semibold"
        color="secondary"
        className="text-xs uppercase tracking-wider flex-shrink-0"
      >
        Media Bin
      </Text>
    </HStack>
  </VStack>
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
  return (
    <VStack gap={0} className="h-screen bg-background overflow-hidden min-w-0">
      <SkipToContent />
      <ToolBar onShowShortcuts={onShowShortcuts} onShowTimelineSearch={onShowTimelineSearch} />
      {banner}

      <VStack
        as="main"
        id="main-content"
        tabIndex={-1}
        gap={0}
        className="flex-1 min-h-0 min-w-0 outline-none"
      >
        <StudioWorkspace mediaBinFallback={mediaBinFallback} />
      </VStack>
    </VStack>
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
    <VStack gap={0} className="min-h-screen bg-background w-full min-w-0">
      <SkipToContent />
      <ToolBar onShowShortcuts={onShowShortcuts} onShowTimelineSearch={onShowTimelineSearch} />
      {banner}
      <VStack
        as="main"
        id="main-content"
        tabIndex={-1}
        gap={0}
        className="flex-1 min-h-0 min-w-0 outline-none"
      >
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
      </VStack>
    </VStack>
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
