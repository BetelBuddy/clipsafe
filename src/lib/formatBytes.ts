/**
 * Zero-dependency formatting leaf helpers extracted from `@/lib/ffmpeg` so
 * entry-route and UI components can format byte sizes and timestamps without
 * pulling `@ffmpeg/ffmpeg` into their bundle chunks.
 */

export function formatBytes(bytes: number): string {
  if (!bytes || bytes <= 0) return '0 B';
  const k = 1024;
  const sizes = ['B', 'KB', 'MB', 'GB'];
  const i = Math.min(sizes.length - 1, Math.floor(Math.log(bytes) / Math.log(k)));
  return parseFloat((bytes / Math.pow(k, i)).toFixed(1)) + ' ' + sizes[i];
}

export function formatTime(seconds: number): string {
  if (!Number.isFinite(seconds) || seconds < 0) return '0:00';
  const m = Math.floor(seconds / 60);
  const s = Math.floor(seconds % 60);
  return `${m}:${s.toString().padStart(2, '0')}`;
}

export function formatTimecode(seconds: number, fps?: number): string {
  const hasFps = typeof fps === 'number' && Number.isFinite(fps) && fps > 0;
  if (!Number.isFinite(seconds) || seconds < 0) {
    return hasFps ? '00:00:00:00' : '00:00:00.000';
  }
  const h = Math.floor(seconds / 3600);
  const m = Math.floor((seconds % 3600) / 60);
  const s = Math.floor(seconds % 60);
  if (hasFps) {
    const maxFrame = Math.max(0, Math.round(fps) - 1);
    const frame = Math.min(maxFrame, Math.floor((seconds % 1) * fps));
    return `${h.toString().padStart(2, '0')}:${m.toString().padStart(2, '0')}:${s.toString().padStart(2, '0')}:${frame.toString().padStart(2, '0')}`;
  }
  const ms = Math.floor((seconds % 1) * 1000);
  return `${h.toString().padStart(2, '0')}:${m.toString().padStart(2, '0')}:${s.toString().padStart(2, '0')}.${ms.toString().padStart(3, '0')}`;
}
