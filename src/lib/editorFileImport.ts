import { toast } from 'sonner';
import { useCaptionsStore } from '@/stores/captionsStore';
import { buildMediaFiles, isSubtitleFile, parseSubtitleText } from '@/lib/mediaImport';
import { evaluateFileSizeGuard, evaluateFormatDecodeGuidance } from '@/lib/mediaGuards';
import type { MediaFile } from '@/stores/editorStore';

export interface ImportEditorFilesOptions {
  importMediaBatchToTimeline: (items: MediaFile[]) => void;
  subtitleSource?: string;
  showMediaGuards?: boolean;
}

export async function importEditorFiles(
  files: FileList | File[] | null,
  options: ImportEditorFilesOptions,
): Promise<MediaFile[]> {
  if (!files || files.length === 0) return [];
  const mediaInputs: File[] = [];
  for (const file of Array.from(files)) {
    if (isSubtitleFile(file)) {
      const text = await file.text();
      const segs = parseSubtitleText(text);
      if (segs.length > 0) {
        useCaptionsStore.getState().setSegments(segs, options.subtitleSource ?? 'imported-subtitle');
        toast.success(`Imported captions from ${file.name}`);
      } else {
        toast.error(`Could not parse subtitles in ${file.name}`);
      }
    } else {
      mediaInputs.push(file);
    }
  }
  if (mediaInputs.length === 0) return [];
  const mediaList = await buildMediaFiles(mediaInputs);
  options.importMediaBatchToTimeline(mediaList);
  if (options.showMediaGuards) {
    for (const item of mediaList) {
      const sizeWarn = evaluateFileSizeGuard(item);
      if (sizeWarn) toast.warning(sizeWarn.title, { description: sizeWarn.message });
      const decodeFailed = item.type === 'video' && item.duration === 0 && item.width === 0;
      const fmtGuide = evaluateFormatDecodeGuidance(item, { decodeFailed });
      if (fmtGuide) toast.warning(fmtGuide.title, { description: fmtGuide.message });
    }
  }
  return mediaList;
}
