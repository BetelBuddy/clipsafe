import { beforeEach, describe, expect, it } from 'vitest';
import { clampClipSpeed, MAX_CLIP_SPEED, MIN_CLIP_SPEED } from '@/lib/clipSpeed';
import { executeToolCall } from '@/lib/ai';
import { buildExportArgs, getExportSummary } from '@/lib/exportPipeline';
import { DEFAULT_CAPTION_STYLE } from '@/lib/captionStyles';
import { useEditorStore, type Clip } from '@/stores/editorStore';

function makeClip(overrides: Partial<Clip> = {}): Clip {
  return {
    id: 'clip-1',
    trackId: 'v1',
    sourceFileId: 'media-1',
    sourceFileName: 'sample.mp4',
    startOnTimeline: 0,
    trimStart: 0,
    trimEnd: 10,
    duration: 10,
    filters: [],
    color: 'hsl(210 100% 56%)',
    label: 'sample',
    opacity: 1,
    volume: 1,
    speed: 1,
    ...overrides,
  };
}

describe('clampClipSpeed', () => {
  it('returns 1 for non-finite, non-positive, and non-numeric values', () => {
    expect(clampClipSpeed(0)).toBe(1);
    expect(clampClipSpeed(-1)).toBe(1);
    expect(clampClipSpeed(-0.25)).toBe(1);
    expect(clampClipSpeed(NaN)).toBe(1);
    expect(clampClipSpeed(Infinity)).toBe(1);
    expect(clampClipSpeed(-Infinity)).toBe(1);
    expect(clampClipSpeed('2')).toBe(1);
    expect(clampClipSpeed('fast')).toBe(1);
    expect(clampClipSpeed(null)).toBe(1);
    expect(clampClipSpeed(undefined)).toBe(1);
    expect(clampClipSpeed({})).toBe(1);
  });

  it('clamps positive finite numbers to [0.25, 4.0]', () => {
    expect(clampClipSpeed(0.01)).toBe(MIN_CLIP_SPEED);
    expect(clampClipSpeed(0.25)).toBe(0.25);
    expect(clampClipSpeed(0.5)).toBe(0.5);
    expect(clampClipSpeed(1)).toBe(1);
    expect(clampClipSpeed(2)).toBe(2);
    expect(clampClipSpeed(4)).toBe(4);
    expect(clampClipSpeed(10)).toBe(MAX_CLIP_SPEED);
  });
});

describe('editorStore speed clamping', () => {
  const clipId = 'clip-1';

  beforeEach(() => {
    useEditorStore.setState({
      clips: { [clipId]: makeClip({ id: clipId, speed: 1 }) },
      selection: [clipId],
      history: [],
      historyIndex: -1,
    });
  });

  it('clamps invalid and out-of-range speeds in setClipSpeed', () => {
    const store = useEditorStore.getState();

    for (const invalid of [0, -1, NaN, Infinity, -Infinity]) {
      store.setClipSpeed(clipId, invalid);
      expect(useEditorStore.getState().clips[clipId].speed).toBe(1);
    }

    store.setClipSpeed(clipId, 0.1);
    expect(useEditorStore.getState().clips[clipId].speed).toBe(0.25);

    store.setClipSpeed(clipId, 0.25);
    expect(useEditorStore.getState().clips[clipId].speed).toBe(0.25);

    store.setClipSpeed(clipId, 4);
    expect(useEditorStore.getState().clips[clipId].speed).toBe(4);

    store.setClipSpeed(clipId, 10);
    expect(useEditorStore.getState().clips[clipId].speed).toBe(4);
  });

  it('sanitizes speed in addClip and updateClip', () => {
    const store = useEditorStore.getState();
    store.addClip(makeClip({ id: 'clip-bad', speed: 0 }));
    expect(useEditorStore.getState().clips['clip-bad'].speed).toBe(1);

    store.updateClip(clipId, { speed: -5 });
    expect(useEditorStore.getState().clips[clipId].speed).toBe(1);

    store.updateClip(clipId, { speed: 100 });
    expect(useEditorStore.getState().clips[clipId].speed).toBe(4);
  });
});

describe('executeToolCall change_speed validation', () => {
  const clipId = 'clip-1';

  beforeEach(() => {
    useEditorStore.setState({
      clips: { [clipId]: makeClip({ id: clipId, speed: 1.5 }) },
      selection: [clipId],
      history: [],
      historyIndex: -1,
    });
  });

  it('rejects non-finite, non-positive, and non-numeric speed arguments without mutating clip state', () => {
    const invalidInputs: unknown[] = [0, -1, NaN, Infinity, -Infinity, '2', 'fast', null, undefined];

    for (const speed of invalidInputs) {
      const result = executeToolCall('change_speed', { speed });
      expect(result.ok).toBe(false);
      expect(result.message).toMatch(/Invalid speed/i);
      expect(useEditorStore.getState().clips[clipId].speed).toBe(1.5);
    }
  });

  it('accepts valid boundary speeds and clamps out-of-range positive finite speeds', () => {
    expect(executeToolCall('change_speed', { speed: 0.25 })).toMatchObject({ ok: true, message: 'Set speed of "sample" to 0.25x' });
    expect(useEditorStore.getState().clips[clipId].speed).toBe(0.25);

    expect(executeToolCall('change_speed', { speed: 4 })).toMatchObject({ ok: true, message: 'Set speed of "sample" to 4x' });
    expect(useEditorStore.getState().clips[clipId].speed).toBe(4);

    expect(executeToolCall('change_speed', { speed: 0.1 })).toMatchObject({ ok: true, message: 'Set speed of "sample" to 0.25x' });
    expect(useEditorStore.getState().clips[clipId].speed).toBe(0.25);

    expect(executeToolCall('change_speed', { speed: 12 })).toMatchObject({ ok: true, message: 'Set speed of "sample" to 4x' });
    expect(useEditorStore.getState().clips[clipId].speed).toBe(4);
  });
});

describe('buildExportArgs speed guards', () => {
  function runExport(clip: Clip) {
    return buildExportArgs({
      clips: [clip],
      format: 'mp4',
      quality: 'medium',
      resolution: 'original',
      burnCaptions: false,
      captions: [],
      captionStyle: DEFAULT_CAPTION_STYLE,
      mediaDuration: 10,
    });
  }

  it('terminates quickly and omits invalid speed filters for malformed clip speeds', () => {
    for (const badSpeed of [0, -1, NaN, Infinity, -Infinity]) {
      const { args } = runExport(makeClip({ speed: badSpeed }));
      expect(args).not.toContain('-vf');
      expect(args).not.toContain('-af');
      expect(args.join(' ')).not.toContain('PTS/0');
      expect(args.join(' ')).not.toContain('PTS/NaN');
      expect(args.join(' ')).not.toContain('PTS/Infinity');
      expect(getExportSummary({
        clips: [makeClip({ speed: badSpeed })],
        format: 'mp4',
        quality: 'medium',
        resolution: 'original',
        burnCaptions: false,
        captions: [],
        captionStyle: DEFAULT_CAPTION_STYLE,
        mediaDuration: 10,
      })).not.toContain(`${badSpeed}x speed`);
    }
  });

  it('preserves exact setpts and bounded atempo chains for valid speeds 0.25x and 4x', () => {
    const slow = runExport(makeClip({ speed: 0.25 }));
    expect(slow.args[slow.args.indexOf('-vf') + 1]).toBe('setpts=PTS/0.25');
    expect(slow.args[slow.args.indexOf('-af') + 1]).toBe('atempo=0.5,atempo=0.5000');

    const fast = runExport(makeClip({ speed: 4 }));
    expect(fast.args[fast.args.indexOf('-vf') + 1]).toBe('setpts=PTS/4');
    expect(fast.args[fast.args.indexOf('-af') + 1]).toBe('atempo=2.0,atempo=2.0000');

    const half = runExport(makeClip({ speed: 0.5 }));
    expect(half.args[half.args.indexOf('-vf') + 1]).toBe('setpts=PTS/0.5');
    expect(half.args[half.args.indexOf('-af') + 1]).toBe('atempo=0.5000');

    const double = runExport(makeClip({ speed: 2 }));
    expect(double.args[double.args.indexOf('-vf') + 1]).toBe('setpts=PTS/2');
    expect(double.args[double.args.indexOf('-af') + 1]).toBe('atempo=2.0000');
  });

  it('handles the AI change_speed(0) -> buildExportArgs reproduction safely without hanging or OOM', () => {
    const clipId = 'repro-clip';
    useEditorStore.setState({
      clips: { [clipId]: makeClip({ id: clipId, speed: 1 }) },
      selection: [clipId],
    });

    const result = executeToolCall('change_speed', { speed: 0 });
    expect(result.ok).toBe(false);
    expect(result.message).toMatch(/Invalid speed/i);

    const clip = useEditorStore.getState().clips[clipId];
    expect(clip.speed).toBe(1);

    const { args } = buildExportArgs({
      clips: [clip],
      format: 'mp4',
      quality: 'medium',
      resolution: 'original',
      burnCaptions: false,
      captions: [],
      captionStyle: DEFAULT_CAPTION_STYLE,
      mediaDuration: 10,
    });

    expect(args).toContain('-i');
    expect(args).toContain('output.mp4');
    expect(args).not.toContain('-vf');
    expect(args).not.toContain('-af');
  });
});
