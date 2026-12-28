import { describe, it, expect, beforeEach, vi } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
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

  it('renders pinned primary controls and an accessible More overflow menu trigger in ToolBar', () => {
    render(
      <MemoryRouter initialEntries={['/editor']}>
        <TooltipProvider>
          <ToolBar onShowShortcuts={vi.fn()} />
        </TooltipProvider>
      </MemoryRouter>,
    );

    expect(screen.getByRole('button', { name: /import/i })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /^play$/i })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /export/i })).toBeInTheDocument();

    const moreTrigger = screen.getByRole('button', { name: /more editor tools/i });
    expect(moreTrigger).toHaveAttribute('aria-haspopup', 'menu');
    expect(moreTrigger).toHaveAttribute('aria-expanded', 'false');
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

  it('renders all 6 scrollable tabs including PropertiesPanel in MobileStudioLayout below 768px', () => {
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
      'Properties',
      'Media',
      'Captions',
      'AI',
    ]);

    // Selecting Properties tab activates PropertiesPanel via layoutStore
    useLayoutStore.getState().setActiveMobileTab('properties');
    expect(useLayoutStore.getState().activeMobileTab).toBe('properties');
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
