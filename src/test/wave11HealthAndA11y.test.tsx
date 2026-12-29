import fs from 'node:fs';
import path from 'node:path';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import { MemoryRouter, useLocation } from 'react-router-dom';
import { ThemeToggle } from '@/components/ThemeToggle';
import { RouteErrorBoundary } from '@/components/RouteErrorBoundary';
import { SkipToContent } from '@/components/SkipToContent';
import { SEOPageLayout } from '@/components/seo/SEOPageLayout';
import { KeyboardShortcutsModal } from '@/components/KeyboardShortcutsModal';
import { useKeyboardShortcuts } from '@/hooks/useKeyboardShortcuts';
import {
  getSingleCharShortcutsEnabled,
  setSingleCharShortcutsEnabled,
} from '@/lib/shortcutPreferences';
import {
  APP_QUICK_NAV_LINKS,
  filterTools,
  getCurrentToolId,
  groupToolsByCategory,
} from '@/lib/appNavigation';

const mockSetTheme = vi.fn();
let mockResolvedTheme: 'light' | 'dark' = 'light';

vi.mock('next-themes', () => ({
  useTheme: () => ({
    theme: mockResolvedTheme,
    resolvedTheme: mockResolvedTheme,
    setTheme: mockSetTheme,
  }),
}));

function ThrowingChild({ message, name }: { message: string; name?: string }): null {
  const err = new Error(message);
  if (name) err.name = name;
  throw err;
}

function ShortcutsHarness() {
  const { showHelp, setShowHelp, singleCharShortcutsEnabled } = useKeyboardShortcuts();
  const location = useLocation();
  return (
    <div>
      <span data-testid="path">{location.pathname}</span>
      <span data-testid="help-open">{String(showHelp)}</span>
      <span data-testid="single-char-enabled">{String(singleCharShortcutsEnabled)}</span>
      <button type="button" data-testid="tool-primary-action" onClick={() => setShowHelp(true)}>
        Run
      </button>
      <KeyboardShortcutsModal open={showHelp} onOpenChange={setShowHelp} />
    </div>
  );
}

describe('Wave 11: Code Health, Accessibility & Resilience', () => {
  let consoleErrorSpy: ReturnType<typeof vi.spyOn>;

  beforeEach(() => {
    mockSetTheme.mockReset();
    mockResolvedTheme = 'light';
    window.localStorage.clear();
    setSingleCharShortcutsEnabled(true);
    consoleErrorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
  });

  afterEach(() => {
    consoleErrorSpy.mockRestore();
  });

  it('ThemeToggle renders accessible state, meets >=24px target class, and toggles theme', () => {
    const { rerender } = render(<ThemeToggle />);
    const btn = screen.getByRole('button', { name: 'Toggle theme (switch to dark mode)' });
    expect(btn).toHaveAttribute('aria-pressed', 'false');
    expect(btn.className).toContain('min-h-6');
    expect(btn.className).toContain('min-w-6');

    fireEvent.click(btn);
    expect(mockSetTheme).toHaveBeenCalledWith('dark');

    mockResolvedTheme = 'dark';
    rerender(<ThemeToggle variant="sidebar" />);
    const sidebarBtn = screen.getByRole('button', { name: 'Toggle theme (switch to light mode)' });
    expect(sidebarBtn).toHaveAttribute('aria-pressed', 'true');
    expect(sidebarBtn).toHaveTextContent('Light Mode');
    fireEvent.click(sidebarBtn);
    expect(mockSetTheme).toHaveBeenCalledWith('light');
  });

  it('RouteErrorBoundary catches runtime errors with role="alert" and supports Try Again / Reload / Back to Tools', () => {
    const onReload = vi.fn();
    let shouldThrow = true;

    function FlakyRoute() {
      if (shouldThrow) {
        throw new Error('Boom');
      }
      return <div>Recovered view</div>;
    }

    render(
      <RouteErrorBoundary onReload={onReload}>
        <FlakyRoute />
      </RouteErrorBoundary>,
    );

    const alert = screen.getByRole('alert');
    expect(alert).toHaveTextContent('Something went wrong');
    expect(screen.getByRole('link', { name: 'Back to Tools' })).toHaveAttribute('href', '/tools');

    fireEvent.click(screen.getByRole('button', { name: 'Reload Page' }));
    expect(onReload).toHaveBeenCalledTimes(1);

    shouldThrow = false;
    fireEvent.click(screen.getByRole('button', { name: 'Try Again' }));
    expect(screen.getByText('Recovered view')).toBeInTheDocument();
  });

  it('RouteErrorBoundary surfaces chunk-load failure guidance and resets on resetKey change', () => {
    const { rerender } = render(
      <RouteErrorBoundary resetKey="/app/trim">
        <ThrowingChild
          name="ChunkLoadError"
          message="Failed to fetch dynamically imported module: /assets/TrimTool.js"
        />
      </RouteErrorBoundary>,
    );

    expect(screen.getByRole('alert')).toHaveTextContent('Failed to load this page');

    rerender(
      <RouteErrorBoundary resetKey="/app/compress">
        <div>Fresh route</div>
      </RouteErrorBoundary>,
    );

    expect(screen.getByText('Fresh route')).toBeInTheDocument();
  });

  it('SkipToContent and main#main-content landmark are wired in SEOPageLayout', () => {
    render(
      <MemoryRouter>
        <SEOPageLayout>
          <h1>Guide Content</h1>
        </SEOPageLayout>
      </MemoryRouter>,
    );

    const skipLink = screen.getByRole('link', { name: 'Skip to main content' });
    expect(skipLink).toHaveAttribute('href', '#main-content');
    expect(skipLink.className).toContain('sr-only');
    expect(skipLink.className).toContain('focus:not-sr-only');

    const main = screen.getByRole('main');
    expect(main).toHaveAttribute('id', 'main-content');
    expect(main).toContainElement(screen.getByRole('heading', { name: 'Guide Content' }));
  });

  it('SkipToContent supports custom targetId and label', () => {
    render(<SkipToContent targetId="workspace" label="Skip to workspace" />);
    const link = screen.getByRole('link', { name: 'Skip to workspace' });
    expect(link).toHaveAttribute('href', '#workspace');
  });

  it('WCAG 2.1.4 single-character shortcuts toggle persists and disables unmodified shortcuts while keeping modifier shortcuts', () => {
    render(
      <MemoryRouter initialEntries={['/app/compress']}>
        <ShortcutsHarness />
      </MemoryRouter>,
    );

    expect(getSingleCharShortcutsEnabled()).toBe(true);
    expect(screen.getByTestId('single-char-enabled')).toHaveTextContent('true');

    // Single-character '?' opens help when enabled
    fireEvent.keyDown(window, { key: '?' });
    expect(screen.getByTestId('help-open')).toHaveTextContent('true');

    // Toggle off via accessible switch inside KeyboardShortcutsModal
    const toggle = screen.getByRole('switch', { name: 'Enable single-character keyboard shortcuts' });
    expect(toggle).toHaveAttribute('data-state', 'checked');
    fireEvent.click(toggle);

    expect(getSingleCharShortcutsEnabled()).toBe(false);
    expect(window.localStorage.getItem('clipsafe-single-char-shortcuts')).toBe('false');

    // Escape still closes help modal even when single-char shortcuts are disabled
    fireEvent.keyDown(window, { key: 'Escape' });
    expect(screen.getByTestId('help-open')).toHaveTextContent('false');

    // Unmodified '?' and '1' are now suppressed
    fireEvent.keyDown(window, { key: '?' });
    expect(screen.getByTestId('help-open')).toHaveTextContent('false');

    fireEvent.keyDown(window, { key: '1' });
    expect(screen.getByTestId('path')).toHaveTextContent('/app/compress');

    // Modifier shortcut Ctrl+Enter still works
    fireEvent.keyDown(window, { key: 'Enter', ctrlKey: true });
    expect(screen.getByTestId('help-open')).toHaveTextContent('true');
  });

  it('shared appNavigation helpers and prefers-reduced-motion CSS are intact', () => {
    expect(APP_QUICK_NAV_LINKS.map((l) => l.to)).toEqual(['/editor', '/tools']);
    expect(getCurrentToolId('/app/trim')).toBe('trim');
    expect(getCurrentToolId('/app/compress/extra')).toBe('compress');

    const trimMatches = filterTools('trim');
    expect(trimMatches.some((t) => t.id === 'trim')).toBe(true);
    const grouped = groupToolsByCategory(trimMatches);
    expect(Object.values(grouped).flat().length).toBe(trimMatches.length);

    const css = fs.readFileSync(path.resolve(__dirname, '../index.css'), 'utf-8');
    expect(css).toContain('@media (prefers-reduced-motion: reduce)');
    expect(css).toContain('animation-duration: 0.01ms !important');
    expect(css).toContain('transition-duration: 0.01ms !important');
  });
});
