import { describe, it, expect, beforeEach } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import {
  SPEED_RAMP_PRESETS,
  SPEED_RAMP_PRESET_MAP,
  getSpeedRampPreset,
  evaluateSpeedAtTime,
  mapTimelineToSourceTime,
  computeRetimedDuration,
  type SpeedRampPoint,
} from '@/lib/speedRampEngine';
import {
  trackPatchAcrossFrames,
  convertMotionTrackToKeyframes,
  type TrackFrameSample,
} from '@/lib/motionTracker';
import { useEditorStore } from '@/stores/editorStore';
import programmaticIndex from '@/lib/seo/data/programmaticIndex.json';

function createSyntheticSquareFrame(
  width: number,
  height: number,
  squareX: number,
  squareY: number,
  squareSize: number,
  timeSeconds: number,
): TrackFrameSample {
  const rgba = new Uint8ClampedArray(width * height * 4);
  // Subtle dark textured background
  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      const idx = (y * width + x) * 4;
      const bg = ((x + y) % 4) * 4 + 16;
      rgba[idx] = bg;
      rgba[idx + 1] = bg;
      rgba[idx + 2] = bg;
      rgba[idx + 3] = 255;
    }
  }
  // Bright high-contrast square with inner pattern for crisp SAD peak
  for (let dy = 0; dy < squareSize; dy += 1) {
    const py = squareY + dy;
    if (py < 0 || py >= height) continue;
    for (let dx = 0; dx < squareSize; dx += 1) {
      const px = squareX + dx;
      if (px < 0 || px >= width) continue;
      const idx = (py * width + px) * 4;
      const val = dx === 0 || dy === 0 || dx === squareSize - 1 || dy === squareSize - 1 ? 250 : 210;
      rgba[idx] = val;
      rgba[idx + 1] = val;
      rgba[idx + 2] = val;
      rgba[idx + 3] = 255;
    }
  }
  return { timeSeconds, width, height, rgba };
}

describe('Wave 73 — Speed Ramp Engine, Local Motion Tracker & 452-Route SEO', () => {
  describe('1. Speed Ramp / Retiming Curves Engine', () => {
    it('exposes all 4 curated Pro-NLE speed ramp presets via readonly array and Map', () => {
      expect(SPEED_RAMP_PRESETS).toHaveLength(4);
      expect(SPEED_RAMP_PRESET_MAP.size).toBe(4);

      const expectedIds = ['hero-slow-mo', 'flash-cut', 'montage-ramp', 'bullet-time'];
      for (const id of expectedIds) {
        const preset = getSpeedRampPreset(id);
        expect(preset).toBeDefined();
        expect(preset?.points.length).toBeGreaterThanOrEqual(3);
      }

      expect(getSpeedRampPreset('hero-slow-mo')?.label).toBe('Hero Slow-Mo');
      expect(getSpeedRampPreset('flash-cut')?.label).toBe('Flash Cut');
      expect(getSpeedRampPreset('montage-ramp')?.label).toBe('Montage Ramp');
      expect(getSpeedRampPreset('bullet-time')?.label).toBe('Bullet Time');
      expect(getSpeedRampPreset('non-existent')).toBeUndefined();
    });

    it('evaluates speed safely with [0.1, 8.0] clamping, smoothstep/linear easing, and empty fallback', () => {
      expect(evaluateSpeedAtTime([], 1.5)).toBe(1);
      expect(evaluateSpeedAtTime([{ timeSeconds: 0, speed: 0.01 }], 0)).toBe(0.1);
      expect(evaluateSpeedAtTime([{ timeSeconds: 0, speed: 99 }], 0)).toBe(8.0);
      expect(evaluateSpeedAtTime([{ timeSeconds: 0, speed: 2 }], Number.NaN)).toBe(1);

      // Linear midpoint between 1x at t=0 and 3x at t=2 should be exactly 2x at t=1
      const linearPoints: SpeedRampPoint[] = [
        { timeSeconds: 0, speed: 1, easing: 'linear' },
        { timeSeconds: 2, speed: 3, easing: 'linear' },
      ];
      expect(evaluateSpeedAtTime(linearPoints, 0.5)).toBeCloseTo(1.5, 4);
      expect(evaluateSpeedAtTime(linearPoints, 1.0)).toBeCloseTo(2.0, 4);

      // Smoothstep at u=0.25 is 3*(0.25)^2 - 2*(0.25)^3 = 0.15625 => 1 + 2*0.15625 = 1.3125
      const smoothPoints: SpeedRampPoint[] = [
        { timeSeconds: 0, speed: 1, easing: 'smooth' },
        { timeSeconds: 2, speed: 3, easing: 'smooth' },
      ];
      expect(evaluateSpeedAtTime(smoothPoints, 0.5)).toBeCloseTo(1.3125, 4);
      expect(evaluateSpeedAtTime(smoothPoints, 1.0)).toBeCloseTo(2.0, 4);
    });

    it('integrates timeline-to-source time monotonically and computes accurate retimed durations', () => {
      expect(mapTimelineToSourceTime([], 3.5)).toBe(3.5);
      expect(mapTimelineToSourceTime([], -2)).toBe(0);
      expect(mapTimelineToSourceTime([], Number.NaN)).toBe(0);

      // Constant 2x speed: 4s timeline => 8s source; 8s source => 4s timeline
      const doubleSpeed: SpeedRampPoint[] = [
        { timeSeconds: 0, speed: 2, easing: 'linear' },
        { timeSeconds: 10, speed: 2, easing: 'linear' },
      ];
      expect(mapTimelineToSourceTime(doubleSpeed, 4)).toBeCloseTo(8, 3);
      expect(computeRetimedDuration(8, doubleSpeed)).toBeCloseTo(4, 3);

      // Hero Slow-Mo slows down => retimed duration is longer than source duration
      const heroPreset = getSpeedRampPreset('hero-slow-mo')!;
      const heroRetimed = computeRetimedDuration(4, heroPreset.points);
      expect(heroRetimed).toBeGreaterThan(4);
      expect(mapTimelineToSourceTime(heroPreset.points, heroRetimed)).toBeCloseTo(4, 2);

      // Flash Cut speeds up => retimed duration is shorter than source duration
      const flashPreset = getSpeedRampPreset('flash-cut')!;
      const flashRetimed = computeRetimedDuration(4, flashPreset.points);
      expect(flashRetimed).toBeLessThan(4);
      expect(mapTimelineToSourceTime(flashPreset.points, flashRetimed)).toBeCloseTo(4, 2);

      expect(computeRetimedDuration(0, heroPreset.points)).toBe(0);
      expect(computeRetimedDuration(-5, heroPreset.points)).toBe(0);
    });
  });

  describe('2. Local Motion Tracking / Planar Pinning Keyframe Generator', () => {
    it('tracks a synthetic translating high-contrast square across frames with high confidence', () => {
      const width = 64;
      const height = 48;
      const squareSize = 10;
      const positions = [
        { x: 10, y: 12, t: 0.0 },
        { x: 15, y: 14, t: 0.1 },
        { x: 21, y: 17, t: 0.2 },
        { x: 26, y: 21, t: 0.3 },
      ];

      const frames = positions.map((p) =>
        createSyntheticSquareFrame(width, height, p.x, p.y, squareSize, p.t),
      );

      const trackPoints = trackPatchAcrossFrames(
        frames,
        { x: 10, y: 12, width: squareSize, height: squareSize },
        { searchRadius: 10 },
      );

      expect(trackPoints).toHaveLength(positions.length);
      for (let i = 0; i < positions.length; i += 1) {
        const expectedCenterX = positions[i].x + squareSize / 2;
        const expectedCenterY = positions[i].y + squareSize / 2;
        expect(trackPoints[i].timeSeconds).toBeCloseTo(positions[i].t, 4);
        expect(Math.abs(trackPoints[i].x - expectedCenterX)).toBeLessThanOrEqual(1);
        expect(Math.abs(trackPoints[i].y - expectedCenterY)).toBeLessThanOrEqual(1);
        expect(trackPoints[i].confidence).toBeGreaterThanOrEqual(0.95);
      }
    });

    it('handles empty, single-frame, and out-of-bounds inputs safely', () => {
      expect(trackPatchAcrossFrames([], { x: 0, y: 0, width: 8, height: 8 })).toEqual([]);

      const single = createSyntheticSquareFrame(32, 32, 8, 8, 6, 0.5);
      const singleResult = trackPatchAcrossFrames(
        [single],
        { x: -10, y: 500, width: 6, height: 6 },
      );
      expect(singleResult).toHaveLength(1);
      expect(singleResult[0].confidence).toBe(1);
      expect(singleResult[0].x).toBeGreaterThanOrEqual(0);
      expect(singleResult[0].x).toBeLessThanOrEqual(32);
      expect(singleResult[0].y).toBeGreaterThanOrEqual(0);
      expect(singleResult[0].y).toBeLessThanOrEqual(32);
    });

    it('converts tracked pixel coordinates into centered normalized positionX/positionY keyframes', () => {
      const kfs = convertMotionTrackToKeyframes(
        [
          { timeSeconds: 0.2, x: 960, y: 540, confidence: 1 },
          { timeSeconds: 0.0, x: 0, y: 1080, confidence: 0.98 },
          { timeSeconds: 0.4, x: 1920, y: 0, confidence: 0.96 },
        ],
        1920,
        1080,
      );

      expect(kfs.positionX).toEqual([
        { time: 0, value: -1 },
        { time: 0.2, value: 0 },
        { time: 0.4, value: 1 },
      ]);
      expect(kfs.positionY).toEqual([
        { time: 0, value: 1 },
        { time: 0.2, value: 0 },
        { time: 0.4, value: -1 },
      ]);

      expect(convertMotionTrackToKeyframes([], 1920, 1080)).toEqual({
        positionX: [],
        positionY: [],
      });
      expect(
        convertMotionTrackToKeyframes([{ timeSeconds: 0, x: 10, y: 10, confidence: 1 }], 0, 1080),
      ).toEqual({
        positionX: [],
        positionY: [],
      });
    });
  });

  describe('3. Store Actions (Single-Snapshot Undo/Redo & Locked-Track Safety)', () => {
    beforeEach(() => {
      useEditorStore.getState().resetProject();
    });

    it('applies speed ramps in a single undoable snapshot with locked-track protection', () => {
      const store = useEditorStore.getState();
      const mediaId = 'media-ramp-1';
      store.addMediaFile({
        id: mediaId,
        url: 'blob:test-ramp',
        name: 'action.mp4',
        duration: 10,
        width: 1920,
        height: 1080,
        size: 1024,
        type: 'video',
        addedAt: Date.now(),
      });
      const v1Track = useEditorStore.getState().tracks.find((t) => t.type === 'video')!;
      const clipId = 'clip-ramp-1';
      useEditorStore.getState().addClip({
        id: clipId,
        trackId: v1Track.id,
        type: 'video',
        sourceFileId: mediaId,
        sourceFileName: 'action.mp4',
        startOnTimeline: 0,
        trimStart: 0,
        trimEnd: 4,
        duration: 4,
        sourceDuration: 10,
        filters: [],
        color: '#3b82f6',
        label: 'Action Shot',
        opacity: 1,
        volume: 1,
        speed: 1,
      });

      const heroPoints = [...getSpeedRampPreset('hero-slow-mo')!.points];

      // Locked track guard
      useEditorStore.getState().toggleTrackLock(v1Track.id);
      const lockedApplied = useEditorStore
        .getState()
        .applyClipSpeedRamp(clipId, heroPoints, 'hero-slow-mo');
      expect(lockedApplied).toBe(false);
      expect(useEditorStore.getState().clips[clipId].speedRamp).toBeUndefined();

      // Unlock and apply
      useEditorStore.getState().toggleTrackLock(v1Track.id);
      const pastBefore = useEditorStore.getState().past.length;
      const applied = useEditorStore
        .getState()
        .applyClipSpeedRamp(clipId, heroPoints, 'hero-slow-mo');

      expect(applied).toBe(true);
      expect(useEditorStore.getState().past.length).toBe(pastBefore + 1);
      const updated = useEditorStore.getState().clips[clipId];
      expect(updated.speedRamp?.presetId).toBe('hero-slow-mo');
      expect(updated.speedRamp?.points).toHaveLength(4);
      expect(updated.duration).toBeGreaterThan(4);

      // Undo restores original clip cleanly
      useEditorStore.getState().undo();
      const undone = useEditorStore.getState().clips[clipId];
      expect(undone.speedRamp).toBeUndefined();
      expect(undone.duration).toBeCloseTo(4, 3);
      expect(undone.speed).toBe(1);

      // Redo reapplies speed ramp
      useEditorStore.getState().redo();
      const redone = useEditorStore.getState().clips[clipId];
      expect(redone.speedRamp?.presetId).toBe('hero-slow-mo');
      expect(redone.duration).toBeGreaterThan(4);
    });

    it('applies motion track keyframes in a single undoable snapshot with locked-track protection', () => {
      const v1Track = useEditorStore.getState().tracks.find((t) => t.type === 'video')!;
      const clipId = 'clip-track-1';
      useEditorStore.getState().addClip({
        id: clipId,
        trackId: v1Track.id,
        type: 'text',
        sourceFileId: '',
        sourceFileName: 'Callout',
        startOnTimeline: 0,
        trimStart: 0,
        trimEnd: 4,
        duration: 4,
        filters: [],
        color: '#a855f7',
        label: 'Pinned Callout',
        opacity: 1,
        volume: 1,
        speed: 1,
      });

      const trackPoints = [
        { timeSeconds: 0, x: 480, y: 270, confidence: 1 },
        { timeSeconds: 1, x: 960, y: 540, confidence: 0.99 },
        { timeSeconds: 2, x: 1440, y: 810, confidence: 0.97 },
      ];

      // Locked track guard
      useEditorStore.getState().toggleTrackLock(v1Track.id);
      const lockedCount = useEditorStore
        .getState()
        .applyMotionTrackKeyframes(clipId, trackPoints, 1920, 1080);
      expect(lockedCount).toBe(0);
      expect(useEditorStore.getState().clips[clipId].motionTrackKeyframes).toBeUndefined();

      // Unlock and apply
      useEditorStore.getState().toggleTrackLock(v1Track.id);
      const pastBefore = useEditorStore.getState().past.length;
      const appliedCount = useEditorStore
        .getState()
        .applyMotionTrackKeyframes(clipId, trackPoints, 1920, 1080);

      expect(appliedCount).toBe(3);
      expect(useEditorStore.getState().past.length).toBe(pastBefore + 1);
      const updated = useEditorStore.getState().clips[clipId];
      expect(updated.motionTrackKeyframes?.positionX).toEqual([
        { time: 0, value: -0.5 },
        { time: 1, value: 0 },
        { time: 2, value: 0.5 },
      ]);
      expect(updated.motionTrackKeyframes?.positionY).toEqual([
        { time: 0, value: -0.5 },
        { time: 1, value: 0 },
        { time: 2, value: 0.5 },
      ]);

      // Undo & Redo
      useEditorStore.getState().undo();
      expect(useEditorStore.getState().clips[clipId].motionTrackKeyframes).toBeUndefined();

      useEditorStore.getState().redo();
      expect(useEditorStore.getState().clips[clipId].motionTrackKeyframes?.positionX).toHaveLength(3);
    });
  });

  describe('4. 452-Route SEO/AEO/GEO Expansion Parity', () => {
    it('registers all 4 Wave 73 Pro-NLE guides without duplicates and updates sitemap.xml, llms.txt & llms-full.txt to 452 routes', () => {
      const slugs = programmaticIndex.map((entry) => entry.slug);
      expect(new Set(slugs).size).toBe(slugs.length);

      const wave73Slugs = [
        'speed-ramp-slow-motion-curves-browser-video-editor-privately',
        'motion-tracking-pin-text-moving-object-browser-no-upload',
        'detect-scene-cuts-auto-split-video-clips-browser-privately',
        'edit-video-to-music-beats-auto-beat-markers-browser',
      ];

      for (const slug of wave73Slugs) {
        expect(slugs).toContain(slug);
      }

      const sitemap = fs.readFileSync(path.resolve(process.cwd(), 'public/sitemap.xml'), 'utf8');
      const locMatches = sitemap.match(/<loc>/g) ?? [];
      expect(locMatches.length).toBeGreaterThanOrEqual(452);
      for (const slug of wave73Slugs) {
        expect(sitemap).toContain(`/guides/${slug}</loc>`);
      }

      const llmsTxt = fs.readFileSync(path.resolve(process.cwd(), 'public/llms.txt'), 'utf8');
      const llmsFullTxt = fs.readFileSync(path.resolve(process.cwd(), 'public/llms-full.txt'), 'utf8');
      const llmsCountMatch = llmsTxt.match(/(\d+) prerendered routes/);
      const llmsFullCountMatch = llmsFullTxt.match(/(\d+) static SEO\/AEO routes/);
      expect(Number(llmsCountMatch?.[1] ?? 0)).toBeGreaterThanOrEqual(452);
      expect(Number(llmsFullCountMatch?.[1] ?? 0)).toBeGreaterThanOrEqual(452);
    });
  });
});
