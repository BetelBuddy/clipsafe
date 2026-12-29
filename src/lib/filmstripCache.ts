/**
 * Bounded-memory LRU thumbnail filmstrip cache powered lazily by
 * `extractFrameThumbnails` from `webcodecsEngine.ts`.
 *
 * Automatically revokes evicted `ObjectURL`s and closes evicted `ImageBitmap`s
 * so giant 4K multi-hour projects never leak browser RAM.
 */

import { detectWebCodecsCapabilities, extractFrameThumbnails } from './webcodecsEngine';

export interface FilmstripFrameEntry {
  key: string;
  mediaId: string;
  timestampSec: number;
  url: string;
  width: number;
  height: number;
  isObjectUrl: boolean;
  bitmap?: ImageBitmap;
}

export interface FilmstripCacheStats {
  size: number;
  maxEntries: number;
  hits: number;
  misses: number;
  evictions: number;
}

export function buildFilmstripCacheKey(
  mediaId: string,
  timestampSec: number,
  maxWidth = 120,
): string {
  const safeTime = Number.isFinite(timestampSec) && timestampSec >= 0 ? timestampSec : 0;
  const safeWidth = Number.isFinite(maxWidth) && maxWidth > 0 ? Math.round(maxWidth) : 120;
  return `${mediaId}@${safeTime.toFixed(2)}@${safeWidth}`;
}

function releaseEntryResources(entry: FilmstripFrameEntry): void {
  if (entry.isObjectUrl && entry.url.startsWith('blob:') && typeof URL !== 'undefined' && typeof URL.revokeObjectURL === 'function') {
    try {
      URL.revokeObjectURL(entry.url);
    } catch {
      // Ignore revocation errors in restricted environments
    }
  }
  if (entry.bitmap && typeof entry.bitmap.close === 'function') {
    try {
      entry.bitmap.close();
    } catch {
      // Ignore bitmap close errors
    }
  }
}

export class FilmstripCache {
  private readonly entries = new Map<string, FilmstripFrameEntry>();
  private readonly limit: number;
  private hits = 0;
  private misses = 0;
  private evictions = 0;

  constructor(maxEntries = 240) {
    this.limit = Number.isFinite(maxEntries) && maxEntries >= 1 ? Math.floor(maxEntries) : 240;
  }

  get size(): number {
    return this.entries.size;
  }

  get maxEntries(): number {
    return this.limit;
  }

  has(key: string): boolean {
    return this.entries.has(key);
  }

  get(key: string): FilmstripFrameEntry | undefined {
    const entry = this.entries.get(key);
    if (!entry) {
      this.misses += 1;
      return undefined;
    }
    // Refresh recency in O(1) using Map insertion order
    this.entries.delete(key);
    this.entries.set(key, entry);
    this.hits += 1;
    return entry;
  }

  set(entry: FilmstripFrameEntry): void {
    const existing = this.entries.get(entry.key);
    if (existing) {
      this.entries.delete(entry.key);
      if (existing.url !== entry.url || existing.bitmap !== entry.bitmap) {
        releaseEntryResources(existing);
      }
    }

    this.entries.set(entry.key, entry);

    while (this.entries.size > this.limit) {
      const oldestKey = this.entries.keys().next().value;
      if (oldestKey === undefined) break;
      const evicted = this.entries.get(oldestKey);
      this.entries.delete(oldestKey);
      if (evicted) {
        releaseEntryResources(evicted);
        this.evictions += 1;
      }
    }
  }

  delete(key: string): boolean {
    const existing = this.entries.get(key);
    if (!existing) return false;
    this.entries.delete(key);
    releaseEntryResources(existing);
    return true;
  }

  evictByMediaId(mediaId: string): number {
    let removed = 0;
    for (const [key, entry] of this.entries.entries()) {
      if (entry.mediaId === mediaId) {
        this.entries.delete(key);
        releaseEntryResources(entry);
        removed += 1;
      }
    }
    return removed;
  }

  clear(): void {
    for (const entry of this.entries.values()) {
      releaseEntryResources(entry);
    }
    this.entries.clear();
  }

  getStats(): FilmstripCacheStats {
    return {
      size: this.entries.size,
      maxEntries: this.limit,
      hits: this.hits,
      misses: this.misses,
      evictions: this.evictions,
    };
  }
}

export const filmstripCache = new FilmstripCache(240);

export interface RequestClipFilmstripOptions {
  mediaId: string;
  file?: File | Blob | null;
  timestampsSec: readonly number[];
  maxWidth?: number;
  quality?: number;
  signal?: AbortSignal;
  cache?: FilmstripCache;
}

/**
 * Lazily populates and returns filmstrip frames for the requested timestamps.
 * Supports `AbortSignal` cancellation and falls back cleanly to cached/empty frames
 * in jsdom, headless, or non-WebCodecs browsers.
 */
export async function requestClipFilmstrip(
  options: RequestClipFilmstripOptions,
): Promise<FilmstripFrameEntry[]> {
  const {
    mediaId,
    file,
    timestampsSec,
    maxWidth = 120,
    quality = 0.65,
    signal,
    cache = filmstripCache,
  } = options;

  if (!mediaId || timestampsSec.length === 0 || signal?.aborted) {
    return [];
  }

  const normalized = timestampsSec
    .filter((t) => Number.isFinite(t) && t >= 0)
    .map((t) => Number(t.toFixed(2)));

  if (normalized.length === 0) {
    return [];
  }

  const resolvedByIndex = new Map<number, FilmstripFrameEntry>();
  const missingTimestamps: number[] = [];
  const missingIndexByQuantized = new Map<string, number[]>();

  for (let i = 0; i < normalized.length; i++) {
    const t = normalized[i];
    const key = buildFilmstripCacheKey(mediaId, t, maxWidth);
    const cached = cache.get(key);
    if (cached) {
      resolvedByIndex.set(i, cached);
    } else {
      const existingIndices = missingIndexByQuantized.get(key);
      if (existingIndices) {
        existingIndices.push(i);
      } else {
        missingIndexByQuantized.set(key, [i]);
        missingTimestamps.push(t);
      }
    }
  }

  if (missingTimestamps.length === 0 || !file || !detectWebCodecsCapabilities().videoDecode) {
    const ordered: FilmstripFrameEntry[] = [];
    for (let i = 0; i < normalized.length; i++) {
      const entry = resolvedByIndex.get(i);
      if (entry) ordered.push(entry);
    }
    return ordered;
  }

  try {
    const extracted = await extractFrameThumbnails(file, missingTimestamps, {
      maxWidth,
      quality,
      signal,
    });

    if (signal?.aborted) {
      return [];
    }

    for (let i = 0; i < extracted.length; i++) {
      const frame = extracted[i];
      const requestedTime = missingTimestamps[i] ?? frame.timestamp;
      const key = buildFilmstripCacheKey(mediaId, requestedTime, maxWidth);
      const entry: FilmstripFrameEntry = {
        key,
        mediaId,
        timestampSec: requestedTime,
        url: frame.dataUrl,
        width: frame.width,
        height: frame.height,
        isObjectUrl: frame.dataUrl.startsWith('blob:'),
      };
      cache.set(entry);

      const indices = missingIndexByQuantized.get(key);
      if (indices) {
        for (const idx of indices) {
          resolvedByIndex.set(idx, entry);
        }
      }
    }
  } catch {
    // Gracefully degrade on AbortError, corrupt media, or unsupported headless canvas
  }

  if (signal?.aborted) {
    return [];
  }

  const ordered: FilmstripFrameEntry[] = [];
  for (let i = 0; i < normalized.length; i++) {
    const entry = resolvedByIndex.get(i);
    if (entry) ordered.push(entry);
  }
  return ordered;
}
