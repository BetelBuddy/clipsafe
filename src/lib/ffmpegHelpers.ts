/**
 * Pure, deterministic FFmpeg command construction helpers, string escaping,
 * format/MIME mapping, validation, log parsers, and zero-dependency ZIP creation.
 */

import {
  escapeDrawtext as sanitizeEscapeDrawtext,
  sanitizeColor as strictSanitizeColor,
  sanitizeNumber,
  sanitizeFontPath,
  sanitizeFilePath,
  sanitizeExpression,
  EVEN_DIMENSIONS_SCALE_FILTER,
  buildEvenScaleFilter,
} from './ffmpegSanitize';

export {
  sanitizeFontPath,
  sanitizeFilePath,
  sanitizeExpression,
  EVEN_DIMENSIONS_SCALE_FILTER,
  buildEvenScaleFilter,
};

export const FFMPEG_FONT_PATH = '/font.ttf';
export const PUBLIC_FONT_URL = '/fonts/DejaVuSans-Bold.ttf';
export const DEFAULT_WASM_FONT_PATH = FFMPEG_FONT_PATH;
export const DEFAULT_FONT_URL = '/fonts/default.ttf';
export const NO_AUDIO_STREAM_ERROR =
  'This clip has no audio track. Please upload a file that contains audio to use this tool.';

/** Returns true if any filter argument in `args` uses the libass `ass=` filter. */
export function commandUsesAss(args: string[]): boolean {
  return args.some((a) => /(?:^|[,;\s\]])ass=/.test(a));
}

export interface ExtraInputFile {
  name: string;
  file?: File | Blob | Uint8Array | string;
  data?: File | Blob | Uint8Array | string;
}

export interface RunFFmpegOptions {
  label?: string;
  /** Virtual filename written inside FFmpeg WASM FS (defaults to last element of args). */
  virtualOutputFileName?: string;
  /** Optional additional input files to write into FFmpeg WASM FS before execution. */
  extraInputs?: ExtraInputFile[];
  /** For multi-frame exports (e.g. 'frame_%04d.png'), packs all matching frames into a ZIP */
  outputPattern?: { prefix: string; ext: string; maxPreviews?: number };
  /** For analysis tools: runs FFmpeg and returns captured log lines without reading an output file */
  analyzeOnly?: boolean;
  /** Retry automatically without audio args if input has no audio stream */
  allowZeroAudioFallback?: boolean;
  /** When false, skips mutating global outputUrl/overlay state (useful for batch runs). Defaults to true. */
  updateStoreOutput?: boolean;
  /** When false, runs without showing the full-screen ProcessingOverlay. Defaults to true. */
  showOverlay?: boolean;
}

/**
 * Safely escapes user-supplied text for FFmpeg `drawtext` filter expressions.
 * Prevents filtergraph injection, broken quotes, and unintended expansion.
 */
export function escapeDrawtext(text: string): string {
  return String(text ?? '')
    .replace(/\r\n/g, '\n')
    .replace(/\r/g, '\n')
    .replace(/\\/g, '\\\\')
    .replace(/'/g, "\\'")
    .replace(/:/g, '\\:')
    .replace(/%/g, '\\%')
    .replace(/;/g, '\\;')
    .replace(/\[/g, '\\[')
    .replace(/\]/g, '\\]')
    .replace(/\n/g, '\\n');
}

/**
 * Sanitizes an FFmpeg color value (named color, hex, or color@alpha).
 */
export function sanitizeColor(color: string, fallback = 'white'): string {
  const raw = String(color ?? '').trim();
  if (!raw) return fallback;
  // Allow named colors, #RRGGBB, 0xRRGGBB, and optional @0.5 alpha
  if (/^(#[0-9a-fA-F]{6}|0x[0-9a-fA-F]{6}|[a-zA-Z]{2,24})(@(0(\.\d+)?|1(\.0+)?))?$/.test(raw)) {
    return raw.startsWith('#') ? `0x${raw.slice(1)}` : raw;
  }
  return fallback;
}

export interface DrawtextOptions {
  /** Literal user text (will be escaped) */
  text?: string;
  /** Raw FFmpeg expression text like %{pts\:hms} (NOT escaped for %) */
  rawText?: string;
  fontSize?: number;
  fontColor?: string;
  x?: string;
  y?: string;
  borderW?: number;
  borderColor?: string;
  shadowX?: number;
  shadowY?: number;
  shadowColor?: string;
  box?: boolean;
  boxColor?: string;
  boxBorderW?: number;
  alpha?: string;
  enable?: string;
  startNumber?: number;
  fontFile?: string;
}

/**
 * Builds a well-formed FFmpeg `drawtext` filter string with `fontfile=/font.ttf`
 * so it renders reliably in FFmpeg.wasm without system fonts.
 */
export function buildDrawtextFilter(opts: DrawtextOptions): string {
  const safeFontFile = opts.fontFile ? sanitizeFontPath(opts.fontFile, FFMPEG_FONT_PATH) : FFMPEG_FONT_PATH;
  const parts: string[] = [
    `fontfile=${safeFontFile}`,
  ];

  if (opts.rawText !== undefined) {
    parts.push(`text='${opts.rawText}'`);
  } else {
    parts.push(`text=${sanitizeEscapeDrawtext(opts.text ?? '')}`);
  }

  const fontSize = Math.round(sanitizeNumber(opts.fontSize, 36, 8, 240));
  parts.push(`fontsize=${fontSize}`);
  parts.push(`fontcolor=${sanitizeColor(strictSanitizeColor(opts.fontColor, 'white'), 'white')}`);

  const borderW = sanitizeNumber(opts.borderW, 0, 0, 30);
  if (borderW > 0) {
    parts.push(`borderw=${borderW}`);
    parts.push(`bordercolor=${sanitizeColor(strictSanitizeColor(opts.borderColor, 'black'), 'black')}`);
  }

  const shadowX = opts.shadowX !== undefined ? sanitizeNumber(opts.shadowX, 0, -50, 50) : 0;
  const shadowY = opts.shadowY !== undefined ? sanitizeNumber(opts.shadowY, 0, -50, 50) : 0;
  if (shadowX !== 0 || shadowY !== 0) {
    parts.push(`shadowcolor=${sanitizeColor(strictSanitizeColor(opts.shadowColor, 'black@0.65'), 'black@0.65')}`);
    parts.push(`shadowx=${shadowX}`);
    parts.push(`shadowy=${shadowY}`);
  }

  if (opts.box) {
    parts.push('box=1');
    parts.push(`boxcolor=${sanitizeColor(strictSanitizeColor(opts.boxColor, 'black@0.6'), 'black@0.6')}`);
    parts.push(`boxborderw=${Math.round(sanitizeNumber(opts.boxBorderW, 8, 0, 60))}`);
  }

  if (opts.startNumber !== undefined) {
    parts.push(`start_number=${Math.floor(sanitizeNumber(opts.startNumber, 0, 0, 1_000_000))}`);
  }

  parts.push(`x=${opts.x ?? '(w-text_w)/2'}`);
  parts.push(`y=${opts.y ?? 'h-text_h-40'}`);

  if (opts.alpha) {
    parts.push(`alpha='${opts.alpha}'`);
  }

  if (opts.enable) {
    parts.push(`enable='${opts.enable}'`);
  }

  return `drawtext=${parts.join(':')}`;
}

/**
 * Chains FFmpeg `atempo` filters so every stage stays strictly within [0.5, 2.0].
 */
export function buildAtempoChain(speed: number): string {
  const safeSpeed = Math.max(0.125, Math.min(64, Number(speed) || 1));
  if (Math.abs(safeSpeed - 1) < 0.0001) return 'atempo=1.0';

  const stages: string[] = [];
  let remaining = safeSpeed;

  while (remaining > 2.0) {
    stages.push('atempo=2.0');
    remaining /= 2.0;
  }
  while (remaining < 0.5) {
    stages.push('atempo=0.5');
    remaining /= 0.5;
  }
  stages.push(`atempo=${Number(remaining.toFixed(4))}`);
  return stages.join(',');
}

/**
 * Ensures an integer dimension is even and at least 2 (required by libx264 yuv420p).
 */
export function ensureEven(val: number, min = 2): number {
  const n = Math.max(min, Math.round(Number(val) || min));
  return n % 2 === 0 ? n : n + 1;
}

/**
 * Builds a scale + optional pad/crop filter that always outputs even dimensions.
 */
export function buildFitScaleFilter(
  width: number,
  height: number,
  fitMode: 'pad' | 'crop' | 'stretch' = 'pad',
  padColor = 'black'
): string {
  const w = ensureEven(width, 64);
  const h = ensureEven(height, 64);
  const color = sanitizeColor(padColor, 'black');

  if (fitMode === 'crop') {
    return `scale=${w}:${h}:force_original_aspect_ratio=increase:flags=lanczos,crop=${w}:${h},setsar=1`;
  }
  if (fitMode === 'stretch') {
    return `scale=${w}:${h}:flags=lanczos,setsar=1`;
  }
  return `scale=${w}:${h}:force_original_aspect_ratio=decrease:flags=lanczos,pad=${w}:${h}:(ow-iw)/2:(oh-ih)/2:${color},setsar=1`;
}

/**
 * Supported output formats and quality presets for @ffmpeg/core 0.12.x.
 */
export function getVideoEncodeArgs(
  format = 'mp4',
  crf = 23,
  preset = 'fast',
  includeAudio = true
): { ext: string; args: string[] } {
  const safeCrf = Math.max(10, Math.min(51, Math.round(Number(crf) || 23)));
  const fmt = String(format || 'mp4').toLowerCase();

  if (fmt === 'webm') {
    const args = ['-c:v', 'libvpx', '-b:v', `${Math.max(400, Math.round((52 - safeCrf) * 80))}k`, '-crf', String(safeCrf)];
    if (includeAudio) args.push('-c:a', 'libvorbis');
    else args.push('-an');
    return { ext: 'webm', args };
  }

  if (fmt === 'mov') {
    const args = ['-c:v', 'libx264', '-crf', String(safeCrf), '-preset', preset, '-pix_fmt', 'yuv420p'];
    if (includeAudio) args.push('-c:a', 'aac', '-b:a', '192k');
    else args.push('-an');
    return { ext: 'mov', args };
  }

  if (fmt === 'mkv') {
    const args = ['-c:v', 'libx264', '-crf', String(safeCrf), '-preset', preset, '-pix_fmt', 'yuv420p'];
    if (includeAudio) args.push('-c:a', 'aac', '-b:a', '192k');
    else args.push('-an');
    return { ext: 'mkv', args };
  }

  if (fmt === 'avi') {
    const qscale = Math.max(2, Math.min(31, Math.round((safeCrf / 51) * 20)));
    const args = ['-c:v', 'mpeg4', '-q:v', String(qscale)];
    if (includeAudio) args.push('-c:a', 'libmp3lame', '-b:a', '192k');
    else args.push('-an');
    return { ext: 'avi', args };
  }

  // Default: mp4 (universally supported in browsers and @ffmpeg/core)
  const args = ['-c:v', 'libx264', '-crf', String(safeCrf), '-preset', preset, '-pix_fmt', 'yuv420p', '-movflags', '+faststart'];
  if (includeAudio) args.push('-c:a', 'aac', '-b:a', '192k');
  else args.push('-an');
  return { ext: 'mp4', args };
}

/**
 * Complete MIME type lookup by filename or extension.
 */
export function getMimeType(filename: string): string {
  const cleaned = String(filename ?? '').trim().split(/[?#]/)[0];
  const ext = cleaned.split('.').pop()?.toLowerCase() || '';
  const map: Record<string, string> = {
    mp4: 'video/mp4',
    m4v: 'video/mp4',
    webm: 'video/webm',
    mkv: 'video/x-matroska',
    avi: 'video/x-msvideo',
    mov: 'video/quicktime',
    gif: 'image/gif',
    webp: 'image/webp',
    apng: 'image/apng',
    png: 'image/png',
    jpg: 'image/jpeg',
    jpeg: 'image/jpeg',
    mp3: 'audio/mpeg',
    aac: 'audio/aac',
    m4a: 'audio/mp4',
    wav: 'audio/wav',
    flac: 'audio/flac',
    ogg: 'audio/ogg',
    zip: 'application/zip',
    json: 'application/json',
    txt: 'text/plain',
    csv: 'text/csv',
    srt: 'application/x-subrip',
    vtt: 'text/vtt',
  };
  return map[ext] || 'application/octet-stream';
}

/**
 * Validates a start/end time range in seconds.
 * Returns an error message string if invalid, or null if valid.
 */
export function validateTimeRange(
  start: number,
  end: number,
  duration?: number
): string | null {
  if (!Number.isFinite(start) || !Number.isFinite(end)) {
    return 'Start and end times must be valid numbers.';
  }
  if (start < 0) {
    return 'Start time cannot be negative.';
  }
  if (end <= start) {
    return 'End time must be greater than start time.';
  }
  if (duration && duration > 0 && start >= duration) {
    return `Start time (${start}s) must be less than video duration (${duration.toFixed(1)}s).`;
  }
  return null;
}

/**
 * Removes audio-specific FFmpeg flags (`-af`, `-filter:a`, `-c:a`, `-b:a`)
 * and adds `-an` so commands succeed cleanly on zero-audio videos.
 */
export function stripAudioArgs(args: string[]): string[] {
  const result: string[] = [];
  const skipWithVal = new Set(['-af', '-filter:a', '-c:a', '-acodec', '-b:a', '-ar', '-ac']);
  let hasAn = false;

  for (let i = 0; i < args.length; i++) {
    const tok = args[i];
    if (tok === '-an') {
      hasAn = true;
      result.push(tok);
      continue;
    }
    if (skipWithVal.has(tok)) {
      i++; // skip value
      continue;
    }
    if (tok === '-map' && args[i + 1] && /:a/.test(args[i + 1])) {
      i++;
      continue;
    }
    result.push(tok);
  }

  if (!hasAn && result.length > 0) {
    // Insert -an before the output file (last argument)
    result.splice(result.length - 1, 0, '-an');
  }
  return result;
}

/**
 * Builds a `lutrgb` quantization filter (replaces the non-existent `posterize` filter in FFmpeg).
 */
export function buildPosterizeFilter(levels: number): string {
  const safeLevels = Math.max(2, Math.min(32, Math.round(Number(levels) || 4)));
  const step = Math.max(1, Math.floor(256 / safeLevels));
  const expr = `trunc(val/${step})*${step}`;
  return `lutrgb=r='${expr}':g='${expr}':b='${expr}'`;
}

export interface SubtitleCue {
  id: number;
  start: number;
  end: number;
  text: string;
}

/**
 * Parses standard SRT and WebVTT subtitle text into timed cues.
 */
export function parseSRT(text: string): SubtitleCue[] {
  const blocks = text.replace(/\r\n/g, '\n').trim().split(/\n\n+/);
  return blocks
    .map((block, idx) => {
      const lines = block.split('\n').filter((l) => l.trim().length > 0);
      if (lines.length < 2) return null;
      const timeIdx = lines.findIndex((l) => l.includes('-->'));
      if (timeIdx === -1) return null;
      const times = lines[timeIdx].match(
        /(\d{1,2}):(\d{2}):(\d{2})[,.](\d{3})\s*-->\s*(\d{1,2}):(\d{2}):(\d{2})[,.](\d{3})/
      );
      if (!times) return null;
      const start = +times[1] * 3600 + +times[2] * 60 + +times[3] + +times[4] / 1000;
      const end = +times[5] * 3600 + +times[6] * 60 + +times[7] + +times[8] / 1000;
      let subText = lines.slice(timeIdx + 1).join(' ');
      let prev: string;
      do {
        prev = subText;
        subText = subText.replace(/<[^>]+>/g, '');
      } while (subText !== prev);
      subText = subText.replace(/[<>]/g, '').trim();
      if (!subText) return null;
      return { id: idx + 1, start, end, text: subText };
    })
    .filter(Boolean) as SubtitleCue[];
}

// ==================== Log Parsers for Analysis Tools ====================

export interface SilenceInterval {
  index: number;
  start: number;
  end: number;
  duration: number;
}

export function parseSilenceDetectLogs(logs: string[]): SilenceInterval[] {
  const intervals: SilenceInterval[] = [];
  let currentStart: number | null = null;

  for (const line of logs) {
    const startMatch = line.match(/silence_start:\s*([\d.]+)/);
    if (startMatch) {
      currentStart = parseFloat(startMatch[1]);
      continue;
    }
    const endMatch = line.match(/silence_end:\s*([\d.]+)\s*\|\s*silence_duration:\s*([\d.]+)/);
    if (endMatch) {
      const end = parseFloat(endMatch[1]);
      const duration = parseFloat(endMatch[2]);
      const start = currentStart !== null ? currentStart : Math.max(0, end - duration);
      intervals.push({
        index: intervals.length + 1,
        start: Number(start.toFixed(3)),
        end: Number(end.toFixed(3)),
        duration: Number(duration.toFixed(3)),
      });
      currentStart = null;
    }
  }
  return intervals;
}

export interface SceneChangePoint {
  index: number;
  frame: number;
  time: number;
}

export function parseSceneDetectLogs(logs: string[]): SceneChangePoint[] {
  const scenes: SceneChangePoint[] = [];
  for (const line of logs) {
    const m = line.match(/n:\s*(\d+).*pts_time:([\d.]+)/);
    if (m) {
      scenes.push({
        index: scenes.length + 1,
        frame: parseInt(m[1], 10),
        time: Number(parseFloat(m[2]).toFixed(3)),
      });
    }
  }
  return scenes;
}

export interface ParsedMediaProbe {
  duration?: string;
  durationSec?: number;
  bitrate?: string;
  videoCodec?: string;
  pixelFormat?: string;
  resolution?: string;
  fps?: number;
  estimatedFrames?: number;
  audioCodec?: string;
  sampleRate?: string;
  channels?: string;
  hasAudio: boolean;
}

export function parseFFmpegMetadataLogs(logs: string[]): ParsedMediaProbe {
  const info: ParsedMediaProbe = { hasAudio: false };

  for (const line of logs) {
    const durMatch = line.match(/Duration:\s*(\d{2}):(\d{2}):(\d{2}(?:\.\d+)?)(?:,\s*start:\s*[\d.-]+)?(?:,\s*bitrate:\s*([\d]+\s*kb\/s))?/);
    if (durMatch) {
      const h = parseInt(durMatch[1], 10);
      const m = parseInt(durMatch[2], 10);
      const s = parseFloat(durMatch[3]);
      const totalSec = h * 3600 + m * 60 + s;
      info.duration = `${durMatch[1]}:${durMatch[2]}:${durMatch[3]}`;
      info.durationSec = Number(totalSec.toFixed(3));
      if (durMatch[4]) info.bitrate = durMatch[4];
    }

    if (/Stream #\d+:\d+.*Video:/.test(line)) {
      const codecMatch = line.match(/Video:\s*([a-zA-Z0-9_]+)/);
      if (codecMatch) info.videoCodec = codecMatch[1];
      const pixMatch = line.match(/Video:[^,]+,\s*([a-zA-Z0-9_]+)/);
      if (pixMatch) info.pixelFormat = pixMatch[1];
      const resMatch = line.match(/\b(\d{2,5}x\d{2,5})\b/);
      if (resMatch) info.resolution = resMatch[1];
      const fpsMatch = line.match(/([\d.]+)\s*fps/);
      if (fpsMatch) info.fps = parseFloat(fpsMatch[1]);
    }

    if (/Stream #\d+:\d+.*Audio:/.test(line)) {
      info.hasAudio = true;
      const codecMatch = line.match(/Audio:\s*([a-zA-Z0-9_]+)/);
      if (codecMatch) info.audioCodec = codecMatch[1];
      const srMatch = line.match(/(\d+\s*Hz)/);
      if (srMatch) info.sampleRate = srMatch[1];
      const chMatch = line.match(/\b(mono|stereo|5\.1|7\.1|\d+\s*channels)\b/i);
      if (chMatch) info.channels = chMatch[1];
    }
  }

  if (info.durationSec && info.fps) {
    info.estimatedFrames = Math.round(info.durationSec * info.fps);
  }

  return info;
}

// ==================== Zero-Dependency ZIP Builder (Store / Uncompressed) ====================

const CRC_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) {
      c = (c & 1) ? (0xedb88320 ^ (c >>> 1)) : (c >>> 1);
    }
    table[n] = c >>> 0;
  }
  return table;
})();

function crc32(bytes: Uint8Array): number {
  let crc = 0xffffffff;
  for (let i = 0; i < bytes.length; i++) {
    crc = CRC_TABLE[(crc ^ bytes[i]) & 0xff] ^ (crc >>> 8);
  }
  return (crc ^ 0xffffffff) >>> 0;
}

/**
 * Creates a valid uncompressed PKZIP (.zip) Blob from in-memory files.
 * Zero external dependencies — ideal for bundling extracted PNG/JPG frames in-browser.
 */
export function createZipBlob(files: { name: string; data: Uint8Array }[]): Blob {
  const encoder = new TextEncoder();
  const localParts: Uint8Array[] = [];
  const centralParts: Uint8Array[] = [];
  let offset = 0;

  for (const file of files) {
    const nameBytes = encoder.encode(file.name);
    const crc = crc32(file.data);
    const size = file.data.length;

    // Local file header (30 bytes + name)
    const localHeader = new Uint8Array(30 + nameBytes.length);
    const lv = new DataView(localHeader.buffer);
    lv.setUint32(0, 0x04034b50, true); // signature
    lv.setUint16(4, 20, true);         // version needed
    lv.setUint16(6, 0, true);          // flags
    lv.setUint16(8, 0, true);          // compression: 0 (store)
    lv.setUint16(10, 0, true);         // mod time
    lv.setUint16(12, 0, true);         // mod date
    lv.setUint32(14, crc, true);       // crc32
    lv.setUint32(18, size, true);      // compressed size
    lv.setUint32(22, size, true);      // uncompressed size
    lv.setUint16(26, nameBytes.length, true);
    lv.setUint16(28, 0, true);         // extra len
    localHeader.set(nameBytes, 30);

    localParts.push(localHeader, file.data);

    // Central directory header (46 bytes + name)
    const centralHeader = new Uint8Array(46 + nameBytes.length);
    const cv = new DataView(centralHeader.buffer);
    cv.setUint32(0, 0x02014b50, true); // signature
    cv.setUint16(4, 20, true);         // version made by
    cv.setUint16(6, 20, true);         // version needed
    cv.setUint16(8, 0, true);          // flags
    cv.setUint16(10, 0, true);         // compression
    cv.setUint16(12, 0, true);         // mod time
    cv.setUint16(14, 0, true);         // mod date
    cv.setUint32(16, crc, true);       // crc32
    cv.setUint32(20, size, true);      // compressed size
    cv.setUint32(24, size, true);      // uncompressed size
    cv.setUint16(28, nameBytes.length, true);
    cv.setUint16(30, 0, true);         // extra len
    cv.setUint16(32, 0, true);         // comment len
    cv.setUint16(34, 0, true);         // disk number
    cv.setUint16(36, 0, true);         // internal attrs
    cv.setUint32(38, 0, true);         // external attrs
    cv.setUint32(42, offset, true);    // relative offset of local header
    centralHeader.set(nameBytes, 46);

    centralParts.push(centralHeader);
    offset += localHeader.length + size;
  }

  const centralSize = centralParts.reduce((acc, p) => acc + p.length, 0);
  const eocd = new Uint8Array(22);
  const ev = new DataView(eocd.buffer);
  ev.setUint32(0, 0x06054b50, true);          // EOCD signature
  ev.setUint16(4, 0, true);                   // disk number
  ev.setUint16(6, 0, true);                   // start disk
  ev.setUint16(8, files.length, true);        // entries on disk
  ev.setUint16(10, files.length, true);       // total entries
  ev.setUint32(12, centralSize, true);        // size of central dir
  ev.setUint32(16, offset, true);             // offset of central dir
  ev.setUint16(20, 0, true);                  // comment length

  return new Blob([...localParts, ...centralParts, eocd] as BlobPart[], { type: 'application/zip' });
}

// ==================== Hardened Runner Helpers (PR #38) ====================

/**
 * Builds a valid FFmpeg `atempo` filter chain where every stage stays within [0.5, 2.0].
 * Throws on invalid/non-positive speed multipliers.
 */
export function buildAtempoFilter(speed: number): string {
  if (!Number.isFinite(speed) || speed <= 0) {
    throw new Error(`Invalid audio speed multiplier: ${speed}`);
  }

  const stages: string[] = [];
  let remaining = speed;

  while (remaining < 0.5) {
    stages.push('atempo=0.5');
    remaining /= 0.5;
  }

  while (remaining > 2.0) {
    stages.push('atempo=2.0');
    remaining /= 2.0;
  }

  const formatted = Number(remaining.toFixed(4));
  stages.push(`atempo=${formatted}`);
  return stages.join(',');
}

/**
 * Returns true if any argument in the FFmpeg command invokes the `drawtext` filter.
 */
export function commandUsesDrawtext(args: string[]): boolean {
  return args.some((arg) => /\bdrawtext=/.test(arg));
}

/**
 * Injects `fontfile=<fontPath>:` into every `drawtext=` filter occurrence that does not
 * already define a `fontfile=` option.
 */
export function injectDrawtextFontIntoFilter(
  filterExpr: string,
  fontPath = DEFAULT_WASM_FONT_PATH
): string {
  if (!/\bdrawtext=/.test(filterExpr)) {
    return filterExpr;
  }

  let result = '';
  let i = 0;

  while (i < filterExpr.length) {
    const matchIdx = filterExpr.indexOf('drawtext=', i);
    if (matchIdx === -1) {
      result += filterExpr.slice(i);
      break;
    }

    const prevChar = matchIdx > 0 ? filterExpr[matchIdx - 1] : '';
    if (prevChar && /[a-zA-Z0-9_]/.test(prevChar)) {
      result += filterExpr.slice(i, matchIdx + 'drawtext='.length);
      i = matchIdx + 'drawtext='.length;
      continue;
    }

    result += filterExpr.slice(i, matchIdx);

    const optionsStart = matchIdx + 'drawtext='.length;
    let cursor = optionsStart;
    let inSingleQuote = false;
    let escaped = false;

    while (cursor < filterExpr.length) {
      const ch = filterExpr[cursor];
      if (escaped) {
        escaped = false;
      } else if (ch === '\\') {
        escaped = true;
      } else if (ch === "'") {
        inSingleQuote = !inSingleQuote;
      } else if (!inSingleQuote && (ch === ',' || ch === ';')) {
        break;
      }
      cursor++;
    }

    const optionsSlice = filterExpr.slice(optionsStart, cursor);
    const hasFontFile = /(?:^|:)fontfile=/.test(optionsSlice);
    if (hasFontFile) {
      result += `drawtext=${optionsSlice}`;
    } else {
      result += `drawtext=fontfile=${fontPath}:${optionsSlice}`;
    }
    i = cursor;
  }

  return result;
}

/**
 * Returns a new args array with `fontfile=/font.ttf:` injected into any `drawtext=` filters.
 */
export function injectDrawtextFont(
  args: string[],
  fontPath = DEFAULT_WASM_FONT_PATH
): string[] {
  return args.map((arg) =>
    /\bdrawtext=/.test(arg) ? injectDrawtextFontIntoFilter(arg, fontPath) : arg
  );
}

const AUDIO_FILTER_FLAGS = new Set(['-af', '-filter:a']);
const VIDEO_FILTER_FLAGS = new Set(['-vf', '-filter:v', '-filter_complex']);
const AUDIO_OPTION_FLAGS_WITH_VALUE = new Set([
  '-af',
  '-filter:a',
  '-c:a',
  '-acodec',
  '-b:a',
  '-ar',
  '-ac',
]);

function usesAudioOnlyComplexFilter(args: string[]): boolean {
  for (let i = 0; i < args.length - 1; i++) {
    if (args[i] === '-filter_complex') {
      const expr = args[i + 1] || '';
      if (/\b(showwaves|showfreqs|avectorscope|showspectrum)\b/.test(expr)) {
        return true;
      }
    }
  }
  return false;
}

function usesExplicitAudioMap(args: string[]): boolean {
  for (let i = 0; i < args.length - 1; i++) {
    if (args[i] === '-map') {
      const target = args[i + 1] || '';
      if (/:a(?::\d+)?$/.test(target) && !target.endsWith('?')) {
        return true;
      }
    }
  }
  return false;
}

/**
 * Converts required audio stream mappings (e.g. `-map 0:a`) into optional mappings
 * (`-map 0:a?`) so commands don't fail on silent/video-only inputs.
 */
export function makeOptionalAudioMaps(args: string[]): string[] {
  const next = [...args];
  for (let i = 0; i < next.length - 1; i++) {
    if (next[i] === '-map') {
      const target = next[i + 1] || '';
      if (/:a(?::\d+)?$/.test(target) && !target.endsWith('?')) {
        next[i + 1] = `${target}?`;
      }
    }
  }
  return next;
}

/**
 * Returns true if the command applies an audio filter, audio-only extraction (`-vn`),
 * explicit non-optional audio stream mapping, or audio-only visualization and therefore
 * needs to know whether the input clip contains an audio stream.
 */
export function commandRequiresAudioProbe(args: string[]): boolean {
  if (args.includes('-an')) {
    return false;
  }
  if (args.includes('-vn')) {
    return true;
  }
  if (args.some((arg) => AUDIO_FILTER_FLAGS.has(arg))) {
    return true;
  }
  if (usesExplicitAudioMap(args)) {
    return true;
  }
  return usesAudioOnlyComplexFilter(args);
}

/**
 * Returns true if the command is an audio-only processing tool (drops video via `-vn`,
 * has an audio filter without any video filter, or runs an audio-only visualizer).
 */
export function isAudioOnlyCommand(args: string[]): boolean {
  if (args.includes('-vn')) {
    return true;
  }
  if (usesAudioOnlyComplexFilter(args)) {
    return true;
  }
  const hasAudioFilter = args.some((arg) => AUDIO_FILTER_FLAGS.has(arg));
  const hasVideoFilter = args.some((arg) => VIDEO_FILTER_FLAGS.has(arg));
  return hasAudioFilter && !hasVideoFilter;
}

/**
 * Adapts FFmpeg arguments for a silent input clip (no audio stream):
 * - For audio-only tools, throws a user-facing error explaining that the clip has no audio track.
 * - For mixed video + audio tools, strips audio filters/codec/map flags and inserts `-an`.
 */
export function adaptArgsForSilentClip(args: string[]): string[] {
  if (!commandRequiresAudioProbe(args)) {
    return [...args];
  }

  if (isAudioOnlyCommand(args)) {
    throw new Error(NO_AUDIO_STREAM_ERROR);
  }

  const adapted: string[] = [];
  for (let i = 0; i < args.length; i++) {
    const token = args[i];
    if (AUDIO_OPTION_FLAGS_WITH_VALUE.has(token)) {
      i++;
      continue;
    }
    if (token === '-map' && args[i + 1] && /:a/.test(args[i + 1])) {
      i++;
      continue;
    }
    adapted.push(token);
  }

  if (!adapted.includes('-an') && adapted.length > 0) {
    adapted.splice(adapted.length - 1, 0, '-an');
  }

  return adapted;
}

/**
 * Extracts the virtual output filename from an FFmpeg argument array (last argument),
 * falling back to `fallback` if `args` is empty or ends with a flag/sequence pattern.
 */
export function resolveVirtualOutputFileName(args: string[], fallback: string): string {
  if (args.length === 0) return fallback;
  const last = args[args.length - 1];
  if (!last || last.startsWith('-')) return fallback;
  if (/%\d*d/.test(last)) return fallback;
  return last;
}
