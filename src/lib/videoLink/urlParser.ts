/**
 * 100% Client-Side URL Parser & Strict Sanitizer
 * Supports YouTube URLs (watch, youtu.be, shorts, live, embed, v)
 * and direct CORS-enabled video/audio URLs.
 * Prevents XSS, SSRF-like private host targeting, and unsafe URL schemes.
 */

export type ParsedLinkKind = 'youtube' | 'direct-video' | 'direct-audio' | 'unknown';

export interface ParsedMediaLink {
  kind: ParsedLinkKind;
  rawUrl: string;
  normalizedUrl: string;
  youtubeId?: string;
  youtubeFormat?: 'watch' | 'short-link' | 'shorts' | 'live' | 'embed' | 'v';
  startSeconds?: number;
  extension?: string;
  fileName?: string;
  error?: string;
}

export interface SanitizedOEmbed {
  title: string;
  authorName: string;
  authorUrl?: string;
  thumbnailUrl?: string;
  providerName: string;
}

const YOUTUBE_ID_REGEX = /^[a-zA-Z0-9_-]{11}$/;

const YOUTUBE_HOSTS = new Set([
  'youtube.com',
  'www.youtube.com',
  'm.youtube.com',
  'music.youtube.com',
  'youtube-nocookie.com',
  'www.youtube-nocookie.com',
  'youtu.be',
  'www.youtu.be',
]);

const VIDEO_EXTENSIONS = new Set(['mp4', 'webm', 'mov', 'm4v', 'ogv', 'mkv', 'avi']);
const AUDIO_EXTENSIONS = new Set(['mp3', 'm4a', 'wav', 'ogg', 'aac', 'flac', 'opus', 'weba']);

const ALLOWED_YT_THUMB_HOSTS = new Set([
  'i.ytimg.com',
  'i1.ytimg.com',
  'i2.ytimg.com',
  'i3.ytimg.com',
  'i4.ytimg.com',
  'i9.ytimg.com',
  'img.youtube.com',
]);

function findClosingTagEnd(lower: string, tagName: string, fromIndex: number): number {
  const needle = `</${tagName}`;
  let searchFrom = fromIndex;
  while (searchFrom < lower.length) {
    const idx = lower.indexOf(needle, searchFrom);
    if (idx === -1) return -1;
    let cursor = idx + needle.length;
    while (
      cursor < lower.length &&
      (lower[cursor] === ' ' ||
        lower[cursor] === '\t' ||
        lower[cursor] === '\n' ||
        lower[cursor] === '\r')
    ) {
      cursor++;
    }
    if (cursor < lower.length && lower[cursor] === '>') {
      return cursor + 1;
    }
    searchFrom = idx + needle.length;
  }
  return -1;
}

function stripHtmlOnce(source: string): string {
  const lower = source.toLowerCase();
  let out = '';
  let i = 0;

  while (i < source.length) {
    if (source[i] !== '<') {
      const nextOpen = source.indexOf('<', i);
      if (nextOpen === -1) {
        out += source.slice(i);
        break;
      }
      out += source.slice(i, nextOpen);
      i = nextOpen;
      continue;
    }

    const closeIdx = source.indexOf('>', i + 1);
    if (closeIdx === -1) {
      out += source.slice(i);
      break;
    }

    const nestedOpen = source.indexOf('<', i + 1);
    if (nestedOpen !== -1 && nestedOpen < closeIdx) {
      out += source.slice(i, nestedOpen);
      i = nestedOpen;
      continue;
    }

    let nameStart = i + 1;
    while (nameStart < closeIdx && /\s/.test(source[nameStart])) {
      nameStart++;
    }
    let nameEnd = nameStart;
    while (nameEnd < closeIdx && /[a-z]/i.test(source[nameEnd])) {
      nameEnd++;
    }
    const tagName = lower.slice(nameStart, nameEnd);
    const hasTagBoundary =
      nameEnd === closeIdx || /[\s/>]/.test(source[nameEnd]);

    if (hasTagBoundary && (tagName === 'script' || tagName === 'style')) {
      const blockEnd = findClosingTagEnd(lower, tagName, closeIdx + 1);
      if (blockEnd !== -1) {
        i = blockEnd;
        continue;
      }
    }

    i = closeIdx + 1;
  }

  return out;
}

/**
 * Strip HTML tags, script payloads, and unsafe control characters from untrusted text.
 */
export function sanitizeText(input: unknown, maxLength = 500): string {
  if (typeof input !== 'string') return '';
  let cleaned = input;
  let previous: string;
  // Iteratively strip script/style blocks and HTML tags using a non-regex scanner until fixed point
  do {
    previous = cleaned;
    cleaned = stripHtmlOnce(cleaned);
  } while (cleaned !== previous);
  return cleaned
    // Strip any residual angle brackets so no HTML tags can remain
    .replace(/[<>]/g, '')
    // Remove ASCII control characters except tab, LF, CR
    // eslint-disable-next-line no-control-regex
    .replace(/[\x00-\x08\x0B\x0C\x0E-\x1F\x7F]/g, '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, maxLength);
}

function parseIPv4Octets(input: string): [number, number, number, number] | null {
  const match = input.match(/^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/);
  if (!match) return null;
  const octets = [
    Number(match[1]),
    Number(match[2]),
    Number(match[3]),
    Number(match[4]),
  ] as [number, number, number, number];
  if (octets.some((n) => !Number.isInteger(n) || n < 0 || n > 255)) return null;
  return octets;
}

function isPrivateIPv4(a: number, b: number): boolean {
  if (a === 127) return true; // 127.0.0.0/8 loopback
  if (a === 10) return true; // 10.0.0.0/8 RFC1918
  if (a === 0) return true; // 0.0.0.0/8 "this" network
  if (a === 169 && b === 254) return true; // 169.254.0.0/16 link-local / cloud metadata
  if (a === 172 && b >= 16 && b <= 31) return true; // 172.16.0.0/12 RFC1918
  if (a === 192 && b === 168) return true; // 192.168.0.0/16 RFC1918
  if (a === 100 && b >= 64 && b <= 127) return true; // 100.64.0.0/10 CGNAT
  return false;
}

function parseIPv6Groups(raw: string): number[] | null {
  // Strip IPv6 zone identifier (e.g. fe80::1%eth0)
  const withoutZone = raw.split('%')[0];
  let normalized = withoutZone;

  // Convert embedded IPv4 dotted-quad suffix (e.g. ::ffff:127.0.0.1) into two 16-bit hex groups
  if (normalized.includes('.')) {
    const lastColon = normalized.lastIndexOf(':');
    if (lastColon === -1) return null;
    const ipv4Part = normalized.slice(lastColon + 1);
    const octets = parseIPv4Octets(ipv4Part);
    if (!octets) return null;
    const hi = ((octets[0] << 8) | octets[1]).toString(16);
    const lo = ((octets[2] << 8) | octets[3]).toString(16);
    normalized = `${normalized.slice(0, lastColon + 1)}${hi}:${lo}`;
  }

  const doubleColonParts = normalized.split('::');
  if (doubleColonParts.length > 2) return null;

  const parsePart = (part: string): number[] | null => {
    if (!part) return [];
    const tokens = part.split(':');
    const result: number[] = [];
    for (const token of tokens) {
      if (!/^[0-9a-f]{1,4}$/i.test(token)) return null;
      result.push(parseInt(token, 16));
    }
    return result;
  };

  if (doubleColonParts.length === 2) {
    const left = parsePart(doubleColonParts[0]);
    const right = parsePart(doubleColonParts[1]);
    if (!left || !right) return null;
    const missing = 8 - (left.length + right.length);
    if (missing < 1) return null;
    return [...left, ...new Array<number>(missing).fill(0), ...right];
  }

  const groups = parsePart(normalized);
  if (!groups || groups.length !== 8) return null;
  return groups;
}

/**
 * Check if a hostname points to loopback, link-local, or RFC1918 private networks.
 */
export function isPrivateOrLocalHost(hostname: string): boolean {
  const host = hostname.trim().toLowerCase().replace(/^\[|\]$/g, '').replace(/\.+$/, '');
  if (!host) return true;

  if (
    host === 'localhost' ||
    host.endsWith('.localhost') ||
    host === '0.0.0.0' ||
    host.endsWith('.local') ||
    host.endsWith('.internal')
  ) {
    return true;
  }

  // IPv4 private / loopback / link-local / CGNAT ranges
  const ipv4 = parseIPv4Octets(host);
  if (ipv4) {
    return isPrivateIPv4(ipv4[0], ipv4[1]);
  }

  // IPv6 loopback, unspecified, link-local, unique-local, and IPv4-mapped ranges
  if (host.includes(':')) {
    const groups = parseIPv6Groups(host);
    if (!groups) return true; // fail closed on malformed IPv6 literals

    const allZero = groups.every((g) => g === 0);
    if (allZero) return true; // :: / 0:0:0:0:0:0:0:0 unspecified

    const isLoopback = groups.slice(0, 7).every((g) => g === 0) && groups[7] === 1;
    if (isLoopback) return true; // ::1 and expanded loopback forms

    // fc00::/7 unique local addresses (fc00:: – fdff::)
    if ((groups[0] & 0xfe00) === 0xfc00) return true;

    // fe80::/10 link-local addresses (fe80:: – febf::)
    if ((groups[0] & 0xffc0) === 0xfe80) return true;

    // IPv4-mapped IPv6 ::ffff:0:0/96 (both ::ffff:a.b.c.d and WHATWG hex ::ffff:XXXX:YYYY)
    const isIpv4Mapped =
      groups[0] === 0 &&
      groups[1] === 0 &&
      groups[2] === 0 &&
      groups[3] === 0 &&
      groups[4] === 0 &&
      groups[5] === 0xffff;
    if (isIpv4Mapped) {
      const a = (groups[6] >> 8) & 0xff;
      const b = groups[6] & 0xff;
      return isPrivateIPv4(a, b);
    }

    // IPv4-compatible IPv6 ::a.b.c.d
    const isIpv4Compatible =
      groups[0] === 0 &&
      groups[1] === 0 &&
      groups[2] === 0 &&
      groups[3] === 0 &&
      groups[4] === 0 &&
      groups[5] === 0;
    if (isIpv4Compatible) {
      const a = (groups[6] >> 8) & 0xff;
      const b = groups[6] & 0xff;
      return isPrivateIPv4(a, b);
    }
  }

  return false;
}

/**
 * Validate and sanitize an external HTTP/HTTPS URL.
 * Returns null if the scheme is disallowed or if private hosts are blocked.
 */
export function sanitizeHttpUrl(
  raw: string,
  options: { allowPrivateHosts?: boolean } = {},
): URL | null {
  const trimmed = raw.trim();
  if (!trimmed || trimmed.length > 2048) return null;

  // Reject explicit dangerous schemes immediately
  if (/^(javascript|data|vbscript|file|blob|ftp):/i.test(trimmed)) {
    return null;
  }

  let candidate = trimmed;
  if (!/^https?:\/\//i.test(candidate)) {
    // Allow bare domain links like "youtu.be/dQw4w9WgXcQ" or "youtube.com/watch?v=..."
    if (/^[a-z0-9.-]+\.[a-z]{2,}(\/|$)/i.test(candidate)) {
      candidate = `https://${candidate}`;
    } else {
      return null;
    }
  }

  try {
    const parsed = new URL(candidate);
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
      return null;
    }
    if (parsed.username || parsed.password) {
      return null;
    }
    if (!options.allowPrivateHosts && isPrivateOrLocalHost(parsed.hostname)) {
      return null;
    }
    return parsed;
  } catch {
    return null;
  }
}

/**
 * Validate a YouTube video ID strictly (11 URL-safe base64 characters).
 */
export function isValidYouTubeId(id: string | null | undefined): id is string {
  return typeof id === 'string' && YOUTUBE_ID_REGEX.test(id);
}

/**
 * Parse YouTube timestamp query parameter (e.g. "90", "1m30s", "1h2m3s", "45s").
 */
export function parseYouTubeTimestamp(value: string | null): number | undefined {
  if (!value) return undefined;
  const trimmed = value.trim();
  if (/^\d+$/.test(trimmed)) {
    return Number(trimmed);
  }
  const match = trimmed.match(/^(?:(\d+)h)?(?:(\d+)m)?(?:(\d+)s?)?$/i);
  if (!match || (!match[1] && !match[2] && !match[3])) return undefined;
  const h = Number(match[1] || 0);
  const m = Number(match[2] || 0);
  const s = Number(match[3] || 0);
  return h * 3600 + m * 60 + s;
}

/**
 * Parse a YouTube URL or direct video/audio URL into a structured, sanitized result.
 */
export function parseMediaLink(rawInput: string): ParsedMediaLink {
  const rawUrl = rawInput.trim();
  if (!rawUrl) {
    return {
      kind: 'unknown',
      rawUrl,
      normalizedUrl: '',
      error: 'Please enter a YouTube URL or direct video/audio link.',
    };
  }

  // Reject unsafe schemes explicitly with a clear error message
  if (/^(javascript|data|vbscript|file|ftp):/i.test(rawUrl)) {
    return {
      kind: 'unknown',
      rawUrl,
      normalizedUrl: '',
      error: 'Unsupported or unsafe URL scheme. Only http:// and https:// links are allowed.',
    };
  }

  const parsed = sanitizeHttpUrl(rawUrl, { allowPrivateHosts: false });
  if (!parsed) {
    return {
      kind: 'unknown',
      rawUrl,
      normalizedUrl: '',
      error: 'Invalid URL or restricted private/local network address.',
    };
  }

  const host = parsed.hostname.toLowerCase();

  // 1. Check YouTube hosts
  if (YOUTUBE_HOSTS.has(host)) {
    const startSeconds =
      parseYouTubeTimestamp(parsed.searchParams.get('t')) ??
      parseYouTubeTimestamp(parsed.searchParams.get('start'));

    let videoId: string | null = null;
    let youtubeFormat: ParsedMediaLink['youtubeFormat'];

    if (host === 'youtu.be' || host === 'www.youtu.be') {
      const seg = parsed.pathname.split('/').filter(Boolean)[0] || null;
      videoId = seg;
      youtubeFormat = 'short-link';
    } else {
      const segments = parsed.pathname.split('/').filter(Boolean);
      const first = segments[0]?.toLowerCase();

      if (first === 'watch' || parsed.searchParams.has('v')) {
        videoId = parsed.searchParams.get('v');
        youtubeFormat = 'watch';
      } else if (first === 'shorts' && segments[1]) {
        videoId = segments[1];
        youtubeFormat = 'shorts';
      } else if (first === 'live' && segments[1]) {
        videoId = segments[1];
        youtubeFormat = 'live';
      } else if (first === 'embed' && segments[1]) {
        videoId = segments[1];
        youtubeFormat = 'embed';
      } else if (first === 'v' && segments[1]) {
        videoId = segments[1];
        youtubeFormat = 'v';
      }
    }

    if (!isValidYouTubeId(videoId)) {
      return {
        kind: 'unknown',
        rawUrl,
        normalizedUrl: parsed.toString(),
        error: 'Could not extract a valid 11-character YouTube video ID from this URL.',
      };
    }

    return {
      kind: 'youtube',
      rawUrl,
      normalizedUrl: `https://www.youtube.com/watch?v=${videoId}`,
      youtubeId: videoId,
      youtubeFormat,
      startSeconds,
    };
  }

  // 2. Check direct video/audio extensions
  const pathname = parsed.pathname;
  const lastSegment = pathname.split('/').filter(Boolean).pop() || '';
  const cleanFileName = decodeURIComponentSafe(lastSegment).replace(/[^a-zA-Z0-9._-]/g, '_');
  const extMatch = cleanFileName.match(/\.([a-z0-9]{2,5})$/i);
  const ext = extMatch ? extMatch[1].toLowerCase() : undefined;

  if (ext && VIDEO_EXTENSIONS.has(ext)) {
    return {
      kind: 'direct-video',
      rawUrl,
      normalizedUrl: parsed.toString(),
      extension: ext,
      fileName: cleanFileName || `media.${ext}`,
    };
  }

  if (ext && AUDIO_EXTENSIONS.has(ext)) {
    return {
      kind: 'direct-audio',
      rawUrl,
      normalizedUrl: parsed.toString(),
      extension: ext,
      fileName: cleanFileName || `audio.${ext}`,
    };
  }

  // Allow generic HTTPS media endpoints (e.g. signed CDN URLs without file extension)
  return {
    kind: 'direct-video',
    rawUrl,
    normalizedUrl: parsed.toString(),
    fileName: cleanFileName || 'remote-media.mp4',
  };
}

function decodeURIComponentSafe(str: string): string {
  try {
    return decodeURIComponent(str);
  } catch {
    return str;
  }
}

/**
 * Build a strictly validated privacy-enhanced YouTube embed URL.
 */
export function buildYouTubeEmbedUrl(videoId: string, startSeconds?: number): string | null {
  if (!isValidYouTubeId(videoId)) return null;
  const params = new URLSearchParams({
    enablejsapi: '1',
    rel: '0',
    modestbranding: '1',
  });
  if (typeof startSeconds === 'number' && Number.isFinite(startSeconds) && startSeconds > 0) {
    params.set('start', String(Math.floor(startSeconds)));
  }
  return `https://www.youtube-nocookie.com/embed/${videoId}?${params.toString()}`;
}

/**
 * Sanitize untrusted oEmbed JSON payload returned by YouTube.
 */
export function sanitizeOEmbedMetadata(raw: Record<string, unknown>, videoId: string): SanitizedOEmbed {
  const title = sanitizeText(raw.title, 200) || `YouTube Video (${videoId})`;
  const authorName = sanitizeText(raw.author_name, 120) || 'Unknown Channel';
  const providerName = sanitizeText(raw.provider_name, 60) || 'YouTube';

  let authorUrl: string | undefined;
  if (typeof raw.author_url === 'string') {
    const parsedAuthor = sanitizeHttpUrl(raw.author_url);
    if (parsedAuthor && YOUTUBE_HOSTS.has(parsedAuthor.hostname.toLowerCase())) {
      authorUrl = parsedAuthor.toString();
    }
  }

  let thumbnailUrl: string | undefined;
  if (typeof raw.thumbnail_url === 'string') {
    const parsedThumb = sanitizeHttpUrl(raw.thumbnail_url);
    if (
      parsedThumb &&
      parsedThumb.protocol === 'https:' &&
      ALLOWED_YT_THUMB_HOSTS.has(parsedThumb.hostname.toLowerCase())
    ) {
      thumbnailUrl = parsedThumb.toString();
    }
  }

  if (!thumbnailUrl && isValidYouTubeId(videoId)) {
    thumbnailUrl = `https://i.ytimg.com/vi/${videoId}/hqdefault.jpg`;
  }

  return {
    title,
    authorName,
    authorUrl,
    thumbnailUrl,
    providerName,
  };
}
