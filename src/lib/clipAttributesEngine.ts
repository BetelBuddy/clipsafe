/**
 * Pure, zero-dependency, deeply frozen, CodeQL-clean Multi-Clip Batch
 * Attributes Copy/Paste Engine.
 *
 * Uses explicit typed properties, ReadonlyMap/ReadonlySet lookups (zero
 * dynamic object bracket indexing), zero regexes, and finite numeric clamping
 * via Number.isFinite throughout.
 */

import type { Clip, ClipTransform, FilterConfig } from '@/stores/editorStore';
import type { ChromaKeyConfig } from '@/lib/chromaKeyEngine';
import type { ShapeMaskConfig } from '@/lib/shapeMaskEngine';
import type { SpeedRampPoint } from '@/lib/speedRampEngine';

export type ClipAttributeCategory =
  | 'transform'
  | 'color'
  | 'audio'
  | 'speed'
  | 'chromaKey'
  | 'shapeMask'
  | 'opacity';

export const ALL_CLIP_ATTRIBUTE_CATEGORIES: readonly ClipAttributeCategory[] = Object.freeze([
  'transform',
  'color',
  'audio',
  'speed',
  'chromaKey',
  'shapeMask',
  'opacity',
]);

const VALID_CATEGORY_SET: ReadonlySet<ClipAttributeCategory> = new Set(
  ALL_CLIP_ATTRIBUTE_CATEGORIES,
);

export const CLIP_ATTRIBUTE_CATEGORY_LABELS: ReadonlyMap<ClipAttributeCategory, string> = new Map<
  ClipAttributeCategory,
  string
>([
  ['transform', 'Transform'],
  ['color', 'Color'],
  ['audio', 'Audio'],
  ['speed', 'Speed'],
  ['chromaKey', 'Chroma Key'],
  ['shapeMask', 'Shape Mask'],
  ['opacity', 'Opacity'],
]);

export interface ClipAttributeTransformSlice {
  readonly x: number;
  readonly y: number;
  readonly scale: number;
  readonly rotation: number;
  readonly flipH: boolean;
  readonly flipV: boolean;
}

export interface ClipAttributeColorSlice {
  readonly filters: readonly FilterConfig[];
}

export interface ClipAttributeAudioSlice {
  readonly volume: number;
  readonly muted: boolean;
  readonly fadeIn: number;
  readonly fadeOut: number;
}

export interface ClipAttributeSpeedRampSlice {
  readonly presetId?: string;
  readonly points: readonly SpeedRampPoint[];
}

export interface ClipAttributeSpeedSlice {
  readonly speed: number;
  readonly speedRamp?: ClipAttributeSpeedRampSlice;
}

export interface ClipAttributeSnapshot {
  readonly sourceClipId: string;
  readonly sourceClipName: string;
  readonly transform?: ClipAttributeTransformSlice;
  readonly color?: ClipAttributeColorSlice;
  readonly audio?: ClipAttributeAudioSlice;
  readonly speed?: ClipAttributeSpeedSlice;
  readonly chromaKey?: Readonly<ChromaKeyConfig>;
  readonly shapeMask?: Readonly<ShapeMaskConfig>;
  readonly opacity?: number;
  readonly availableCategories: readonly ClipAttributeCategory[];
}

export interface ClipAttributeTrack {
  readonly id: string;
  readonly label?: string;
  readonly locked?: boolean;
  readonly clips: readonly Clip[];
}

export interface ApplyClipAttributesResult<TTrack extends ClipAttributeTrack = ClipAttributeTrack> {
  readonly tracks: readonly TTrack[];
  readonly updatedCount: number;
  readonly skippedLockedCount: number;
  readonly summary: string;
}

function clampFinite(value: unknown, min: number, max: number, fallback: number): number {
  if (typeof value !== 'number' || !Number.isFinite(value)) {
    return fallback;
  }
  if (value < min) return min;
  if (value > max) return max;
  return Number(value.toFixed(4));
}

function cloneFilterParams(
  params: Record<string, number | string | boolean>,
  freeze: boolean,
): Record<string, number | string | boolean> {
  const safeEntries: Array<[string, number | string | boolean]> = [];
  for (const [key, val] of Object.entries(params)) {
    if (typeof val === 'number') {
      safeEntries.push([key, Number.isFinite(val) ? val : 0]);
    } else if (typeof val === 'string' || typeof val === 'boolean') {
      safeEntries.push([key, val]);
    }
  }
  const cloned = Object.fromEntries(safeEntries) as Record<string, number | string | boolean>;
  return freeze ? Object.freeze(cloned) : cloned;
}

function cloneFilterConfig(
  filter: FilterConfig,
  freeze: boolean,
  idSuffix?: string,
): FilterConfig {
  const cloned: FilterConfig = {
    id: idSuffix ? `${filter.id}-${idSuffix}` : filter.id,
    type: filter.type,
    ...(filter.label !== undefined ? { label: filter.label } : {}),
    params: cloneFilterParams(filter.params, freeze),
  };
  return freeze ? Object.freeze(cloned) : cloned;
}

function cloneTransform(
  transform: ClipTransform,
  freeze: boolean,
): ClipTransform {
  const cloned: ClipTransform = {
    x: clampFinite(transform.x, -100, 100, 0),
    y: clampFinite(transform.y, -100, 100, 0),
    scale: clampFinite(transform.scale, 0.1, 5, 1),
    rotation: clampFinite(transform.rotation, -360, 360, 0),
    flipH: Boolean(transform.flipH),
    flipV: Boolean(transform.flipV),
  };
  return freeze ? Object.freeze(cloned) : cloned;
}

function cloneChromaKey(
  chromaKey: ChromaKeyConfig,
  freeze: boolean,
): ChromaKeyConfig {
  const rawHex = typeof chromaKey.keyColorHex === 'string' ? chromaKey.keyColorHex.trim() : '';
  const cloned: ChromaKeyConfig = {
    enabled: Boolean(chromaKey.enabled),
    keyColorHex: rawHex.length > 0 ? rawHex : '#00b140',
    similarity: clampFinite(chromaKey.similarity, 0, 1, 0.38),
    smoothness: clampFinite(chromaKey.smoothness, 0, 1, 0.12),
    spillSuppression: clampFinite(chromaKey.spillSuppression, 0, 1, 0.65),
    edgeFeather: clampFinite(chromaKey.edgeFeather, 0, 1, 0.08),
  };
  return freeze ? Object.freeze(cloned) : cloned;
}

function cloneShapeMask(
  shapeMask: ShapeMaskConfig,
  freeze: boolean,
): ShapeMaskConfig {
  const cloned: ShapeMaskConfig = {
    shape: shapeMask.shape,
    centerX: clampFinite(shapeMask.centerX, 0, 1, 0.5),
    centerY: clampFinite(shapeMask.centerY, 0, 1, 0.5),
    radiusX: clampFinite(shapeMask.radiusX, 0, 1, 0.35),
    radiusY: clampFinite(shapeMask.radiusY, 0, 1, 0.35),
    feather: clampFinite(shapeMask.feather, 0, 1, 0.05),
    invert: Boolean(shapeMask.invert),
  };
  return freeze ? Object.freeze(cloned) : cloned;
}

function cloneSpeedRamp(
  speedRamp: { readonly presetId?: string; readonly points: readonly SpeedRampPoint[] },
  freeze: boolean,
): { presetId?: string; points: SpeedRampPoint[] } {
  const points: SpeedRampPoint[] = speedRamp.points.map((pt) => {
    const clonedPt: SpeedRampPoint = {
      timeSeconds: clampFinite(pt.timeSeconds, 0, 359_999, 0),
      speed: clampFinite(pt.speed, 0.25, 4, 1),
      easing: pt.easing,
    };
    return freeze ? Object.freeze(clonedPt) : clonedPt;
  });
  const cloned = {
    ...(speedRamp.presetId !== undefined ? { presetId: speedRamp.presetId } : {}),
    points: freeze ? (Object.freeze(points) as SpeedRampPoint[]) : points,
  };
  return freeze ? Object.freeze(cloned) : cloned;
}

/**
 * Purely extracts and deep-clones supported attribute slices from a source clip
 * without mutating it, returning a deeply frozen ClipAttributeSnapshot.
 */
export function extractClipAttributes(clip: Clip): ClipAttributeSnapshot {
  const available: ClipAttributeCategory[] = [];

  let transform: ClipAttributeTransformSlice | undefined;
  if (clip.transform) {
    transform = cloneTransform(clip.transform, true);
    available.push('transform');
  }

  let color: ClipAttributeColorSlice | undefined;
  if (Array.isArray(clip.filters) && clip.filters.length > 0) {
    const clonedFilters = Object.freeze(
      clip.filters.map((filter) => cloneFilterConfig(filter, true)),
    );
    color = Object.freeze({ filters: clonedFilters });
    available.push('color');
  }

  const audio: ClipAttributeAudioSlice = Object.freeze({
    volume: clampFinite(clip.volume, 0, 2, 1),
    muted: Boolean(clip.muted),
    fadeIn: clampFinite(clip.fadeIn, 0, 3600, 0),
    fadeOut: clampFinite(clip.fadeOut, 0, 3600, 0),
  });
  available.push('audio');

  const speed: ClipAttributeSpeedSlice = Object.freeze({
    speed: clampFinite(clip.speed, 0.25, 4, 1),
    ...(clip.speedRamp
      ? { speedRamp: cloneSpeedRamp(clip.speedRamp, true) }
      : {}),
  });
  available.push('speed');

  let chromaKey: Readonly<ChromaKeyConfig> | undefined;
  if (clip.chromaKey) {
    chromaKey = cloneChromaKey(clip.chromaKey, true);
    available.push('chromaKey');
  }

  let shapeMask: Readonly<ShapeMaskConfig> | undefined;
  if (clip.shapeMask) {
    shapeMask = cloneShapeMask(clip.shapeMask, true);
    available.push('shapeMask');
  }

  const opacity = clampFinite(clip.opacity, 0, 1, 1);
  available.push('opacity');

  const rawName = (clip.label || clip.sourceFileName || clip.id).trim();

  return Object.freeze({
    sourceClipId: clip.id,
    sourceClipName: rawName.length > 0 ? rawName : clip.id,
    ...(transform ? { transform } : {}),
    ...(color ? { color } : {}),
    audio,
    speed,
    ...(chromaKey ? { chromaKey } : {}),
    ...(shapeMask ? { shapeMask } : {}),
    opacity,
    availableCategories: Object.freeze(available),
  });
}

function resolveApplicableCategories(
  snapshot: ClipAttributeSnapshot,
  requested: readonly ClipAttributeCategory[],
): ClipAttributeCategory[] {
  const availableSet = new Set<ClipAttributeCategory>(snapshot.availableCategories);
  const selectedSet = new Set<ClipAttributeCategory>();
  for (const cat of requested) {
    if (VALID_CATEGORY_SET.has(cat) && availableSet.has(cat)) {
      selectedSet.add(cat);
    }
  }
  return ALL_CLIP_ATTRIBUTE_CATEGORIES.filter((cat) => selectedSet.has(cat));
}

function applySnapshotCategoriesToClip(
  clip: Clip,
  snapshot: ClipAttributeSnapshot,
  activeSet: ReadonlySet<ClipAttributeCategory>,
): Clip {
  const next: Clip = { ...clip };

  if (activeSet.has('transform') && snapshot.transform) {
    next.transform = cloneTransform(snapshot.transform, false);
  }

  if (activeSet.has('color') && snapshot.color) {
    next.filters = snapshot.color.filters.map((filter, idx) =>
      cloneFilterConfig(filter, false, `paste-${clip.id}-${idx}`),
    );
  }

  if (activeSet.has('audio') && snapshot.audio) {
    next.volume = snapshot.audio.volume;
    next.muted = snapshot.audio.muted;
    next.fadeIn = snapshot.audio.fadeIn;
    next.fadeOut = snapshot.audio.fadeOut;
  }

  if (activeSet.has('speed') && snapshot.speed) {
    next.speed = snapshot.speed.speed;
    if (snapshot.speed.speedRamp) {
      next.speedRamp = cloneSpeedRamp(snapshot.speed.speedRamp, false);
    }
  }

  if (activeSet.has('chromaKey') && snapshot.chromaKey) {
    next.chromaKey = cloneChromaKey(snapshot.chromaKey, false);
  }

  if (activeSet.has('shapeMask') && snapshot.shapeMask) {
    next.shapeMask = cloneShapeMask(snapshot.shapeMask, false);
  }

  if (activeSet.has('opacity') && snapshot.opacity !== undefined) {
    next.opacity = snapshot.opacity;
  }

  return next;
}

/**
 * Purely applies ONLY the requested categories from `snapshot` onto matching
 * clips on unlocked tracks without mutating input `tracks` or `clips`.
 */
export function applyClipAttributesToClips<TTrack extends ClipAttributeTrack>(
  tracks: readonly TTrack[],
  targetClipIds: ReadonlySet<string> | readonly string[],
  snapshot: ClipAttributeSnapshot,
  categories: readonly ClipAttributeCategory[],
): ApplyClipAttributesResult<TTrack> {
  const targetIdSet: ReadonlySet<string> =
    targetClipIds instanceof Set ? targetClipIds : new Set<string>(targetClipIds);

  const applicableCategories = resolveApplicableCategories(snapshot, categories);
  const activeSet = new Set<ClipAttributeCategory>(applicableCategories);

  if (applicableCategories.length === 0) {
    return Object.freeze({
      tracks: Object.freeze([...tracks]),
      updatedCount: 0,
      skippedLockedCount: 0,
      summary: 'No matching attribute groups selected to paste',
    });
  }

  let updatedCount = 0;
  let skippedLockedCount = 0;

  const nextTracks: TTrack[] = tracks.map((track) => {
    if (track.locked) {
      for (const clip of track.clips) {
        if (targetIdSet.has(clip.id)) {
          skippedLockedCount += 1;
        }
      }
      return track;
    }

    let trackChanged = false;
    const nextClips = track.clips.map((clip) => {
      if (!targetIdSet.has(clip.id)) {
        return clip;
      }
      trackChanged = true;
      updatedCount += 1;
      return applySnapshotCategoriesToClip(clip, snapshot, activeSet);
    });

    if (!trackChanged) {
      return track;
    }

    return Object.freeze({
      ...track,
      clips: Object.freeze(nextClips),
    }) as TTrack;
  });

  const groupCount = applicableCategories.length;
  const groupWord = groupCount === 1 ? 'group' : 'groups';
  const clipWord = updatedCount === 1 ? 'clip' : 'clips';

  let summary: string;
  if (updatedCount === 0 && skippedLockedCount > 0) {
    const lockedWord = skippedLockedCount === 1 ? 'clip' : 'clips';
    summary = `Skipped ${skippedLockedCount} locked ${lockedWord} (0 updated)`;
  } else if (updatedCount === 0) {
    summary = 'No matching unlocked clips to paste attributes';
  } else if (skippedLockedCount > 0) {
    summary = `Pasted ${groupCount} attribute ${groupWord} to ${updatedCount} ${clipWord} (${skippedLockedCount} locked skipped)`;
  } else {
    summary = `Pasted ${groupCount} attribute ${groupWord} to ${updatedCount} ${clipWord}`;
  }

  return Object.freeze({
    tracks: Object.freeze(nextTracks),
    updatedCount,
    skippedLockedCount,
    summary,
  });
}

/**
 * Formats a concise human-readable summary of a copied attribute snapshot and
 * the currently selected attribute categories.
 */
export function formatAttributeSnapshotSummary(
  snapshot: ClipAttributeSnapshot,
  selectedCategories: readonly ClipAttributeCategory[],
): string {
  const applicable = resolveApplicableCategories(snapshot, selectedCategories);
  const totalAvailable = snapshot.availableCategories.length;

  if (applicable.length === 0) {
    return `Copied from "${snapshot.sourceClipName}" · 0/${totalAvailable} groups selected`;
  }

  const labels = applicable.map(
    (cat) => CLIP_ATTRIBUTE_CATEGORY_LABELS.get(cat) ?? cat,
  );
  return `Copied from "${snapshot.sourceClipName}" · ${applicable.length}/${totalAvailable} groups (${labels.join(', ')})`;
}
