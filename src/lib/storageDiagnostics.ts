import {
  isMediaFileOffline,
  type Clip,
  type MediaFile,
  type TimelineChapter,
  type Track,
} from '@/stores/editorStore';
import { formatBytes } from '@/lib/ffmpeg';

export interface StorageQuotaEstimate {
  supported: boolean;
  usageBytes: number;
  quotaBytes: number;
  percentUsed: number;
}

export interface ProjectMediaBreakdown {
  totalMediaBytes: number;
  totalMediaCount: number;
  onlineMediaCount: number;
  offlineMediaCount: number;
  videoClipCount: number;
  audioClipCount: number;
  imageClipCount: number;
  textClipCount: number;
  totalClipCount: number;
  trackCount: number;
  chapterCount: number;
}

export async function getStorageQuotaEstimate(): Promise<StorageQuotaEstimate> {
  if (
    typeof navigator === 'undefined' ||
    !navigator.storage ||
    typeof navigator.storage.estimate !== 'function'
  ) {
    return {
      supported: false,
      usageBytes: 0,
      quotaBytes: 0,
      percentUsed: 0,
    };
  }

  try {
    const estimate = await navigator.storage.estimate();
    const usageBytes =
      typeof estimate?.usage === 'number' && Number.isFinite(estimate.usage) && estimate.usage >= 0
        ? estimate.usage
        : 0;
    const quotaBytes =
      typeof estimate?.quota === 'number' && Number.isFinite(estimate.quota) && estimate.quota > 0
        ? estimate.quota
        : 0;

    if (quotaBytes <= 0) {
      return {
        supported: false,
        usageBytes: 0,
        quotaBytes: 0,
        percentUsed: 0,
      };
    }

    const percentUsed = Math.min(100, Math.max(0, Math.round((usageBytes / quotaBytes) * 100)));
    return {
      supported: true,
      usageBytes,
      quotaBytes,
      percentUsed,
    };
  } catch {
    return {
      supported: false,
      usageBytes: 0,
      quotaBytes: 0,
      percentUsed: 0,
    };
  }
}

export function formatStorageQuotaSummary(estimate: StorageQuotaEstimate): string {
  if (!estimate.supported) {
    return 'On-device IndexedDB storage active';
  }
  return `${formatBytes(estimate.usageBytes)} / ${formatBytes(estimate.quotaBytes)} (${estimate.percentUsed}%)`;
}

export function computeProjectMediaBreakdown(input: {
  mediaFiles: readonly MediaFile[];
  tracks: readonly Track[];
  clips: Record<string, Clip>;
  chapters: readonly TimelineChapter[];
}): ProjectMediaBreakdown {
  let totalMediaBytes = 0;
  let onlineMediaCount = 0;
  let offlineMediaCount = 0;

  const mediaById = new Map<string, MediaFile>();
  for (const media of input.mediaFiles) {
    mediaById.set(media.id, media);
    if (typeof media.size === 'number' && Number.isFinite(media.size) && media.size > 0) {
      totalMediaBytes += media.size;
    }
    if (isMediaFileOffline(media)) {
      offlineMediaCount += 1;
    } else {
      onlineMediaCount += 1;
    }
  }

  const trackById = new Map<string, Track>();
  for (const track of input.tracks) {
    trackById.set(track.id, track);
  }

  let videoClipCount = 0;
  let audioClipCount = 0;
  let imageClipCount = 0;
  let textClipCount = 0;

  const clipList = Object.values(input.clips);
  for (const clip of clipList) {
    const track = trackById.get(clip.trackId);
    const media = mediaById.get(clip.sourceFileId);
    const clipType =
      clip.type ??
      (clip.textContent
        ? 'text'
        : media?.type ??
          (track?.type === 'audio' ? 'audio' : track?.type === 'text' ? 'text' : 'video'));

    if (clipType === 'text') {
      textClipCount += 1;
    } else if (clipType === 'audio') {
      audioClipCount += 1;
    } else if (clipType === 'image' || (clipType === 'overlay' && media?.type === 'image')) {
      imageClipCount += 1;
    } else {
      videoClipCount += 1;
    }
  }

  return {
    totalMediaBytes,
    totalMediaCount: input.mediaFiles.length,
    onlineMediaCount,
    offlineMediaCount,
    videoClipCount,
    audioClipCount,
    imageClipCount,
    textClipCount,
    totalClipCount: clipList.length,
    trackCount: input.tracks.length,
    chapterCount: input.chapters.length,
  };
}
