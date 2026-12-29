import { describe, it, expect, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import fs from 'node:fs';
import path from 'node:path';
import {
  loadToolConfig,
  clearToolConfigCache,
  TOOL_TO_CONFIG_CATEGORY,
} from '@/lib/toolConfigs/loader';
import GenericFilterTool from '@/components/tools/GenericFilterTool';
import { FileDropZone } from '@/components/FileDropZone';
import { MediaImportModal } from '@/components/editor/MediaImportModal';
import { BatchExportModal } from '@/components/editor/BatchExportModal';
import ResizeTool from '@/pages/ResizeTool';
import { useVideoStore } from '@/stores/videoStore';
import {
  createTimelinePlaybackIndex,
  evaluateTimelineAtPlayhead,
  evaluateTimelineFromIndex,
  getActiveClipWindow,
} from '@/lib/previewEngine';
import type { Clip, MediaFile, Track } from '@/stores/editorStore';
// @ts-expect-error -- untyped ESM build script
import { resolveDeterministicLastmod, generateSitemapXml } from '../../scripts/seo-core.mjs';

const ROOT_DIR = path.resolve(__dirname, '../..');

describe('Wave 7: Per-Category Tool Config Splitting & Lazy Registry Icons', () => {
  beforeEach(() => {
    clearToolConfigCache();
  });

  it('loads individual tool configs dynamically by category and rejects unknown tools', async () => {
    expect(TOOL_TO_CONFIG_CATEGORY.CropTool).toBe('cutTrimTransformSpeed');
    expect(TOOL_TO_CONFIG_CATEGORY.BassBoostTool).toBe('audio');

    const cropCfg = await loadToolConfig('CropTool');
    expect(cropCfg.id).toBe('crop');
    expect(cropCfg.title).toBeTruthy();

    const bassCfg = await loadToolConfig('BassBoostTool');
    expect(bassCfg.id).toBe('bass-boost');

    await expect(loadToolConfig('NonExistentTool')).rejects.toThrow(/Missing tool config/);
  });

  it('supports async configLoader in GenericFilterTool with loading and error states', async () => {
    let resolveCfg!: (cfg: Awaited<ReturnType<typeof loadToolConfig>>) => void;
    const pending = new Promise<Awaited<ReturnType<typeof loadToolConfig>>>((res) => {
      resolveCfg = res;
    });

    const { rerender } = render(
      <MemoryRouter>
        <GenericFilterTool configLoader={() => pending} />
      </MemoryRouter>,
    );

    expect(screen.getByRole('status', { name: /Loading tool configuration/i })).toBeInTheDocument();

    const realCfg = await loadToolConfig('CropTool');
    resolveCfg(realCfg);

    await waitFor(() => {
      expect(screen.getByRole('heading', { name: realCfg.title })).toBeInTheDocument();
    });

    rerender(
      <MemoryRouter>
        <GenericFilterTool configLoader={() => Promise.reject(new Error('Chunk load failed'))} />
      </MemoryRouter>,
    );

    await waitFor(() => {
      expect(screen.getByRole('alert')).toHaveTextContent('Chunk load failed');
    });
  });

  it('keeps toolRegistry free of eager lucide-react imports and wrappers free of monolithic barrel', () => {
    const registrySrc = fs.readFileSync(path.join(ROOT_DIR, 'src/lib/toolRegistry.ts'), 'utf8');
    expect(registrySrc).not.toMatch(/from\s+['"]lucide-react['"]/);

    const cropWrapperSrc = fs.readFileSync(
      path.join(ROOT_DIR, 'src/components/tools/configs/CropTool.tsx'),
      'utf8',
    );
    expect(cropWrapperSrc).toContain("@/lib/toolConfigs/cutTrimTransformSpeed");
    expect(cropWrapperSrc).not.toMatch(/from\s+['"]@\/lib\/toolConfigs['"]/);
  });
});

describe('Wave 7: Scoped Video Store & Pre-Indexed Playback Evaluation', () => {
  beforeEach(() => {
    useVideoStore.getState().clearFile();
  });

  it('does not re-render FileDropZone on processingProgress or appendLog ticks', () => {
    let renderCount = 0;
    function TrackedDropZone() {
      renderCount++;
      return <FileDropZone />;
    }

    render(<TrackedDropZone />);
    const initialRenders = renderCount;

    useVideoStore.getState().setProgress(25);
    useVideoStore.getState().appendLog('frame=10 fps=30');
    useVideoStore.getState().setProgress(75);
    useVideoStore.getState().appendLog('frame=50 fps=30');

    expect(renderCount).toBe(initialRenders);
  });

  it('matches evaluateTimelineAtPlayhead and computes O(1) constant-membership windows', () => {
    const tracks: Track[] = [
      { id: 'v1', label: 'Video 1', type: 'video', muted: false, solo: false, locked: false, visible: true, height: 64 },
      { id: 'a1', label: 'Audio 1', type: 'audio', muted: false, solo: false, locked: false, visible: true, height: 48 },
    ];
    const mediaFiles: MediaFile[] = [
      { id: 'm1', name: 'clip1.mp4', file: new File(['a'], 'clip1.mp4', { type: 'video/mp4' }), url: 'blob:1', type: 'video', duration: 10, width: 1280, height: 720, size: 1024, addedAt: 1 },
      { id: 'm2', name: 'bgm.mp3', file: new File(['b'], 'bgm.mp3', { type: 'audio/mpeg' }), url: 'blob:2', type: 'audio', duration: 20, width: 0, height: 0, size: 512, addedAt: 2 },
    ];
    const clips: Record<string, Clip> = {
      c1: {
        id: 'c1', trackId: 'v1', sourceFileId: 'm1', sourceFileName: 'clip1.mp4', label: 'Clip 1', type: 'video',
        startOnTimeline: 0, duration: 5, trimStart: 0, trimEnd: 5, speed: 1, volume: 1, opacity: 1,
        filters: [], fadeIn: 0, fadeOut: 0, color: '#3b82f6',
      },
      c2: {
        id: 'c2', trackId: 'v1', sourceFileId: 'm1', sourceFileName: 'clip1.mp4', label: 'Clip 2', type: 'video',
        startOnTimeline: 7, duration: 4, trimStart: 1, trimEnd: 5, speed: 1, volume: 1, opacity: 1,
        filters: [], fadeIn: 0, fadeOut: 0, color: '#3b82f6',
      },
      c3: {
        id: 'c3', trackId: 'a1', sourceFileId: 'm2', sourceFileName: 'bgm.mp3', label: 'Music', type: 'audio',
        startOnTimeline: 2, duration: 8, trimStart: 0, trimEnd: 8, speed: 1, volume: 0.8, opacity: 1,
        filters: [], fadeIn: 0, fadeOut: 0, color: '#10b981',
      },
    };

    const index = createTimelinePlaybackIndex(tracks, clips, mediaFiles);

    for (const t of [0, 1.5, 2, 3.5, 5, 6, 7.5, 10, 12]) {
      const fromIndex = evaluateTimelineFromIndex(index, t);
      const direct = evaluateTimelineAtPlayhead(tracks, clips, mediaFiles, t);
      expect(fromIndex.allActiveClips.map((c) => c.clip.id)).toEqual(
        direct.allActiveClips.map((c) => c.clip.id),
      );
      expect(fromIndex.visualClips.map((c) => c.sourceTime)).toEqual(
        direct.visualClips.map((c) => c.sourceTime),
      );
      expect(fromIndex.audioClips.map((c) => c.sourceTime)).toEqual(
        direct.audioClips.map((c) => c.sourceTime),
      );
    }

    const winMid = getActiveClipWindow(index, 3.0);
    expect(winMid.signature).toBe('c1,c3');
    expect(winMid.windowStart).toBe(2);
    expect(winMid.windowEnd).toBe(5);

    const winGap = getActiveClipWindow(index, 6.0);
    expect(winGap.signature).toBe('c3');
    expect(winGap.windowStart).toBe(5);
    expect(winGap.windowEnd).toBe(7);
  });
});

describe('Wave 7: WCAG 2.2 AA Form ARIA Error Identification', () => {
  beforeEach(() => {
    useVideoStore.getState().clearFile();
  });

  it('links aria-invalid and aria-describedby to role="alert" in FileDropZone on rejected files', () => {
    const { container } = render(<FileDropZone accept="video/*" />);
    const fileInput = container.querySelector('input[type="file"]') as HTMLInputElement;
    const badFile = new File(['hello'], 'notes.txt', { type: 'text/plain' });

    fireEvent.change(fileInput, { target: { files: [badFile] } });

    const alert = screen.getByRole('alert');
    expect(alert.id).toBeTruthy();

    const triggerBtn = screen.getByRole('button', { name: /Choose Video/i });
    expect(triggerBtn).toHaveAttribute('aria-invalid', 'true');
    expect(triggerBtn).toHaveAttribute('aria-describedby', alert.id);
  });

  it('links aria-invalid and aria-describedby to role="alert" in MediaImportModal for invalid URLs', async () => {
    render(
      <MemoryRouter>
        <MediaImportModal open onOpenChange={() => {}} />
      </MemoryRouter>,
    );

    const linkTab = screen.getByRole('tab', { name: /Video \/ YouTube Link/i });
    fireEvent.mouseDown(linkTab, { button: 0 });
    fireEvent.click(linkTab);

    const urlInput = await screen.findByLabelText(/YouTube URL or Direct Video\/Audio URL/i);
    fireEvent.change(urlInput, { target: { value: 'javascript:alert(1)' } });
    fireEvent.click(screen.getByRole('button', { name: /^Import$/i }));

    await waitFor(() => {
      const alert = screen.getByRole('alert');
      expect(alert.id).toBeTruthy();
      expect(urlInput).toHaveAttribute('aria-invalid', 'true');
      expect(urlInput).toHaveAttribute('aria-describedby', alert.id);
    });
  });

  it('links aria-invalid and aria-describedby to role="alert" in ResizeTool for out-of-range dimensions', () => {
    const dummyFile = new File(['v'], 'demo.mp4', { type: 'video/mp4' });
    useVideoStore.getState().setFile(dummyFile, {
      url: 'blob:demo',
      duration: 5,
      width: 1280,
      height: 720,
      size: 1024,
      name: 'demo.mp4',
    });

    render(
      <MemoryRouter>
        <ResizeTool />
      </MemoryRouter>,
    );

    const widthInput = screen.getByLabelText(/Width \(px\)/i);
    fireEvent.change(widthInput, { target: { value: '10' } });

    const alert = screen.getByRole('alert');
    expect(alert).toHaveTextContent(/between 64 and 7680/i);
    expect(widthInput).toHaveAttribute('aria-invalid', 'true');
    expect(widthInput).toHaveAttribute('aria-describedby', alert.id);
  });

  it('links aria-invalid and aria-describedby in BatchExportModal when all platforms are deselected', () => {
    render(<BatchExportModal onClose={() => {}} />);

    // Default has 'youtube' selected; clicking it deselects all platforms
    fireEvent.click(screen.getByRole('button', { name: /YouTube/i }));

    const alert = screen.getByRole('alert');
    expect(alert).toHaveTextContent(/Select at least one export platform/i);
    const group = screen.getByRole('group', { name: /Export platforms/i });
    expect(group).toHaveAttribute('aria-invalid', 'true');
    expect(group).toHaveAttribute('aria-describedby', alert.id);
  });
});

describe('Wave 7: Deterministic Sitemap & CI/CD Hardening', () => {
  it('resolves deterministic lastmod from SOURCE_DATE_EPOCH and emits identical XML across calls', () => {
    const date = resolveDeterministicLastmod(ROOT_DIR, { SOURCE_DATE_EPOCH: '1767225600' });
    expect(date).toBe('2026-01-01');

    const routes = [
      { path: '/', changefreq: 'weekly', priority: '1.0' },
      { path: '/tools', changefreq: 'weekly', priority: '0.9' },
    ];
    const xml1 = generateSitemapXml('https://clipsafe-edit.vercel.app', routes, date);
    const xml2 = generateSitemapXml('https://clipsafe-edit.vercel.app', routes, date);
    expect(xml1).toBe(xml2);
    expect(xml1).toContain('<lastmod>2026-01-01</lastmod>');
  });

  it('pins Node 22 via .nvmrc, hardens CI & Dependabot, and marks package.json private', () => {
    const nvmrc = fs.readFileSync(path.join(ROOT_DIR, '.nvmrc'), 'utf8').trim();
    expect(nvmrc).toBe('22');

    const ci = fs.readFileSync(path.join(ROOT_DIR, '.github/workflows/ci.yml'), 'utf8');
    expect(ci).toContain("node-version-file: '.nvmrc'");
    expect(ci).toContain('timeout-minutes: 15');
    expect(ci).toContain('concurrency:');
    expect(ci.indexOf('npm run build')).toBeLessThan(ci.indexOf('npm test'));

    const dependabot = fs.readFileSync(path.join(ROOT_DIR, '.github/dependabot.yml'), 'utf8');
    expect(dependabot).toContain('package-ecosystem: "npm"');
    expect(dependabot).toContain('package-ecosystem: "github-actions"');

    const pkg = JSON.parse(fs.readFileSync(path.join(ROOT_DIR, 'package.json'), 'utf8'));
    expect(pkg.private).toBe(true);
  });
});
