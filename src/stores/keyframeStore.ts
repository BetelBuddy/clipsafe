import { create } from 'zustand';

export type EasingType = 'linear' | 'ease-in' | 'ease-out' | 'ease-in-out' | 'bezier';

export interface BezierPoints {
  x1: number; y1: number;
  x2: number; y2: number;
}

export interface Keyframe {
  id: string;
  clipId: string;
  property: string; // 'positionX' | 'positionY' | 'scale' | 'rotation' | 'opacity' | 'blur' | 'volume'
  time: number; // absolute time on timeline
  value: number;
  easing: EasingType;
  bezier?: BezierPoints;
}

export const ANIMATABLE_PROPERTIES = [
  { id: 'positionX', label: 'Position X', defaultValue: 0, min: -1920, max: 1920 },
  { id: 'positionY', label: 'Position Y', defaultValue: 0, min: -1080, max: 1080 },
  { id: 'scale', label: 'Scale', defaultValue: 1, min: 0.1, max: 5, step: 0.01 },
  { id: 'rotation', label: 'Rotation', defaultValue: 0, min: -360, max: 360 },
  { id: 'opacity', label: 'Opacity', defaultValue: 1, min: 0, max: 1, step: 0.01 },
  { id: 'blur', label: 'Blur', defaultValue: 0, min: 0, max: 50 },
  { id: 'volume', label: 'Volume', defaultValue: 1, min: 0, max: 2, step: 0.01 },
] as const;

const DEFAULT_PROPERTY_VALUES: ReadonlyMap<string, number> = new Map(
  ANIMATABLE_PROPERTIES.map((p) => [p.id, p.defaultValue])
);

const EMPTY_KEYFRAMES: readonly Keyframe[] = Object.freeze([]);
const EMPTY_PROPERTIES: readonly string[] = Object.freeze([]);

interface KeyframeIndex {
  byClip: Map<string, readonly Keyframe[]>;
  byClipProperty: Map<string, Map<string, readonly Keyframe[]>>;
  clipProperties: Map<string, readonly string[]>;
}

let cachedKeyframes: Keyframe[] | null = null;
let cachedIndex: KeyframeIndex | null = null;

/** Lazily builds and caches per-clip and sorted per-(clip, property) lookup maps keyed by array reference */
function getKeyframeIndex(keyframes: Keyframe[]): KeyframeIndex {
  if (cachedKeyframes === keyframes && cachedIndex !== null) {
    return cachedIndex;
  }

  const mutableByClip = new Map<string, Keyframe[]>();
  const mutableByClipProperty = new Map<string, Map<string, Keyframe[]>>();

  for (let i = 0; i < keyframes.length; i++) {
    const kf = keyframes[i];

    let clipList = mutableByClip.get(kf.clipId);
    if (!clipList) {
      clipList = [];
      mutableByClip.set(kf.clipId, clipList);
    }
    clipList.push(kf);

    let propMap = mutableByClipProperty.get(kf.clipId);
    if (!propMap) {
      propMap = new Map<string, Keyframe[]>();
      mutableByClipProperty.set(kf.clipId, propMap);
    }
    let propList = propMap.get(kf.property);
    if (!propList) {
      propList = [];
      propMap.set(kf.property, propList);
    }
    propList.push(kf);
  }

  const prevByClip = cachedIndex?.byClip;
  const byClip = new Map<string, readonly Keyframe[]>();
  for (const [clipId, list] of mutableByClip) {
    const prevList = prevByClip?.get(clipId);
    if (
      prevList &&
      prevList.length === list.length &&
      list.every((kf, idx) => prevList[idx] === kf)
    ) {
      byClip.set(clipId, prevList);
    } else {
      byClip.set(clipId, Object.freeze(list));
    }
  }

  const byClipProperty = new Map<string, Map<string, readonly Keyframe[]>>();
  const clipProperties = new Map<string, readonly string[]>();
  for (const [clipId, propMap] of mutableByClipProperty) {
    const frozenPropMap = new Map<string, readonly Keyframe[]>();
    const props: string[] = [];
    for (const [property, list] of propMap) {
      if (list.length > 1) {
        list.sort((a, b) => a.time - b.time);
      }
      frozenPropMap.set(property, Object.freeze(list));
      props.push(property);
    }
    byClipProperty.set(clipId, frozenPropMap);
    clipProperties.set(clipId, Object.freeze(props));
  }

  cachedKeyframes = keyframes;
  cachedIndex = { byClip, byClipProperty, clipProperties };
  return cachedIndex;
}

const EASING_BEZIER: Record<EasingType, BezierPoints> = {
  'linear': { x1: 0, y1: 0, x2: 1, y2: 1 },
  'ease-in': { x1: 0.42, y1: 0, x2: 1, y2: 1 },
  'ease-out': { x1: 0, y1: 0, x2: 0.58, y2: 1 },
  'ease-in-out': { x1: 0.42, y1: 0, x2: 0.58, y2: 1 },
  'bezier': { x1: 0.25, y1: 0.1, x2: 0.25, y2: 1 },
};

/** Evaluate cubic bezier at parameter t */
function cubicBezier(t: number, p: BezierPoints): number {
  // De Casteljau's for y given x=t approximation
  // Newton-Raphson to find t for given x
  const { x1, y1, x2, y2 } = p;
  
  // Solve for parameter s where B_x(s) = t
  let s = t;
  for (let i = 0; i < 8; i++) {
    const bx = 3 * (1-s)*(1-s)*s*x1 + 3*(1-s)*s*s*x2 + s*s*s;
    const dbx = 3*(1-s)*(1-s)*x1 + 6*(1-s)*s*(x2-x1) + 3*s*s*(1-x2);
    if (Math.abs(dbx) < 1e-6) break;
    s -= (bx - t) / dbx;
    s = Math.max(0, Math.min(1, s));
  }
  
  return 3*(1-s)*(1-s)*s*y1 + 3*(1-s)*s*s*y2 + s*s*s;
}

export interface KeyframeState {
  keyframes: Keyframe[];
  selectedKeyframeId: string | null;
  
  addKeyframe: (kf: Omit<Keyframe, 'id'>) => string;
  updateKeyframe: (id: string, updates: Partial<Keyframe>) => void;
  removeKeyframe: (id: string) => void;
  removeClipKeyframes: (clipId: string) => void;
  clearKeyframesForClips: (clipIds: string[]) => number;
  selectKeyframe: (id: string | null) => void;
  
  /** Returns all keyframes for a clip in O(1) time. Returned array is frozen and read-only. */
  getClipKeyframes: (clipId: string) => readonly Keyframe[];
  /** Returns unique animated property names for a clip in O(1) time. Returned array is frozen and read-only. */
  getClipProperties: (clipId: string) => readonly string[];
  /** Returns keyframes for a clip property sorted by time in O(1) time. Returned array is frozen and read-only. */
  getPropertyKeyframes: (clipId: string, property: string) => readonly Keyframe[];
  getInterpolatedValue: (clipId: string, property: string, time: number) => number;
}

/** Stable O(1) clip-scoped keyframe selector that preserves array identity for unaffected clips */
export function selectClipKeyframes(state: KeyframeState, clipId: string): readonly Keyframe[] {
  return getKeyframeIndex(state.keyframes).byClip.get(clipId) ?? EMPTY_KEYFRAMES;
}

export const useKeyframeStore = create<KeyframeState>((set, get) => ({
  keyframes: [],
  selectedKeyframeId: null,
  
  addKeyframe: (kf) => {
    const id = crypto.randomUUID();
    set((s) => ({ keyframes: [...s.keyframes, { ...kf, id }] }));
    return id;
  },
  
  updateKeyframe: (id, updates) => set((s) => ({
    keyframes: s.keyframes.map(k => k.id === id ? { ...k, ...updates } : k),
  })),
  
  removeKeyframe: (id) => set((s) => ({
    keyframes: s.keyframes.filter(k => k.id !== id),
    selectedKeyframeId: s.selectedKeyframeId === id ? null : s.selectedKeyframeId,
  })),
  
  removeClipKeyframes: (clipId) => set((s) => ({
    keyframes: s.keyframes.filter(k => k.clipId !== clipId),
  })),

  clearKeyframesForClips: (clipIds) => {
    if (clipIds.length === 0) return 0;
    const targetIds = new Set(clipIds);
    const current = get();
    const clearedClipIds = new Set<string>();
    let clearSelection = false;
    for (let i = 0; i < current.keyframes.length; i++) {
      const kf = current.keyframes[i];
      if (targetIds.has(kf.clipId)) {
        clearedClipIds.add(kf.clipId);
        if (current.selectedKeyframeId === kf.id) {
          clearSelection = true;
        }
      }
    }
    if (clearedClipIds.size === 0) return 0;
    set((s) => ({
      keyframes: s.keyframes.filter((k) => !targetIds.has(k.clipId)),
      selectedKeyframeId: clearSelection ? null : s.selectedKeyframeId,
    }));
    return clearedClipIds.size;
  },
  
  selectKeyframe: (id) => set({ selectedKeyframeId: id }),
  
  getClipKeyframes: (clipId) =>
    getKeyframeIndex(get().keyframes).byClip.get(clipId) ?? EMPTY_KEYFRAMES,

  getClipProperties: (clipId) =>
    getKeyframeIndex(get().keyframes).clipProperties.get(clipId) ?? EMPTY_PROPERTIES,

  getPropertyKeyframes: (clipId, property) =>
    getKeyframeIndex(get().keyframes).byClipProperty.get(clipId)?.get(property) ?? EMPTY_KEYFRAMES,

  getInterpolatedValue: (clipId, property, time) => {
    const kfs =
      getKeyframeIndex(get().keyframes).byClipProperty.get(clipId)?.get(property) ?? EMPTY_KEYFRAMES;
    if (kfs.length === 0) {
      return DEFAULT_PROPERTY_VALUES.get(property) ?? 0;
    }
    if (kfs.length === 1) return kfs[0].value;

    // Before first keyframe
    if (time <= kfs[0].time) return kfs[0].value;
    // After last keyframe
    if (time >= kfs[kfs.length - 1].time) return kfs[kfs.length - 1].value;

    // Lower-bound binary search: smallest hi in [1, kfs.length - 1] where kfs[hi].time >= time
    let lo = 1;
    let hi = kfs.length - 1;
    while (lo < hi) {
      const mid = (lo + hi) >>> 1;
      if (kfs[mid].time < time) {
        lo = mid + 1;
      } else {
        hi = mid;
      }
    }
    const prev = kfs[lo - 1];
    const next = kfs[lo];

    // Normalize t to [0, 1]
    const duration = next.time - prev.time;
    if (duration <= 0) return prev.value;
    const t = (time - prev.time) / duration;

    // Apply easing
    const bezierPts = prev.bezier || EASING_BEZIER[prev.easing] || EASING_BEZIER.linear;
    const easedT = cubicBezier(t, bezierPts);

    // Lerp
    return prev.value + (next.value - prev.value) * easedT;
  },
}));
