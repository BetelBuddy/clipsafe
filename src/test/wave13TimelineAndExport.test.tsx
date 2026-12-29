import { describe, it, expect, beforeEach } from 'vitest';
import { render, screen, act } from '@testing-library/react';
import { sliceWaveformForClip } from '@/lib/waveform';
import { ClipWaveform } from '@/components/editor/ClipWaveform';
import { buildExportArgs, type ExportOptions } from '@/lib/exportPipeline';
import { DEFAULT_CAPTION_STYLE } from '@/lib/captionStyles';
import { useEditorStore, type Clip, type Track } from '@/stores/editorStore';
import type { CaptionSegment } from '@/stores/captionsStore';

function makeClip(overrides: Partial<Clip> = {}): Clip {
  return {
    id: overrides.id ?? 'clip-1',
    trackId: overrides.trackId ?? 'v1',
    type: overrides.type ?? 'video',
    sourceFileId: overrides.sourceFileId ?? 'media-1',
    sourceFileName: overrides.sourceFileName ?? 'sample.mp4',
    startOnTimeline: overrides.startOnTimeline ?? 0,
    trimStart: overrides.trimStart ?? 0,
    trimEnd: overrides.trimEnd ?? 10,
    duration: overrides.duration ?? 10,
    sourceDuration: overrides.sourceDuration ?? 10,
    filters: overrides.filters ?? [],
    color: overrides.color ?? '#3b82f6',
    label: overrides.label ?? 'Sample Clip',
    opacity: overrides.opacity ?? 1,
    volume: overrides.volume ?? 1,
    speed: overrides.speed ?? 1,
    ...overrides,
  };
}

function makeTrack(overrides: Partial<Track> = {}): Track {
  return {
    id: overrides.id ?? 'v1',
    type: overrides.type ?? 'video',
    label: overrides.label ?? 'Video 1',
    muted: overrides.muted ?? false,
    solo: overrides.solo ?? false,
    locked: overrides.locked ?? false,
    visible: overrides.visible ?? true,
    height: overrides.height ?? 56,
    ...overrides,
  };
}

function baseExportOptions(overrides: Partial<ExportOptions> = {}): ExportOptions {
  return {
    clips: overrides.clips ?? [makeClip()],
    tracks: overrides.tracks ?? [makeTrack()],
    format: overrides.format ?? 'mp4',
    quality: overrides.quality ?? 'medium',
    resolution: overrides.resolution ?? '1920x1080',
    burnCaptions: overrides.burnCaptions ?? false,
    captions: overrides.captions ?? [],
    captionStyle: overrides.captionStyle ?? DEFAULT_CAPTION_STYLE,
    ...overrides,
  };
}

describe('Wave 13 — sliceWaveformForClip & ClipWaveform', () => {
  beforeEach(() => {
    useEditorStore.getState().resetProject();
  });

  it('slices peaks proportionally for split/trimmed halves without re-decoding', () => {
    const fullPeaks = [0.1, 0.2, 0.3, 0.4, 0.5, 0.6, 0.7, 0.8];
    const firstHalf = sliceWaveformForClip(fullPeaks, 16, 0, 8);
    const secondHalf = sliceWaveformForClip(fullPeaks, 16, 8, 8);
    const middleQuarter = sliceWaveformForClip(fullPeaks, 16, 4, 4);

    expect(firstHalf).toEqual([0.1, 0.2, 0.3, 0.4]);
    expect(secondHalf).toEqual([0.5, 0.6, 0.7, 0.8]);
    expect(middleQuarter).toEqual([0.3, 0.4]);
  });

  it('clamps out-of-range trims and peak amplitudes safely', () => {
    const rawPeaks = [-0.5, 0.25, 1.8, Number.NaN];
    const clamped = sliceWaveformForClip(rawPeaks, 10, -3, 25);
    expect(clamped).toEqual([0, 0.25, 1, 0]);

    // Trim starting at or beyond media duration returns empty
    expect(sliceWaveformForClip(rawPeaks, 10, 10, 2)).toEqual([]);
    expect(sliceWaveformForClip(rawPeaks, 10, 14, 2)).toEqual([]);
  });

  it('downsamples via peak-preserving buckets and upsamples smoothly to targetBars', () => {
    const peaks = [0.1, 0.9, 0.2, 0.8, 0.3, 0.7, 0.4, 0.6];
    const downsampled = sliceWaveformForClip(peaks, 8, 0, 8, 4);
    expect(downsampled).toEqual([0.9, 0.8, 0.7, 0.6]);

    const upsampled = sliceWaveformForClip([0.2, 0.8], 4, 0, 4, 4);
    expect(upsampled).toHaveLength(4);
    expect(upsampled[0]).toBeCloseTo(0.2, 3);
    expect(upsampled[3]).toBeCloseTo(0.8, 3);
    expect(upsampled[1]).toBeGreaterThan(0.2);
    expect(upsampled[2]).toBeLessThan(0.8);
  });

  it('handles empty peaks and zero/non-finite durations gracefully', () => {
    expect(sliceWaveformForClip([], 10, 0, 5)).toEqual([]);
    expect(sliceWaveformForClip([0.5, 0.8], 0, 0, 5)).toEqual([]);
    expect(sliceWaveformForClip([0.5, 0.8], -4, 0, 5)).toEqual([]);
    expect(sliceWaveformForClip([0.5, 0.8], 10, 0, 0)).toEqual([]);
    expect(sliceWaveformForClip([0.5, 0.8], 10, 0, -2)).toEqual([]);
    expect(sliceWaveformForClip([0.5, 0.8], Number.NaN, 0, 5)).toEqual([]);
    expect(sliceWaveformForClip([0.5, 0.8], 10, 0, 5, 0)).toEqual([]);
  });

  it('renders ClipWaveform bars with aria-hidden, muted dimming, and empty fallback', () => {
    const { container, rerender } = render(
      <ClipWaveform
        sourceFileId="m1"
        trimStart={0}
        clipDuration={5}
        peaks={[]}
        mediaDuration={10}
      />,
    );
    // Empty peaks renders nothing (zero layout shift)
    expect(container.firstChild).toBeNull();

    rerender(
      <ClipWaveform
        sourceFileId="m1"
        trimStart={0}
        clipDuration={5}
        peaks={[0.2, 0.6, 1.0, 0.4]}
        mediaDuration={10}
        muted={false}
      />,
    );
    const waveformEl = screen.getByTestId('clip-waveform');
    expect(waveformEl).toHaveAttribute('aria-hidden', 'true');
    expect(waveformEl).toHaveAttribute('data-muted', 'false');
    expect(waveformEl.className).toContain('opacity-65');
    expect(waveformEl.children).toHaveLength(2);

    rerender(
      <ClipWaveform
        sourceFileId="m1"
        trimStart={5}
        clipDuration={5}
        peaks={[0.2, 0.6, 1.0, 0.4]}
        mediaDuration={10}
        muted={true}
      />,
    );
    const mutedEl = screen.getByTestId('clip-waveform');
    expect(mutedEl).toHaveAttribute('data-muted', 'true');
    expect(mutedEl.className).toContain('opacity-25');
    expect(mutedEl.children).toHaveLength(2);
  });

  it('hydrates ClipWaveform asynchronously when setMediaWaveform populates store peaks', () => {
    const dummyFile = new File(['abc'], 'voice.mp3', { type: 'audio/mpeg' });
    useEditorStore.getState().addMediaFile({
      id: 'audio-bg-1',
      file: dummyFile,
      url: 'blob:audio-bg-1',
      name: 'voice.mp3',
      duration: 12,
      width: 0,
      height: 0,
      size: 3,
      type: 'audio',
      addedAt: Date.now(),
    });

    const { container } = render(
      <ClipWaveform sourceFileId="audio-bg-1" trimStart={3} clipDuration={6} targetBars={4} />,
    );
    expect(container.firstChild).toBeNull();

    act(() => {
      useEditorStore.getState().setMediaWaveform('audio-bg-1', [0.1, 0.2, 0.8, 0.9, 0.7, 0.6, 0.2, 0.1]);
    });

    const hydrated = screen.getByTestId('clip-waveform');
    expect(hydrated.children).toHaveLength(4);
  });
});

describe('Wave 13 — buildExportArgs Export Fidelity Test Matrix', () => {
  it('compiles multi-clip xfade transition graph with overlapping transitions and valid offset math', () => {
    const clipA = makeClip({
      id: 'cA',
      startOnTimeline: 0,
      trimStart: 1,
      trimEnd: 7,
      duration: 6,
      transitionOut: 'dissolve',
      transitionDuration: 1.0,
    });
    const clipB = makeClip({
      id: 'cB',
      startOnTimeline: 6,
      trimStart: 0,
      trimEnd: 5,
      duration: 5,
      transitionIn: 'dissolve',
      transitionDuration: 1.0,
    });
    const clipC = makeClip({
      id: 'cC',
      startOnTimeline: 11,
      trimStart: 2,
      trimEnd: 6,
      duration: 4,
      transitionIn: 'wipe-left',
      transitionDuration: 0.8,
    });

    const result = buildExportArgs(
      baseExportOptions({
        clips: [clipA, clipB, clipC],
        resolution: '1280x720',
        fps: 30,
      }),
    );

    expect(result.inputClipIds).toEqual(['cA', 'cB', 'cC']);
    expect(result.outputFileName).toBe('output.mp4');

    const fcIdx = result.args.indexOf('-filter_complex');
    expect(fcIdx).toBeGreaterThan(-1);
    const graph = result.args[fcIdx + 1];

    // Clip A (6s) -> xfade(1.0s) at offset 5.000 -> timelineCursor = 5 + 5 = 10.0
    expect(graph).toContain('[v0][v1]xfade=transition=fade:duration=1.000:offset=5.000[xf1]');
    // Clip B -> Clip C (4s) -> xfade(0.8s) at offset 10.0 - 0.8 = 9.200
    expect(graph).toContain('[xf1][v2]xfade=transition=wipeleft:duration=0.800:offset=9.200[xf2]');
    expect(result.args).toContain('[xf2]');
  });

  it('escapes active textContent drawtext overlays and computes trim-shifted enable timing', () => {
    const videoClip = makeClip({
      id: 'v-main',
      trackId: 'v1',
      trimStart: 2,
      trimEnd: 12,
      duration: 10,
      sourceDuration: 15,
    });
    const textClip = makeClip({
      id: 't-overlay',
      trackId: 't1',
      type: 'text',
      startOnTimeline: 3.5,
      duration: 4.0,
      textContent: {
        text: "100% Free: Don't Upload!",
        fontSize: 42,
        fontFamily: 'Inter',
        color: '#ffffff',
        backgroundColor: '#000000',
        align: 'center',
        bold: true,
      },
    });

    const result = buildExportArgs(
      baseExportOptions({
        clips: [videoClip, textClip],
        tracks: [
          makeTrack({ id: 'v1', type: 'video', visible: true }),
          makeTrack({ id: 't1', type: 'text', visible: true }),
        ],
        mediaDuration: 15,
      }),
    );

    const vfIdx = result.args.indexOf('-vf');
    expect(vfIdx).toBeGreaterThan(-1);
    const vf = result.args[vfIdx + 1];

    expect(vf).toContain('drawtext=');
    // % escaped as %%, : escaped, ' escaped
    expect(vf).toContain('100%%');
    expect(vf).toContain('\\:');
    // Timing shifted by trimStart=2 -> start=1.500, end=5.500
    expect(vf).toContain("enable='between(t,1.500,5.500)'");
  });

  it('filters exported video, text, and audio streams by track muted, solo, and visible states', () => {
    const v1 = makeClip({ id: 'v1-clip', trackId: 'v1', type: 'video' });
    const v2 = makeClip({ id: 'v2-clip', trackId: 'v2', type: 'video' });
    const tHidden = makeClip({
      id: 't-hidden',
      trackId: 't1',
      type: 'text',
      textContent: {
        text: 'Hidden Title',
        fontSize: 36,
        fontFamily: 'Inter',
        color: '#ffffff',
        backgroundColor: 'transparent',
        align: 'center',
        bold: false,
      },
    });

    // 1. Muted primary video track -> emits -an; hidden text track -> no drawtext
    const mutedRes = buildExportArgs(
      baseExportOptions({
        clips: [v1, tHidden],
        tracks: [
          makeTrack({ id: 'v1', type: 'video', muted: true, visible: true }),
          makeTrack({ id: 't1', type: 'text', muted: false, visible: false }),
        ],
      }),
    );
    expect(mutedRes.args).toContain('-an');
    const vfIdx = mutedRes.args.indexOf('-vf');
    const vfStr = vfIdx >= 0 ? mutedRes.args[vfIdx + 1] : '';
    expect(vfStr).not.toContain('drawtext=');

    // 2. Solo on another audio track mutes non-solo video track audio
    const soloRes = buildExportArgs(
      baseExportOptions({
        clips: [v1, v2],
        tracks: [
          makeTrack({ id: 'v1', type: 'video', muted: false, solo: false, visible: true }),
          makeTrack({ id: 'v2', type: 'video', muted: false, solo: true, visible: false }),
        ],
      }),
    );
    expect(soloRes.args).toContain('-an');

    // 3. MP3 export with muted track silences audio via volume=0.00
    const mp3Muted = buildExportArgs(
      baseExportOptions({
        format: 'mp3',
        clips: [makeClip({ id: 'a1', trackId: 'a-track', type: 'audio' })],
        tracks: [makeTrack({ id: 'a-track', type: 'audio', muted: true })],
      }),
    );
    expect(mp3Muted.args).toContain('-af');
    expect(mp3Muted.args[mp3Muted.args.indexOf('-af') + 1]).toContain('volume=0.00');
  });

  it('aligns video and audio fade-out st to Math.max(0, clipDuration - fadeDuration)', () => {
    const clip = makeClip({
      duration: 8,
      fadeOut: 1.5,
      filters: [{ id: 'f1', type: 'fade-out', params: { duration: 2 } }],
    });

    const res = buildExportArgs(baseExportOptions({ clips: [clip] }));
    const vf = res.args[res.args.indexOf('-vf') + 1];
    const af = res.args[res.args.indexOf('-af') + 1];

    // Video fade-out: st = 8 - 2 = 6
    expect(vf).toContain('fade=t=out:st=6:d=2');
    // Audio fade-out: st = 8 - 1.5 = 6.50
    expect(af).toContain('afade=t=out:st=6.50:d=1.50');

    // When fadeDuration exceeds clipDuration, st clamps cleanly to 0
    const shortClip = makeClip({
      duration: 1.0,
      fadeOut: 3.0,
      filters: [{ id: 'f2', type: 'fade-out', params: { duration: 4 } }],
    });
    const clampedRes = buildExportArgs(baseExportOptions({ clips: [shortClip] }));
    const clampedVf = clampedRes.args[clampedRes.args.indexOf('-vf') + 1];
    const clampedAf = clampedRes.args[clampedRes.args.indexOf('-af') + 1];
    expect(clampedVf).toContain('fade=t=out:st=0:d=4');
    expect(clampedAf).toContain('afade=t=out:st=0.00:d=3.00');
  });

  it('burns ASS captions strictly AFTER scale/crop/pad framing filters in single-clip and multi-clip exports', () => {
    const captions: CaptionSegment[] = [
      {
        id: 'seg-1',
        speaker: 'Speaker',
        start: 0.5,
        end: 2.5,
        words: [
          {
            id: 'w1',
            text: 'Hello',
            start: 0.5,
            end: 1.2,
            speaker: 'Speaker',
            confidence: 0.99,
            type: 'word',
            deleted: false,
          },
          {
            id: 'w2',
            text: 'ClipSafe',
            start: 1.2,
            end: 2.5,
            speaker: 'Speaker',
            confidence: 0.99,
            type: 'word',
            deleted: false,
          },
        ],
      },
    ];

    // Single-clip center-crop
    const single = buildExportArgs(
      baseExportOptions({
        resolution: '1080x1920',
        framingMode: 'center-crop',
        burnCaptions: true,
        captions,
      }),
    );
    const vf = single.args[single.args.indexOf('-vf') + 1];
    const cropPos = vf.indexOf('crop=1080:1920');
    const assPos = vf.indexOf('ass=');
    expect(cropPos).toBeGreaterThan(-1);
    expect(assPos).toBeGreaterThan(cropPos);
    expect(single.virtualFiles.some((f) => f.name.endsWith('.ass'))).toBe(true);

    // Multi-clip xfade + letterbox pad
    const multi = buildExportArgs(
      baseExportOptions({
        clips: [
          makeClip({ id: 'm1', duration: 5, transitionOut: 'fade', transitionDuration: 0.5 }),
          makeClip({ id: 'm2', startOnTimeline: 5, duration: 5, transitionIn: 'fade', transitionDuration: 0.5 }),
        ],
        resolution: '1080x1920',
        framingMode: 'letterbox',
        burnCaptions: true,
        captions,
      }),
    );
    const fc = multi.args[multi.args.indexOf('-filter_complex') + 1];
    const padPos = fc.lastIndexOf('pad=1080:1920');
    const multiAssPos = fc.indexOf('ass=');
    expect(padPos).toBeGreaterThan(-1);
    expect(multiAssPos).toBeGreaterThan(padPos);
    expect(multi.virtualFiles.some((f) => f.name.endsWith('.ass'))).toBe(true);
  });
});
