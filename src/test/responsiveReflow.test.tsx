import { describe, it, expect, beforeEach, vi } from 'vitest';
import { render, screen, fireEvent, act } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { TooltipProvider } from '@/components/ui/tooltip';
import { ThemeProvider } from '@/components/theme-provider';
import { Tabs, TabsList, TabsTrigger, TabsContent } from '@/components/ui/tabs';
import { ToolBar } from '@/components/editor/ToolBar';
import EditorLayout from '@/components/editor/EditorLayout';
import ToolsBrowserPage from '@/pages/ToolsBrowserPage';
import LandingPage from '@/pages/LandingPage';
import { useEditorStore } from '@/stores/editorStore';
import { useLayoutStore } from '@/stores/layoutStore';

function mockViewportWidth(width: number) {
  Object.defineProperty(window, 'innerWidth', {
    writable: true,
    configurable: true,
    value: width,
  });
  Object.defineProperty(window, 'matchMedia', {
    writable: true,
    configurable: true,
    value: vi.fn().mockImplementation((query: string) => ({
      matches: query.includes('max-width') ? width < 768 : false,
      media: query,
      onchange: null,
      addListener: vi.fn(),
      removeListener: vi.fn(),
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
      dispatchEvent: vi.fn(),
    })),
  });
}

describe('Adaptive toolbar, scrollable tabs, and intrinsic CSS grids', () => {
  beforeEach(() => {
    useEditorStore.getState().resetProject();
    useLayoutStore.setState({
      activeMobileTab: 'preview',
      showMediaBin: true,
      showProperties: true,
      showCaptions: false,
      theaterMode: false,
    });
    mockViewportWidth(1280);
  });

  it('renders pinned primary controls (Home, project name, Undo, Redo, overflow, Export) and collapsible secondary actions in ToolBar', () => {
    render(
      <MemoryRouter initialEntries={['/editor']}>
        <TooltipProvider>
          <ToolBar onShowShortcuts={vi.fn()} />
        </TooltipProvider>
      </MemoryRouter>,
    );

    expect(screen.getByRole('link', { name: /back to home/i })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /undo/i })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /redo/i })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /import/i })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /^play$/i })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /export/i })).toBeInTheDocument();

    const moreTrigger = screen.getByRole('button', { name: /more editor tools/i });
    expect(moreTrigger).toHaveAttribute('aria-haspopup', 'menu');
    expect(moreTrigger).toHaveAttribute('aria-expanded', 'false');

    // Secondary actions collapse below md (<768px) into the overflow menu
    expect(screen.getByRole('button', { name: /import/i }).className).toContain('md:inline-flex');
    expect(screen.getByRole('button', { name: /^play$/i }).className).toContain('md:inline-flex');
  });

  it('supports scrollable TabsList and calls scrollIntoView on TabsTrigger focus', () => {
    const scrollIntoViewMock = vi.fn();
    render(
      <Tabs defaultValue="a">
        <TabsList scrollable>
          <TabsTrigger scrollable value="a">Tab A</TabsTrigger>
          <TabsTrigger scrollable value="b">Tab B</TabsTrigger>
        </TabsList>
        <TabsContent value="a">Content A</TabsContent>
        <TabsContent value="b">Content B</TabsContent>
      </Tabs>,
    );

    const tablist = screen.getByRole('tablist');
    expect(tablist.className).toContain('justify-start');
    expect(tablist.className).toContain('overflow-x-auto');
    expect(tablist.className).toContain('max-w-full');

    const tabB = screen.getByRole('tab', { name: 'Tab B' });
    expect(tabB.className).toContain('shrink-0');
    tabB.scrollIntoView = scrollIntoViewMock;

    fireEvent.focus(tabB);
    expect(scrollIntoViewMock).toHaveBeenCalledWith({
      behavior: 'smooth',
      block: 'nearest',
      inline: 'nearest',
    });
  });

  it('renders all 7 scrollable tabs including Effects, Inspector (with selection dot), and Captions in MobileStudioLayout below 768px', () => {
    mockViewportWidth(320);

    const { container } = render(
      <MemoryRouter initialEntries={['/editor']}>
        <TooltipProvider>
          <EditorLayout />
        </TooltipProvider>
      </MemoryRouter>,
    );

    // Root uses min-h-screen to allow vertical scroll at 320x256
    const rootShell = container.querySelector('.min-h-screen');
    expect(rootShell).not.toBeNull();

    const tabs = screen.getAllByRole('tab');
    expect(tabs.map((t) => t.textContent?.trim())).toEqual([
      'Preview',
      'Timeline',
      'Media',
      'Effects',
      'Inspector',
      'Captions',
      'AI',
    ]);

    // No selection dot initially
    expect(screen.queryByTestId('mobile-inspector-selection-dot')).toBeNull();

    // Selecting a clip displays the subtle Inspector selection indicator dot
    act(() => {
      useEditorStore.getState().addClip({
        id: 'mobile-c1',
        trackId: 'v1',
        type: 'video',
        sourceFileId: 'm1',
        sourceFileName: 'clip.mp4',
        startOnTimeline: 0,
        trimStart: 0,
        trimEnd: 5,
        duration: 5,
        filters: [],
        color: '#3b82f6',
        label: 'Clip 1',
        opacity: 1,
        volume: 1,
        speed: 1,
      });
      useEditorStore.getState().selectClip('mobile-c1');
    });

    expect(screen.getByTestId('mobile-inspector-selection-dot')).toBeInTheDocument();

    // Selecting Inspector and Captions tabs updates layoutStore
    useLayoutStore.getState().setActiveMobileTab('properties');
    expect(useLayoutStore.getState().activeMobileTab).toBe('properties');
    useLayoutStore.getState().setActiveMobileTab('captions');
    expect(useLayoutStore.getState().activeMobileTab).toBe('captions');
  });

  it('uses intrinsic rem-aware CSS grids on ToolsBrowserPage and wrapping header on LandingPage', () => {
    const { container: toolsContainer, unmount } = render(
      <ThemeProvider>
        <MemoryRouter>
          <ToolsBrowserPage />
        </MemoryRouter>
      </ThemeProvider>,
    );

    const intrinsicGrids = toolsContainer.querySelectorAll(
      '[class*="grid-cols-[repeat(auto-fill,minmax(min(100%,18rem),1fr))]"]',
    );
    expect(intrinsicGrids.length).toBeGreaterThan(0);
    unmount();

    const { container: landingContainer } = render(
      <ThemeProvider>
        <MemoryRouter>
          <LandingPage />
        </MemoryRouter>
      </ThemeProvider>,
    );

    const headerInner = landingContainer.querySelector('header > div');
    expect(headerInner?.className).toContain('min-h-16');
    expect(headerInner?.className).toContain('flex-wrap');
  });
});
