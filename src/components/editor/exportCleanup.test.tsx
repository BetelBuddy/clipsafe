import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, fireEvent, waitFor } from '@testing-library/react';
import { ExportModal } from '@/components/editor/ExportModal';
import { BatchExportModal } from '@/components/editor/BatchExportModal';
import { useEditorStore } from '@/stores/editorStore';
import { useCaptionsStore } from '@/stores/captionsStore';
import * as ffmpegModule from '@/lib/ffmpeg';

const mockFFmpeg = {
  createDir: vi.fn(),
  writeFile: vi.fn(),
  exec: vi.fn(),
  readFile: vi.fn(),
  deleteFile: vi.fn(),
};

vi.mock('@/lib/ffmpeg', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/lib/ffmpeg')>();
  return {
    ...actual,
    loadFFmpeg: vi.fn(async () => mockFFmpeg),
    runFFmpegSession: vi.fn(async (_opts, task) => {
      const tracked = new Set<string>();
      const controller = new AbortController();
      try {
        const data = await task({
          ffmpeg: mockFFmpeg,
          signal: controller.signal,
          trackFile: (name: string) => {
            tracked.add(name);
          },
          exec: async (args: string[]) => {
            await mockFFmpeg.exec(args);
          },
        });
        return { status: 'success', data };
      } catch (err) {
        return {
          status: 'error',
          error: {
            code: 'EXEC_FAILED',
            title: 'Export failed',
            message: err instanceof Error ? err.message : String(err),
            suggestions: [],
            technicalLogs: [],
            rawError: err instanceof Error ? err.message : String(err),
          },
        };
      } finally {
        for (const name of tracked) {
          try {
            await mockFFmpeg.deleteFile(name);
          } catch {
            // ignore cleanup errors
          }
        }
      }
    }),
    fetchFile: vi.fn(async () => new Uint8Array([1, 2, 3])),
    triggerDownload: vi.fn(),
    ensureCaptionFont: vi.fn(async () => true),
  };
});

function seedStores() {
  const file = new File(['dummy'], 'test.mp4', { type: 'video/mp4' });
  useEditorStore.setState({
    mediaFiles: [
      {
        id: 'media-1',
        file,
        url: 'blob:test',
        name: 'test.mp4',
        duration: 10,
        width: 1280,
        height: 720,
        size: 100,
        type: 'video',
        addedAt: 0,
      },
    ],
    clips: {
      'clip-1': {
        id: 'clip-1',
        trackId: 'v1',
        sourceFileId: 'media-1',
        sourceFileName: 'test.mp4',
        startOnTimeline: 0,
        trimStart: 0,
        trimEnd: 10,
        duration: 10,
        filters: [],
        color: '#fff',
        label: 'test',
        opacity: 1,
        volume: 1,
        speed: 1,
      },
    },
  });

  useCaptionsStore.setState({
    segments: [
      {
        id: 'seg-1',
        speaker: 'Speaker 1',
        start: 0,
        end: 2,
        words: [
          { id: 'w1', text: 'Hello', start: 0, end: 1, confidence: 1, type: 'word', deleted: false },
          { id: 'w2', text: 'world', start: 1, end: 2, confidence: 1, type: 'word', deleted: false },
        ],
      },
    ],
  });
}

describe('Export modals ASS virtual file lifecycle & cleanup', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    seedStores();
    mockFFmpeg.writeFile.mockResolvedValue(true);
    mockFFmpeg.exec.mockResolvedValue(0);
    mockFFmpeg.readFile.mockResolvedValue(new Uint8Array([0, 1, 2]));
    mockFFmpeg.deleteFile.mockResolvedValue(true);
    globalThis.URL.createObjectURL = vi.fn(() => 'blob:mock');
  });

  it('ExportModal stages captions.ass before exec and deletes it on success', async () => {
    const { getByRole } = render(<ExportModal onClose={vi.fn()} />);
    fireEvent.click(getByRole('button', { name: /^Export(\s+MP4)?$/i }));

    await waitFor(() => {
      expect(mockFFmpeg.deleteFile).toHaveBeenCalledWith('captions.ass');
    });

    expect(ffmpegModule.ensureCaptionFont).toHaveBeenCalledTimes(1);
    expect(mockFFmpeg.writeFile).toHaveBeenCalledWith('captions.ass', expect.stringContaining('[Events]'));
    expect(mockFFmpeg.exec).toHaveBeenCalledWith(
      expect.arrayContaining(['-vf', expect.stringContaining('ass=captions.ass')]),
    );
    expect(mockFFmpeg.deleteFile).toHaveBeenCalledWith('input');
    expect(mockFFmpeg.deleteFile).toHaveBeenCalledWith('output.mp4');
  });

  it('ExportModal deletes captions.ass even when ffmpeg.exec throws', async () => {
    const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
    mockFFmpeg.exec.mockRejectedValueOnce(new Error('exec failed'));

    const { getByRole } = render(<ExportModal onClose={vi.fn()} />);
    fireEvent.click(getByRole('button', { name: /^Export(\s+MP4)?$/i }));

    await waitFor(() => {
      expect(mockFFmpeg.deleteFile).toHaveBeenCalledWith('captions.ass');
    });

    expect(mockFFmpeg.deleteFile).toHaveBeenCalledWith('input');
    errorSpy.mockRestore();
  });

  it('BatchExportModal writes captions.ass once across multiple platforms and deletes it after the loop', async () => {
    const { getByText, getByRole } = render(<BatchExportModal onClose={vi.fn()} />);
    // YouTube is selected by default; select TikTok and Instagram as well (3 platforms)
    fireEvent.click(getByText('TikTok'));
    fireEvent.click(getByText('Instagram'));

    fireEvent.click(getByRole('button', { name: /Export 3 Formats/i }));

    await waitFor(() => {
      expect(mockFFmpeg.deleteFile).toHaveBeenCalledWith('captions.ass');
    });

    const assWrites = mockFFmpeg.writeFile.mock.calls.filter(([name]) => name === 'captions.ass');
    expect(assWrites).toHaveLength(1);
    expect(ffmpegModule.ensureCaptionFont).toHaveBeenCalledTimes(1);
    expect(mockFFmpeg.exec).toHaveBeenCalledTimes(3);
    expect(mockFFmpeg.deleteFile).toHaveBeenCalledWith('input');
  });

  it('BatchExportModal cleans up captions.ass even when a platform export fails', async () => {
    const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
    mockFFmpeg.exec.mockRejectedValueOnce(new Error('platform failed'));

    const { getByText, getByRole } = render(<BatchExportModal onClose={vi.fn()} />);
    fireEvent.click(getByText('TikTok'));
    fireEvent.click(getByRole('button', { name: /Export 2 Formats/i }));

    await waitFor(() => {
      expect(mockFFmpeg.deleteFile).toHaveBeenCalledWith('captions.ass');
    });

    const assWrites = mockFFmpeg.writeFile.mock.calls.filter(([name]) => name === 'captions.ass');
    expect(assWrites).toHaveLength(1);
    expect(mockFFmpeg.deleteFile).toHaveBeenCalledWith('input');
    errorSpy.mockRestore();
  });
});
