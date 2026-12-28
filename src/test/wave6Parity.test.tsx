import { describe, it, expect, beforeEach, vi } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { useEditorStore, type Clip, type Track } from '@/stores/editorStore';
import { useCaptionsStore, type CaptionSegment } from '@/stores/captionsStore';
import { useAiStore } from '@/stores/aiStore';
import { mapWhisperSegmentsToCaptions, applyCaptionCutsToTimeline } from '@/lib/localCaptions';
import { calculateCropRegion, buildReframeCropArgs, toEvenDimension } from '@/lib/smartCrop';
import { buildExportArgs, filterClipsForExport } from '@/lib/exportPipeline';
import { executeToolCall } from '@/lib/ai';
import { DEFAULT_CAPTION_STYLE } from '@/lib/captionStyles';
import { PropertiesPanel } from '@/components/editor/PropertiesPanel';
import { TrackRow } from '@/components/editor/Timeline';
import { CaptionsPanel } from '@/components/editor/CaptionsPanel';
import { BatchExportModal } from '@/components/editor/BatchExportModal';
import { AiChat } from '@/components/ai/AiChat';

const mockTranscribeLocal = vi.fn();
vi.mock('@/lib/videoLink/localWhisper', () => ({
  WHISPER_MODELS: [
    { id: 'onnx-community/whisper-tiny', label: 'Whisper Tiny (Fast)', sizeLabel: '~40 MB', sizeMB: 40, multilingual: true },
    { id: 'onnx-community/whisper-base', label: 'Whisper Base (Balanced)', sizeLabel: '~75 MB', sizeMB: 75, multilingual: true },
  ],
  decodeAudioTo16kMono: vi.fn().mockResolvedValue(new Float32Array([0, 0.1, -0.1, 0])),
  LocalWhisperClient: class {
    transcribeAudio(...args: unknown[]) {
      return mockTranscribeLocal(...args);
    }
    terminate() {}
  },
}));

vi.mock('sonner', () => ({
  toast: {
    success: vi.fn(),
    error: vi.fn(),
    info: vi.fn(),
    warning: vi.fn(),
  },
}));

function makeClip(overrides: Partial<Clip> = {}): Clip {
  return {
    id: 'clip-1',
    trackId: 'v1',
    sourceFileId: 'media-1',
    sourceFileName: 'demo.mp4',
    label: 'Demo Clip',
    startOnTimeline: 0,
    duration: 10,
    trimStart: 0,
    trimEnd: 10,
    speed: 1,
    volume: 1,
    opacity: 1,
    filters: [],
    color: 'hsl(217 91% 60%)',
    type: 'video',
    ...overrides,
  };
}

function makeTracks(): Track[] {
  return [
    { id: 'v1', type: 'video', label: 'V1', muted: false, locked: false, visible: true, height: 56 },
    { id: 't1', type: 'text', label: 'T1', muted: false, locked: false, visible: true, height: 40 },
    { id: 'a1', type: 'audio', label: 'A1', muted: false, locked: false, visible: true, height: 48 },
  ];
}

describe('Wave 6: Local-First Whisper Auto-Captions', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    useCaptionsStore.getState().clear();
    useCaptionsStore.getState().resetCaptionStyle();
    useEditorStore.setState({
      tracks: makeTracks(),
      clips: { 'clip-1': makeClip() },
      mediaFiles: [],
      selection: ['clip-1'],
      playhead: 0,
      history: [],
      historyIndex: -1,
    });
  });

  it('maps Whisper segments with word timings and filler classification', () => {
    const captions = mapWhisperSegmentsToCaptions([
      {
        id: 'seg-1',
        start: 0,
        end: 2,
        text: 'Um hello world',
        words: [
          { text: 'Um', start: 0, end: 0.4 },
          { text: 'hello', start: 0.5, end: 1.1 },
          { text: 'world', start: 1.2, end: 2.0 },
        ],
      },
      {
        id: 'seg-2',
        start: 2.5,
        end: 4.5,
        text: 'second line',
      },
    ]);

    expect(captions).toHaveLength(2);
    expect(captions[0].words).toHaveLength(3);
    expect(captions[0].words[0].type).toBe('filler');
    expect(captions[0].words[1].text).toBe('hello');
    expect(captions[1].words).toHaveLength(2);
    expect(captions[1].words[0].start).toBeCloseTo(2.5, 2);
    expect(captions[1].words[1].end).toBeCloseTo(4.5, 2);
  });

  it('defaults CaptionsPanel to On-Device Whisper and runs local transcription without an API key', async () => {
    const fakeFile = new File([new Uint8Array([1, 2, 3])], 'demo.mp4', { type: 'video/mp4' });
    useEditorStore.setState({
      mediaFiles: [
        {
          id: 'media-1',
          name: 'demo.mp4',
          file: fakeFile,
          url: 'blob:demo',
          type: 'video',
          size: 3,
          duration: 10,
          width: 1920,
          height: 1080,
          addedAt: Date.now(),
        },
      ],
    });

    mockTranscribeLocal.mockResolvedValue({
      text: 'Hello locally',
      language: 'en',
      segments: [{ id: 's1', start: 0, end: 2, text: 'Hello locally' }],
    });

    render(<CaptionsPanel />);

    // Local engine is selected by default
    const localBtn = screen.getByRole('radio', { name: /on-device whisper/i });
    expect(localBtn).toHaveAttribute('aria-checked', 'true');

    fireEvent.click(screen.getByRole('button', { name: /transcribe video/i }));

    await waitFor(() => {
      expect(mockTranscribeLocal).toHaveBeenCalledTimes(1);
    });

    await waitFor(() => {
      const segs = useCaptionsStore.getState().segments;
      expect(segs).toHaveLength(1);
      expect(segs[0].words.map((w) => w.text).join(' ')).toBe('Hello locally');
    });
  });
});

describe('Wave 6: SmartCrop & 3-Way Framing + Caption Burn-In Order', () => {
  it('enforces even dimensions in toEvenDimension, calculateCropRegion, and buildReframeCropArgs', () => {
    expect(toEvenDimension(1079)).toBe(1078);
    expect(toEvenDimension(1)).toBe(2);

    const crop = calculateCropRegion(1921, 1081, '9:16', { x: 960, y: 540 });
    expect(crop.width % 2).toBe(0);
    expect(crop.height % 2).toBe(0);

    const filter = buildReframeCropArgs([{ time: 0, region: crop }], 1081, 1921);
    expect(filter).toContain('scale=1080:1920');
  });

  it('burns ASS captions AFTER scaling/cropping in all 3 framing modes', () => {
    const captions: CaptionSegment[] = [
      {
        id: 'c1',
        speaker: 'Speaker 1',
        start: 0,
        end: 2,
        words: [
          { id: 'w1', text: 'Test', start: 0, end: 1, confidence: 0.9, type: 'word', deleted: false },
          { id: 'w2', text: 'caption', start: 1, end: 2, confidence: 0.9, type: 'word', deleted: false },
        ],
      },
    ];

    const autoReframe = buildExportArgs({
      clips: [makeClip()],
      format: 'mp4',
      quality: 'medium',
      resolution: '1080x1920',
      framingMode: 'auto-reframe',
      reframeCropFilter: 'crop=608:1080:656:0,scale=1080:1920:flags=lanczos',
      burnCaptions: true,
      captions,
      captionStyle: DEFAULT_CAPTION_STYLE,
      mediaDuration: 10,
    });
    const vfAuto = autoReframe.args[autoReframe.args.indexOf('-vf') + 1];
    expect(vfAuto.indexOf('crop=608:1080:656:0')).toBeLessThan(vfAuto.indexOf('ass=captions.ass'));

    const centerCrop = buildExportArgs({
      clips: [makeClip()],
      format: 'mp4',
      quality: 'medium',
      resolution: '1080x1920',
      framingMode: 'center-crop',
      burnCaptions: true,
      captions,
      captionStyle: DEFAULT_CAPTION_STYLE,
      mediaDuration: 10,
    });
    const vfCenter = centerCrop.args[centerCrop.args.indexOf('-vf') + 1];
    expect(vfCenter).toContain('force_original_aspect_ratio=increase');
    expect(vfCenter.indexOf('crop=1080:1920')).toBeLessThan(vfCenter.indexOf('ass=captions.ass'));

    const letterbox = buildExportArgs({
      clips: [makeClip()],
      format: 'mp4',
      quality: 'medium',
      resolution: '1080x1920',
      framingMode: 'letterbox',
      burnCaptions: true,
      captions,
      captionStyle: DEFAULT_CAPTION_STYLE,
      mediaDuration: 10,
    });
    const vfLetter = letterbox.args[letterbox.args.indexOf('-vf') + 1];
    expect(vfLetter).toContain('force_original_aspect_ratio=decrease');
    expect(vfLetter.indexOf('pad=1080:1920')).toBeLessThan(vfLetter.indexOf('ass=captions.ass'));
  });

  it('renders 3-way framing mode selector in BatchExportModal', () => {
    render(<BatchExportModal onClose={vi.fn()} />);
    expect(screen.getByRole('radio', { name: /auto-reframe/i })).toBeInTheDocument();
    expect(screen.getByRole('radio', { name: /center crop/i })).toBeInTheDocument();
    expect(screen.getByRole('radio', { name: /letterbox/i })).toBeInTheDocument();
  });
});

describe('Wave 6: Track Lock Guards, Export Mute/Solo/Visibility, and reorderTracks', () => {
  beforeEach(() => {
    useEditorStore.setState({
      tracks: makeTracks(),
      clips: { 'clip-1': makeClip() },
      selection: ['clip-1'],
      playhead: 2,
      history: [],
      historyIndex: -1,
    });
  });

  it('enforces track lock guards across all clip mutators', () => {
    useEditorStore.getState().toggleTrackLock('v1');
    const store = useEditorStore.getState();

    store.setClipOpacity('clip-1', 0.2);
    store.setClipVolume('clip-1', 0.3);
    store.setClipSpeed('clip-1', 2);
    store.addFilterToClip('clip-1', { id: 'f1', type: 'blur', label: 'Blur', params: { intensity: 5 } });
    store.duplicateSelected();
    store.deleteSelected();

    const after = useEditorStore.getState();
    expect(after.clips['clip-1']).toBeDefined();
    expect(Object.keys(after.clips)).toHaveLength(1);
    expect(after.clips['clip-1'].opacity).toBe(1);
    expect(after.clips['clip-1'].volume).toBe(1);
    expect(after.clips['clip-1'].speed).toBe(1);
    expect(after.clips['clip-1'].filters).toHaveLength(0);
  });

  it('shows locked-track banner in PropertiesPanel with working Unlock button', () => {
    useEditorStore.getState().toggleTrackLock('v1');
    render(<PropertiesPanel />);

    const banner = screen.getByTestId('locked-track-banner');
    expect(banner).toHaveTextContent('Track V1 is locked');

    const labelInput = screen.getByLabelText('Label') as HTMLInputElement;
    expect(labelInput).toBeDisabled();

    fireEvent.click(screen.getByRole('button', { name: /unlock/i }));
    expect(useEditorStore.getState().tracks.find((t) => t.id === 'v1')?.locked).toBe(false);
    expect(screen.queryByTestId('locked-track-banner')).not.toBeInTheDocument();
  });

  it('respects track visibility, mute, and solo during export', () => {
    const tracks = makeTracks();
    tracks[0].muted = true; // V1 muted
    tracks[1].visible = false; // T1 hidden

    const videoClip = makeClip({ id: 'v-clip', trackId: 'v1', type: 'video' });
    const textClip = makeClip({
      id: 't-clip',
      trackId: 't1',
      type: 'text',
      textContent: {
        text: 'Hidden Title',
        fontSize: 48,
        fontFamily: 'Inter',
        color: '#ffffff',
        backgroundColor: 'transparent',
        align: 'center',
        bold: true,
      },
    });

    const filtered = filterClipsForExport([videoClip, textClip], tracks);
    expect(filtered.visualClips.map((c) => c.id)).toEqual(['v-clip']);
    expect(filtered.textClips).toHaveLength(0);
    expect(filtered.primaryAudioMuted).toBe(true);

    const { args } = buildExportArgs({
      clips: [videoClip, textClip],
      tracks,
      format: 'mp4',
      quality: 'medium',
      resolution: 'original',
      burnCaptions: false,
      captions: [],
      captionStyle: DEFAULT_CAPTION_STYLE,
      mediaDuration: 10,
    });

    expect(args).toContain('-an');
    expect(args.join(' ')).not.toContain('Hidden Title');
  });

  it('reorders tracks via store and TrackRow Move Up / Move Down buttons', () => {
    const tracks = useEditorStore.getState().tracks;
    render(
      <TrackRow
        track={tracks[1]}
        zoom={50}
        duration={10}
        trackIndex={1}
        allTracks={tracks}
      />,
    );

    fireEvent.click(screen.getByRole('button', { name: /move track t1 up/i }));
    expect(useEditorStore.getState().tracks.map((t) => t.id)).toEqual(['t1', 'v1', 'a1']);

    useEditorStore.getState().undo();
    expect(useEditorStore.getState().tracks.map((t) => t.id)).toEqual(['v1', 't1', 'a1']);
  });
});

describe('Wave 6: Structured ToolExecutionResult, AiChat Error/Retry, fade-out st, & captionStyle sync', () => {
  beforeEach(() => {
    useEditorStore.setState({
      tracks: makeTracks(),
      clips: { 'clip-1': makeClip({ duration: 10 }) },
      selection: ['clip-1'],
      playhead: 0,
      history: [],
      historyIndex: -1,
    });
    useCaptionsStore.getState().resetCaptionStyle();
    useAiStore.getState().clearMessages();
  });

  it('returns structured error for locked tracks and fixes fade-out start time', () => {
    const fadeRes = executeToolCall('add_fade', { type: 'out', duration: 2 });
    expect(fadeRes.ok).toBe(true);
    const fadeFilter = useEditorStore.getState().clips['clip-1'].filters.find((f) => f.type === 'fade-out');
    expect(fadeFilter?.params.start).toBe(8);

    const { args } = buildExportArgs({
      clips: [useEditorStore.getState().clips['clip-1']],
      format: 'mp4',
      quality: 'medium',
      resolution: 'original',
      burnCaptions: false,
      captions: [],
      captionStyle: DEFAULT_CAPTION_STYLE,
      mediaDuration: 10,
    });
    const vf = args[args.indexOf('-vf') + 1];
    expect(vf).toContain('fade=t=out:st=8:d=2');

    // Locked track error
    useEditorStore.getState().toggleTrackLock('v1');
    const lockedRes = executeToolCall('change_speed', { speed: 2 });
    expect(lockedRes.ok).toBe(false);
    expect(lockedRes.errorCode).toBe('TRACK_LOCKED');
  });

  it('syncs AI set_caption_style directly into useCaptionsStore', () => {
    const res = executeToolCall('set_caption_style', { style: 'tiktok' });
    expect(res.ok).toBe(true);
    const style = useCaptionsStore.getState().captionStyle;
    expect(style.uppercase).toBe(true);
    expect(style.fontSize).toBeGreaterThan(DEFAULT_CAPTION_STYLE.fontSize);

    const bad = executeToolCall('set_caption_style', { style: 'unknown-style' });
    expect(bad.ok).toBe(false);
    expect(bad.errorCode).toBe('INVALID_ARGS');
  });

  it('renders Failed badge, inline error, and working Retry button in AiChat', () => {
    // Lock track so tool execution fails first
    useEditorStore.getState().toggleTrackLock('v1');
    useAiStore.getState().addMessage({
      id: 'msg-1',
      timestamp: Date.now(),
      role: 'assistant',
      content: 'Try speeding up the clip.',
      toolCalls: [
        {
          id: 'tc-1',
          name: 'change_speed',
          args: { speed: 2 },
          status: 'suggested',
        },
      ],
    });

    render(<AiChat />);

    fireEvent.click(screen.getByRole('button', { name: /apply to timeline/i }));
    expect(screen.getByText('Failed')).toBeInTheDocument();
    expect(screen.getByRole('alert')).toHaveTextContent(/locked/i);

    // Unlock track and click Retry
    useEditorStore.getState().toggleTrackLock('v1');
    fireEvent.click(screen.getByRole('button', { name: /retry/i }));

    expect(screen.getByText('Applied')).toBeInTheDocument();
    expect(useEditorStore.getState().clips['clip-1'].speed).toBe(2);
  });
});

describe('Wave 6: applyCaptionCutsToTimeline fresh store reads', () => {
  beforeEach(() => {
    useEditorStore.setState({
      tracks: makeTracks(),
      clips: { 'clip-1': makeClip({ startOnTimeline: 0, duration: 10, trimStart: 0, trimEnd: 10 }) },
      selection: ['clip-1'],
      playhead: 0,
      history: [],
      historyIndex: -1,
    });
  });

  it('applies multiple deleted caption regions cleanly without stale reads or stray splits', () => {
    const segments: CaptionSegment[] = [
      {
        id: 'seg-1',
        speaker: 'Speaker 1',
        start: 0,
        end: 10,
        words: [
          { id: 'w1', text: 'keep1', start: 0, end: 1, confidence: 0.9, type: 'word', deleted: false },
          { id: 'w2', text: 'cut1', start: 1, end: 2, confidence: 0.9, type: 'filler', deleted: true },
          { id: 'w3', text: 'keep2', start: 2, end: 4, confidence: 0.9, type: 'word', deleted: false },
          { id: 'w4', text: 'cut2', start: 4, end: 5, confidence: 0.9, type: 'filler', deleted: true },
          { id: 'w5', text: 'keep3', start: 5, end: 7, confidence: 0.9, type: 'word', deleted: false },
          { id: 'w6', text: 'cut3', start: 7, end: 8, confidence: 0.9, type: 'filler', deleted: true },
          { id: 'w7', text: 'keep4', start: 8, end: 10, confidence: 0.9, type: 'word', deleted: false },
        ],
      },
    ];

    const result = applyCaptionCutsToTimeline('clip-1', segments);

    expect(result.cutsApplied).toBe(3);
    expect(result.error).toBeUndefined();

    const remaining = Object.values(useEditorStore.getState().clips).sort(
      (a, b) => a.startOnTimeline - b.startOnTimeline,
    );
    // Remaining segments: [0,1], [2,4], [5,7], [8,10]
    expect(remaining).toHaveLength(4);
    expect(remaining.map((c) => [c.startOnTimeline, c.startOnTimeline + c.duration])).toEqual([
      [0, 1],
      [2, 4],
      [5, 7],
      [8, 10],
    ]);

    // Single undo restores original clip
    useEditorStore.getState().undo();
    const restored = Object.values(useEditorStore.getState().clips);
    expect(restored).toHaveLength(1);
    expect(restored[0].duration).toBe(10);
  });
});
