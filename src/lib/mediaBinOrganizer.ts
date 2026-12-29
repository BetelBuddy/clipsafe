/**
 * Pure, zero-dependency, deeply frozen, CodeQL-clean Media Bin Smart Folders,
 * Color Tagging & Unused-Asset Cleanup Engine.
 *
 * Uses explicit typed properties and ReadonlyMap/ReadonlySet lookups (zero
 * dynamic bracket indexing), zero regexes, and finite numeric bounds clamping
 * throughout.
 */

export type MediaColorTagId = 'none' | 'a-roll' | 'b-roll' | 'audio-bed' | 'graphics';

export type SmartBinId = 'all' | 'video' | 'audio' | 'images' | 'used' | 'unused' | 'high-res';

export interface MediaColorTag {
  readonly id: MediaColorTagId;
  readonly label: string;
  readonly swatchHex: string;
  readonly description: string;
}

export interface SmartBinDefinition {
  readonly id: SmartBinId;
  readonly label: string;
  readonly description: string;
}

export interface OrganizerMediaAsset {
  readonly id: string;
  readonly name: string;
  readonly type: 'video' | 'audio' | 'image';
  readonly duration?: number;
  readonly width?: number;
  readonly height?: number;
  readonly size?: number;
  readonly url?: string;
  readonly proxyUrl?: string;
}

export interface OrganizerClipRef {
  readonly id?: string;
  readonly mediaId?: string | null;
  readonly sourceFileId?: string | null;
}

export interface OrganizerTrack {
  readonly id: string;
  readonly label?: string;
  readonly clips: readonly OrganizerClipRef[];
}

export interface FilterMediaBySmartBinOptions {
  readonly query?: string;
  readonly colorTag?: MediaColorTagId | 'any';
  readonly colorTagMap?: ReadonlyMap<string, MediaColorTagId>;
}

export interface MediaBinStats {
  readonly totalCount: number;
  readonly videoCount: number;
  readonly audioCount: number;
  readonly imageCount: number;
  readonly usedCount: number;
  readonly unusedCount: number;
  readonly totalDurationSec: number;
  readonly unusedDurationSec: number;
  readonly summary: string;
}

export const HIGH_RES_MIN_WIDTH = 1920;
export const HIGH_RES_MIN_HEIGHT = 1080;

const MAX_REASONABLE_DURATION_SEC = 359_999.999; // 99:59:59.999

export const MEDIA_COLOR_TAGS: readonly MediaColorTag[] = Object.freeze([
  Object.freeze({
    id: 'none',
    label: 'Untagged',
    swatchHex: '#64748b',
    description: 'Default untagged media bin asset.',
  }),
  Object.freeze({
    id: 'a-roll',
    label: 'A-Roll',
    swatchHex: '#3b82f6',
    description: 'Primary camera, interview, or main narrative footage.',
  }),
  Object.freeze({
    id: 'b-roll',
    label: 'B-Roll',
    swatchHex: '#10b981',
    description: 'Cutaways, establishing shots, and supplementary visuals.',
  }),
  Object.freeze({
    id: 'audio-bed',
    label: 'Audio Bed',
    swatchHex: '#f59e0b',
    description: 'Music beds, ambience, voiceover, and sound effects.',
  }),
  Object.freeze({
    id: 'graphics',
    label: 'Graphics',
    swatchHex: '#a855f7',
    description: 'Logos, lower-thirds, overlays, and title cards.',
  }),
]);

export const MEDIA_COLOR_TAG_MAP: ReadonlyMap<MediaColorTagId, MediaColorTag> = new Map(
  MEDIA_COLOR_TAGS.map((tag) => [tag.id, tag]),
);

export const SMART_BINS: readonly SmartBinDefinition[] = Object.freeze([
  Object.freeze({
    id: 'all',
    label: 'All Media',
    description: 'Every imported asset in the project media bin.',
  }),
  Object.freeze({
    id: 'video',
    label: 'Video',
    description: 'Video clips across all resolutions and frame rates.',
  }),
  Object.freeze({
    id: 'audio',
    label: 'Audio',
    description: 'Music tracks, voiceovers, and sound effects.',
  }),
  Object.freeze({
    id: 'images',
    label: 'Images',
    description: 'Still photos, logos, and graphic overlays.',
  }),
  Object.freeze({
    id: 'used',
    label: 'In Timeline',
    description: 'Assets referenced by at least one clip on the timeline.',
  }),
  Object.freeze({
    id: 'unused',
    label: 'Unused Assets',
    description: 'Imported assets not currently referenced by any timeline clip.',
  }),
  Object.freeze({
    id: 'high-res',
    label: 'HD / 4K+',
    description: 'High-resolution visual assets (width >= 1920 or height >= 1080).',
  }),
]);

export const SMART_BIN_MAP: ReadonlyMap<SmartBinId, SmartBinDefinition> = new Map(
  SMART_BINS.map((bin) => [bin.id, bin]),
);

/**
 * Safely resolves a color tag definition by ID using ReadonlyMap lookup.
 */
export function getMediaColorTag(id: string | MediaColorTagId): MediaColorTag | undefined {
  if (typeof id !== 'string') return undefined;
  return MEDIA_COLOR_TAG_MAP.get(id as MediaColorTagId);
}

/**
 * Safely resolves a smart bin definition by ID using ReadonlyMap lookup.
 */
export function getSmartBin(id: string | SmartBinId): SmartBinDefinition | undefined {
  if (typeof id !== 'string') return undefined;
  return SMART_BIN_MAP.get(id as SmartBinId);
}

function roundMillis(seconds: number): number {
  return Math.round(seconds * 1000) / 1000;
}

function clampNonNegativeDuration(seconds: number | undefined): number {
  if (typeof seconds !== 'number' || !Number.isFinite(seconds) || seconds <= 0) {
    return 0;
  }
  if (seconds > MAX_REASONABLE_DURATION_SEC) {
    return MAX_REASONABLE_DURATION_SEC;
  }
  return roundMillis(seconds);
}

function isHighResolutionAsset(asset: OrganizerMediaAsset): boolean {
  const width = typeof asset.width === 'number' && Number.isFinite(asset.width) ? asset.width : 0;
  const height =
    typeof asset.height === 'number' && Number.isFinite(asset.height) ? asset.height : 0;
  return width >= HIGH_RES_MIN_WIDTH || height >= HIGH_RES_MIN_HEIGHT;
}

function resolveClipMediaId(clip: OrganizerClipRef | null | undefined): string | null {
  if (!clip) return null;
  if (typeof clip.mediaId === 'string') {
    const trimmed = clip.mediaId.trim();
    if (trimmed.length > 0) return trimmed;
  }
  if (typeof clip.sourceFileId === 'string') {
    const trimmed = clip.sourceFileId.trim();
    if (trimmed.length > 0) return trimmed;
  }
  return null;
}

function normalizeAssetId(asset: OrganizerMediaAsset | null | undefined): string | null {
  if (!asset || typeof asset.id !== 'string') return null;
  const trimmed = asset.id.trim();
  return trimmed.length > 0 ? trimmed : null;
}

/**
 * Returns a ReadonlySet of all media IDs referenced by any clip on any track.
 */
export function findUsedMediaIds(tracks: readonly OrganizerTrack[]): ReadonlySet<string> {
  const used = new Set<string>();
  if (!Array.isArray(tracks)) return used;

  for (const track of tracks) {
    if (!track || !Array.isArray(track.clips)) continue;
    for (const clip of track.clips) {
      const mediaId = resolveClipMediaId(clip);
      if (mediaId !== null) {
        used.add(mediaId);
      }
    }
  }
  return used;
}

/**
 * Returns a deeply frozen list of media assets not referenced by any clip on
 * any track, without mutating inputs.
 */
export function findUnusedMediaAssets<T extends OrganizerMediaAsset>(
  mediaFiles: readonly T[],
  tracks: readonly OrganizerTrack[],
): readonly T[] {
  if (!Array.isArray(mediaFiles) || mediaFiles.length === 0) {
    return Object.freeze([]);
  }
  const usedIds = findUsedMediaIds(tracks);
  const unused: T[] = [];
  for (const asset of mediaFiles) {
    const id = normalizeAssetId(asset);
    if (id === null) continue;
    if (!usedIds.has(id)) {
      unused.push(asset);
    }
  }
  return Object.freeze(unused);
}

function matchesSmartBin(
  asset: OrganizerMediaAsset,
  assetId: string,
  binId: SmartBinId,
  usedIds: ReadonlySet<string>,
): boolean {
  switch (binId) {
    case 'video':
      return asset.type === 'video';
    case 'audio':
      return asset.type === 'audio';
    case 'images':
      return asset.type === 'image';
    case 'used':
      return usedIds.has(assetId);
    case 'unused':
      return !usedIds.has(assetId);
    case 'high-res':
      return isHighResolutionAsset(asset);
    case 'all':
    default:
      return true;
  }
}

/**
 * Filters media items by smart bin, optional case-insensitive substring query,
 * and optional color-tag filter (backed by ReadonlyMap), returning a frozen
 * array without mutating inputs.
 */
export function filterMediaBySmartBin<T extends OrganizerMediaAsset>(
  mediaFiles: readonly T[],
  tracks: readonly OrganizerTrack[],
  binId: SmartBinId,
  options?: FilterMediaBySmartBinOptions,
): readonly T[] {
  if (!Array.isArray(mediaFiles) || mediaFiles.length === 0) {
    return Object.freeze([]);
  }

  const usedIds = findUsedMediaIds(tracks);
  const normalizedQuery =
    typeof options?.query === 'string' ? options.query.trim().toLowerCase() : '';
  const targetColorTag =
    options?.colorTag && options.colorTag !== 'any' && MEDIA_COLOR_TAG_MAP.has(options.colorTag)
      ? options.colorTag
      : null;
  const colorTagMap = options?.colorTagMap;

  const filtered: T[] = [];
  for (const asset of mediaFiles) {
    const id = normalizeAssetId(asset);
    if (id === null) continue;

    if (!matchesSmartBin(asset, id, binId, usedIds)) {
      continue;
    }

    if (normalizedQuery.length > 0) {
      const name = typeof asset.name === 'string' ? asset.name.toLowerCase() : '';
      if (!name.includes(normalizedQuery)) {
        continue;
      }
    }

    if (targetColorTag !== null) {
      const assignedTag = colorTagMap?.get(id) ?? colorTagMap?.get(asset.id) ?? 'none';
      if (assignedTag !== targetColorTag) {
        continue;
      }
    }

    filtered.push(asset);
  }

  return Object.freeze(filtered);
}

/**
 * Computes deeply frozen aggregate Media Bin statistics with finite
 * non-negative numbers.
 */
export function computeMediaBinStats(
  mediaFiles: readonly OrganizerMediaAsset[],
  tracks: readonly OrganizerTrack[],
): MediaBinStats {
  const usedIds = findUsedMediaIds(tracks);

  let totalCount = 0;
  let videoCount = 0;
  let audioCount = 0;
  let imageCount = 0;
  let usedCount = 0;
  let unusedCount = 0;
  let totalDurationSec = 0;
  let unusedDurationSec = 0;

  if (Array.isArray(mediaFiles)) {
    for (const asset of mediaFiles) {
      const id = normalizeAssetId(asset);
      if (id === null) continue;

      totalCount += 1;
      if (asset.type === 'video') {
        videoCount += 1;
      } else if (asset.type === 'audio') {
        audioCount += 1;
      } else if (asset.type === 'image') {
        imageCount += 1;
      }

      const safeDuration = clampNonNegativeDuration(asset.duration);
      totalDurationSec += safeDuration;

      if (usedIds.has(id)) {
        usedCount += 1;
      } else {
        unusedCount += 1;
        unusedDurationSec += safeDuration;
      }
    }
  }

  const roundedTotalDuration = roundMillis(totalDurationSec);
  const roundedUnusedDuration = roundMillis(unusedDurationSec);
  const summary =
    totalCount === 0
      ? 'Media bin is empty (0 assets)'
      : `${totalCount} ${totalCount === 1 ? 'asset' : 'assets'} · ${usedCount} used · ${unusedCount} unused`;

  return Object.freeze({
    totalCount,
    videoCount,
    audioCount,
    imageCount,
    usedCount,
    unusedCount,
    totalDurationSec: roundedTotalDuration,
    unusedDurationSec: roundedUnusedDuration,
    summary,
  });
}
