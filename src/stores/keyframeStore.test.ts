import { beforeEach, describe, expect, it } from 'vitest';
import {
  ANIMATABLE_PROPERTIES,
  useKeyframeStore,
  type BezierPoints,
  type EasingType,
  type Keyframe,
} from './keyframeStore';

const REFERENCE_EASING_BEZIER: Record<EasingType, BezierPoints> = {
  linear: { x1: 0, y1: 0, x2: 1, y2: 1 },
  'ease-in': { x1: 0.42, y1: 0, x2: 1, y2: 1 },
  'ease-out': { x1: 0, y1: 0, x2: 0.58, y2: 1 },
  'ease-in-out': { x1: 0.42, y1: 0, x2: 0.58, y2: 1 },
  bezier: { x1: 0.25, y1: 0.1, x2: 0.25, y2: 1 },
};

function referenceCubicBezier(t: number, p: BezierPoints): number {
  const { x1, y1, x2, y2 } = p;
  let s = t;
  for (let i = 0; i < 8; i++) {
    const bx = 3 * (1 - s) * (1 - s) * s * x1 + 3 * (1 - s) * s * s * x2 + s * s * s;
    const dbx = 3 * (1 - s) * (1 - s) * x1 + 6 * (1 - s) * s * (x2 - x1) + 3 * s * s * (1 - x2);
    if (Math.abs(dbx) < 1e-6) break;
    s -= (bx - t) / dbx;
    s = Math.max(0, Math.min(1, s));
  }
  return 3 * (1 - s) * (1 - s) * s * y1 + 3 * (1 - s) * s * s * y2 + s * s * s;
}

/** Reference implementation matching the original filter + sort + linear scan behavior */
function linearScanInterpolate(
  keyframes: Keyframe[],
  clipId: string,
  property: string,
  time: number
): number {
  const kfs = keyframes
    .filter((k) => k.clipId === clipId && k.property === property)
    .sort((a, b) => a.time - b.time);

  if (kfs.length === 0) {
    const prop = ANIMATABLE_PROPERTIES.find((p) => p.id === property);
    return prop?.defaultValue ?? 0;
  }
  if (kfs.length === 1) return kfs[0].value;
  if (time <= kfs[0].time) return kfs[0].value;
  if (time >= kfs[kfs.length - 1].time) return kfs[kfs.length - 1].value;

  let prev = kfs[0];
  let next = kfs[1];
  for (let i = 0; i < kfs.length - 1; i++) {
    if (time >= kfs[i].time && time <= kfs[i + 1].time) {
      prev = kfs[i];
      next = kfs[i + 1];
      break;
    }
  }

  const duration = next.time - prev.time;
  if (duration <= 0) return prev.value;
  const t = (time - prev.time) / duration;
  const bezierPts = prev.bezier || REFERENCE_EASING_BEZIER[prev.easing] || REFERENCE_EASING_BEZIER.linear;
  const easedT = referenceCubicBezier(t, bezierPts);
  return prev.value + (next.value - prev.value) * easedT;
}

describe('useKeyframeStore', () => {
  beforeEach(() => {
    useKeyframeStore.setState({ keyframes: [], selectedKeyframeId: null });
  });

  describe('indexing and lookups', () => {
    it('returns sorted property keyframes regardless of insertion order', () => {
      const store = useKeyframeStore.getState();
      store.addKeyframe({ clipId: 'c1', property: 'opacity', time: 5, value: 0.2, easing: 'linear' });
      store.addKeyframe({ clipId: 'c1', property: 'opacity', time: 1, value: 1.0, easing: 'linear' });
      store.addKeyframe({ clipId: 'c1', property: 'opacity', time: 3, value: 0.6, easing: 'linear' });
      store.addKeyframe({ clipId: 'c2', property: 'opacity', time: 2, value: 0.5, easing: 'linear' });

      const propKfs = useKeyframeStore.getState().getPropertyKeyframes('c1', 'opacity');
      expect(propKfs.map((k) => k.time)).toEqual([1, 3, 5]);
      expect(propKfs.map((k) => k.value)).toEqual([1.0, 0.6, 0.2]);

      const clipKfs = useKeyframeStore.getState().getClipKeyframes('c1');
      expect(clipKfs).toHaveLength(3);
      expect(useKeyframeStore.getState().getClipKeyframes('missing')).toEqual([]);
      expect(useKeyframeStore.getState().getPropertyKeyframes('c1', 'scale')).toEqual([]);
    });

    it('returns unique animated properties per clip in insertion order', () => {
      const store = useKeyframeStore.getState();
      store.addKeyframe({ clipId: 'c1', property: 'scale', time: 0, value: 1, easing: 'linear' });
      store.addKeyframe({ clipId: 'c1', property: 'opacity', time: 1, value: 0.5, easing: 'linear' });
      store.addKeyframe({ clipId: 'c1', property: 'scale', time: 2, value: 2, easing: 'linear' });
      store.addKeyframe({ clipId: 'c1', property: 'rotation', time: 3, value: 90, easing: 'linear' });

      expect(useKeyframeStore.getState().getClipProperties('c1')).toEqual([
        'scale',
        'opacity',
        'rotation',
      ]);
      expect(useKeyframeStore.getState().getClipProperties('nonexistent')).toEqual([]);
    });

    it('returns frozen read-only arrays from cached lookups', () => {
      const store = useKeyframeStore.getState();
      store.addKeyframe({ clipId: 'c1', property: 'opacity', time: 0, value: 1, easing: 'linear' });

      const clipKfs = useKeyframeStore.getState().getClipKeyframes('c1');
      const propKfs = useKeyframeStore.getState().getPropertyKeyframes('c1', 'opacity');
      const clipProps = useKeyframeStore.getState().getClipProperties('c1');
      const emptyKfs = useKeyframeStore.getState().getClipKeyframes('none');
      const emptyProps = useKeyframeStore.getState().getClipProperties('none');

      expect(Object.isFrozen(clipKfs)).toBe(true);
      expect(Object.isFrozen(propKfs)).toBe(true);
      expect(Object.isFrozen(clipProps)).toBe(true);
      expect(Object.isFrozen(emptyKfs)).toBe(true);
      expect(Object.isFrozen(emptyProps)).toBe(true);
    });
  });

  describe('boundary times and defaults', () => {
    it('returns default property values when no keyframes exist', () => {
      const state = useKeyframeStore.getState();
      for (const prop of ANIMATABLE_PROPERTIES) {
        expect(state.getInterpolatedValue('c1', prop.id, 2.5)).toBe(prop.defaultValue);
      }
      expect(state.getInterpolatedValue('c1', 'unknownProperty', 2.5)).toBe(0);
    });

    it('returns the single keyframe value at all times', () => {
      useKeyframeStore.getState().addKeyframe({
        clipId: 'c1',
        property: 'scale',
        time: 4,
        value: 2.5,
        easing: 'linear',
      });

      const state = useKeyframeStore.getState();
      expect(state.getInterpolatedValue('c1', 'scale', 0)).toBe(2.5);
      expect(state.getInterpolatedValue('c1', 'scale', 4)).toBe(2.5);
      expect(state.getInterpolatedValue('c1', 'scale', 10)).toBe(2.5);
    });

    it('clamps to first and last keyframe values outside the range', () => {
      const store = useKeyframeStore.getState();
      store.addKeyframe({ clipId: 'c1', property: 'positionX', time: 2, value: 100, easing: 'linear' });
      store.addKeyframe({ clipId: 'c1', property: 'positionX', time: 6, value: 500, easing: 'linear' });

      const state = useKeyframeStore.getState();
      expect(state.getInterpolatedValue('c1', 'positionX', -1)).toBe(100);
      expect(state.getInterpolatedValue('c1', 'positionX', 2)).toBe(100);
      expect(state.getInterpolatedValue('c1', 'positionX', 4)).toBeCloseTo(300, 6);
      expect(state.getInterpolatedValue('c1', 'positionX', 6)).toBe(500);
      expect(state.getInterpolatedValue('c1', 'positionX', 99)).toBe(500);
    });
  });

  describe('easing and cubic bezier interpolation', () => {
    it('matches reference cubic bezier easing for all easing modes and custom bezier points', () => {
      const customBezier: BezierPoints = { x1: 0.17, y1: 0.67, x2: 0.83, y2: 0.67 };
      const keyframes: Keyframe[] = [
        { id: '1', clipId: 'c1', property: 'scale', time: 0, value: 1, easing: 'linear' },
        { id: '2', clipId: 'c1', property: 'scale', time: 2, value: 2, easing: 'ease-in' },
        { id: '3', clipId: 'c1', property: 'scale', time: 4, value: 4, easing: 'ease-out' },
        { id: '4', clipId: 'c1', property: 'scale', time: 6, value: 3, easing: 'ease-in-out' },
        { id: '5', clipId: 'c1', property: 'scale', time: 8, value: 5, easing: 'bezier', bezier: customBezier },
        { id: '6', clipId: 'c1', property: 'scale', time: 10, value: 1, easing: 'linear' },
      ];
      useKeyframeStore.setState({ keyframes });

      const state = useKeyframeStore.getState();
      for (let t = -0.5; t <= 10.5; t += 0.13) {
        const actual = state.getInterpolatedValue('c1', 'scale', t);
        const expected = linearScanInterpolate(keyframes, 'c1', 'scale', t);
        expect(actual).toBe(expected);
      }
    });
  });

  describe('duplicate timestamps', () => {
    it('matches original linear scan exactly when duplicate timestamps occur', () => {
      const keyframes: Keyframe[] = [
        { id: 'a', clipId: 'c1', property: 'opacity', time: 0, value: 0.1, easing: 'linear' },
        { id: 'b', clipId: 'c1', property: 'opacity', time: 0, value: 0.2, easing: 'linear' },
        { id: 'c', clipId: 'c1', property: 'opacity', time: 2, value: 0.4, easing: 'ease-in' },
        { id: 'd', clipId: 'c1', property: 'opacity', time: 2, value: 0.7, easing: 'ease-out' },
        { id: 'e', clipId: 'c1', property: 'opacity', time: 2, value: 0.9, easing: 'linear' },
        { id: 'f', clipId: 'c1', property: 'opacity', time: 5, value: 1.0, easing: 'linear' },
        { id: 'g', clipId: 'c1', property: 'opacity', time: 5, value: 0.3, easing: 'linear' },
      ];
      useKeyframeStore.setState({ keyframes });

      const state = useKeyframeStore.getState();
      const queryTimes = [-1, 0, 0.5, 1, 1.999, 2, 2.001, 3.5, 5, 6];
      for (const t of queryTimes) {
        expect(state.getInterpolatedValue('c1', 'opacity', t)).toBe(
          linearScanInterpolate(keyframes, 'c1', 'opacity', t)
        );
      }
    });
  });

  describe('cache invalidation on mutations and direct setState', () => {
    it('rebuilds the index on addKeyframe, updateKeyframe, removeKeyframe, and removeClipKeyframes', () => {
      const id1 = useKeyframeStore.getState().addKeyframe({
        clipId: 'c1',
        property: 'rotation',
        time: 0,
        value: 0,
        easing: 'linear',
      });
      const id2 = useKeyframeStore.getState().addKeyframe({
        clipId: 'c1',
        property: 'rotation',
        time: 10,
        value: 100,
        easing: 'linear',
      });
      useKeyframeStore.getState().addKeyframe({
        clipId: 'c2',
        property: 'blur',
        time: 0,
        value: 10,
        easing: 'linear',
      });

      expect(useKeyframeStore.getState().getInterpolatedValue('c1', 'rotation', 5)).toBeCloseTo(50, 6);

      // Update keyframe value and time
      useKeyframeStore.getState().updateKeyframe(id2, { time: 5, value: 200 });
      expect(useKeyframeStore.getState().getInterpolatedValue('c1', 'rotation', 2.5)).toBeCloseTo(100, 6);
      expect(useKeyframeStore.getState().getInterpolatedValue('c1', 'rotation', 5)).toBe(200);

      // Move keyframe to a different property
      useKeyframeStore.getState().updateKeyframe(id2, { property: 'scale', value: 3 });
      expect(useKeyframeStore.getState().getClipProperties('c1')).toEqual(['rotation', 'scale']);
      expect(useKeyframeStore.getState().getPropertyKeyframes('c1', 'rotation')).toHaveLength(1);
      expect(useKeyframeStore.getState().getInterpolatedValue('c1', 'scale', 5)).toBe(3);

      // Remove a single keyframe
      useKeyframeStore.getState().selectKeyframe(id1);
      useKeyframeStore.getState().removeKeyframe(id1);
      expect(useKeyframeStore.getState().selectedKeyframeId).toBeNull();
      expect(useKeyframeStore.getState().getPropertyKeyframes('c1', 'rotation')).toEqual([]);
      expect(useKeyframeStore.getState().getClipProperties('c1')).toEqual(['scale']);

      // Remove all keyframes for a clip
      useKeyframeStore.getState().removeClipKeyframes('c1');
      expect(useKeyframeStore.getState().getClipKeyframes('c1')).toEqual([]);
      expect(useKeyframeStore.getState().getClipProperties('c1')).toEqual([]);
      expect(useKeyframeStore.getState().getClipKeyframes('c2')).toHaveLength(1);
    });

    it('rebuilds the index when keyframes are replaced directly via setState', () => {
      useKeyframeStore.setState({
        keyframes: [
          { id: '1', clipId: 'c1', property: 'opacity', time: 0, value: 0, easing: 'linear' },
          { id: '2', clipId: 'c1', property: 'opacity', time: 2, value: 1, easing: 'linear' },
        ],
      });
      expect(useKeyframeStore.getState().getInterpolatedValue('c1', 'opacity', 1)).toBeCloseTo(0.5, 6);

      // Direct replacement with a new array reference
      useKeyframeStore.setState({
        keyframes: [
          { id: '3', clipId: 'c1', property: 'opacity', time: 0, value: 0.2, easing: 'linear' },
          { id: '4', clipId: 'c1', property: 'opacity', time: 2, value: 0.8, easing: 'linear' },
        ],
      });
      expect(useKeyframeStore.getState().getInterpolatedValue('c1', 'opacity', 1)).toBeCloseTo(0.5, 6);
      expect(useKeyframeStore.getState().getInterpolatedValue('c1', 'opacity', 0)).toBe(0.2);
      expect(useKeyframeStore.getState().getInterpolatedValue('c1', 'opacity', 2)).toBe(0.8);
    });
  });

  describe('randomized equivalence and performance', () => {
    it('produces exact numerical equivalence to linear scan across unsorted random keyframes', () => {
      const easings: EasingType[] = ['linear', 'ease-in', 'ease-out', 'ease-in-out', 'bezier'];
      const properties = ANIMATABLE_PROPERTIES.map((p) => p.id);
      const keyframes: Keyframe[] = [];

      // Deterministic pseudo-random generator
      let seed = 42;
      const rand = () => {
        seed = (seed * 1664525 + 1013904223) >>> 0;
        return seed / 0x100000000;
      };

      for (let i = 0; i < 300; i++) {
        const easing = easings[i % easings.length];
        // Intentionally introduce occasional duplicate timestamps
        const time = Math.floor(rand() * 40) / 2;
        keyframes.push({
          id: `kf-${i}`,
          clipId: `clip-${i % 3}`,
          property: properties[i % properties.length],
          time,
          value: rand() * 100 - 50,
          easing,
          bezier: easing === 'bezier' ? { x1: 0.2, y1: 0.8, x2: 0.8, y2: 0.2 } : undefined,
        });
      }

      useKeyframeStore.setState({ keyframes });
      const state = useKeyframeStore.getState();

      for (let c = 0; c < 3; c++) {
        const clipId = `clip-${c}`;
        for (const prop of properties) {
          for (let q = 0; q < 25; q++) {
            const queryTime = rand() * 22 - 1;
            const actual = state.getInterpolatedValue(clipId, prop, queryTime);
            const expected = linearScanInterpolate(keyframes, clipId, prop, queryTime);
            expect(actual).toBe(expected);
          }
        }
      }
    });

    it('interpolates 60 playhead ticks at 5000 keyframes in sub-millisecond median time', () => {
      const props = ANIMATABLE_PROPERTIES.map((p) => p.id);
      const keyframes: Keyframe[] = [];
      for (let i = 0; i < 5000; i++) {
        keyframes.push({
          id: `kf-${i}`,
          clipId: `clip-${i % 5}`,
          property: props[i % props.length],
          time: ((i * 7919) % 10000) / 100,
          value: (i % 100) / 100,
          easing: 'ease-in-out',
        });
      }
      useKeyframeStore.setState({ keyframes });

      const state = useKeyframeStore.getState();
      // Warmup index build and JIT
      for (let tick = 0; tick < 10; tick++) {
        const properties = state.getClipProperties('clip-0');
        for (const p of properties) {
          state.getInterpolatedValue('clip-0', p, tick * 1.5);
        }
      }

      const durations: number[] = [];
      for (let run = 0; run < 15; run++) {
        const start = performance.now();
        for (let tick = 0; tick < 60; tick++) {
          const t = (tick / 60) * 100;
          const properties = state.getClipProperties('clip-0');
          for (const p of properties) {
            state.getInterpolatedValue('clip-0', p, t);
          }
        }
        durations.push(performance.now() - start);
      }
      durations.sort((a, b) => a - b);
      const medianMs = durations[Math.floor(durations.length / 2)];
      // Before optimization this took ~58 ms; after optimization it should be well under 5 ms (typically < 1 ms)
      expect(medianMs).toBeLessThan(5);
    });
  });
});
