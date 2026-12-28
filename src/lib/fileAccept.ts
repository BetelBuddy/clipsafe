export const ADVERTISED_VIDEO_EXTENSIONS = [
  '.mp4',
  '.mov',
  '.avi',
  '.mkv',
  '.webm',
  '.flv',
  '.m4v',
  '.3gp',
  '.ts',
  '.mpeg',
  '.mpg',
  '.wmv',
] as const;

const KNOWN_VIDEO_MIMES = new Set([
  'video/mp4',
  'video/webm',
  'video/quicktime',
  'video/x-matroska',
  'video/x-msvideo',
  'video/x-flv',
  'video/3gpp',
  'video/mp2t',
  'video/mpeg',
  'video/x-ms-wmv',
  'video/x-m4v',
]);

const KNOWN_AUDIO_EXTENSIONS = new Set([
  '.mp3',
  '.wav',
  '.aac',
  '.flac',
  '.ogg',
  '.m4a',
  '.opus',
  '.wma',
  '.aiff',
]);

const KNOWN_IMAGE_EXTENSIONS = new Set([
  '.png',
  '.jpg',
  '.jpeg',
  '.webp',
  '.gif',
  '.bmp',
  '.svg',
  '.avif',
]);

const VIDEO_EXT_SET = new Set<string>(ADVERTISED_VIDEO_EXTENSIONS);

function getLowerExtension(fileName: string): string {
  const cleaned = String(fileName || '').trim().toLowerCase();
  const dotIdx = cleaned.lastIndexOf('.');
  return dotIdx >= 0 ? cleaned.slice(dotIdx) : '';
}

/**
 * Returns a sanitized container extension (without leading dot) suitable for
 * FFmpeg virtual filenames (e.g. `input0.mkv`), defaulting to `mp4`.
 */
export function getSafeMediaExtension(fileName: string, fallback = 'mp4'): string {
  const ext = getLowerExtension(fileName).slice(1);
  if (/^[a-z0-9]{1,8}$/.test(ext)) {
    return ext;
  }
  return fallback;
}

/**
 * Returns true if `file` is a supported video file based on MIME type or
 * advertised video extension (even when `file.type` is empty on some OSes).
 */
export function isAcceptedVideoFile(file: File): boolean {
  const type = (file.type || '').toLowerCase();
  if (type.startsWith('video/') || KNOWN_VIDEO_MIMES.has(type)) {
    return true;
  }
  if (!type || type === 'application/octet-stream') {
    return VIDEO_EXT_SET.has(getLowerExtension(file.name));
  }
  return false;
}

/**
 * Checks whether `file` matches a standard HTML `accept` string (comma-separated
 * MIME wildcards like `video/*`, `audio/*`, `image/*`, exact MIME types, or
 * file extensions like `.srt,.vtt`), with extension fallbacks when `file.type`
 * is empty.
 */
export function isFileAccepted(file: File, accept = 'video/*'): boolean {
  const trimmed = String(accept || '').trim();
  if (!trimmed || trimmed === '*/*') return true;

  const tokens = trimmed
    .split(',')
    .map((t) => t.trim().toLowerCase())
    .filter(Boolean);

  if (tokens.length === 0) return true;

  const type = (file.type || '').toLowerCase();
  const ext = getLowerExtension(file.name);

  for (const token of tokens) {
    if (token === '*/*') return true;
    if (token === 'video/*') {
      if (isAcceptedVideoFile(file)) return true;
      continue;
    }
    if (token === 'audio/*') {
      if (type.startsWith('audio/')) return true;
      if ((!type || type === 'application/octet-stream') && KNOWN_AUDIO_EXTENSIONS.has(ext)) {
        return true;
      }
      continue;
    }
    if (token === 'image/*') {
      if (type.startsWith('image/')) return true;
      if ((!type || type === 'application/octet-stream') && KNOWN_IMAGE_EXTENSIONS.has(ext)) {
        return true;
      }
      continue;
    }
    if (token.startsWith('.')) {
      if (ext === token) return true;
      continue;
    }
    if (token.endsWith('/*')) {
      const prefix = token.slice(0, -1);
      if (type.startsWith(prefix)) return true;
      continue;
    }
    if (type === token) return true;
  }

  return false;
}

export function partitionAcceptedFiles(
  fileList: FileList | File[],
  accept = 'video/*',
): { accepted: File[]; rejected: File[] } {
  const accepted: File[] = [];
  const rejected: File[] = [];
  for (const file of Array.from(fileList)) {
    if (isFileAccepted(file, accept)) {
      accepted.push(file);
    } else {
      rejected.push(file);
    }
  }
  return { accepted, rejected };
}

export function formatRejectedFilesMessage(rejected: File[], accept = 'video/*'): string {
  const names = rejected.map((f) => f.name).join(', ');
  const isVideo = accept.toLowerCase().includes('video');
  const noun = rejected.length === 1 ? 'file' : 'files';
  if (isVideo) {
    return `Unsupported ${noun}: ${names}. Please choose a supported video file (${ADVERTISED_VIDEO_EXTENSIONS.join(', ')}).`;
  }
  return `Unsupported ${noun}: ${names}. Expected ${accept}.`;
}
