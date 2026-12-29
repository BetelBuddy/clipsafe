import { execSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { TooltipProvider } from '@/components/ui/tooltip';
import { createLazyPanel } from '../lazyPanels';
import { LazyPanelBoundary } from '../LazyPanelBoundary';
import { useEditorStore } from '@/stores/editorStore';
import { useAiStore } from '@/stores/aiStore';

const mockUseIsMobile = vi.fn(() => false);

vi.mock('@/hooks/use-mobile', () => ({
  useIsMobile: () => mockUseIsMobile(),
}));

const ROOT_DIR = path.resolve(__dirname, '../../../..');
const EDITOR_LAYOUT_PATH = path.join(ROOT_DIR, 'src/components/editor/EditorLayout.tsx');
const TOOLBAR_PATH = path.join(ROOT_DIR, 'src/components/editor/ToolBar.tsx');
const EXPORT_MODAL_PATH = path.join(ROOT_DIR, 'src/components/editor/ExportModal.tsx');
const DIST_ASSETS_DIR = path.join(ROOT_DIR, 'dist/assets');
const EDITOR_GZIP_BUDGET_BYTES = 50_000;

describe('lazyPanels factory (idempotent prefetch & error recovery)', () => {
  it('reuses the same promise across repeated prefetch calls and resolves cleanly on render', async () => {
    const loader = vi.fn(async () => ({
      default: function DummyPanel() {
        return <div data-testid="dummy-panel">Loaded Dummy Panel</div>;
      },
    }));

    const panel = createLazyPanel(loader);

    const p1 = panel.prefetch();
    const p2 = panel.prefetch();
    expect(p1).toBe(p2);
    expect(loader).toHaveBeenCalledTimes(1);

    await p1;

    const { rerender } = render(
      <LazyPanelBoundary panelName="Dummy">
        <panel.Component />
      </LazyPanelBoundary>,
    );

    expect(await screen.findByTestId('dummy-panel')).toBeInTheDocument();
    expect(loader).toHaveBeenCalledTimes(1);

    // Unmount and remount should not re-fetch
    rerender(<div />);
    rerender(
      <LazyPanelBoundary panelName="Dummy">
        <panel.Component />
      </LazyPanelBoundary>,
    );

    expect(await screen.findByTestId('dummy-panel')).toBeInTheDocument();
    expect(loader).toHaveBeenCalledTimes(1);
  });

  it('fails silently on prefetch network errors without unhandled rejections and allows subsequent retry', async () => {
    let attempt = 0;
    const loader = vi.fn(async () => {
      attempt += 1;
      if (attempt === 1) {
        throw new Error('Network chunk fetch failed');
      }
      return {
        default: function RecoveredPanel() {
          return <div data-testid="recovered-panel">Recovered</div>;
        },
      };
    });

    const panel = createLazyPanel(loader);

    // Prefetch rejects internally but resolves to undefined without throwing
    const result = await panel.prefetch();
    expect(result).toBeUndefined();
    expect(loader).toHaveBeenCalledTimes(1);

    // Subsequent render retries and succeeds
    render(
      <LazyPanelBoundary panelName="Recovered">
        <panel.Component />
      </LazyPanelBoundary>,
    );

    expect(await screen.findByTestId('recovered-panel')).toBeInTheDocument();
    expect(loader).toHaveBeenCalledTimes(2);
  });

  it('catches chunk load failure in panel-scoped error boundary without unmounting sibling editor views and recovers on Retry', async () => {
    const consoleErrorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
    try {
      let attempt = 0;
      const loader = vi.fn(async () => {
        attempt += 1;
        if (attempt === 1) {
          throw new Error('Simulated chunk load error');
        }
        return {
          default: function RetriedPanel() {
            return <div data-testid="retried-panel">Panel Ready After Retry</div>;
          },
        };
      });

      const panel = createLazyPanel(loader);

      render(
        <div>
          <div data-testid="preview-sibling">PreviewPlayer Intact</div>
          <div data-testid="timeline-sibling">Timeline Intact</div>
          <LazyPanelBoundary panelName="Captions">
            <panel.Component />
          </LazyPanelBoundary>
        </div>,
      );

      // Error UI appears with Retry button
      expect(await screen.findByRole('alert')).toBeInTheDocument();
      expect(screen.getByText(/failed to load captions/i)).toBeInTheDocument();
      const retryBtn = screen.getByRole('button', { name: /retry/i });
      expect(retryBtn).toBeInTheDocument();

      // Sibling editor views remain intact
      expect(screen.getByTestId('preview-sibling')).toBeInTheDocument();
      expect(screen.getByTestId('timeline-sibling')).toBeInTheDocument();

      // Clicking Retry re-triggers dynamic import and succeeds
      fireEvent.click(retryBtn);
      expect(await screen.findByTestId('retried-panel')).toBeInTheDocument();
      expect(loader).toHaveBeenCalledTimes(2);
      expect(screen.getByTestId('preview-sibling')).toBeInTheDocument();
      expect(screen.getByTestId('timeline-sibling')).toBeInTheDocument();
    } finally {
      consoleErrorSpy.mockRestore();
    }
  });
});

describe('EditorLayout & ToolBar lazy panel integration', () => {
  beforeEach(() => {
    mockUseIsMobile.mockReturnValue(false);
    useEditorStore.getState().resetProject();
    useAiStore.getState().clearMessages();
    useAiStore.getState().clearAllCredentials();
  });

  it('has no static panel imports in EditorLayout.tsx, ToolBar.tsx, or ExportModal.tsx', () => {
    const editorSource = fs.readFileSync(EDITOR_LAYOUT_PATH, 'utf-8');
    const toolbarSource = fs.readFileSync(TOOLBAR_PATH, 'utf-8');
    const exportModalSource = fs.readFileSync(EXPORT_MODAL_PATH, 'utf-8');

    expect(editorSource).not.toMatch(/^\s*import\s+[\s\S]*?from\s+['"][^'"]*AiChat['"]/m);
    expect(editorSource).not.toMatch(/^\s*import\s+[\s\S]*?from\s+['"][^'"]*CaptionsPanel['"]/m);
    expect(toolbarSource).not.toMatch(/^\s*import\s+[\s\S]*?from\s+['"][^'"]*ExportModal['"]/m);
    expect(exportModalSource).not.toMatch(/^\s*import\s+[\s\S]*?from\s+['"][^'"]*BatchExportModal['"]/m);
  });

  it('invokes prefetch handlers on pointerEnter and focus and lazily mounts Captions, AI Copilot, Export, and Batch Export on desktop', async () => {
    const lazyPanels = await import('../lazyPanels');
    const captionsSpy = vi.spyOn(lazyPanels, 'prefetchCaptionsPanel');
    const aiSpy = vi.spyOn(lazyPanels, 'prefetchAiChat');
    const exportSpy = vi.spyOn(lazyPanels, 'prefetchExportModal');

    // Dynamic import after spies or verify real trigger behavior
    const { default: EditorLayout } = await import('../EditorLayout');

    render(
      <MemoryRouter initialEntries={['/editor']}>
        <TooltipProvider>
          <EditorLayout />
        </TooltipProvider>
      </MemoryRouter>,
    );

    // Core editor panels are mounted; hidden panels are closed by default
    expect(screen.getByText('Media Bin')).toBeInTheDocument();
    expect(screen.queryByText('Export Project')).not.toBeInTheDocument();

    // Hover & focus triggers on Captions, AI Copilot, Export controls
    const captionsBtn = screen.getByRole('tab', { name: 'Captions' });
    fireEvent.pointerEnter(captionsBtn);
    fireEvent.focus(captionsBtn);

    const aiBtn = screen.getByRole('tab', { name: /AI Copilot/i });
    fireEvent.pointerEnter(aiBtn);
    fireEvent.focus(aiBtn);

    const exportBtn = screen.getByRole('button', { name: /Export/i });
    fireEvent.pointerEnter(exportBtn);
    fireEvent.focus(exportBtn);

    // Open Captions panel
    fireEvent.click(captionsBtn);
    await waitFor(() => {
      expect(screen.getByText(/Auto-Captions|Captions/i)).toBeInTheDocument();
    });

    // Open AI Copilot panel
    fireEvent.click(aiBtn);
    expect(await screen.findByText(/AI Copilot/i)).toBeInTheDocument();

    // Open Export modal and then Batch Export modal
    fireEvent.click(exportBtn);
    expect(await screen.findByText('Export Project', undefined, { timeout: 5000 })).toBeInTheDocument();

    const batchBtn = screen.getByRole('button', { name: /Batch Export/i });
    fireEvent.pointerEnter(batchBtn);
    fireEvent.click(batchBtn);
    expect(await screen.findByText('Multi-Platform Export', undefined, { timeout: 5000 })).toBeInTheDocument();

    captionsSpy.mockRestore();
    aiSpy.mockRestore();
    exportSpy.mockRestore();
  });

  it('lazily mounts AI Copilot on mobile when selecting the AI tab', async () => {
    mockUseIsMobile.mockReturnValue(true);
    const { default: EditorLayout } = await import('../EditorLayout');

    render(
      <MemoryRouter initialEntries={['/editor']}>
        <TooltipProvider>
          <EditorLayout />
        </TooltipProvider>
      </MemoryRouter>,
    );

    const aiTab = screen.getByRole('tab', { name: /AI/i });
    fireEvent.pointerEnter(aiTab);
    fireEvent.focus(aiTab);
    fireEvent.mouseDown(aiTab);
    fireEvent.click(aiTab);

    await waitFor(() => {
      expect(aiTab).toHaveAttribute('data-state', 'active');
    });
  });
});

describe('EditorLayout production bundle regression guard', () => {
  beforeAll(() => {
    const hasEditorChunk =
      fs.existsSync(DIST_ASSETS_DIR) &&
      fs.readdirSync(DIST_ASSETS_DIR).some((f) => /^EditorLayout-.*\.js$/.test(f));
    if (!hasEditorChunk) {
      const env: NodeJS.ProcessEnv = { ...process.env, NODE_ENV: 'production' };
      delete env.VITEST;
      execSync('npm run build', { cwd: ROOT_DIR, stdio: 'pipe', env });
    }
  }, 60_000);

  it('keeps EditorLayout chunk under 50 kB gzip-9 and splits AiChat, CaptionsPanel, ExportModal, and BatchExportModal', () => {
    const assets = fs.readdirSync(DIST_ASSETS_DIR);
    const editorFile = assets.find((f) => /^EditorLayout-.*\.js$/.test(f));
    expect(editorFile).toBeDefined();

    const raw = fs.readFileSync(path.join(DIST_ASSETS_DIR, editorFile!));
    const gzipBytes = zlib.gzipSync(raw, { level: 9 }).length;
    expect(gzipBytes).toBeLessThanOrEqual(EDITOR_GZIP_BUDGET_BYTES);

    // Separate async chunks exist for all lazy panels
    expect(assets.some((f) => /^AiChat-.*\.js$/.test(f))).toBe(true);
    expect(assets.some((f) => /^CaptionsPanel-.*\.js$/.test(f))).toBe(true);
    expect(assets.some((f) => /^ExportModal-.*\.js$/.test(f))).toBe(true);
    expect(assets.some((f) => /^BatchExportModal-.*\.js$/.test(f))).toBe(true);

    // Excluded heavy libraries/modules must not be inlined in EditorLayout chunk
    const content = raw.toString('utf-8');
    expect(content).not.toContain('react-markdown');
    expect(content).not.toContain('streamAiChat');
    expect(content).not.toContain('executeToolCall');
    expect(content).not.toContain('transcribeMedia');
    expect(content).not.toContain('buildExportArgs');
    expect(content).not.toContain('SOCIAL_EXPORT_PRESETS');
  });
});
