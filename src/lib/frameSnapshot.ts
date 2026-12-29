import { toSafeBlobUrl } from '@/lib/videoStoreLoader';

export interface CaptureFrameOptions {
  /** Optional CSS filter string matching the active preview (e.g. `brightness(1.1) contrast(1.2)`). */
  filter?: string;
  /** Output MIME type (defaults to `image/png`). */
  mimeType?: 'image/png';
  /** Optional encoding quality (ignored for lossless PNG). */
  quality?: number;
}

/**
 * Draws the current frame of an HTMLVideoElement onto an offscreen canvas and
 * exports it as a PNG Blob. Returns `null` cleanly if the video element,
 * dimensions, or 2D canvas context are unavailable.
 */
export async function captureVideoFrameToPngBlob(
  videoEl: HTMLVideoElement | null | undefined,
  options?: CaptureFrameOptions,
): Promise<Blob | null> {
  if (!videoEl || typeof document === 'undefined') {
    return null;
  }

  const width = videoEl.videoWidth || 0;
  const height = videoEl.videoHeight || 0;
  if (width <= 0 || height <= 0) {
    return null;
  }

  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;

  const ctx = canvas.getContext('2d');
  if (!ctx) {
    return null;
  }

  const filterValue = options?.filter?.trim();
  if (filterValue && filterValue !== 'none') {
    try {
      ctx.filter = filterValue;
    } catch {
      // Ignore unsupported canvas filter values in older engines
    }
  }

  try {
    ctx.drawImage(videoEl, 0, 0, width, height);
  } catch {
    return null;
  }

  if (typeof canvas.toBlob !== 'function') {
    return null;
  }

  return new Promise<Blob | null>((resolve) => {
    try {
      canvas.toBlob(
        (blob) => resolve(blob),
        options?.mimeType ?? 'image/png',
        options?.quality,
      );
    } catch {
      resolve(null);
    }
  });
}

/**
 * Produces a filesystem-safe `.png` filename without path separators or control characters.
 */
export function sanitizeSnapshotFilename(rawFilename: string): string {
  const trimmed = rawFilename.trim();
  const withoutExt = trimmed.toLowerCase().endsWith('.png')
    ? trimmed.slice(0, -4)
    : trimmed;

  const cleaned = withoutExt
    .replace(/[^a-zA-Z0-9_-]+/g, '-')
    .replace(/-+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 120);

  return `${cleaned || 'clipsafe-frame'}.png`;
}

/**
 * Formats a playhead time (seconds) into a compact filename-safe timecode token (`HH-MM-SS-mmm`).
 */
export function formatSnapshotTimecode(seconds: number): string {
  const safe = Number.isFinite(seconds) && seconds >= 0 ? seconds : 0;
  const h = Math.floor(safe / 3600);
  const m = Math.floor((safe % 3600) / 60);
  const s = Math.floor(safe % 60);
  const ms = Math.floor((safe % 1) * 1000);
  return `${String(h).padStart(2, '0')}-${String(m).padStart(2, '0')}-${String(s).padStart(2, '0')}-${String(ms).padStart(3, '0')}`;
}

/**
 * Downloads a PNG Blob using a sanitized filename and validated `blob:` URL.
 */
export function downloadPngBlob(blob: Blob, filename: string): boolean {
  if (
    typeof document === 'undefined' ||
    typeof URL === 'undefined' ||
    typeof URL.createObjectURL !== 'function'
  ) {
    return false;
  }

  const rawUrl = URL.createObjectURL(blob);
  const safeUrl = toSafeBlobUrl(rawUrl);
  if (!safeUrl) {
    if (typeof URL.revokeObjectURL === 'function') {
      URL.revokeObjectURL(rawUrl);
    }
    return false;
  }

  const safeName = sanitizeSnapshotFilename(filename);
  const anchor = document.createElement('a');
  anchor.href = safeUrl;
  anchor.download = safeName;
  anchor.rel = 'noopener';
  anchor.style.display = 'none';
  document.body.appendChild(anchor);
  try {
    anchor.click();
  } finally {
    anchor.remove();
    if (typeof URL.revokeObjectURL === 'function') {
      setTimeout(() => URL.revokeObjectURL(rawUrl), 1000);
    }
  }
  return true;
}

const INT_RE = /^\d+$/;
const DEC_RE = /^\d+(?:\.\d+)?$/;

/**
 * Parses a user-entered timecode string into seconds, clamped to `[0, maxDuration]`.
 *
 * Supported formats:
 * - `SS` / `SS.ms` (e.g. `42`, `12.5`)
 * - `MM:SS` / `MM:SS.ms` (e.g. `01:30`, `1:05.250`)
 * - `HH:MM:SS` / `HH:MM:SS.ms` (e.g. `00:01:30`, `01:02:03.500`)
 * - `HH:MM:SS:FF` (e.g. `00:00:10:15` at 30 fps -> `10.5`)
 *
 * Returns `null` for empty, negative, malformed, or out-of-range component inputs.
 */
export function parseTimecodeInput(
  raw: string,
  fps: number,
  maxDuration: number,
): number | null {
  if (typeof raw !== 'string') return null;
  const trimmed = raw.trim();
  if (!trimmed || trimmed.startsWith('-')) return null;

  const parts = trimmed.split(':');
  let totalSeconds: number;

  if (parts.length === 1) {
    if (!DEC_RE.test(parts[0])) return null;
    totalSeconds = Number(parts[0]);
  } else if (parts.length === 2) {
    const [mStr, sStr] = parts;
    if (!INT_RE.test(mStr) || !DEC_RE.test(sStr)) return null;
    const minutes = Number(mStr);
    const seconds = Number(sStr);
    if (seconds >= 60) return null;
    totalSeconds = minutes * 60 + seconds;
  } else if (parts.length === 3) {
    const [hStr, mStr, sStr] = parts;
    if (!INT_RE.test(hStr) || !INT_RE.test(mStr) || !DEC_RE.test(sStr)) return null;
    const hours = Number(hStr);
    const minutes = Number(mStr);
    const seconds = Number(sStr);
    if (minutes >= 60 || seconds >= 60) return null;
    totalSeconds = hours * 3600 + minutes * 60 + seconds;
  } else if (parts.length === 4) {
    const [hStr, mStr, sStr, fStr] = parts;
    if (
      !INT_RE.test(hStr) ||
      !INT_RE.test(mStr) ||
      !INT_RE.test(sStr) ||
      !INT_RE.test(fStr)
    ) {
      return null;
    }
    const safeFps = Number.isFinite(fps) && fps > 0 ? fps : 30;
    const hours = Number(hStr);
    const minutes = Number(mStr);
    const seconds = Number(sStr);
    const frames = Number(fStr);
    if (minutes >= 60 || seconds >= 60 || frames >= Math.ceil(safeFps)) return null;
    totalSeconds = hours * 3600 + minutes * 60 + seconds + frames / safeFps;
  } else {
    return null;
  }

  if (!Number.isFinite(totalSeconds) || totalSeconds < 0) return null;
  const safeMax = Number.isFinite(maxDuration) && maxDuration > 0 ? maxDuration : 0;
  return Math.min(safeMax, Math.max(0, totalSeconds));
}
