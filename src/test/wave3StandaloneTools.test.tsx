import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { FileDropZone } from '@/components/FileDropZone';
import MergeTool from '@/pages/MergeTool';
import {
  getSafeMediaExtension,
  isAcceptedVideoFile,
  partitionAcceptedFiles,
} from '@/lib/fileAccept';
import {
  buildSpeedArgs,
  buildResizeArgs,
  buildCropArgs,
} from '@/lib/standaloneToolBuilders';
import { useVideoStore } from '@/stores/videoStore';

const mockExec = vi.fn().mockResolvedValue(0);
const mockWriteFile = vi.fn().mockResolvedValue(undefined);
const mockReadFile = vi.fn().mockResolvedValue(new Uint8Array([1, 2, 3]));
const mockDeleteFile = vi.fn().mockResolvedValue(undefined);
const mockOn = vi.fn();
const mockOff = vi.fn();

vi.mock('@/lib/ffmpeg', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/lib/ffmpeg')>();
  return {
    ...actual,
    fetchFile: vi.fn(async () => new Uint8Array([0, 1, 2])),
    runFFmpegSession: vi.fn(async (_opts, work) => {
      await work({
        ffmpeg: {
          exec: mockExec,
          writeFile: mockWriteFile,
          readFile: mockReadFile,
          deleteFile: mockDeleteFile,
          on: mockOn,
          off: mockOff,
        },
        trackFile: vi.fn(),
        exec: mockExec,
      });
    }),
  };
});

function resetVideoStore() {
  useVideoStore.setState({
    file: null,
    fileUrl: null,
    fileDuration: 0,
    fileWidth: 0,
    fileHeight: 0,
    fileSize: 0,
    fileName: '',
    isProcessing: false,
    outputUrl: null,
    outputSize: 0,
    outputFileName: '',
  });
}

describe('Wave 3 Workstream 4: fileAccept helpers', () => {
  it('sanitizes container extensions safely and falls back to mp4 for unsafe or missing extensions', () => {
    expect(getSafeMediaExtension('clip.MKV')).toBe('mkv');
    expect(getSafeMediaExtension('recording.webm')).toBe('webm');
    expect(getSafeMediaExtension('no-extension')).toBe('mp4');
    expect(getSafeMediaExtension('evil.mp4;rm -rf')).toBe('mp4');
    expect(getSafeMediaExtension('weird.toolongext')).toBe('mp4');
  });

  it('accepts advertised video extensions when file.type is empty and rejects non-video files', () => {
    expect(isAcceptedVideoFile(new File(['a'], 'movie.mkv', { type: '' }))).toBe(true);
    expect(isAcceptedVideoFile(new File(['a'], 'stream.flv', { type: '' }))).toBe(true);
    expect(isAcceptedVideoFile(new File(['a'], 'clip.mov', { type: '' }))).toBe(true);
    expect(isAcceptedVideoFile(new File(['a'], 'notes.txt', { type: 'text/plain' }))).toBe(false);
    expect(isAcceptedVideoFile(new File(['a'], 'doc.pdf', { type: '' }))).toBe(false);

    const { accepted, rejected } = partitionAcceptedFiles(
      [
        new File(['a'], 'clip.mkv', { type: '' }),
        new File(['b'], 'readme.txt', { type: 'text/plain' }),
      ],
      'video/*',
    );
    expect(accepted.map((f) => f.name)).toEqual(['clip.mkv']);
    expect(rejected.map((f) => f.name)).toEqual(['readme.txt']);
  });
});

describe('Wave 3 Workstream 4: FileDropZone empty-MIME acceptance & inline role=alert', () => {
  beforeEach(() => {
    resetVideoStore();
    vi.restoreAllMocks();
    URL.createObjectURL = vi.fn(() => 'blob:mock-url');
  });

  it('accepts .mkv with empty MIME type via video.onerror fallback and surfaces role=alert on unsupported files', () => {
    const origCreateElement = document.createElement.bind(document);
    vi.spyOn(document, 'createElement').mockImplementation((tagName: string) => {
      const el = origCreateElement(tagName);
      if (tagName === 'video') {
        Object.defineProperty(el, 'src', {
          set() {
            (el as HTMLVideoElement).onerror?.(new Event('error'));
          },
        });
      }
      return el;
    });

    const onFileLoaded = vi.fn();
    const { container } = render(<FileDropZone onFileLoaded={onFileLoaded} />);
    const input = container.querySelector('input[type="file"]') as HTMLInputElement;

    // Unsupported file triggers inline role="alert"
    const txtFile = new File(['hello'], 'notes.txt', { type: 'text/plain' });
    fireEvent.change(input, { target: { files: [txtFile] } });
    const alert = screen.getByRole('alert');
    expect(alert.textContent).toContain('notes.txt');
    expect(onFileLoaded).not.toHaveBeenCalled();

    // Valid empty-MIME .mkv clears alert and loads into store via video.onerror fallback
    const mkvFile = new File(['video'], 'capture.mkv', { type: '' });
    fireEvent.change(input, { target: { files: [mkvFile] } });
    expect(screen.queryByRole('alert')).toBeNull();
    expect(onFileLoaded).toHaveBeenCalledWith(mkvFile);
    expect(useVideoStore.getState().fileName).toBe('capture.mkv');
  });
});

describe('Wave 3 Workstream 4: MergeTool container handling & error fallback', () => {
  beforeEach(() => {
    resetVideoStore();
    vi.restoreAllMocks();
    mockExec.mockClear();
    mockWriteFile.mockClear();
    URL.createObjectURL = vi.fn(() => 'blob:mock-merge');
  });

  it('accepts empty-MIME .mkv/.webm via video.onerror, preserves extensions, and uses filter_complex when containers differ', async () => {
    const origCreateElement = document.createElement.bind(document);
    vi.spyOn(document, 'createElement').mockImplementation((tagName: string) => {
      const el = origCreateElement(tagName);
      if (tagName === 'video') {
        Object.defineProperty(el, 'src', {
          set() {
            // Simulate browser unable to decode MKV/FLV metadata
            (el as HTMLVideoElement).onerror?.(new Event('error'));
          },
        });
      }
      return el;
    });

    const { container } = render(
      <MemoryRouter>
        <MergeTool />
      </MemoryRouter>,
    );
    const input = container.querySelector('input[type="file"]') as HTMLInputElement;

    const mkv = new File(['mkv'], 'clip1.mkv', { type: '' });
    const webm = new File(['webm'], 'clip2.webm', { type: '' });
    const bad = new File(['bad'], 'notes.txt', { type: 'text/plain' });

    fireEvent.change(input, { target: { files: [mkv, webm, bad] } });

    // Alert shown for rejected file while valid empty-MIME videos enter queue
    expect(screen.getByRole('alert').textContent).toContain('notes.txt');
    expect(await screen.findByText('clip1.mkv')).toBeInTheDocument();
    expect(screen.getByText('clip2.webm')).toBeInTheDocument();

    // Merge preserves sanitized container extensions and runs filter_complex concat
    const mergeBtn = screen.getByRole('button', { name: /Merge 2 Videos/i });
    fireEvent.click(mergeBtn);

    await waitFor(() => {
      expect(mockExec).toHaveBeenCalled();
    });

    const writtenNames = mockWriteFile.mock.calls.map((c) => c[0]);
    expect(writtenNames).toContain('input0.mkv');
    expect(writtenNames).toContain('input1.webm');

    const lastExecArgs = mockExec.mock.calls[mockExec.mock.calls.length - 1][0] as string[];
    expect(lastExecArgs).toContain('-filter_complex');
    expect(lastExecArgs).toContain('input0.mkv');
    expect(lastExecArgs).toContain('input1.webm');
  });
});

describe('Wave 3 Workstream 4: UtilitiesTool speed & ResizeTool even-dimension / crop clamping', () => {
  it('chains atempo=0.5,atempo=0.5 for 0.25x speed with separate -vf/-af and supports muted output', () => {
    const withAudio = buildSpeedArgs({
      speed: 0.25,
      muteAudio: false,
    });
    expect(withAudio.args).toContain('-vf');
    expect(withAudio.args).toContain('-af');
    const afIdx = withAudio.args.indexOf('-af');
    expect(withAudio.args[afIdx + 1]).toBe('atempo=0.5,atempo=0.5');

    const muted = buildSpeedArgs({
      speed: 0.25,
      muteAudio: true,
    });
    expect(muted.args).toContain('-vf');
    expect(muted.args).toContain('-an');
    expect(muted.args).not.toContain('-af');
  });

  it('enforces even dimensions, clamps crop bounds, and outputs yuv420p in ResizeTool builders', () => {
    const resized = buildResizeArgs({
      width: 641,
      height: 361,
      fitMode: 'pad',
    });
    const vfIdx = resized.args.indexOf('-vf');
    expect(resized.args[vfIdx + 1]).toContain('scale=642:362');
    expect(resized.args).toContain('-pix_fmt');
    expect(resized.args).toContain('yuv420p');

    const cropped = buildCropArgs({
      cropW: 2001,
      cropH: 1201,
      cropX: 500,
      cropY: 300,
      sourceWidth: 1920,
      sourceHeight: 1080,
    });
    const cropVfIdx = cropped.args.indexOf('-vf');
    expect(cropped.args[cropVfIdx + 1]).toContain('crop=1420:780:500:300');
    expect(cropped.args).toContain('-pix_fmt');
    expect(cropped.args).toContain('yuv420p');
  });
});
