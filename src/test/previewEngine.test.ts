import { describe, it, expect } from 'vitest';
import type { Clip, MediaFile, Track } from '@/stores/editorStore';
import {
  buildClipVisualEffects,
  clampMediaPlaybackRate,
  clampMediaVolume,
  computeClipSourceTime,
  evaluateTimelineAtPlayhead,
  extractActiveTextOverlays,
  formatShuttleIndicator,
  getTimelineDuration,
  normalizeTextOverlayPosition,
} from '@/lib/previewEngine';

const makeTrack = (overrides: Partial<Track> = {}): Track => ({
  id: 'v1',
  type: 'video',
  label: 'V1',
  muted: false,
  locked: false,
  height: 64,
  ...overrides,
});

const makeMedia = (overrides: Partial<MediaFile> = {}): MediaFile => ({
  id: 'm1',
  file: new File([''], 'clip.mp4', { type: 'video/mp4' }),
  url: 'blob:video-1',
  name: 'clip.mp4',
  duration: 10,
  width: 1920,
  height: 1080,
  size: 1024,
  type: 'video',
  addedAt: 0,
  ...overrides,
});

const makeClip = (overrides: Partial<Clip> = {}): Clip => ({
  id: 'c1',
  trackId: 'v1',
  sourceFileId: 'm1',
  sourceFileName: 'clip.mp4',
  startOnTimeline: 0,
  trimStart: 0,
  trimEnd: 10,
  duration: 10,
  filters: [],
  color: 'hsl(210 100% 56%)',
  label: 'clip',
  opacity: 1,
  volume: 1,
  speed: 1,
  ...overrides,
});

describe('previewEngine', () => {
  describe('getTimelineDuration', () => {
    it('returns max clip end across all clips', () => {
      const clips = {
        c1: makeClip({ id: 'c1', startOnTimeline: 0, duration: 5 }),
        c2: makeClip({ id: 'c2', startOnTimeline: 7, duration: 4.5 }),
      };
      expect(getTimelineDuration(clips)).toBeCloseTo(11.5);
    });

    it('falls back to fallbackDuration when timeline has no clips', () => {
      expect(getTimelineDuration({}, 12)).toBe(12);
      expect(getTimelineDuration({})).toBe(0);
    });
  });

  describe('computeClipSourceTime', () => {
    it('calculates source time from trimStart, startOnTimeline, and speed', () => {
      const clip = makeClip({
        startOnTimeline: 5,
        trimStart: 2,
        trimEnd: 12,
        duration: 5,
        speed: 2,
      });
      expect(computeClipSourceTime(clip, 5, 20)).toBeCloseTo(2);
      expect(computeClipSourceTime(clip, 6.5, 20)).toBeCloseTo(5);
      expect(computeClipSourceTime(clip, 10, 20)).toBeCloseTo(12);
    });

    it('clamps source time to trimEnd and mediaDuration', () => {
      const clip = makeClip({
        startOnTimeline: 0,
        trimStart: 1,
        trimEnd: 4,
        duration: 10,
        speed: 2,
      });
      expect(computeClipSourceTime(clip, 5, 10)).toBe(4);
    });
  });

  describe('evaluateTimelineAtPlayhead', () => {
    it('resolves active visual and audio clips in track order and returns empty in gaps', () => {
      const tracks = [
        makeTrack({ id: 'v1', type: 'video', label: 'V1' }),
        makeTrack({ id: 'v2', type: 'video', label: 'V2' }),
        makeTrack({ id: 'a1', type: 'audio', label: 'A1', muted: true }),
      ];
      const media = [
        makeMedia({ id: 'm1', url: 'blob:v1', type: 'video' }),
        makeMedia({ id: 'm2', url: 'blob:img', type: 'image' }),
        makeMedia({ id: 'm3', url: 'blob:a1', type: 'audio' }),
      ];
      const clips = {
        c1: makeClip({ id: 'c1', trackId: 'v1', sourceFileId: 'm1', startOnTimeline: 0, duration: 4 }),
        c2: makeClip({ id: 'c2', trackId: 'v2', sourceFileId: 'm2', startOnTimeline: 2, duration: 3 }),
        c3: makeClip({
          id: 'c3',
          trackId: 'v1',
          sourceFileId: 'm1',
          startOnTimeline: 7,
          trimStart: 3,
          trimEnd: 8,
          duration: 5,
          filters: [{ id: 'f1', type: 'pixelate', params: { size: 10 } }],
        }),
        a1: makeClip({ id: 'a1', trackId: 'a1', sourceFileId: 'm3', startOnTimeline: 0, duration: 10 }),
      };

      // At t = 3: c1 (v1), c2 (v2), and a1 (a1 muted) are active
      const at3 = evaluateTimelineAtPlayhead(tracks, clips, media, 3);
      expect(at3.visualClips.map((v) => v.clip.id)).toEqual(['c1', 'c2']);
      expect(at3.audioClips.map((a) => a.clip.id)).toEqual(['a1']);
      expect(at3.audioClips[0].effectiveMuted).toBe(true);
      expect(at3.exportOnlyFilters).toEqual([]);

      // At t = 6: visual gap -> no visual clips (renders black frame)
      const at6 = evaluateTimelineAtPlayhead(tracks, clips, media, 6);
      expect(at6.visualClips).toHaveLength(0);
      expect(at6.audioClips).toHaveLength(1);

      // At t = 8: c3 is active with sourceTime = 4 and 1 export-only filter
      const at8 = evaluateTimelineAtPlayhead(tracks, clips, media, 8);
      expect(at8.visualClips.map((v) => v.clip.id)).toEqual(['c3']);
      expect(at8.visualClips[0].sourceTime).toBeCloseTo(4);
      expect(at8.exportOnlyFilters).toEqual(['pixelate']);
    });
  });

  describe('clampMediaPlaybackRate & clampMediaVolume', () => {
    it('guards against negative, zero, NaN, and out-of-range playback rates', () => {
      expect(clampMediaPlaybackRate(-1)).toBe(1);
      expect(clampMediaPlaybackRate(-8)).toBe(1);
      expect(clampMediaPlaybackRate(0)).toBe(1);
      expect(clampMediaPlaybackRate(Number.NaN)).toBe(1);
      expect(clampMediaPlaybackRate(0.01)).toBe(0.0625);
      expect(clampMediaPlaybackRate(32)).toBe(16);
      expect(clampMediaPlaybackRate(2)).toBe(2);
    });

    it('clamps DOM media volume to [0, 1] and zeroes when muted', () => {
      expect(clampMediaVolume(2.0, 1.0, false)).toBe(1);
      expect(clampMediaVolume(0.5, 0.5, false)).toBeCloseTo(0.25);
      expect(clampMediaVolume(1.5, 1.0, true)).toBe(0);
    });
  });

  describe('buildClipVisualEffects', () => {
    it('maps CSS-compatible filters, transforms, fades, vignette, and keyframes', () => {
      const clip = makeClip({
        startOnTimeline: 2,
        duration: 10,
        opacity: 0.8,
        filters: [
          { id: '1', type: 'blur', params: { intensity: 4 } },
          { id: '2', type: 'brightness', params: { value: 0.2 } },
          { id: '3', type: 'contrast', params: { value: 1.3 } },
          { id: '4', type: 'saturation', params: { value: 1.5 } },
          { id: '5', type: 'vintage', params: {} },
          { id: '6', type: 'grayscale', params: {} },
          { id: '7', type: 'sepia', params: {} },
          { id: '8', type: 'invert', params: {} },
          { id: '9', type: 'fade-in', params: { duration: 2 } },
          { id: '10', type: 'vignette', params: { intensity: 0.6 } },
          { id: '11', type: 'rotate', params: { degrees: 90 } },
          { id: '12', type: 'flip', params: { direction: 'horizontal' } },
        ],
      });

      // Playhead at t = 3 (1s into a 2s fade-in -> 0.5 multiplier * 0.8 opacity = 0.4)
      const effects = buildClipVisualEffects(clip, 3, { scale: 1.2, positionX: 10, positionY: -5 });
      expect(effects.opacity).toBeCloseTo(0.4);
      expect(effects.vignetteIntensity).toBeCloseTo(0.6);
      expect(effects.filter).toContain('blur(4px)');
      expect(effects.filter).toContain('brightness(1.200)');
      expect(effects.filter).toContain('contrast(1.300)');
      expect(effects.filter).toContain('saturate(1.500)');
      expect(effects.filter).toContain('sepia(0.45)');
      expect(effects.filter).toContain('grayscale(1)');
      expect(effects.filter).toContain('sepia(1)');
      expect(effects.filter).toContain('invert(1)');
      expect(effects.transform).toContain('translate(10px, -5px)');
      expect(effects.transform).toContain('scale(1.2)');
      expect(effects.transform).toContain('rotate(90deg)');
      expect(effects.transform).toContain('scaleX(-1)');
    });

    it('applies fade-out near clip end', () => {
      const clip = makeClip({
        startOnTimeline: 0,
        duration: 10,
        opacity: 1,
        filters: [{ id: 'fo', type: 'fade-out', params: { duration: 2 } }],
      });
      expect(buildClipVisualEffects(clip, 9).opacity).toBeCloseTo(0.5);
    });
  });

  describe('text overlay normalization and extraction', () => {
    it('defaults missing coordinates to (50, 80) and clamps to 5%..95%', () => {
      expect(normalizeTextOverlayPosition(undefined, undefined)).toEqual({
        xPercent: 50,
        yPercent: 80,
      });
      expect(normalizeTextOverlayPosition(0, 100)).toEqual({
        xPercent: 5,
        yPercent: 95,
      });
      expect(normalizeTextOverlayPosition(960, 864, 1920, 1080)).toEqual({
        xPercent: 50,
        yPercent: 80,
      });
    });

    it('extracts both text-overlay and styled-text-overlay across multiple active clips', () => {
      const track = makeTrack();
      const clip1 = makeClip({
        id: 'c1',
        filters: [{ id: 't1', type: 'text-overlay', params: { text: 'Hello' } }],
      });
      const clip2 = makeClip({
        id: 'c2',
        filters: [
          {
            id: 't2',
            type: 'styled-text-overlay',
            params: { text: 'Styled', x: 50, y: 20, bg: true, bgColor: 'black@0.4', outline: 2 },
          },
        ],
      });

      const overlays = extractActiveTextOverlays([
        { clip: clip1, track, trackIndex: 0, media: null, sourceTime: 0, effectiveMuted: false },
        { clip: clip2, track, trackIndex: 1, media: null, sourceTime: 0, effectiveMuted: false },
      ]);

      expect(overlays).toHaveLength(2);
      expect(overlays[0]).toMatchObject({ text: 'Hello', xPercent: 50, yPercent: 80 });
      expect(overlays[1]).toMatchObject({
        text: 'Styled',
        xPercent: 50,
        yPercent: 20,
        bg: true,
        bgColor: 'rgba(0, 0, 0, 0.4)',
        outline: 2,
      });
    });
  });

  describe('formatShuttleIndicator', () => {
    it('formats reverse and fast-forward shuttle pills', () => {
      expect(formatShuttleIndicator(true, -2)).toEqual({ label: '◀ 2×', direction: 'reverse' });
      expect(formatShuttleIndicator(true, 4)).toEqual({ label: '4× ▶', direction: 'forward' });
      expect(formatShuttleIndicator(true, 1)).toBeNull();
      expect(formatShuttleIndicator(false, -2)).toBeNull();
    });
  });
});
