import fs from 'node:fs';
import path from 'node:path';
import { beforeEach, describe, expect, it } from 'vitest';
import { act, fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { useEditorStore, type Clip, type Track } from '@/stores/editorStore';
import { useVideoStore } from '@/stores/videoStore';
import { PropertiesPanel } from '@/components/editor/PropertiesPanel';
import AudioTool from '@/pages/AudioTool';
import {
  AUDIO_EXTRACT_PRESETS,
  estimateAudioExtractBytes,
  formatAudioExtractStatus,
} from '@/lib/audioExtractPresets';
import { buildAudioExtractArgs } from '@/lib/standaloneToolBuilders';
import { SHORTCUTS } from '@/hooks/useKeyboardShortcuts';
import programmaticIndex from '@/lib/seo/data/programmaticIndex.json';

function makeTrack(overrides: Partial<Track> = {}): Track {
  return {
    id: 'v1',
    type: 'video',
    label: 'V1',
    muted: false,
    solo: false,
    locked: false,
    visible: true,
    height: 60,
    volume: 1,
    ...overrides,
  };
}

function makeClip(overrides: Partial<Clip> = {}): Clip {
  return {
    id: 'clip-1',
    trackId: 'v1',
    type: 'video',
    sourceFileId: 'media-1',
    sourceFileName: 'sample.mp4',
    startOnTimeline: 0,
    trimStart: 0,
    trimEnd: 10,
    duration: 10,
    sourceDuration: 20,
    filters: [],
    color: 'hsl(210 100% 56%)',
    label: 'Clip 1',
    opacity: 1,
    volume: 1,
    speed: 1,
    ...overrides,
  };
}

describe('Wave 29 — Top/Tail Playhead Trim, Bulk Multi-Clip Card, Extract Audio Presets & SEO', () => {
  describe('1. Pro NLE Top/Tail Trim to Playhead (Q/W Ripple & [/] Non-Ripple)', () => {
    beforeEach(() => {
      useEditorStore.getState().resetProject();
    });

    it('trims clip start to playhead without ripple ([), respects speed & undo', () => {
      const c1 = makeClip({ id: 'c1', startOnTimeline: 2, duration: 8, trimStart: 1, trimEnd: 17, speed: 2, sourceDuration: 30 });
      const c2 = makeClip({ id: 'c2', startOnTimeline: 10, duration: 5 });

      useEditorStore.setState({
        tracks: [makeTrack({ id: 'v1', locked: false })],
        clips: { c1, c2 },
        selection: ['c1'],
        playhead: 5,
        past: [],
        future: [],
      });

      const ok = useEditorStore.getState().trimClipStartToPlayhead('c1', false);
      expect(ok).toBe(true);

      const state = useEditorStore.getState();
      // delta = 3s, speed = 2 -> trimStart advances by 6 (1 -> 7), duration 8 -> 5, startOnTimeline -> 5
      expect(state.clips.c1.startOnTimeline).toBe(5);
      expect(state.clips.c1.duration).toBe(5);
      expect(state.clips.c1.trimStart).toBe(7);
      // Non-ripple: downstream clip stays at 10
      expect(state.clips.c2.startOnTimeline).toBe(10);
      expect(state.past).toHaveLength(1);

      // Single undo step reverts everything
      state.undo();
      const reverted = useEditorStore.getState();
      expect(reverted.clips.c1.startOnTimeline).toBe(2);
      expect(reverted.clips.c1.duration).toBe(8);
      expect(reverted.clips.c1.trimStart).toBe(1);
    });

    it('ripple trims clip start to playhead (Q), shifts downstream clips left, and recalculates duration', () => {
      const c1 = makeClip({ id: 'c1', startOnTimeline: 0, duration: 10, trimStart: 0, trimEnd: 10 });
      const c2 = makeClip({ id: 'c2', startOnTimeline: 10, duration: 6 });
      const otherTrackClip = makeClip({ id: 'a1', trackId: 'a1', type: 'audio', startOnTimeline: 10, duration: 6 });

      useEditorStore.setState({
        tracks: [makeTrack({ id: 'v1' }), makeTrack({ id: 'a1', type: 'audio', label: 'A1' })],
        clips: { c1, c2, a1: otherTrackClip },
        selection: ['c1'],
        playhead: 4,
        duration: 20,
        past: [],
        future: [],
      });

      const ok = useEditorStore.getState().trimClipStartToPlayhead(undefined, true);
      expect(ok).toBe(true);

      const state = useEditorStore.getState();
      expect(state.clips.c1.startOnTimeline).toBe(0);
      expect(state.clips.c1.duration).toBe(6);
      expect(state.clips.c1.trimStart).toBe(4);
      // Downstream clip on v1 shifts left by 4 (10 -> 6); audio track unaffected
      expect(state.clips.c2.startOnTimeline).toBe(6);
      expect(state.clips.a1.startOnTimeline).toBe(10);
      expect(state.duration).toBe(16);
      expect(state.past).toHaveLength(1);

      state.undo();
      expect(useEditorStore.getState().clips.c2.startOnTimeline).toBe(10);
      expect(useEditorStore.getState().clips.c1.duration).toBe(10);
    });

    it('trims clip end to playhead both non-ripple (]) and ripple (W), and guards locked tracks & bounds', () => {
      const c1 = makeClip({ id: 'c1', startOnTimeline: 0, duration: 10, trimStart: 0, trimEnd: 10 });
      const c2 = makeClip({ id: 'c2', startOnTimeline: 10, duration: 5 });

      useEditorStore.setState({
        tracks: [makeTrack({ id: 'v1', locked: true })],
        clips: { c1, c2 },
        selection: ['c1'],
        playhead: 6,
        past: [],
        future: [],
      });

      // Locked track guard
      expect(useEditorStore.getState().trimClipEndToPlayhead('c1', true)).toBe(false);
      expect(useEditorStore.getState().clips.c1.duration).toBe(10);
      expect(useEditorStore.getState().past).toHaveLength(0);

      // Unlock & test bounds validation (outside or < 0.1s remaining)
      useEditorStore.setState({ tracks: [makeTrack({ id: 'v1', locked: false })], playhead: 0.05 });
      expect(useEditorStore.getState().trimClipEndToPlayhead('c1', false)).toBe(false);
      useEditorStore.setState({ playhead: 9.95 });
      expect(useEditorStore.getState().trimClipStartToPlayhead('c1', false)).toBe(false);

      // Valid ripple trim end at playhead = 6 (removed = 4)
      useEditorStore.setState({ playhead: 6 });
      expect(useEditorStore.getState().trimClipEndToPlayhead('c1', true)).toBe(true);
      const afterRipple = useEditorStore.getState();
      expect(afterRipple.clips.c1.duration).toBe(6);
      expect(afterRipple.clips.c1.trimEnd).toBe(6);
      expect(afterRipple.clips.c2.startOnTimeline).toBe(6);
      expect(afterRipple.duration).toBe(11);
      expect(afterRipple.past).toHaveLength(1);

      // Single undo restores both clips
      afterRipple.undo();
      expect(useEditorStore.getState().clips.c1.duration).toBe(10);
      expect(useEditorStore.getState().clips.c2.startOnTimeline).toBe(10);
    });

    it('documents Q, W, [, ] in SHORTCUTS and renders Trim Start / End buttons in PropertiesPanel', () => {
      const shortcutKeys = SHORTCUTS.map((s) => s.keys.join('+'));
      expect(shortcutKeys).toContain('Q');
      expect(shortcutKeys).toContain('W');
      expect(shortcutKeys).toContain('[');
      expect(shortcutKeys).toContain(']');

      const c1 = makeClip({ id: 'c1', startOnTimeline: 0, duration: 10 });
      useEditorStore.setState({
        tracks: [makeTrack({ id: 'v1', locked: false })],
        clips: { c1 },
        selection: ['c1'],
        playhead: 0, // outside valid bounds
      });

      const { rerender } = render(
        <MemoryRouter>
          <PropertiesPanel />
        </MemoryRouter>,
      );

      expect(screen.getByTestId('trim-start-to-playhead-btn')).toBeDisabled();
      expect(screen.getByTestId('trim-end-to-playhead-btn')).toBeDisabled();

      // Move playhead inside clip bounds
      act(() => {
        useEditorStore.setState({ playhead: 4 });
      });
      rerender(
        <MemoryRouter>
          <PropertiesPanel />
        </MemoryRouter>,
      );

      const trimStartBtn = screen.getByTestId('trim-start-to-playhead-btn');
      const trimEndBtn = screen.getByTestId('trim-end-to-playhead-btn');
      expect(trimStartBtn).not.toBeDisabled();
      expect(trimEndBtn).not.toBeDisabled();

      fireEvent.click(trimStartBtn);
      expect(useEditorStore.getState().clips.c1.startOnTimeline).toBe(4);
      expect(useEditorStore.getState().clips.c1.duration).toBe(6);
    });
  });

  describe('2. Bulk Multi-Clip Selection Actions & Inspector Card', () => {
    beforeEach(() => {
      useEditorStore.getState().resetProject();
    });

    it('setSelectedClipsColorLabel and setSelectedClipsMuted skip locked tracks and undo in a single step', () => {
      const c1 = makeClip({ id: 'c1', trackId: 'v1', duration: 4 });
      const c2 = makeClip({ id: 'c2', trackId: 'v1', startOnTimeline: 4, duration: 6 });
      const lockedClip = makeClip({ id: 'c3', trackId: 'v2', startOnTimeline: 0, duration: 5 });

      useEditorStore.setState({
        tracks: [makeTrack({ id: 'v1', locked: false }), makeTrack({ id: 'v2', label: 'V2', locked: true })],
        clips: { c1, c2, c3: lockedClip },
        selection: ['c1', 'c2', 'c3'],
        past: [],
        future: [],
      });

      const colorCount = useEditorStore.getState().setSelectedClipsColorLabel('emerald');
      expect(colorCount).toBe(2);
      expect(useEditorStore.getState().clips.c1.colorLabel).toBe('emerald');
      expect(useEditorStore.getState().clips.c2.colorLabel).toBe('emerald');
      expect(useEditorStore.getState().clips.c3.colorLabel).toBeUndefined();
      expect(useEditorStore.getState().past).toHaveLength(1);

      const muteCount = useEditorStore.getState().setSelectedClipsMuted(true);
      expect(muteCount).toBe(2);
      expect(useEditorStore.getState().clips.c1.muted).toBe(true);
      expect(useEditorStore.getState().clips.c2.muted).toBe(true);
      expect(useEditorStore.getState().clips.c3.muted).toBeUndefined();
      expect(useEditorStore.getState().past).toHaveLength(2);

      // Single undo unmutes both unlocked clips
      useEditorStore.getState().undo();
      expect(useEditorStore.getState().clips.c1.muted).toBeUndefined();
      expect(useEditorStore.getState().clips.c2.muted).toBeUndefined();
    });

    it('renders Multi-Clip Selection card with count, combined duration, locked note, and bulk actions', () => {
      const c1 = makeClip({ id: 'c1', trackId: 'v1', duration: 4.5 });
      const c2 = makeClip({ id: 'c2', trackId: 'v1', startOnTimeline: 4.5, duration: 5.5 });
      const c3 = makeClip({ id: 'c3', trackId: 'v2', startOnTimeline: 0, duration: 2 });

      useEditorStore.setState({
        tracks: [makeTrack({ id: 'v1', locked: false }), makeTrack({ id: 'v2', label: 'V2', locked: true })],
        clips: { c1, c2, c3 },
        selection: ['c1', 'c2', 'c3'],
        past: [],
        future: [],
      });

      render(
        <MemoryRouter>
          <PropertiesPanel />
        </MemoryRouter>,
      );

      expect(screen.getByTestId('multi-clip-selection-card')).toBeInTheDocument();
      expect(screen.getByTestId('multi-clip-count')).toHaveTextContent('3 clips selected');
      expect(screen.getByTestId('multi-clip-duration')).toHaveTextContent('12.00s');
      expect(screen.getByTestId('multi-locked-note')).toHaveTextContent('1 clip on locked tracks will be skipped');

      fireEvent.click(screen.getByTestId('multi-mute-btn'));
      expect(useEditorStore.getState().clips.c1.muted).toBe(true);
      expect(useEditorStore.getState().clips.c2.muted).toBe(true);
      expect(useEditorStore.getState().clips.c3.muted).toBeUndefined();

      fireEvent.click(screen.getByTestId('multi-color-label-rose'));
      expect(useEditorStore.getState().clips.c1.colorLabel).toBe('rose');
      expect(useEditorStore.getState().clips.c2.colorLabel).toBe('rose');

      fireEvent.click(screen.getByTestId('multi-clear-selection-btn'));
      expect(useEditorStore.getState().selection).toEqual([]);
    });
  });

  describe('3. Standalone Extract Audio Presets & Live Estimated Size Readout', () => {
    beforeEach(() => {
      useVideoStore.setState({
        file: null,
        fileUrl: null,
        fileDuration: 0,
        isProcessing: false,
      });
    });

    it('calculates accurate byte estimates and formats live status with and without duration', () => {
      expect(AUDIO_EXTRACT_PRESETS).toHaveLength(4);
      // 128 kbps for 60s = 128,000 / 8 * 60 = 960,000 bytes (~0.96 MB)
      expect(estimateAudioExtractBytes('mp3', '128k', 60)).toBe(960_000);
      expect(formatAudioExtractStatus('mp3', '128k', 0)).toBe('MP3 · 128k · ~0.96 MB/min');
      expect(formatAudioExtractStatus('mp3', '128k', 120)).toBe('MP3 · 128k · Est. size: ~1.92 MB');
      expect(formatAudioExtractStatus('wav', '192k', 60)).toContain('WAV (Lossless PCM)');
      expect(formatAudioExtractStatus('wav', '192k', 60)).toContain('~10.58 MB');

      // 96k bitrate is supported in buildAudioExtractArgs
      const m4aArgs = buildAudioExtractArgs('aac', '96k');
      expect(m4aArgs.args).toContain('96k');
    });

    it('renders 4 accessible aria-pressed presets and polite role=status readout in AudioTool Extract tab', () => {
      const file = new File(['dummy'], 'interview.mp4', { type: 'video/mp4' });
      useVideoStore.setState({
        file,
        fileUrl: 'blob:http://localhost/mock-video',
        fileDuration: 120,
      });

      render(
        <MemoryRouter>
          <AudioTool />
        </MemoryRouter>,
      );

      // Switch to Extract Audio tab
      const extractTab = screen.getByRole('tab', { name: /Extract Audio/i });
      fireEvent.mouseDown(extractTab);
      fireEvent.click(extractTab);

      const podcastBtn = screen.getByTestId('audio-extract-preset-podcast-mp3');
      const hqBtn = screen.getByTestId('audio-extract-preset-hq-mp3');
      const voiceBtn = screen.getByTestId('audio-extract-preset-voice-m4a');
      const wavBtn = screen.getByTestId('audio-extract-preset-lossless-wav');

      expect(podcastBtn).toHaveAttribute('aria-pressed', 'false');
      fireEvent.click(podcastBtn);
      expect(podcastBtn).toHaveAttribute('aria-pressed', 'true');
      expect(screen.getByTestId('audio-extract-live-status')).toHaveTextContent('MP3 · 128k · Est. size: ~1.92 MB');

      fireEvent.click(voiceBtn);
      expect(voiceBtn).toHaveAttribute('aria-pressed', 'true');
      expect(screen.getByTestId('audio-extract-live-status')).toHaveTextContent('AAC / M4A · 96k · Est. size: ~1.44 MB');

      fireEvent.click(hqBtn);
      expect(hqBtn).toHaveAttribute('aria-pressed', 'true');
      expect(screen.getByTestId('audio-extract-live-status')).toHaveTextContent('MP3 · 320k · Est. size: ~4.80 MB');

      fireEvent.click(wavBtn);
      expect(wavBtn).toHaveAttribute('aria-pressed', 'true');
      expect(screen.getByTestId('audio-extract-live-status')).toHaveTextContent('WAV (Lossless PCM)');
    });
  });

  describe('4. Wave 29 SEO / AEO / GEO Guide Registration', () => {
    it('registers 4 new non-duplicate /guides/* pages with backing JSON files', () => {
      const expectedSlugs = [
        'ripple-trim-and-cut-video-with-keyboard-shortcuts',
        'batch-edit-multiple-video-clips-in-browser',
        'convert-video-to-podcast-mp3-or-wav-offline',
        'split-and-rearrange-video-scenes-without-uploading',
      ];
      const slugs = programmaticIndex.map((entry) => entry.slug);
      expect(new Set(slugs).size).toBe(slugs.length);

      for (const slug of expectedSlugs) {
        expect(slugs).toContain(slug);
        const filePath = path.resolve(process.cwd(), 'src/lib/seo/data/programmatic', `${slug}.json`);
        expect(fs.existsSync(filePath)).toBe(true);
      }
    });
  });
});
