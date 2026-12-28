import fs from 'node:fs';
import path from 'node:path';
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { render, screen, fireEvent, waitFor, act } from '@testing-library/react';
import { MemoryRouter, Routes, Route, useLocation } from 'react-router-dom';
import { TooltipProvider } from '@/components/ui/tooltip';
import { DownloadOutput } from '@/components/DownloadOutput';
import { FileDropZone } from '@/components/FileDropZone';
import GenericFilterTool, { type FilterToolConfig } from '@/components/tools/GenericFilterTool';
import { ToolBar } from '@/components/editor/ToolBar';
import { MediaBin } from '@/components/editor/MediaBin';
import { useVideoStore } from '@/stores/videoStore';
import { useEditorStore } from '@/stores/editorStore';
import { useKeyboardShortcuts } from '@/hooks/useKeyboardShortcuts';
import { generateSampleVideoFile } from '@/lib/sampleMedia';
import { loadVideoFileIntoStore, toSafeBlobUrl } from '@/lib/videoStoreLoader';
import {
  evaluateFileSizeGuard,
  evaluateFormatDecodeGuidance,
  LARGE_FILE_WARNING_BYTES,
  CRITICAL_FILE_WARNING_BYTES,
} from '@/lib/mediaGuards';

const ROOT_DIR = path.resolve(__dirname, '../..');

function LocationDisplay() {
  const location = useLocation();
  return <div data-testid="current-location">{location.pathname}</div>;
}

function ShortcutHarness({ onPrimaryClick }: { onPrimaryClick: () => void }) {
  useKeyboardShortcuts();
  return (
    <div>
      <LocationDisplay />
      <main>
        <button type="button" data-testid="tool-primary-action" onClick={onPrimaryClick}>
          Apply Tool
        </button>
      </main>
    </div>
  );
}

const SAMPLE_TOOL_CONFIG: FilterToolConfig = {
  id: 'wave10-test-tool',
  title: 'Wave 10 Test Tool',
  description: 'Test tool for file replacement and shortcut verification.',
  params: [],
  buildArgs: () => ({ args: ['-i', 'input.mp4', 'out.mp4'], outputFileName: 'out.mp4' }),
};

describe('Wave 10: Tool Chaining, Sample Onboarding, Large-File Guards & React 19 Health', () => {
  const originalCreateObjectURL = URL.createObjectURL;
  const originalRevokeObjectURL = URL.revokeObjectURL;

  beforeEach(() => {
    useVideoStore.getState().clearFile();
    useEditorStore.getState().resetProject();
    Object.defineProperty(URL, 'createObjectURL', {
      configurable: true,
      writable: true,
      value: vi.fn(() => 'blob:mock-object-url'),
    });
    Object.defineProperty(URL, 'revokeObjectURL', {
      configurable: true,
      writable: true,
      value: vi.fn(),
    });
  });

  afterEach(() => {
    vi.restoreAllMocks();
    Object.defineProperty(URL, 'createObjectURL', {
      configurable: true,
      writable: true,
      value: originalCreateObjectURL,
    });
    Object.defineProperty(URL, 'revokeObjectURL', {
      configurable: true,
      writable: true,
      value: originalRevokeObjectURL,
    });
  });

  it('chains processed output to another tool via DownloadOutput and clears outputUrl', async () => {
    const mockBlob = new Blob(['processed-video-bytes'], { type: 'video/mp4' });
    const fetchSpy = vi.spyOn(globalThis, 'fetch').mockResolvedValue({
      blob: async () => mockBlob,
    } as Response);

    // Ensure loadVideoFileIntoStore resolves immediately without waiting for timeout
    const origCreateElement = document.createElement.bind(document);
    vi.spyOn(document, 'createElement').mockImplementation(((tagName: string) => {
      const el = origCreateElement(tagName);
      if (tagName === 'video') {
        Object.defineProperty(el, 'src', {
          set() {
            queueMicrotask(() => {
              el.onloadedmetadata?.(new Event('loadedmetadata'));
            });
          },
          configurable: true,
        });
      }
      return el;
    }) as typeof document.createElement);

    const inputFile = new File(['orig'], 'source.mp4', { type: 'video/mp4' });
    useVideoStore.getState().setFile(inputFile, {
      url: 'blob:source',
      duration: 5,
      width: 1280,
      height: 720,
      size: 1024,
      name: 'source.mp4',
    });
    useVideoStore.getState().setOutput('blob:output-result', 512, 'trimmed.mp4');

    render(
      <MemoryRouter initialEntries={['/app/trim']}>
        <Routes>
          <Route
            path="/app/:toolId"
            element={
              <>
                <DownloadOutput />
                <LocationDisplay />
              </>
            }
          />
        </Routes>
      </MemoryRouter>,
    );

    const chainTrigger = screen.getByRole('button', { name: /continue in tool/i });
    expect(chainTrigger).toBeInTheDocument();

    fireEvent.keyDown(chainTrigger, { key: 'Enter' });

    const compressItem = await screen.findByRole('menuitem', { name: 'Compress' });
    fireEvent.click(compressItem);

    await waitFor(() => {
      expect(screen.getByTestId('current-location').textContent).toBe('/app/compress');
    });

    expect(fetchSpy).toHaveBeenCalledWith('blob:output-result');
    expect(useVideoStore.getState().outputUrl).toBeNull();
    expect(useVideoStore.getState().fileName).toBe('trimmed.mp4');
  });

  it('offers Replace File and Clear controls in GenericFilterTool and FileDropZone', () => {
    const file = new File(['abc'], 'clip.mp4', { type: 'video/mp4' });
    useVideoStore.getState().setFile(file, {
      url: 'blob:clip',
      duration: 12,
      width: 1920,
      height: 1080,
      size: 2048,
      name: 'clip.mp4',
    });

    const { unmount } = render(
      <MemoryRouter>
        <GenericFilterTool config={SAMPLE_TOOL_CONFIG} />
      </MemoryRouter>,
    );

    expect(screen.getByRole('button', { name: /replace file/i })).toBeInTheDocument();
    const clearBtn = screen.getByRole('button', { name: /^clear$/i });
    expect(clearBtn).toBeInTheDocument();

    fireEvent.click(clearBtn);
    expect(useVideoStore.getState().file).toBeNull();
    expect(useVideoStore.getState().outputUrl).toBeNull();
    unmount();

    // Also verify FileDropZone loaded state exposes Replace File
    useVideoStore.getState().setFile(file, {
      url: 'blob:clip',
      duration: 12,
      width: 1920,
      height: 1080,
      size: 2048,
      name: 'clip.mp4',
    });
    render(
      <MemoryRouter>
        <FileDropZone />
      </MemoryRouter>,
    );
    expect(screen.getByRole('button', { name: /replace file/i })).toBeInTheDocument();
  });

  it('provides All Tools link in Editor ToolBar and fixes shortcut 8 + Ctrl+Enter handlers', () => {
    render(
      <MemoryRouter initialEntries={['/editor']}>
        <TooltipProvider>
          <ToolBar />
        </TooltipProvider>
      </MemoryRouter>,
    );

    const allToolsLink = screen.getByRole('link', { name: /all tools/i });
    expect(allToolsLink).toHaveAttribute('href', '/app');

    const primarySpy = vi.fn();
    render(
      <MemoryRouter initialEntries={['/app/trim']}>
        <ShortcutHarness onPrimaryClick={primarySpy} />
      </MemoryRouter>,
    );

    fireEvent.keyDown(window, { key: 'Enter', ctrlKey: true });
    expect(primarySpy).toHaveBeenCalledTimes(1);

    fireEvent.keyDown(window, { key: '8' });
    expect(screen.getByTestId('current-location').textContent).toBe('/tools');
  });

  it('generates an offline sample video with zero network requests and wires onboarding buttons', async () => {
    const fetchSpy = vi.spyOn(globalThis, 'fetch');
    const sampleFile = await generateSampleVideoFile({ durationMs: 300 });

    expect(sampleFile).toBeInstanceOf(File);
    expect(sampleFile.size).toBeGreaterThan(0);
    expect(sampleFile.type).toMatch(/^video\//);
    expect(fetchSpy).not.toHaveBeenCalled();

    const { unmount } = render(
      <MemoryRouter>
        <FileDropZone />
      </MemoryRouter>,
    );
    const sampleBtn = screen.getByRole('button', { name: /try with sample video/i });
    expect(sampleBtn).toBeInTheDocument();

    const origCreateElement = document.createElement.bind(document);
    vi.spyOn(document, 'createElement').mockImplementation(((tagName: string) => {
      const el = origCreateElement(tagName);
      if (tagName === 'video') {
        Object.defineProperty(el, 'src', {
          set() {
            queueMicrotask(() => {
              el.onloadedmetadata?.(new Event('loadedmetadata'));
            });
          },
          configurable: true,
        });
      }
      return el;
    }) as typeof document.createElement);

    await act(async () => {
      fireEvent.click(sampleBtn);
    });

    await waitFor(() => {
      expect(useVideoStore.getState().file).not.toBeNull();
    });
    expect(useVideoStore.getState().fileName).toContain('clipsafe-sample');
    unmount();

    // Empty Editor MediaBin also exposes Try with Sample Video
    render(
      <MemoryRouter>
        <MediaBin />
      </MemoryRouter>,
    );
    expect(screen.getByRole('button', { name: /try with sample video/i })).toBeInTheDocument();
  });

  it('evaluates large-file memory guards and actionable format decode errors', () => {
    expect(evaluateFileSizeGuard({ name: 'small.mp4', size: 100 * 1024 * 1024 })).toBeNull();

    const warn = evaluateFileSizeGuard({ name: 'big.mp4', size: LARGE_FILE_WARNING_BYTES + 1024 });
    expect(warn?.severity).toBe('warning');
    expect(warn?.role).toBe('status');
    expect(warn?.message).toMatch(/Compress or Trim/i);

    const critical = evaluateFileSizeGuard({ name: 'huge.mp4', size: CRITICAL_FILE_WARNING_BYTES + 1024 });
    expect(critical?.severity).toBe('critical');
    expect(critical?.role).toBe('alert');
    expect(critical?.message).toMatch(/WebAssembly/i);

    const mkvGuide = evaluateFormatDecodeGuidance({ name: 'movie.mkv' });
    expect(mkvGuide?.suggestedToolPath).toBe('/app/convert');
    expect(mkvGuide?.message).toMatch(/Convert to MP4/i);

    const decodeErrGuide = evaluateFormatDecodeGuidance({ name: 'hevc-clip.mov' }, { decodeFailed: true });
    expect(decodeErrGuide?.title).toMatch(/cannot preview/i);
    expect(decodeErrGuide?.suggestedToolPath).toBe('/app/convert');

    // Verify FileDropZone renders both banners for a large MKV file
    const largeMkv = new File(['x'], 'raw-capture.mkv', { type: 'video/x-matroska' });
    Object.defineProperty(largeMkv, 'size', { value: LARGE_FILE_WARNING_BYTES + 50 * 1024 * 1024 });
    useVideoStore.getState().setFile(largeMkv, {
      url: 'blob:mkv',
      duration: 0,
      width: 0,
      height: 0,
      size: largeMkv.size,
      name: largeMkv.name,
      decodeFailed: true,
    });

    render(
      <MemoryRouter>
        <FileDropZone />
      </MemoryRouter>,
    );

    expect(screen.getByTestId('large-file-guard-banner')).toHaveAttribute('role', 'status');
    expect(screen.getByTestId('format-guidance-banner')).toHaveAttribute('role', 'status');
    expect(screen.getByRole('link', { name: /convert to mp4/i })).toHaveAttribute('href', '/app/convert');
  });

  it('removes unused Radix Toast provider/files and migrates all React.ElementRef usages', () => {
    const appSource = fs.readFileSync(path.join(ROOT_DIR, 'src/App.tsx'), 'utf-8');
    expect(appSource).not.toContain('@/components/ui/toaster');
    expect(appSource).not.toContain('<Toaster');

    const deadFiles = [
      'src/components/ui/toaster.tsx',
      'src/components/ui/toast.tsx',
      'src/components/ui/use-toast.ts',
      'src/hooks/use-toast.ts',
    ];
    for (const rel of deadFiles) {
      expect(fs.existsSync(path.join(ROOT_DIR, rel))).toBe(false);
    }

    const pkg = JSON.parse(fs.readFileSync(path.join(ROOT_DIR, 'package.json'), 'utf-8'));
    expect(pkg.dependencies['@radix-ui/react-toast']).toBeUndefined();

    const uiDir = path.join(ROOT_DIR, 'src/components/ui');
    for (const file of fs.readdirSync(uiDir)) {
      if (!file.endsWith('.tsx')) continue;
      const content = fs.readFileSync(path.join(uiDir, file), 'utf-8');
      expect(content, `${file} still uses React.ElementRef`).not.toContain('React.ElementRef');
    }
  });

  it('sanitizes blob URLs and rejects non-blob URLs in loadVideoFileIntoStore', async () => {
    expect(toSafeBlobUrl('blob:https://clipsafe.example/abc-123')).toBe(
      'blob:https://clipsafe.example/abc-123',
    );
    expect(toSafeBlobUrl('blob:https://clipsafe.example/abc<script>')).toBe(
      'blob:https://clipsafe.example/abcscript',
    );
    expect(toSafeBlobUrl('javascript:alert(1)')).toBeNull();
    expect(toSafeBlobUrl('https://clipsafe.example/video.mp4')).toBeNull();
    expect(toSafeBlobUrl('not-a-valid-url')).toBeNull();

    // 1) Valid blob: URL assigns sanitized src and probes video metadata
    let assignedSrc: string | null = null;
    const origCreateElement = document.createElement.bind(document);
    vi.spyOn(document, 'createElement').mockImplementation(((tagName: string) => {
      const el = origCreateElement(tagName);
      if (tagName === 'video') {
        Object.defineProperty(el, 'duration', { value: 12.5, configurable: true });
        Object.defineProperty(el, 'videoWidth', { value: 1920, configurable: true });
        Object.defineProperty(el, 'videoHeight', { value: 1080, configurable: true });
        Object.defineProperty(el, 'src', {
          set(val: string) {
            assignedSrc = val;
            queueMicrotask(() => {
              el.onloadedmetadata?.(new Event('loadedmetadata'));
            });
          },
          configurable: true,
        });
      }
      return el;
    }) as typeof document.createElement);

    const validFile = new File(['video-data'], 'valid.mp4', { type: 'video/mp4' });
    const onLoadedValid = vi.fn();
    await loadVideoFileIntoStore(validFile, { onFileLoaded: onLoadedValid });

    expect(assignedSrc).toBe('blob:mock-object-url');
    expect(onLoadedValid).toHaveBeenCalledWith(validFile);
    expect(useVideoStore.getState().fileDuration).toBe(12.5);
    expect(useVideoStore.getState().fileWidth).toBe(1920);
    expect(useVideoStore.getState().fileHeight).toBe(1080);
    expect(useVideoStore.getState().fileDecodeFailed).toBe(false);

    // 2) Non-blob URL skips video.src assignment and resolves immediately with fallback metadata
    assignedSrc = null;
    Object.defineProperty(URL, 'createObjectURL', {
      configurable: true,
      writable: true,
      value: vi.fn(() => 'javascript:alert(1)'),
    });

    const fallbackFile = new File(['video-data'], 'fallback.mp4', { type: 'video/mp4' });
    const onLoadedFallback = vi.fn();
    await loadVideoFileIntoStore(fallbackFile, { onFileLoaded: onLoadedFallback, timeoutMs: 5000 });

    expect(assignedSrc).toBeNull();
    expect(onLoadedFallback).toHaveBeenCalledWith(fallbackFile);
    expect(useVideoStore.getState().fileName).toBe('fallback.mp4');
    expect(useVideoStore.getState().fileDuration).toBe(0);
    expect(useVideoStore.getState().fileWidth).toBe(0);
    expect(useVideoStore.getState().fileHeight).toBe(0);
    expect(useVideoStore.getState().fileDecodeFailed).toBe(false);
  });
});
