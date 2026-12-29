import { useMemo } from 'react';
import { isMediaFileOffline, type MediaFile } from '@/stores/editorStore';
import { evaluateFileSizeGuard, evaluateFormatDecodeGuidance } from '@/lib/mediaGuards';
import { MediaGuardBanner } from '@/components/MediaGuardBanner';

export interface MediaBinGuardBannerProps {
  mediaFiles: MediaFile[];
}

export function MediaBinGuardBanner({ mediaFiles }: MediaBinGuardBannerProps) {
  const guardCandidate = useMemo(() => {
    for (const item of mediaFiles) {
      if (isMediaFileOffline(item)) continue;
      const decodeFailed = item.type === 'video' && item.duration === 0 && item.width === 0;
      if (evaluateFileSizeGuard(item) || evaluateFormatDecodeGuidance(item, { decodeFailed })) {
        return { item, decodeFailed };
      }
    }
    return null;
  }, [mediaFiles]);

  if (!guardCandidate) return null;

  return (
    <div className="px-2 pt-2">
      <MediaGuardBanner
        file={guardCandidate.item}
        decodeFailed={guardCandidate.decodeFailed}
        compact
      />
    </div>
  );
}
