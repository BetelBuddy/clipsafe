import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { describe, it, expect, beforeEach, vi } from 'vitest';
import { render, act } from '@testing-library/react';
import { TooltipProvider } from '@/components/ui/tooltip';
import { computeClipAudioFadeMultiplier } from '@/lib/previewEngine';
import {
  classifyBrowserFetchError,
  recordCspViolationForTest,
  clearCspViolationsForTest,
} from '@/lib/videoLink/fetchDiagnostics';
import { LocalWhisperClient, type WorkerLike } from '@/lib/videoLink/localWhisper';
import { ClipKeyframeDiamonds } from '@/components/editor/KeyframeTimeline';
import * as PreviewPlayerModule from '@/components/editor/PreviewPlayer';
import { useEditorStore, type Clip, type MediaFile, type Track } from '@/stores/editorStore';
import { useKeyframeStore } from '@/stores/keyframeStore';
import { runFFmpegSession } from '@/lib/ffmpeg';

if (typeof globalThis.ResizeObserver === 'undefined') {
  globalThis.ResizeObserver = class ResizeObserver {
    observe() {}
    unobserve() {}
    disconnect() {}
  };
}
Object.defineProperty(HTMLMediaElement.prototype, 'pause', {
  configurable: true,
  value: vi.fn(),
});
Object.defineProperty(HTMLMediaElement.prototype, 'play', {
  configurable: true,
  value: vi.fn().mockResolvedValue(undefined),
});

describe('Wave 5: fetchDiagnostics CSP/CORS/offline classifier', () => {
  beforeEach(() => {
    clearCspViolationsForTest();
  });

  it('classifies AbortError as aborted', () => {
    const abortErr = new Error('Aborted');
    abortErr.name = 'AbortError';
    const res = classifyBrowserFetchError(abortErr, 'https://example.com/a.mp4');
    expect(res.kind).toBe('aborted');
    expect(res.recoverable).toBe(false);
  });

  it('classifies TypeError with a matching CSP violation as csp', () => {
    recordCspViolationForTest('https://blocked.example.org/video.mp4', 'connect-src');
    const res = classifyBrowserFetchError(
      new TypeError('Failed to fetch'),
      'https://blocked.example.org/video.mp4',
      'this media URL',
    );
    expect(res.kind).toBe('csp');
    expect(res.message).toContain('Content Security Policy');
  });

  it('classifies TypeError without CSP violation as cors', () => {
    const res = classifyBrowserFetchError(
      new TypeError('Failed to fetch'),
      'https://remote.example.org/video.mp4',
      'this media URL',
    );
    expect(res.kind).toBe('cors');
    expect(res.message).toContain('CORS');
  });
});

describe('Wave 5: computeClipAudioFadeMultiplier', () => {
  const clip = {
    startOnTimeline: 10,
    duration: 10,
    fadeIn: 2,
    fadeOut: 2,
  };

  it('ramps fadeIn linearly from 0 to 1', () => {
    expect(computeClipAudioFadeMultiplier(clip, 10)).toBe(0);
    expect(computeClipAudioFadeMultiplier(clip, 11)).toBeCloseTo(0.5);
    expect(computeClipAudioFadeMultiplier(clip, 12)).toBe(1);
  });

  it('holds 1.0 in the body and ramps fadeOut down to 0', () => {
    expect(computeClipAudioFadeMultiplier(clip, 15)).toBe(1);
    expect(computeClipAudioFadeMultiplier(clip, 19)).toBeCloseTo(0.5);
    expect(computeClipAudioFadeMultiplier(clip, 20)).toBe(0);
  });

  it('clamps strictly to [0, 1] outside clip range', () => {
    expect(computeClipAudioFadeMultiplier(clip, 9.5)).toBe(0);
    expect(computeClipAudioFadeMultiplier(clip, 20.5)).toBe(0);
  });
});

describe('Wave 5: ClipKeyframeDiamonds offset positioning', () => {
  beforeEach(() => {
    useKeyframeStore.setState({ keyframes: [], selectedKeyframeId: null });
  });

  it('positions markers relative to clipStart and skips out-of-range markers', () => {
    useKeyframeStore.setState({
      keyframes: [
        { id: 'kf-before', clipId: 'c1', property: 'opacity', time: 4, value: 0.2, easing: 'linear' },
        { id: 'kf-inside', clipId: 'c1', property: 'opacity', time: 12, value: 0.5, easing: 'linear' },
        { id: 'kf-after', clipId: 'c1', property: 'opacity', time: 25, value: 0.8, easing: 'linear' },
      ],
      selectedKeyframeId: null,
    });

    const { container } = render(
      <ClipKeyframeDiamonds clipId="c1" clipStart={10} clipDuration={6} zoom={50} />,
    );

    const buttons = container.querySelectorAll('button');
    expect(buttons).toHaveLength(1);
    // (12 - 10) * 50 = 100px
    expect((buttons[0] as HTMLElement).style.left).toBe('100px');
  });
});

describe('Wave 5: PreviewPlayer imperative visual effects, audio fades & keyframe sync', () => {
  beforeEach(() => {
    useKeyframeStore.setState({ keyframes: [], selectedKeyframeId: null });
  });

  it('applies imperative keyframe opacity, audio fade volume, and updates paused canvas on keyframe mutation with 0 re-renders', () => {
    const media: MediaFile = {
      id: 'm1',
      file: new File(['video'], 'clip.mp4', { type: 'video/mp4' }),
      url: 'blob:clip-mp4',
      name: 'clip.mp4',
      duration: 10,
      width: 1920,
      height: 1080,
      size: 1000,
      type: 'video',
      addedAt: 1000,
    };
    const track: Track = {
      id: 'v1',
      type: 'video',
      label: 'V1',
      muted: false,
      locked: false,
      height: 64,
    };
    const clip: Clip = {
      id: 'c1',
      trackId: 'v1',
      sourceFileId: 'm1',
      sourceFileName: 'clip.mp4',
      startOnTimeline: 0,
      trimStart: 0,
      trimEnd: 10,
      duration: 10,
      filters: [{ id: 'f-vig', type: 'vignette', params: { intensity: 0.6 } }],
      color: 'hsl(210 100% 56%)',
      label: 'Clip 1',
      opacity: 1,
      volume: 1,
      speed: 1,
      fadeIn: 2,
      fadeOut: 2,
    };

    useEditorStore.setState({
      mediaFiles: [media],
      tracks: [track],
      clips: { c1: clip },
      playhead: 1,
      isPlaying: false,
      playbackRate: 1,
      selection: [],
    });

    const previewSpy = vi.spyOn(PreviewPlayerModule, 'PreviewPlayer');
    const { container } = render(
      <TooltipProvider>
        <PreviewPlayerModule.PreviewPlayer />
      </TooltipProvider>,
    );

    const video = container.querySelector('video') as HTMLVideoElement;
    expect(video).not.toBeNull();
    // At t=1s with fadeIn=2s, volume should be 0.5
    expect(video.volume).toBeCloseTo(0.5);

    const callsBefore = previewSpy.mock.calls.length;

    // Mutate keyframe store while paused — canvas should update imperatively with 0 React re-renders
    act(() => {
      useKeyframeStore.getState().addKeyframe({
        clipId: 'c1',
        property: 'opacity',
        time: 1,
        value: 0.35,
        easing: 'linear',
      });
    });

    expect(video.style.opacity).toBe('0.35');
    expect(previewSpy.mock.calls.length - callsBefore).toBe(0);
  });
});

describe('Wave 5: LocalWhisperClient zero-copy transfer & phase progress', () => {
  it('transfers audio.buffer zero-copy and forwards progress phase', async () => {
    const postMessageSpy = vi.fn();
    let messageHandler: ((ev: MessageEvent) => void) | null = null;

    const fakeWorker: WorkerLike = {
      postMessage: (msg, transfer) => {
        postMessageSpy(msg, transfer);
        const req = msg as { requestId: string };
        setTimeout(() => {
          messageHandler?.({
            data: {
              type: 'progress',
              phase: 'downloading',
              status: 'Downloading model (42%)...',
              progress: 42,
              loaded: 420,
              total: 1000,
            },
          } as MessageEvent);
          messageHandler?.({
            data: {
              type: 'result',
              requestId: req.requestId,
              text: 'Hello world',
              chunks: [{ text: 'Hello world', timestamp: [0, 1.5] }],
            },
          } as MessageEvent);
        }, 0);
      },
      terminate: vi.fn(),
      addEventListener: (type, listener) => {
        if (type === 'message') messageHandler = listener as (ev: MessageEvent) => void;
      },
      removeEventListener: vi.fn(),
    };

    const client = new LocalWhisperClient(() => fakeWorker);
    const audio = new Float32Array([0.1, 0.2, 0.3, 0.4]);
    const buf = audio.buffer;
    const progressEvents: Array<{ phase?: string; progress: number }> = [];

    const res = await client.transcribeAudio({
      audio,
      modelId: 'onnx-community/whisper-tiny.en',
      device: 'wasm',
      onProgress: (ev) => progressEvents.push({ phase: ev.phase, progress: ev.progress }),
    });

    expect(postMessageSpy).toHaveBeenCalledTimes(1);
    expect(postMessageSpy.mock.calls[0][1]).toEqual([buf]);
    expect(progressEvents).toContainEqual({ phase: 'downloading', progress: 42 });
    expect(res.segments).toHaveLength(1);
    expect(res.segments[0].text).toBe('Hello world');
  });
});

describe('Wave 5: runFFmpegSession AbortSignal support', () => {
  it('returns cancelled immediately when signal is already aborted', async () => {
    const controller = new AbortController();
    controller.abort();
    const task = vi.fn();
    const res = await runFFmpegSession({ showOverlay: false, signal: controller.signal }, task);
    expect(res.status).toBe('cancelled');
    expect(task).not.toHaveBeenCalled();
  });
});

describe('Wave 5: sync-onnx-runtime script & pnpm non-hoisted resolution', () => {
  const repoRoot = path.resolve(__dirname, '../..');

  it('runs tools/sync-onnx-runtime.mjs and populates public/onnx/ with expected runtime files', () => {
    const scriptPath = path.join(repoRoot, 'tools/sync-onnx-runtime.mjs');
    const output = execFileSync(process.execPath, [scriptPath], {
      cwd: repoRoot,
      encoding: 'utf8',
    });

    expect(output).toContain('[sync-onnx-runtime] Copied');

    const onnxDir = path.join(repoRoot, 'public/onnx');
    expect(fs.existsSync(onnxDir)).toBe(true);

    const files = fs.readdirSync(onnxDir);
    const pattern = /^ort-wasm-simd-threaded(?:\.(?:jsep|jspi|asyncify))?\.(?:mjs|wasm)$/;
    const matching = files.filter((f) => pattern.test(f));

    expect(matching.length).toBeGreaterThanOrEqual(2);
    expect(matching.some((f) => f.endsWith('.mjs'))).toBe(true);
    expect(matching.some((f) => f.endsWith('.wasm'))).toBe(true);
  });

  it('resolves transitive onnxruntime-web in a strict non-hoisted pnpm symlink layout', () => {
    const tmpRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'clipsafe-pnpm-onnx-'));
    try {
      fs.writeFileSync(path.join(tmpRoot, 'package.json'), JSON.stringify({ name: 'test-pnpm' }));

      const pnpmNodeModules = path.join(
        tmpRoot,
        'node_modules/.pnpm/@huggingface+transformers@4.3.2/node_modules',
      );
      const transformersRealDir = path.join(pnpmNodeModules, '@huggingface/transformers');
      const onnxRealDir = path.join(
        tmpRoot,
        'node_modules/.pnpm/onnxruntime-web@1.31.0/node_modules/onnxruntime-web',
      );

      fs.mkdirSync(path.join(transformersRealDir, 'dist'), { recursive: true });
      fs.writeFileSync(
        path.join(transformersRealDir, 'package.json'),
        JSON.stringify({
          name: '@huggingface/transformers',
          exports: { node: { require: { default: './dist/transformers.node.cjs' } } },
        }),
      );
      fs.writeFileSync(path.join(transformersRealDir, 'dist/transformers.node.cjs'), '');

      fs.mkdirSync(path.join(onnxRealDir, 'dist'), { recursive: true });
      fs.writeFileSync(
        path.join(onnxRealDir, 'package.json'),
        JSON.stringify({
          name: 'onnxruntime-web',
          exports: { '.': { node: { require: './dist/ort.node.min.js' } } },
        }),
      );
      fs.writeFileSync(path.join(onnxRealDir, 'dist/ort.node.min.js'), '');
      fs.writeFileSync(path.join(onnxRealDir, 'dist/ort-wasm-simd-threaded.mjs'), '');
      fs.writeFileSync(path.join(onnxRealDir, 'dist/ort-wasm-simd-threaded.wasm'), '');

      // Symlink onnxruntime-web ONLY inside .pnpm/@huggingface+transformers.../node_modules (NOT hoisted!)
      fs.symlinkSync(onnxRealDir, path.join(pnpmNodeModules, 'onnxruntime-web'), 'dir');

      // Symlink direct dependency @huggingface/transformers at root node_modules
      fs.mkdirSync(path.join(tmpRoot, 'node_modules/@huggingface'), { recursive: true });
      fs.symlinkSync(
        transformersRealDir,
        path.join(tmpRoot, 'node_modules/@huggingface/transformers'),
        'dir',
      );

      expect(fs.existsSync(path.join(tmpRoot, 'node_modules/onnxruntime-web'))).toBe(false);

      const scriptPath = path.join(repoRoot, 'tools/sync-onnx-runtime.mjs');
      const resolved = execFileSync(
        process.execPath,
        [
          '--input-type=module',
          '-e',
          'import { pathToFileURL } from "node:url"; const { resolveOnnxDistDir } = await import(pathToFileURL(process.env.ONNX_SCRIPT_PATH).href); console.log(resolveOnnxDistDir(process.env.ONNX_TMP_ROOT));',
        ],
        {
          cwd: repoRoot,
          encoding: 'utf8',
          env: {
            ...process.env,
            ONNX_SCRIPT_PATH: scriptPath,
            ONNX_TMP_ROOT: tmpRoot,
          },
        },
      ).trim();

      expect(fs.realpathSync(resolved)).toBe(fs.realpathSync(path.join(onnxRealDir, 'dist')));
    } finally {
      fs.rmSync(tmpRoot, { recursive: true, force: true });
    }
  });
});
