import { useVideoStore } from '@/stores/videoStore';

export interface LoadVideoOptions {
  onFileLoaded?: (file: File) => void;
  /** Optional metadata probe timeout in ms (default: 3500ms). */
  timeoutMs?: number;
}

/**
 * Validates that a generated object URL uses the `blob:` protocol and strips
 * HTML meta-characters before assigning it to a DOM media element `src`.
 */
export function toSafeBlobUrl(rawUrl: string): string | null {
  try {
    const parsed = new URL(rawUrl);
    if (parsed.protocol !== 'blob:') {
      return null;
    }
    return parsed.href.replace(/[<>"'&`]/g, '');
  } catch {
    return null;
  }
}

/**
 * Loads a media File into `videoStore` (creating an object URL, probing video
 * metadata with safe fallback on decode failure, and clearing any stale outputUrl).
 */
export function loadVideoFileIntoStore(
  file: File,
  options: LoadVideoOptions = {},
): Promise<void> {
  const { onFileLoaded, timeoutMs = 3500 } = options;
  const setFile = useVideoStore.getState().setFile;
  const url = URL.createObjectURL(file);

  if (typeof document === 'undefined') {
    setFile(file, {
      url,
      duration: 0,
      width: 0,
      height: 0,
      size: file.size,
      name: file.name,
      decodeFailed: false,
    });
    onFileLoaded?.(file);
    return Promise.resolve();
  }

  return new Promise<void>((resolve) => {
    let settled = false;
    const video = document.createElement('video');
    video.preload = 'metadata';

    const finish = (meta: { duration: number; width: number; height: number; decodeFailed: boolean }) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      video.onloadedmetadata = null;
      video.onerror = null;
      setFile(file, {
        url,
        duration: Number.isFinite(meta.duration) ? meta.duration : 0,
        width: meta.width || 0,
        height: meta.height || 0,
        size: file.size,
        name: file.name,
        decodeFailed: meta.decodeFailed,
      });
      onFileLoaded?.(file);
      resolve();
    };

    const timer = setTimeout(() => {
      finish({ duration: 0, width: 0, height: 0, decodeFailed: false });
    }, timeoutMs);

    video.onloadedmetadata = () => {
      finish({
        duration: video.duration,
        width: video.videoWidth,
        height: video.videoHeight,
        decodeFailed: false,
      });
    };

    video.onerror = () => {
      finish({
        duration: 0,
        width: 0,
        height: 0,
        decodeFailed: true,
      });
    };

    const safeUrl = toSafeBlobUrl(url);
    if (!safeUrl) {
      finish({ duration: 0, width: 0, height: 0, decodeFailed: false });
      return;
    }

    video.src = safeUrl;
  });
}
