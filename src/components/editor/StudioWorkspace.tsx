import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react';
import { HStack } from '@astryxdesign/core/HStack';
import { VStack } from '@astryxdesign/core/VStack';
import { useShallow } from 'zustand/react/shallow';
import { useEditorStore } from '@/stores/editorStore';
import {
  ResizablePanelGroup,
  ResizablePanel,
  ResizableHandle,
  type GroupImperativeHandle,
  type PanelImperativeHandle,
} from '@/components/ui/resizable';
import { PreviewPlayer } from './PreviewPlayer';
import { Timeline } from './Timeline';
import {
  LazyAiChat,
  LazyAudioMeterBar,
  LazyAudioMixerPanel,
  LazyCaptionsPanel,
  LazyKeyframeGraphPanel,
  LazyMediaBin,
  LazyPropertiesPanel,
  LazyToolsEffectsPanel,
  LazyVideoScopesPanel,
  prefetchAiChat,
  prefetchAudioMeterBar,
  prefetchAudioMixerPanel,
  prefetchCaptionsPanel,
  prefetchKeyframeGraphPanel,
  prefetchToolsEffectsPanel,
  prefetchVideoScopesPanel,
} from './lazyPanels';
import { LazyPanelBoundary } from './LazyPanelBoundary';
import {
  STUDIO_WORKSPACE_PRESETS,
  getStudioWorkspacePreset,
  loadStudioWorkspaceState,
  saveStudioWorkspaceState,
  type StudioWorkspacePresetId,
} from '@/lib/studioWorkspacePresets';
import {
  computeSafeAreaOverlayGeometry,
  getSafeAreaGuidePreset,
} from '@/lib/safeAreaGuides';
import { ensureProxiesForMediaLibrary } from '@/lib/proxyMediaEngine';
import {
  FolderOpen,
  Mic,
  PanelLeftClose,
  PanelLeftOpen,
  PanelRightClose,
  PanelRightOpen,
  SlidersHorizontal,
  Sparkles,
  Wand2,
} from 'lucide-react';
import { cn } from '@/lib/utils';

type LeftTab = 'media' | 'tools' | 'captions';
type RightTab = 'inspector' | 'ai';

const DESKTOP_STUDIO_BREAKPOINT = 1024;

function useIsDesktopStudio(): boolean {
  const [isDesktop, setIsDesktop] = useState<boolean>(() =>
    typeof window !== 'undefined' ? window.innerWidth >= DESKTOP_STUDIO_BREAKPOINT : true,
  );

  useEffect(() => {
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return;
    const mql = window.matchMedia(`(min-width: ${DESKTOP_STUDIO_BREAKPOINT}px)`);
    const onChange = () => {
      setIsDesktop(window.innerWidth >= DESKTOP_STUDIO_BREAKPOINT);
    };
    mql.addEventListener('change', onChange);
    onChange();
    return () => mql.removeEventListener('change', onChange);
  }, []);

  return isDesktop;
}

interface StudioWorkspaceProps {
  mediaBinFallback: ReactNode;
}

export function StudioWorkspace({ mediaBinFallback }: StudioWorkspaceProps) {
  const isDesktopStudio = useIsDesktopStudio();
  const [initialState] = useState(() => loadStudioWorkspaceState());
  const [activePresetId, setActivePresetId] = useState<StudioWorkspacePresetId>(initialState.presetId);
  const [leftCollapsed, setLeftCollapsed] = useState<boolean>(initialState.leftCollapsed);
  const [rightCollapsed, setRightCollapsed] = useState<boolean>(initialState.rightCollapsed);
  const [leftTab, setLeftTab] = useState<LeftTab>('media');
  const [rightTab, setRightTab] = useState<RightTab>('inspector');
  const [showScopes, setShowScopes] = useState<boolean>(initialState.presetId === 'color');
  const [showAudioMeter, setShowAudioMeter] = useState<boolean>(initialState.presetId === 'audio');
  const [showAudioMixer, setShowAudioMixer] = useState<boolean>(initialState.presetId === 'audio');
  const [showKeyframeGraph, setShowKeyframeGraph] = useState<boolean>(false);
  const {
    proxyMode,
    toggleProxyMode,
    setMediaProxyState,
    readyProxyCount,
    generatingProxyCount,
    pendingProxyCount,
    gangSyncEnabled,
    toggleGangSync,
    activeSafeAreaGuide,
    cycleSafeAreaGuide,
    inPoint,
    outPoint,
    clearInOutPoints,
  } = useEditorStore(
    useShallow((s) => {
      let ready = 0;
      let generating = 0;
      let pending = 0;
      for (const m of s.mediaFiles) {
        if (m.proxyStatus === 'ready') ready += 1;
        else if (m.proxyStatus === 'generating') generating += 1;
        else if (m.type === 'video' && Boolean(m.file) && (!m.proxyStatus || m.proxyStatus === 'idle')) {
          pending += 1;
        }
      }
      return {
        proxyMode: s.proxyMode,
        toggleProxyMode: s.toggleProxyMode,
        setMediaProxyState: s.setMediaProxyState,
        readyProxyCount: ready,
        generatingProxyCount: generating,
        pendingProxyCount: pending,
        gangSyncEnabled: s.gangSyncEnabled,
        toggleGangSync: s.toggleGangSync,
        activeSafeAreaGuide: s.activeSafeAreaGuide,
        cycleSafeAreaGuide: s.cycleSafeAreaGuide,
        inPoint: s.inPoint,
        outPoint: s.outPoint,
        clearInOutPoints: s.clearInOutPoints,
      };
    }),
  );

  const proxyAbortRef = useRef<AbortController | null>(null);

  useEffect(() => {
    if (!proxyMode) {
      proxyAbortRef.current?.abort();
      proxyAbortRef.current = null;
      return;
    }
    if (pendingProxyCount === 0) return;
    if (!proxyAbortRef.current || proxyAbortRef.current.signal.aborted) {
      proxyAbortRef.current = new AbortController();
    }
    void ensureProxiesForMediaLibrary(
      useEditorStore.getState().mediaFiles,
      setMediaProxyState,
      proxyAbortRef.current.signal,
    );
  }, [proxyMode, pendingProxyCount, setMediaProxyState]);

  useEffect(() => {
    return () => {
      proxyAbortRef.current?.abort();
      proxyAbortRef.current = null;
    };
  }, []);

  const verticalGroupRef = useRef<GroupImperativeHandle | null>(null);
  const horizontalGroupRef = useRef<GroupImperativeHandle | null>(null);
  const leftPanelRef = useRef<PanelImperativeHandle | null>(null);
  const rightPanelRef = useRef<PanelImperativeHandle | null>(null);

  const activePreset = getStudioWorkspacePreset(activePresetId);
  const activeSafeAreaGuidePreset = getSafeAreaGuidePreset(activeSafeAreaGuide);
  const safeAreaOverlay = activeSafeAreaGuide
    ? (() => {
        const geom = computeSafeAreaOverlayGeometry(activeSafeAreaGuide, 1920, 1080);
        return (
          <svg
            data-testid="safe-area-guide-overlay"
            data-guide-id={activeSafeAreaGuide}
            viewBox="0 0 1920 1080"
            preserveAspectRatio="none"
            aria-hidden="true"
            className="pointer-events-none absolute inset-0 w-full h-full z-20"
          >
            {geom.rects.map((r) => (
              <rect
                key={r.id}
                x={r.x}
                y={r.y}
                width={r.width}
                height={r.height}
                fill={r.kind === 'ui-obstruction' ? `${r.stroke}22` : 'none'}
                stroke={r.stroke}
                strokeWidth={2}
                strokeDasharray={r.kind === 'title' ? '10 6' : undefined}
              />
            ))}
            {geom.lines.map((l) => (
              <line
                key={l.id}
                x1={l.x1}
                y1={l.y1}
                x2={l.x2}
                y2={l.y2}
                stroke={l.stroke}
                strokeWidth={1.5}
                strokeDasharray={l.dashed ? '8 6' : undefined}
              />
            ))}
          </svg>
        );
      })()
    : null;

  const persistState = useCallback(
    (nextPresetId: StudioWorkspacePresetId, nextLeftCollapsed: boolean, nextRightCollapsed: boolean) => {
      saveStudioWorkspaceState({
        presetId: nextPresetId,
        leftCollapsed: nextLeftCollapsed,
        rightCollapsed: nextRightCollapsed,
      });
    },
    [],
  );

  const applyPreset = useCallback(
    (presetId: StudioWorkspacePresetId) => {
      const preset = getStudioWorkspacePreset(presetId);
      setActivePresetId(preset.id);
      setLeftCollapsed(preset.leftCollapsed);
      setRightCollapsed(preset.rightCollapsed);
      if (preset.id === 'color') setShowScopes(true);
      if (preset.id === 'audio') {
        setShowAudioMeter(true);
        setShowAudioMixer(true);
      }
      persistState(preset.id, preset.leftCollapsed, preset.rightCollapsed);

      try {
        verticalGroupRef.current?.setLayout({
          'studio-upper': preset.upperSize,
          'studio-timeline': preset.timelineSize,
        });
      } catch {
        // Group may not be mounted in narrow/mocked environments
      }

      try {
        if (preset.leftCollapsed) {
          leftPanelRef.current?.collapse();
        } else {
          leftPanelRef.current?.expand();
        }
        if (preset.rightCollapsed) {
          rightPanelRef.current?.collapse();
        } else {
          rightPanelRef.current?.expand();
        }
        horizontalGroupRef.current?.setLayout({
          'studio-left': preset.leftSize,
          'studio-center': preset.centerSize,
          'studio-right': preset.rightSize,
        });
      } catch {
        // Ignore imperative layout errors in mocked environments
      }
    },
    [persistState],
  );

  const toggleLeftPanel = useCallback(() => {
    setLeftCollapsed((prev) => {
      const next = !prev;
      try {
        if (next) {
          leftPanelRef.current?.collapse();
        } else {
          leftPanelRef.current?.expand();
        }
      } catch {
        // Ignore imperative errors in mocked environments
      }
      persistState(activePresetId, next, rightCollapsed);
      return next;
    });
  }, [activePresetId, persistState, rightCollapsed]);

  const toggleRightPanel = useCallback(() => {
    setRightCollapsed((prev) => {
      const next = !prev;
      try {
        if (next) {
          rightPanelRef.current?.collapse();
        } else {
          rightPanelRef.current?.expand();
        }
      } catch {
        // Ignore imperative errors in mocked environments
      }
      persistState(activePresetId, leftCollapsed, next);
      return next;
    });
  }, [activePresetId, leftCollapsed, persistState]);

  const leftPanelContent = (
    <HStack gap={0} className="h-full bg-card border-r border-border">
      <VStack
        role="tablist"
        aria-label="Workspace panels"
        aria-orientation="vertical"
        align="center"
        gap={1.5}
        className="w-11 flex-shrink-0 border-r border-border bg-muted/20 py-2"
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
            leftTab === 'media'
              ? 'bg-primary text-primary-foreground'
              : 'text-muted-foreground hover:text-foreground hover:bg-muted',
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
            leftTab === 'tools'
              ? 'bg-primary text-primary-foreground'
              : 'text-muted-foreground hover:text-foreground hover:bg-muted',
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
            leftTab === 'captions'
              ? 'bg-primary text-primary-foreground'
              : 'text-muted-foreground hover:text-foreground hover:bg-muted',
          )}
          title="Captions & Subtitles"
          aria-label="Captions"
        >
          <Mic className="w-3.5 h-3.5" aria-hidden="true" />
        </button>
      </VStack>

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
    </HStack>
  );

  const rightPanelContent = (
    <VStack gap={0} className="h-full bg-card border-l border-border">
      <HStack
        role="tablist"
        aria-label="Inspector and AI panels"
        gap={1}
        className="border-b border-border bg-muted/20 p-1 flex-shrink-0"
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
            rightTab === 'inspector'
              ? 'bg-background text-foreground shadow-sm'
              : 'text-muted-foreground hover:text-foreground',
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
            rightTab === 'ai'
              ? 'bg-background text-foreground shadow-sm'
              : 'text-muted-foreground hover:text-foreground',
          )}
        >
          <Sparkles className="w-3.5 h-3.5 text-primary" aria-hidden="true" /> AI Copilot
        </button>
      </HStack>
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
    </VStack>
  );

  return (
    <VStack gap={0} className="flex-1 min-h-0 min-w-0">
      {/* Pro-NLE Studio Workspace Preset & Pane Toggle Bar */}
      <HStack
        data-testid="studio-workspace-bar"
        align="center"
        justify="between"
        gap={2}
        className="px-2.5 py-1 border-b border-border bg-card/90 text-xs flex-shrink-0"
      >
        <HStack align="center" gap={1.5}>
          <button
            type="button"
            data-testid="toggle-left-panel"
            aria-pressed={!leftCollapsed}
            aria-label={leftCollapsed ? 'Expand Media Bin panel' : 'Collapse Media Bin panel'}
            title={leftCollapsed ? 'Expand Media Bin panel' : 'Collapse Media Bin panel'}
            onClick={toggleLeftPanel}
            className={cn(
              'h-6 px-2 rounded border text-3xs font-medium inline-flex items-center gap-1 transition-colors focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring',
              leftCollapsed
                ? 'border-border bg-muted/20 text-muted-foreground hover:text-foreground'
                : 'border-primary/40 bg-primary/10 text-foreground',
            )}
          >
            {leftCollapsed ? (
              <PanelLeftOpen className="w-3 h-3" aria-hidden="true" />
            ) : (
              <PanelLeftClose className="w-3 h-3" aria-hidden="true" />
            )}
            <span>Browser</span>
          </button>
        </HStack>

        <HStack
          role="group"
          aria-label="Studio workspace presets"
          align="center"
          gap={1}
        >
          {STUDIO_WORKSPACE_PRESETS.map((preset) => {
            const isActive = activePresetId === preset.id;
            return (
              <button
                key={preset.id}
                type="button"
                data-testid={`workspace-preset-${preset.id}`}
                aria-pressed={isActive}
                title={preset.description}
                onClick={() => applyPreset(preset.id)}
                className={cn(
                  'h-6 px-2.5 rounded border text-3xs font-medium transition-colors focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring',
                  isActive
                    ? 'border-primary bg-primary text-primary-foreground shadow-sm'
                    : 'border-border bg-muted/20 text-muted-foreground hover:text-foreground hover:bg-muted/40',
                )}
              >
                {preset.label}
              </button>
            );
          })}
        </HStack>

        <HStack align="center" gap={1.5}>
          <button
            type="button"
            data-testid="toggle-video-scopes"
            aria-pressed={showScopes}
            aria-label={showScopes ? 'Hide Video Scopes' : 'Show Video Scopes'}
            title="Toggle broadcast video scopes (Waveform, RGB Parade, Histogram, Vectorscope)"
            onClick={() => setShowScopes((v) => !v)}
            onPointerEnter={prefetchVideoScopesPanel}
            onFocus={prefetchVideoScopesPanel}
            className={cn(
              'h-6 px-2 rounded border text-3xs font-medium inline-flex items-center gap-1 transition-colors focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring',
              showScopes
                ? 'border-primary/50 bg-primary/15 text-foreground'
                : 'border-border bg-muted/20 text-muted-foreground hover:text-foreground hover:bg-muted/40',
            )}
          >
            <span>Scopes</span>
          </button>
          <button
            type="button"
            data-testid="toggle-keyframe-graph"
            aria-pressed={showKeyframeGraph}
            aria-label={showKeyframeGraph ? 'Hide Keyframe Curves' : 'Show Keyframe Curves'}
            title="Toggle cubic-bezier keyframe curve graph editor"
            onClick={() => setShowKeyframeGraph((v) => !v)}
            onPointerEnter={prefetchKeyframeGraphPanel}
            onFocus={prefetchKeyframeGraphPanel}
            className={cn(
              'h-6 px-2 rounded border text-3xs font-medium inline-flex items-center gap-1 transition-colors focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring',
              showKeyframeGraph
                ? 'border-primary/50 bg-primary/15 text-foreground'
                : 'border-border bg-muted/20 text-muted-foreground hover:text-foreground hover:bg-muted/40',
            )}
          >
            <span>Curves</span>
          </button>
          <button
            type="button"
            data-testid="toggle-audio-meter"
            aria-pressed={showAudioMeter}
            aria-label={showAudioMeter ? 'Hide Audio Meter' : 'Show Audio Meter'}
            title="Toggle stereo dBFS / LUFS broadcast audio meter"
            onClick={() => setShowAudioMeter((v) => !v)}
            onPointerEnter={prefetchAudioMeterBar}
            onFocus={prefetchAudioMeterBar}
            className={cn(
              'h-6 px-2 rounded border text-3xs font-medium inline-flex items-center gap-1 transition-colors focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring',
              showAudioMeter
                ? 'border-primary/50 bg-primary/15 text-foreground'
                : 'border-border bg-muted/20 text-muted-foreground hover:text-foreground hover:bg-muted/40',
            )}
          >
            <span>Meter</span>
          </button>
          <button
            type="button"
            data-testid="toggle-audio-mixer"
            aria-pressed={showAudioMixer}
            aria-label={showAudioMixer ? 'Hide Audio Mixer' : 'Show Audio Mixer'}
            title="Toggle broadcast audio DSP mixer (3-band EQ, Compressor, Noise Gate, Auto-Duck)"
            onClick={() => setShowAudioMixer((v) => !v)}
            onPointerEnter={prefetchAudioMixerPanel}
            onFocus={prefetchAudioMixerPanel}
            className={cn(
              'h-6 px-2 rounded border text-3xs font-medium inline-flex items-center gap-1 transition-colors focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring',
              showAudioMixer
                ? 'border-primary/50 bg-primary/15 text-foreground'
                : 'border-border bg-muted/20 text-muted-foreground hover:text-foreground hover:bg-muted/40',
            )}
          >
            <span>Mixer</span>
          </button>
          <button
            type="button"
            data-testid="toggle-safe-area-guides"
            aria-pressed={Boolean(activeSafeAreaGuide)}
            aria-label={
              activeSafeAreaGuidePreset
                ? `Safe area guides: ${activeSafeAreaGuidePreset.label}`
                : 'Toggle Safe Area Guides'
            }
            title={
              activeSafeAreaGuidePreset
                ? `Active guide: ${activeSafeAreaGuidePreset.label} (click to cycle)`
                : 'Cycle broadcast 90%/80% safe-area, 9:16 social UI, 4:5 Instagram, and rule-of-thirds guides'
            }
            onClick={cycleSafeAreaGuide}
            className={cn(
              'h-6 px-2 rounded border text-3xs font-medium inline-flex items-center gap-1 transition-colors focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring',
              activeSafeAreaGuide
                ? 'border-primary/60 bg-primary/15 text-foreground'
                : 'border-border bg-muted/20 text-muted-foreground hover:text-foreground hover:bg-muted/40',
            )}
          >
            <span>{activeSafeAreaGuidePreset ? activeSafeAreaGuidePreset.shortLabel : 'Guides'}</span>
          </button>
          <button
            type="button"
            data-testid="gang-sync-toggle"
            aria-pressed={gangSyncEnabled}
            aria-label={
              gangSyncEnabled
                ? 'Disable Source/Program Gang Sync'
                : 'Enable Source/Program Gang Sync'
            }
            title="Toggle Source/Program dual-monitor gang sync"
            onClick={toggleGangSync}
            className={cn(
              'h-6 px-2 rounded border text-3xs font-medium inline-flex items-center gap-1 transition-colors focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring',
              gangSyncEnabled
                ? 'border-primary/60 bg-primary/15 text-foreground'
                : 'border-border bg-muted/20 text-muted-foreground hover:text-foreground hover:bg-muted/40',
            )}
          >
            <span>Gang Sync</span>
          </button>
          {(inPoint !== null || outPoint !== null) && (
            <span
              data-testid="studio-inout-badge"
              className="h-6 px-2 rounded border border-primary/40 bg-primary/10 text-3xs font-mono text-foreground inline-flex items-center gap-1.5"
            >
              <span>
                In {inPoint !== null ? `${inPoint.toFixed(1)}s` : '—'} / Out{' '}
                {outPoint !== null ? `${outPoint.toFixed(1)}s` : '—'}
              </span>
              <button
                type="button"
                data-testid="clear-inout-badge-btn"
                aria-label="Clear In/Out points"
                title="Clear In/Out points (Alt+X)"
                onClick={clearInOutPoints}
                className="text-muted-foreground hover:text-foreground focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring rounded px-0.5"
              >
                ×
              </button>
            </span>
          )}
          <button
            type="button"
            data-testid="proxy-mode-toggle"
            aria-pressed={proxyMode}
            aria-label={
              proxyMode
                ? 'Switch playback to Original media'
                : 'Switch playback to Proxy media'
            }
            title={
              proxyMode
                ? 'Proxy Mode active — smooth 4K scrubbing (exports always use Original masters)'
                : 'Original Media active — click to switch to lightweight Proxy playback'
            }
            onClick={toggleProxyMode}
            className={cn(
              'h-6 px-2 rounded border text-3xs font-medium inline-flex items-center gap-1 transition-colors focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring',
              proxyMode
                ? 'border-amber-500/60 bg-amber-500/15 text-amber-400'
                : 'border-border bg-muted/20 text-muted-foreground hover:text-foreground hover:bg-muted/40',
            )}
          >
            <span
              aria-hidden="true"
              className={cn(
                'w-1.5 h-1.5 rounded-full',
                proxyMode ? 'bg-amber-400' : 'bg-emerald-400',
              )}
            />
            <span>{proxyMode ? 'Proxy' : 'Original'}</span>
            {generatingProxyCount > 0 ? (
              <span className="font-mono opacity-80">({generatingProxyCount}…)</span>
            ) : readyProxyCount > 0 ? (
              <span className="font-mono opacity-80">({readyProxyCount})</span>
            ) : null}
          </button>
          <button
            type="button"
            data-testid="toggle-right-panel"
            aria-pressed={!rightCollapsed}
            aria-label={rightCollapsed ? 'Expand Inspector panel' : 'Collapse Inspector panel'}
            title={rightCollapsed ? 'Expand Inspector panel' : 'Collapse Inspector panel'}
            onClick={toggleRightPanel}
            className={cn(
              'h-6 px-2 rounded border text-3xs font-medium inline-flex items-center gap-1 transition-colors focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring',
              rightCollapsed
                ? 'border-border bg-muted/20 text-muted-foreground hover:text-foreground'
                : 'border-primary/40 bg-primary/10 text-foreground',
            )}
          >
            <span>Inspector</span>
            {rightCollapsed ? (
              <PanelRightOpen className="w-3 h-3" aria-hidden="true" />
            ) : (
              <PanelRightClose className="w-3 h-3" aria-hidden="true" />
            )}
          </button>
        </HStack>
      </HStack>

      {/* Optional Lazy Broadcast Scopes, Keyframe Curve Graph, Audio Mixer & Stereo Audio Meter Dock */}
      {(showScopes || showAudioMeter || showAudioMixer || showKeyframeGraph) && (
        <HStack
          data-testid="studio-telemetry-dock"
          align="center"
          justify="between"
          wrap="wrap"
          gap={2}
          className="px-2.5 py-1.5 border-b border-border bg-muted/10 flex-shrink-0"
        >
          {showScopes && (
            <div className="flex-1 min-w-[260px] max-w-md">
              <LazyPanelBoundary panelName="Video Scopes">
                <LazyVideoScopesPanel onClose={() => setShowScopes(false)} />
              </LazyPanelBoundary>
            </div>
          )}
          {showKeyframeGraph && (
            <div className="flex-1 min-w-[280px] max-w-lg">
              <LazyPanelBoundary panelName="Keyframe Curves">
                <LazyKeyframeGraphPanel onClose={() => setShowKeyframeGraph(false)} />
              </LazyPanelBoundary>
            </div>
          )}
          {showAudioMixer && (
            <div className="flex-1 min-w-[320px] max-w-2xl">
              <LazyPanelBoundary panelName="Audio Mixer">
                <LazyAudioMixerPanel onClose={() => setShowAudioMixer(false)} />
              </LazyPanelBoundary>
            </div>
          )}
          {showAudioMeter && (
            <LazyPanelBoundary panelName="Audio Meter">
              <LazyAudioMeterBar />
            </LazyPanelBoundary>
          )}
        </HStack>
      )}

      {/* Multi-Pane Pro-NLE Resizable Grid (desktop lg+ with responsive stacked fallback on < lg) */}
      {isDesktopStudio ? (
        <VStack data-testid="studio-desktop-grid" gap={0} className="flex-1 min-h-0 w-full">
          <ResizablePanelGroup
            id="studio-vertical-group"
            orientation="vertical"
            groupRef={verticalGroupRef}
            className="flex-1 min-h-0"
          >
            {/* Upper Studio Row */}
            <ResizablePanel
              id="studio-upper"
              defaultSize={`${activePreset.upperSize}%`}
              minSize="30%"
            >
              <ResizablePanelGroup
                id="studio-horizontal-group"
                orientation="horizontal"
                groupRef={horizontalGroupRef}
                className="h-full"
              >
                {/* Left Collapsible Media Bin / Browser */}
                <ResizablePanel
                  id="studio-left"
                  panelRef={leftPanelRef}
                  collapsible
                  collapsedSize="0%"
                  defaultSize={leftCollapsed ? '0%' : `${activePreset.leftSize || 22}%`}
                  minSize="15%"
                  maxSize="40%"
                  onResize={(size) => {
                    const collapsed = size.asPercentage <= 1;
                    setLeftCollapsed((prev) => {
                      if (prev !== collapsed) {
                        persistState(activePresetId, collapsed, rightCollapsed);
                      }
                      return collapsed;
                    });
                  }}
                >
                  {!leftCollapsed && leftPanelContent}
                </ResizablePanel>

                <ResizableHandle
                  withHandle
                  orientation="horizontal"
                  aria-label="Resize Media Bin and Monitor"
                />

                {/* Center Program / Source Monitor Canvas */}
                <ResizablePanel
                  id="studio-center"
                  defaultSize={`${activePreset.centerSize}%`}
                  minSize="30%"
                >
                  <div className="relative h-full w-full">
                    <PreviewPlayer />
                    {safeAreaOverlay}
                  </div>
                </ResizablePanel>

                <ResizableHandle
                  withHandle
                  orientation="horizontal"
                  aria-label="Resize Monitor and Inspector"
                />

                {/* Right Collapsible Inspector / Properties & AI Copilot */}
                <ResizablePanel
                  id="studio-right"
                  panelRef={rightPanelRef}
                  collapsible
                  collapsedSize="0%"
                  defaultSize={rightCollapsed ? '0%' : `${activePreset.rightSize || 26}%`}
                  minSize="18%"
                  maxSize="45%"
                  onResize={(size) => {
                    const collapsed = size.asPercentage <= 1;
                    setRightCollapsed((prev) => {
                      if (prev !== collapsed) {
                        persistState(activePresetId, leftCollapsed, collapsed);
                      }
                      return collapsed;
                    });
                  }}
                >
                  {!rightCollapsed && rightPanelContent}
                </ResizablePanel>
              </ResizablePanelGroup>
            </ResizablePanel>

            <ResizableHandle
              withHandle
              orientation="vertical"
              aria-label="Resize Studio Monitor and Timeline"
            />

            {/* Bottom Full-Width Timeline Dock */}
            <ResizablePanel
              id="studio-timeline"
              defaultSize={`${activePreset.timelineSize}%`}
              minSize="18%"
              maxSize="65%"
            >
              <Timeline />
            </ResizablePanel>
          </ResizablePanelGroup>
        </VStack>
      ) : (
        <VStack
          data-testid="studio-tablet-stack"
          gap={0}
          className="flex-1 min-h-0 overflow-y-auto"
        >
          <div className="relative min-h-[260px] flex-shrink-0 border-b border-border">
            <PreviewPlayer />
            {safeAreaOverlay}
          </div>
          {!leftCollapsed && (
            <div className="min-h-[220px] flex-shrink-0 border-b border-border">
              {leftPanelContent}
            </div>
          )}
          {!rightCollapsed && (
            <div className="min-h-[220px] flex-shrink-0 border-b border-border">
              {rightPanelContent}
            </div>
          )}
          <div className="min-h-[240px] flex-1">
            <Timeline />
          </div>
        </VStack>
      )}
    </VStack>
  );
}
