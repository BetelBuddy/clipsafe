import type { MediaFile } from '@/stores/editorStore';

export type MediaBinTypeFilter = 'all' | 'video' | 'audio' | 'image';
export type MediaBinSortBy = 'recent' | 'name' | 'duration' | 'size';

export interface MediaBinFilterOptions {
  query?: string;
  typeFilter?: MediaBinTypeFilter;
  sortBy?: MediaBinSortBy;
}

/**
 * Pure, zero-dependency helper to filter and sort Media Bin assets without
 * mutating the input array.
 */
export function filterAndSortMediaFiles(
  mediaFiles: readonly MediaFile[],
  options: MediaBinFilterOptions = {},
): MediaFile[] {
  const normalizedQuery = (options.query ?? '').trim().toLowerCase();
  const typeFilter = options.typeFilter ?? 'all';
  const sortBy = options.sortBy ?? 'recent';

  const result = mediaFiles.filter((file) => {
    if (typeFilter !== 'all' && file.type !== typeFilter) {
      return false;
    }
    if (normalizedQuery && !file.name.toLowerCase().includes(normalizedQuery)) {
      return false;
    }
    return true;
  });

  result.sort((a, b) => {
    switch (sortBy) {
      case 'name':
        return a.name.localeCompare(b.name);
      case 'duration':
        return b.duration - a.duration;
      case 'size':
        return b.size - a.size;
      case 'recent':
      default:
        return b.addedAt - a.addedAt;
    }
  });

  return result;
}
