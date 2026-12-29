/**
 * Pure, deterministic FFmpeg command builders, presets, validators, parsers,
 * and estimators for all standalone ClipSafe tools.
 *
 * Zero React/DOM/runtime dependencies — safe for unit testing and tree-shaking.
 */

import {
  buildAtempoChain,
  buildFitScaleFilter,
  ensureEven,
  parseFFmpegMetadataLogs,
  sanitizeColor,
  validateTimeRange,
  type ExtraInputFile,
  type ParsedMediaProbe,
  type SubtitleCue,
} from './ffmpegHelpers';
import {
  CAPTIONS_ASS_FILE,
  buildAssFilter,
  buildAssScript,
  parseColorWithAlpha,
} from './assBuilder';
import { sanitizeNumber } from './ffmpegSanitize';

// ============================================================================
// 1. CompressTool
// ============================================================================

export interface CompressPreset {
  id: string;
  label: string;
  desc: string;
  mode: 'target-size' | 'crf';
  targetMB?: number;
  crf: number;
  maxHeight?: number;
  audioBitrateKbps: number;
  badge?: string;
}

export const COMPRESS_PRESETS: CompressPreset[] = [
  {
    id: 'discord-8mb',
    label: 'Discord (8 MB)',
    desc: 'Fits free Discord upload limit accurately',
    mode: 'target-size',
    targetMB: 8,
    crf: 28,
    audioBitrateKbps: 96,
    badge: '8 MB',
  },
  {
    id: 'whatsapp-16mb',
    label: 'WhatsApp (16 MB)',
    desc: 'Optimized for WhatsApp video sharing',
    mode: 'target-size',
    targetMB: 16,
    crf: 26,
    audioBitrateKbps: 128,
    badge: '16 MB',
  },
  {
    id: 'discord-25mb',
    label: 'Discord / Email (25 MB)',
    desc: 'Fits 25 MB Discord Nitro & Gmail attachment cap',
    mode: 'target-size',
    targetMB: 25,
    crf: 24,
    audioBitrateKbps: 128,
    badge: '25 MB',
  },
  {
    id: 'max',
    label: 'High Quality',
    desc: 'Minimal visual loss, great for archiving (CRF 20)',
    mode: 'crf',
    crf: 20,
    audioBitrateKbps: 192,
    badge: 'CRF 20',
  },
  {
    id: 'balanced',
    label: 'Web / Balanced',
    desc: 'Best size-to-quality ratio for web playback (CRF 26)',
    mode: 'crf',
    crf: 26,
    audioBitrateKbps: 128,
    badge: 'CRF 26',
  },
  {
    id: 'social',
    label: 'Social Media (720p)',
    desc: 'Compact 720p H.264 ready for fast uploads',
    mode: 'crf',
    crf: 28,
    maxHeight: 720,
    audioBitrateKbps: 96,
    badge: '720p',
  },
  {
    id: 'tiny',
    label: 'Max Compression (480p)',
    desc: 'Smallest possible file size for slow connections',
    mode: 'crf',
    crf: 34,
    maxHeight: 480,
    audioBitrateKbps: 64,
    badge: '480p',
  },
];

export interface CompressOptions {
  presetId: string;
  durationSec: number;
  originalSizeBytes?: number;
  customTargetMB?: number;
  removeAudio?: boolean;
}

export interface TargetBitrateResult {
  videoBitrateKbps: number;
  audioBitrateKbps: number;
  maxHeight?: number;
  usedTargetSize: boolean;
}

/**
 * Calculates safe target video & audio bitrates (in kbps) to fit within `targetMB`
 * for a given video duration, leaving a 6% mux/container overhead margin.
 */
export function calculateTargetBitrate(
  targetMB: number,
  durationSec: number,
  removeAudio = false
): TargetBitrateResult {
  const safeTargetMB = sanitizeNumber(targetMB, 8, 0.5, 4096);
  const safeDuration = Number.isFinite(durationSec) && durationSec > 0.1 ? durationSec : 0;

  if (safeDuration <= 0) {
    return {
      videoBitrateKbps: 1200,
      audioBitrateKbps: removeAudio ? 0 : 128,
      usedTargetSize: false,
    };
  }

  // Reserve 6% for MP4 container/moov atom overhead
  const totalBits = safeTargetMB * 0.94 * 8 * 1024 * 1024;
  const totalKbps = totalBits / safeDuration / 1000;

  let audioKbps = 0;
  if (!removeAudio) {
    if (totalKbps < 350) audioKbps = 48;
    else if (totalKbps < 700) audioKbps = 64;
    else if (totalKbps < 1500) audioKbps = 96;
    else audioKbps = 128;
  }

  const videoBitrateKbps = Math.max(150, Math.min(25000, Math.floor(totalKbps - audioKbps)));

  // Auto-downscale when bitrate budget is tight so H.264 stays crisp instead of blocky
  let maxHeight: number | undefined;
  if (videoBitrateKbps < 450) {
    maxHeight = 480;
  } else if (videoBitrateKbps < 1100) {
    maxHeight = 720;
  }

  return {
    videoBitrateKbps,
    audioBitrateKbps: audioKbps,
    maxHeight,
    usedTargetSize: true,
  };
}

export function estimateCompressedSizeBytes(opts: CompressOptions): number {
  const original = Math.max(0, opts.originalSizeBytes || 0);
  if (opts.presetId === 'custom' && opts.customTargetMB) {
    return Math.round(sanitizeNumber(opts.customTargetMB, 10, 0.5, 4096) * 1024 * 1024);
  }
  const preset = COMPRESS_PRESETS.find((p) => p.id === opts.presetId) ?? COMPRESS_PRESETS[4];
  if (preset.mode === 'target-size' && preset.targetMB) {
    const targetBytes = Math.round(preset.targetMB * 0.94 * 1024 * 1024);
    return original > 0 ? Math.min(original, targetBytes) : targetBytes;
  }
  const ratios: Record<string, number> = {
    max: 0.65,
    balanced: 0.42,
    social: 0.28,
    tiny: 0.16,
  };
  const ratio = ratios[preset.id] ?? 0.45;
  return Math.round(original * ratio);
}

export function buildCompressArgs(opts: CompressOptions): {
  args: string[];
  outputFileName: string;
  bitrateInfo?: TargetBitrateResult;
} {
  const outputFileName = 'output.mp4';
  const removeAudio = Boolean(opts.removeAudio);
  const preset = COMPRESS_PRESETS.find((p) => p.id === opts.presetId);
  const isCustomTarget = opts.presetId === 'custom';
  const targetMB = isCustomTarget
    ? sanitizeNumber(opts.customTargetMB, 10, 0.5, 4096)
    : preset?.mode === 'target-size'
      ? preset.targetMB
      : undefined;

  const args: string[] = ['-i', 'input', '-map', '0:v:0'];
  if (!removeAudio) {
    args.push('-map', '0:a:0?');
  }

  let bitrateInfo: TargetBitrateResult | undefined;
  let maxHeight = preset?.maxHeight;
  let audioKbps = removeAudio ? 0 : preset?.audioBitrateKbps ?? 128;

  if (targetMB !== undefined && opts.durationSec > 0.1) {
    bitrateInfo = calculateTargetBitrate(targetMB, opts.durationSec, removeAudio);
    audioKbps = bitrateInfo.audioBitrateKbps;
    maxHeight = bitrateInfo.maxHeight;
    const maxrate = Math.round(bitrateInfo.videoBitrateKbps * 1.25);
    const bufsize = Math.round(bitrateInfo.videoBitrateKbps * 2);
    args.push(
      '-c:v', 'libx264',
      '-b:v', `${bitrateInfo.videoBitrateKbps}k`,
      '-maxrate', `${maxrate}k`,
      '-bufsize', `${bufsize}k`,
      '-preset', 'fast',
      '-pix_fmt', 'yuv420p'
    );
  } else {
    const crf = preset?.crf ?? 26;
    args.push(
      '-c:v', 'libx264',
      '-crf', String(crf),
      '-preset', 'fast',
      '-pix_fmt', 'yuv420p'
    );
  }

  if (maxHeight) {
    // Only downscale if taller than maxHeight; keep even dimensions for yuv420p
    args.push('-vf', `scale=-2:'min(ih,${ensureEven(maxHeight, 120)})':flags=lanczos`);
  } else {
    // Guarantee even dimensions even if source has odd dimensions
    args.push('-vf', 'scale=trunc(iw/2)*2:trunc(ih/2)*2');
  }

  if (removeAudio) {
    args.push('-an');
  } else {
    args.push('-c:a', 'aac', '-b:a', `${audioKbps}k`);
  }

  args.push('-movflags', '+faststart', '-y', outputFileName);
  return { args, outputFileName, bitrateInfo };
}

// ============================================================================
// 2. ConvertTool
// ============================================================================

export type ConvertQualityId = 'high' | 'balanced' | 'small';
export type WebmCodecId = 'vp9' | 'vp8';

export interface ConvertFormatSpec {
  id: string;
  label: string;
  ext: string;
  kind: 'video' | 'audio' | 'gif';
  desc: string;
  videoCodecLabel: string;
  audioCodecLabel: string;
}

export const CONVERT_FORMATS: ConvertFormatSpec[] = [
  {
    id: 'mp4',
    label: 'MP4',
    ext: 'mp4',
    kind: 'video',
    desc: 'Universal H.264 + AAC for web & mobile',
    videoCodecLabel: 'H.264 (yuv420p)',
    audioCodecLabel: 'AAC',
  },
  {
    id: 'webm',
    label: 'WebM',
    ext: 'webm',
    kind: 'video',
    desc: 'Open web format (VP9/VP8 + Opus)',
    videoCodecLabel: 'VP9 / VP8',
    audioCodecLabel: 'Opus / Vorbis',
  },
  {
    id: 'mov',
    label: 'MOV',
    ext: 'mov',
    kind: 'video',
    desc: 'Apple QuickTime H.264 + AAC',
    videoCodecLabel: 'H.264 (yuv420p)',
    audioCodecLabel: 'AAC',
  },
  {
    id: 'mkv',
    label: 'MKV',
    ext: 'mkv',
    kind: 'video',
    desc: 'Matroska container H.264 + AAC',
    videoCodecLabel: 'H.264 (yuv420p)',
    audioCodecLabel: 'AAC',
  },
  {
    id: 'gif',
    label: 'GIF',
    ext: 'gif',
    kind: 'gif',
    desc: 'High-quality 2-pass palette GIF',
    videoCodecLabel: 'GIF Palette',
    audioCodecLabel: 'None',
  },
  {
    id: 'mp3',
    label: 'MP3',
    ext: 'mp3',
    kind: 'audio',
    desc: 'Universal compressed audio',
    videoCodecLabel: 'Audio Only',
    audioCodecLabel: 'MP3 (LAME)',
  },
  {
    id: 'wav',
    label: 'WAV',
    ext: 'wav',
    kind: 'audio',
    desc: 'Uncompressed PCM 16-bit lossless',
    videoCodecLabel: 'Audio Only',
    audioCodecLabel: 'PCM 16-bit',
  },
  {
    id: 'aac',
    label: 'AAC',
    ext: 'aac',
    kind: 'audio',
    desc: 'Efficient modern audio stream',
    videoCodecLabel: 'Audio Only',
    audioCodecLabel: 'AAC',
  },
  {
    id: 'flac',
    label: 'FLAC',
    ext: 'flac',
    kind: 'audio',
    desc: 'Lossless compressed audio',
    videoCodecLabel: 'Audio Only',
    audioCodecLabel: 'FLAC',
  },
];

export const CONVERT_QUALITY_PRESETS: Record<
  ConvertQualityId,
  { label: string; crf: number; vp9Crf: number; audioBitrate: string }
> = {
  high: { label: 'High Quality', crf: 18, vp9Crf: 24, audioBitrate: '320k' },
  balanced: { label: 'Balanced', crf: 23, vp9Crf: 31, audioBitrate: '192k' },
  small: { label: 'Compact', crf: 29, vp9Crf: 38, audioBitrate: '128k' },
};

export interface ConvertOptions {
  formatId: string;
  quality?: ConvertQualityId;
  webmCodec?: WebmCodecId;
}

export function buildConvertArgs(opts: ConvertOptions): {
  args: string[];
  outputFileName: string;
  spec: ConvertFormatSpec;
} {
  const spec = CONVERT_FORMATS.find((f) => f.id === opts.formatId) ?? CONVERT_FORMATS[0];
  const q = CONVERT_QUALITY_PRESETS[opts.quality ?? 'balanced'] ?? CONVERT_QUALITY_PRESETS.balanced;
  const outputFileName = `output.${spec.ext}`;

  if (spec.id === 'mp4') {
    return {
      spec,
      outputFileName,
      args: [
        '-i', 'input',
        '-map', '0:v:0', '-map', '0:a:0?',
        '-vf', 'scale=trunc(iw/2)*2:trunc(ih/2)*2',
        '-c:v', 'libx264', '-crf', String(q.crf), '-preset', 'fast',
        '-pix_fmt', 'yuv420p',
        '-c:a', 'aac', '-b:a', q.audioBitrate,
        '-movflags', '+faststart',
        '-y', outputFileName,
      ],
    };
  }

  if (spec.id === 'mov') {
    return {
      spec,
      outputFileName,
      args: [
        '-i', 'input',
        '-map', '0:v:0', '-map', '0:a:0?',
        '-vf', 'scale=trunc(iw/2)*2:trunc(ih/2)*2',
        '-c:v', 'libx264', '-crf', String(q.crf), '-preset', 'fast',
        '-pix_fmt', 'yuv420p',
        '-c:a', 'aac', '-b:a', q.audioBitrate,
        '-movflags', '+faststart',
        '-y', outputFileName,
      ],
    };
  }

  if (spec.id === 'mkv') {
    return {
      spec,
      outputFileName,
      args: [
        '-i', 'input',
        '-map', '0:v:0', '-map', '0:a:0?',
        '-vf', 'scale=trunc(iw/2)*2:trunc(ih/2)*2',
        '-c:v', 'libx264', '-crf', String(q.crf), '-preset', 'fast',
        '-pix_fmt', 'yuv420p',
        '-c:a', 'aac', '-b:a', q.audioBitrate,
        '-y', outputFileName,
      ],
    };
  }

  if (spec.id === 'webm') {
    const codec = opts.webmCodec ?? 'vp9';
    if (codec === 'vp8') {
      const vb = q.crf <= 20 ? '2400k' : q.crf <= 25 ? '1400k' : '800k';
      return {
        spec,
        outputFileName,
        args: [
          '-i', 'input',
          '-map', '0:v:0', '-map', '0:a:0?',
          '-c:v', 'libvpx', '-b:v', vb, '-crf', String(q.vp9Crf),
          '-c:a', 'libopus', '-b:a', q.audioBitrate,
          '-y', outputFileName,
        ],
      };
    }
    return {
      spec,
      outputFileName,
      args: [
        '-i', 'input',
        '-map', '0:v:0', '-map', '0:a:0?',
        '-c:v', 'libvpx-vp9', '-b:v', '0', '-crf', String(q.vp9Crf), '-deadline', 'realtime',
        '-c:a', 'libopus', '-b:a', q.audioBitrate,
        '-y', outputFileName,
      ],
    };
  }

  if (spec.id === 'gif') {
    const fps = opts.quality === 'high' ? 15 : opts.quality === 'small' ? 8 : 12;
    const width = opts.quality === 'high' ? 640 : opts.quality === 'small' ? 320 : 480;
    return {
      spec,
      outputFileName,
      args: [
        '-i', 'input',
        '-vf', `fps=${fps},scale=${width}:-1:flags=lanczos,split[s0][s1];[s0]palettegen=stats_mode=diff[p];[s1][p]paletteuse=dither=sierra2_4a`,
        '-loop', '0',
        '-y', outputFileName,
      ],
    };
  }

  if (spec.id === 'mp3') {
    return {
      spec,
      outputFileName,
      args: ['-i', 'input', '-vn', '-c:a', 'libmp3lame', '-b:a', q.audioBitrate, '-y', outputFileName],
    };
  }

  if (spec.id === 'wav') {
    return {
      spec,
      outputFileName,
      args: ['-i', 'input', '-vn', '-c:a', 'pcm_s16le', '-y', outputFileName],
    };
  }

  if (spec.id === 'aac') {
    return {
      spec,
      outputFileName,
      args: ['-i', 'input', '-vn', '-c:a', 'aac', '-b:a', q.audioBitrate, '-y', outputFileName],
    };
  }

  // flac
  return {
    spec,
    outputFileName,
    args: ['-i', 'input', '-vn', '-c:a', 'flac', '-y', outputFileName],
  };
}

// ============================================================================
// 3. TrimTool
// ============================================================================

export interface TrimOptions {
  startTime: number;
  endTime: number;
  duration?: number;
  fastCopy: boolean;
  inputExt?: string;
}

export function clampTrimRange(
  startTime: number,
  endTime: number,
  duration?: number
): { start: number; end: number; error: string | null } {
  const safeDur = duration && Number.isFinite(duration) && duration > 0 ? duration : undefined;
  const start = Math.max(0, Number.isFinite(startTime) ? startTime : 0);
  const rawEnd = Number.isFinite(endTime) ? endTime : 0;
  const end = safeDur !== undefined ? Math.min(rawEnd, safeDur) : rawEnd;
  const error = validateTimeRange(start, end, safeDur);
  return { start, end, error };
}

export function buildTrimArgs(opts: TrimOptions): {
  args: string[];
  outputFileName: string;
  error: string | null;
} {
  const { start, end, error } = clampTrimRange(opts.startTime, opts.endTime, opts.duration);
  const safeExt = ['mp4', 'mov', 'mkv', 'webm'].includes((opts.inputExt || '').toLowerCase())
    ? opts.inputExt!.toLowerCase()
    : 'mp4';
  const outputFileName = opts.fastCopy ? `trimmed.${safeExt}` : 'trimmed.mp4';

  if (error) {
    return { args: [], outputFileName, error };
  }

  const clipDur = Math.max(0.05, end - start);
  const ss = start.toFixed(3);
  const t = clipDur.toFixed(3);

  if (opts.fastCopy) {
    return {
      error: null,
      outputFileName,
      args: [
        '-ss', ss,
        '-i', 'input',
        '-t', t,
        '-c', 'copy',
        '-avoid_negative_ts', 'make_zero',
        '-y', outputFileName,
      ],
    };
  }

  return {
    error: null,
    outputFileName,
    args: [
      '-ss', ss,
      '-i', 'input',
      '-t', t,
      '-map', '0:v:0', '-map', '0:a:0?',
      '-c:v', 'libx264', '-crf', '20', '-preset', 'fast',
      '-pix_fmt', 'yuv420p',
      '-c:a', 'aac', '-b:a', '192k',
      '-movflags', '+faststart',
      '-y', outputFileName,
    ],
  };
}

// ============================================================================
// 4. ResizeTool
// ============================================================================

export type ResizeFitMode = 'pad' | 'crop' | 'stretch';

export interface ResizePreset {
  id: string;
  label: string;
  w: number;
  h: number;
  aspect: string;
}

export const RESIZE_PRESETS: ResizePreset[] = [
  { id: '4k', label: '4K UHD', w: 3840, h: 2160, aspect: '16:9' },
  { id: '1080p', label: '1080p HD', w: 1920, h: 1080, aspect: '16:9' },
  { id: '720p', label: '720p HD', w: 1280, h: 720, aspect: '16:9' },
  { id: '480p', label: '480p SD', w: 854, h: 480, aspect: '16:9' },
  { id: 'youtube', label: '16:9 YouTube', w: 1920, h: 1080, aspect: '16:9' },
  { id: 'reels', label: '9:16 Reels / TikTok', w: 1080, h: 1920, aspect: '9:16' },
  { id: 'square', label: '1:1 Square', w: 1080, h: 1080, aspect: '1:1' },
  { id: 'portrait-4-5', label: '4:5 Portrait', w: 1080, h: 1350, aspect: '4:5' },
];

export function buildResizeArgs(opts: {
  width: number;
  height: number;
  fitMode: ResizeFitMode;
  padColor?: string;
}): { args: string[]; outputFileName: string; safeWidth: number; safeHeight: number } {
  const safeWidth = ensureEven(sanitizeNumber(opts.width, 1280, 64, 7680), 64);
  const safeHeight = ensureEven(sanitizeNumber(opts.height, 720, 64, 4320), 64);
  const color = sanitizeColor(opts.padColor || 'black', 'black');
  const vf = buildFitScaleFilter(safeWidth, safeHeight, opts.fitMode, color);
  const outputFileName = 'output.mp4';

  return {
    safeWidth,
    safeHeight,
    outputFileName,
    args: [
      '-i', 'input',
      '-map', '0:v:0', '-map', '0:a:0?',
      '-vf', vf,
      '-c:v', 'libx264', '-crf', '22', '-preset', 'fast',
      '-pix_fmt', 'yuv420p',
      '-c:a', 'aac', '-b:a', '192k',
      '-movflags', '+faststart',
      '-y', outputFileName,
    ],
  };
}

export function buildCropArgs(opts: {
  cropW: number;
  cropH: number;
  cropX: number;
  cropY: number;
  sourceWidth?: number;
  sourceHeight?: number;
}): { args: string[]; outputFileName: string; error: string | null } {
  const outputFileName = 'output.mp4';
  const rawW = Math.round(Number(opts.cropW) || 0);
  const rawH = Math.round(Number(opts.cropH) || 0);
  const x = Math.max(0, Math.round(Number(opts.cropX) || 0));
  const y = Math.max(0, Math.round(Number(opts.cropY) || 0));

  if (rawW < 16 || rawH < 16) {
    return { args: [], outputFileName, error: 'Crop width and height must be at least 16px.' };
  }

  const maxW = opts.sourceWidth && opts.sourceWidth > 0 ? opts.sourceWidth - x : rawW;
  const maxH = opts.sourceHeight && opts.sourceHeight > 0 ? opts.sourceHeight - y : rawH;
  if (maxW < 16 || maxH < 16) {
    return { args: [], outputFileName, error: 'Crop offset exceeds video dimensions.' };
  }

  const w = Math.max(2, Math.floor(Math.min(rawW, maxW) / 2) * 2);
  const h = Math.max(2, Math.floor(Math.min(rawH, maxH) / 2) * 2);

  return {
    error: null,
    outputFileName,
    args: [
      '-i', 'input',
      '-map', '0:v:0', '-map', '0:a:0?',
      '-vf', `crop=${w}:${h}:${x}:${y},scale=trunc(iw/2)*2:trunc(ih/2)*2`,
      '-c:v', 'libx264', '-crf', '22', '-preset', 'fast',
      '-pix_fmt', 'yuv420p',
      '-c:a', 'aac', '-b:a', '192k',
      '-movflags', '+faststart',
      '-y', outputFileName,
    ],
  };
}

// ============================================================================
// 5. GifMakerTool
// ============================================================================

export type GifDitherMode = 'sierra2_4a' | 'bayer' | 'floyd_steinberg' | 'none';

export const GIF_DITHER_MODES: { id: GifDitherMode; label: string; desc: string }[] = [
  { id: 'sierra2_4a', label: 'Sierra (Balanced)', desc: 'Best quality-to-size tradeoff' },
  { id: 'floyd_steinberg', label: 'Floyd-Steinberg', desc: 'Smoothest gradients, slightly larger' },
  { id: 'bayer', label: 'Bayer Ordered', desc: 'Crisp retro pattern, smaller file' },
  { id: 'none', label: 'None (Flat)', desc: 'Smallest size, ideal for UI/flat art' },
];

export const GIF_LOOP_PRESETS: { value: number; label: string }[] = [
  { value: 0, label: 'Infinite' },
  { value: 1, label: 'Once (No Loop)' },
  { value: 2, label: '2×' },
  { value: 3, label: '3×' },
  { value: 5, label: '5×' },
];

export function estimateGifSizeBytes(opts: {
  durationSec: number;
  fps: number;
  width: number;
  dither: GifDitherMode;
}): number {
  const dur = Math.max(0.1, opts.durationSec || 0);
  const fps = sanitizeNumber(opts.fps, 12, 1, 30);
  const width = sanitizeNumber(opts.width, 480, 120, 1280);
  const height = Math.round((width * 9) / 16);
  const ditherFactor: Record<GifDitherMode, number> = {
    floyd_steinberg: 1.2,
    sierra2_4a: 1.0,
    bayer: 0.85,
    none: 0.65,
  };
  // Approximate ~0.18 bytes per pixel per frame after LZW + diff optimization
  return Math.round(dur * fps * width * height * 0.18 * (ditherFactor[opts.dither] ?? 1));
}

export function buildGifArgs(opts: {
  startTime: number;
  endTime: number;
  duration?: number;
  fps: number;
  width: number;
  dither?: GifDitherMode;
  loopCount?: number;
  statsMode?: 'diff' | 'full';
}): { args: string[]; outputFileName: string; error: string | null } {
  const outputFileName = 'output.gif';
  const { start, end, error } = clampTrimRange(opts.startTime, opts.endTime, opts.duration);
  if (error) {
    return { args: [], outputFileName, error };
  }

  const safeFps = Math.round(sanitizeNumber(opts.fps, 12, 1, 30));
  const safeWidth = ensureEven(sanitizeNumber(opts.width, 480, 120, 1280), 120);
  const dither = opts.dither ?? 'sierra2_4a';
  const statsMode = opts.statsMode ?? 'diff';
  const loop = Math.round(sanitizeNumber(opts.loopCount, 0, 0, 100));
  // FFmpeg GIF muxer: -loop 0 = infinite, -loop -1 = no loop (play once), -loop N = N repeats
  const ffmpegLoop = loop === 0 ? 0 : loop === 1 ? -1 : loop - 1;
  const clipDur = Math.max(0.1, end - start);

  const ditherExpr = dither === 'bayer' ? 'bayer:bayer_scale=3' : dither;
  const vf = `fps=${safeFps},scale=${safeWidth}:-1:flags=lanczos,split[s0][s1];[s0]palettegen=stats_mode=${statsMode}[p];[s1][p]paletteuse=dither=${ditherExpr}`;

  return {
    error: null,
    outputFileName,
    args: [
      '-ss', start.toFixed(3),
      '-i', 'input',
      '-t', clipDur.toFixed(3),
      '-vf', vf,
      '-loop', String(ffmpegLoop),
      '-y', outputFileName,
    ],
  };
}

// ============================================================================
// 6. AudioTool
// ============================================================================

export type AudioExtractFormat = 'mp3' | 'wav' | 'aac' | 'flac' | 'ogg';

export const AUDIO_EXTRACT_FORMATS: { id: AudioExtractFormat; label: string; desc: string }[] = [
  { id: 'mp3', label: 'MP3', desc: 'Universal' },
  { id: 'wav', label: 'WAV', desc: 'Lossless PCM' },
  { id: 'aac', label: 'AAC', desc: 'Modern compact' },
  { id: 'flac', label: 'FLAC', desc: 'Lossless' },
  { id: 'ogg', label: 'OGG', desc: 'Vorbis' },
];

export interface AudioEnhanceOptions {
  volumeDb: number;
  loudnorm: boolean;
  fadeInSec: number;
  fadeOutSec: number;
  durationSec?: number;
}

export function buildAudioEnhanceArgs(opts: AudioEnhanceOptions): {
  args: string[];
  outputFileName: string;
} {
  const filters: string[] = [];
  const safeDb = sanitizeNumber(opts.volumeDb, 0, -30, 24);
  if (Math.abs(safeDb) >= 0.1) {
    filters.push(`volume=${safeDb.toFixed(1)}dB`);
  }
  if (opts.loudnorm) {
    filters.push('loudnorm=I=-16:TP=-1.5:LRA=11');
  }
  const safeFadeIn = sanitizeNumber(opts.fadeInSec, 0, 0, 30);
  if (safeFadeIn > 0) {
    filters.push(`afade=t=in:st=0:d=${safeFadeIn.toFixed(2)}`);
  }
  const safeFadeOut = sanitizeNumber(opts.fadeOutSec, 0, 0, 30);
  if (safeFadeOut > 0 && opts.durationSec && opts.durationSec > 0.2) {
    const startOut = Math.max(0, opts.durationSec - safeFadeOut);
    filters.push(`afade=t=out:st=${startOut.toFixed(2)}:d=${safeFadeOut.toFixed(2)}`);
  }

  const af = filters.length > 0 ? filters.join(',') : 'anull';
  const outputFileName = 'enhanced_audio.mp4';
  return {
    outputFileName,
    args: [
      '-i', 'input',
      '-c:v', 'copy',
      '-af', af,
      '-c:a', 'aac', '-b:a', '192k',
      '-movflags', '+faststart',
      '-y', outputFileName,
    ],
  };
}

export function buildAudioExtractArgs(
  format: AudioExtractFormat,
  bitrate = '192k'
): { args: string[]; outputFileName: string } {
  const safeBitrate = ['96k', '128k', '192k', '256k', '320k'].includes(bitrate) ? bitrate : '192k';
  const outputFileName = `extracted_audio.${format}`;
  const codecMap: Record<AudioExtractFormat, string[]> = {
    mp3: ['-vn', '-c:a', 'libmp3lame', '-b:a', safeBitrate],
    aac: ['-vn', '-c:a', 'aac', '-b:a', safeBitrate],
    wav: ['-vn', '-c:a', 'pcm_s16le'],
    flac: ['-vn', '-c:a', 'flac'],
    ogg: ['-vn', '-c:a', 'libvorbis', '-b:a', safeBitrate],
  };
  return {
    outputFileName,
    args: ['-i', 'input', ...(codecMap[format] ?? codecMap.mp3), '-y', outputFileName],
  };
}

export function buildAudioRemoveArgs(): { args: string[]; outputFileName: string } {
  return {
    outputFileName: 'muted_video.mp4',
    args: ['-i', 'input', '-c:v', 'copy', '-an', '-movflags', '+faststart', '-y', 'muted_video.mp4'],
  };
}

export function buildAudioReplaceArgs(): { args: string[]; outputFileName: string } {
  return {
    outputFileName: 'replaced_audio.mp4',
    args: [
      '-i', 'input',
      '-i', 'audio_input',
      '-map', '0:v:0',
      '-map', '1:a:0',
      '-c:v', 'copy',
      '-c:a', 'aac', '-b:a', '192k',
      '-shortest',
      '-movflags', '+faststart',
      '-y', 'replaced_audio.mp4',
    ],
  };
}

// ============================================================================
// 7. ColorTool
// ============================================================================

export interface ColorAdjustments {
  brightness: number; // -0.5 to 0.5
  contrast: number;   // 0.5 to 2.0
  saturation: number; // 0 to 3.0
  hue: number;        // -180 to 180 deg
  warmth: number;     // -1 to 1 (colorbalance rs/bs)
  vignette: number;   // 0 to 1
  sharpen: number;    // 0 to 2
  presetId: string;
}

export const DEFAULT_COLOR_ADJUSTMENTS: ColorAdjustments = {
  brightness: 0,
  contrast: 1,
  saturation: 1,
  hue: 0,
  warmth: 0,
  vignette: 0,
  sharpen: 0,
  presetId: 'original',
};

export interface ColorPreset {
  id: string;
  label: string;
  values: Omit<ColorAdjustments, 'presetId'>;
}

export const COLOR_PRESETS: ColorPreset[] = [
  {
    id: 'original',
    label: 'Original',
    values: { brightness: 0, contrast: 1, saturation: 1, hue: 0, warmth: 0, vignette: 0, sharpen: 0 },
  },
  {
    id: 'warm',
    label: 'Warm',
    values: { brightness: 0.03, contrast: 1.05, saturation: 1.15, hue: 0, warmth: 0.45, vignette: 0.15, sharpen: 0 },
  },
  {
    id: 'cool',
    label: 'Cool',
    values: { brightness: 0, contrast: 1.1, saturation: 0.95, hue: 0, warmth: -0.45, vignette: 0.1, sharpen: 0.2 },
  },
  {
    id: 'bw',
    label: 'B&W',
    values: { brightness: 0, contrast: 1.25, saturation: 0, hue: 0, warmth: 0, vignette: 0.25, sharpen: 0.3 },
  },
  {
    id: 'vintage',
    label: 'Vintage',
    values: { brightness: 0.04, contrast: 0.9, saturation: 0.75, hue: -6, warmth: 0.35, vignette: 0.45, sharpen: 0 },
  },
  {
    id: 'vivid',
    label: 'Vivid',
    values: { brightness: 0.03, contrast: 1.15, saturation: 1.55, hue: 0, warmth: 0.1, vignette: 0, sharpen: 0.5 },
  },
  {
    id: 'high-contrast',
    label: 'High Contrast',
    values: { brightness: -0.02, contrast: 1.5, saturation: 1.1, hue: 0, warmth: 0, vignette: 0.2, sharpen: 0.4 },
  },
];

/**
 * Builds a live CSS `filter` string synchronized with the FFmpeg color parameters.
 */
export function buildColorCssFilter(adj: ColorAdjustments): string {
  const parts: string[] = [];
  const cssBrightness = Math.max(0.2, 1 + adj.brightness);
  if (Math.abs(adj.brightness) > 0.001) parts.push(`brightness(${cssBrightness.toFixed(2)})`);
  if (Math.abs(adj.contrast - 1) > 0.001) parts.push(`contrast(${adj.contrast.toFixed(2)})`);
  if (Math.abs(adj.saturation - 1) > 0.001) parts.push(`saturate(${adj.saturation.toFixed(2)})`);
  if (Math.abs(adj.hue) > 0.1) parts.push(`hue-rotate(${Math.round(adj.hue)}deg)`);
  if (adj.warmth > 0.05) {
    parts.push(`sepia(${(adj.warmth * 0.45).toFixed(2)})`);
  } else if (adj.warmth < -0.05) {
    // Cool shift approximation in CSS
    parts.push(`hue-rotate(${Math.round(adj.warmth * 22)}deg)`);
  }
  return parts.length > 0 ? parts.join(' ') : 'none';
}

export function buildColorFFmpegArgs(adj: ColorAdjustments): {
  args: string[];
  outputFileName: string;
  vf: string;
} {
  const filters: string[] = [];
  const b = sanitizeNumber(adj.brightness, 0, -0.5, 0.5);
  const c = sanitizeNumber(adj.contrast, 1, 0.5, 2.0);
  const s = sanitizeNumber(adj.saturation, 1, 0, 3.0);
  const h = sanitizeNumber(adj.hue, 0, -180, 180);
  const w = sanitizeNumber(adj.warmth, 0, -1, 1);
  const vig = sanitizeNumber(adj.vignette, 0, 0, 1);
  const sharp = sanitizeNumber(adj.sharpen, 0, 0, 2);

  if (Math.abs(b) > 0.001 || Math.abs(c - 1) > 0.001) {
    filters.push(`eq=brightness=${b.toFixed(2)}:contrast=${c.toFixed(2)}`);
  }
  if (Math.abs(s - 1) > 0.001 || Math.abs(h) > 0.1) {
    filters.push(`hue=h=${Math.round(h)}:s=${s.toFixed(2)}`);
  }
  if (Math.abs(w) > 0.02) {
    const rs = (w * 0.3).toFixed(2);
    const bs = (-w * 0.3).toFixed(2);
    filters.push(`colorbalance=rs=${rs}:rm=${rs}:bs=${bs}:bm=${bs}`);
  }
  if (vig > 0.01) {
    // FFmpeg vignette angle in radians: PI/5 (~0.63) at 1.0 strength
    const angle = (0.15 + vig * 0.65).toFixed(3);
    filters.push(`vignette=angle=${angle}`);
  }
  if (sharp > 0.02) {
    filters.push(`unsharp=5:5:${sharp.toFixed(2)}:5:5:0.0`);
  }

  const vf = filters.length > 0 ? filters.join(',') : 'null';
  const outputFileName = 'color_graded.mp4';
  return {
    vf,
    outputFileName,
    args: [
      '-i', 'input',
      '-map', '0:v:0', '-map', '0:a:0?',
      '-vf', vf,
      '-c:v', 'libx264', '-crf', '22', '-preset', 'fast',
      '-pix_fmt', 'yuv420p',
      '-c:a', 'copy',
      '-movflags', '+faststart',
      '-y', outputFileName,
    ],
  };
}

// ============================================================================
// 8. MergeTool
// ============================================================================

export interface MergeClipMeta {
  inputName: string;
  duration: number;
  width: number;
  height: number;
  hasAudio: boolean;
}

export const MERGE_RESOLUTION_PRESETS = [
  { id: 'match-first', label: 'Match First Clip', w: 0, h: 0 },
  { id: '1080p', label: '1080p (1920×1080)', w: 1920, h: 1080 },
  { id: '720p', label: '720p (1280×720)', w: 1280, h: 720 },
  { id: 'vertical', label: '9:16 Vertical (1080×1920)', w: 1080, h: 1920 },
  { id: 'square', label: '1:1 Square (1080×1080)', w: 1080, h: 1080 },
];

/**
 * Builds a normalized `filter_complex` concat command that safely handles
 * mismatched resolutions, aspect ratios, frame rates, and mixed silent/audio clips.
 */
export function buildMergeNormalizedArgs(opts: {
  clips: MergeClipMeta[];
  targetWidth: number;
  targetHeight: number;
  targetFps?: number;
  fitMode?: 'pad' | 'crop';
}): { args: string[]; outputFileName: string } {
  const outputFileName = 'merged_video.mp4';
  const w = ensureEven(sanitizeNumber(opts.targetWidth, 1280, 64, 3840), 64);
  const h = ensureEven(sanitizeNumber(opts.targetHeight, 720, 64, 2160), 64);
  const fps = Math.round(sanitizeNumber(opts.targetFps, 30, 10, 60));
  const fit = opts.fitMode ?? 'pad';
  const anyAudio = opts.clips.some((c) => c.hasAudio);

  const inputArgs: string[] = [];
  const filterParts: string[] = [];
  const concatInputs: string[] = [];

  opts.clips.forEach((clip, i) => {
    inputArgs.push('-i', clip.inputName);
    const scaleExpr = buildFitScaleFilter(w, h, fit, 'black');
    filterParts.push(`[${i}:v]${scaleExpr},fps=${fps},format=yuv420p,setpts=PTS-STARTPTS[v${i}]`);

    if (anyAudio) {
      if (clip.hasAudio) {
        filterParts.push(
          `[${i}:a]aresample=48000,aformat=sample_fmts=fltp:channel_layouts=stereo,asetpts=PTS-STARTPTS[a${i}]`
        );
      } else {
        const dur = Math.max(0.1, Number.isFinite(clip.duration) && clip.duration > 0 ? clip.duration : 1);
        filterParts.push(
          `anullsrc=r=48000:cl=stereo:d=${dur.toFixed(3)}[a${i}]`
        );
      }
      concatInputs.push(`[v${i}][a${i}]`);
    } else {
      concatInputs.push(`[v${i}]`);
    }
  });

  if (anyAudio) {
    filterParts.push(`${concatInputs.join('')}concat=n=${opts.clips.length}:v=1:a=1[outv][outa]`);
  } else {
    filterParts.push(`${concatInputs.join('')}concat=n=${opts.clips.length}:v=1:a=0[outv]`);
  }

  const args: string[] = [
    ...inputArgs,
    '-filter_complex', filterParts.join(';'),
    '-map', '[outv]',
  ];

  if (anyAudio) {
    args.push('-map', '[outa]', '-c:a', 'aac', '-b:a', '192k');
  } else {
    args.push('-an');
  }

  args.push(
    '-c:v', 'libx264', '-crf', '22', '-preset', 'fast',
    '-pix_fmt', 'yuv420p',
    '-movflags', '+faststart',
    '-y', outputFileName
  );

  return { args, outputFileName };
}

// ============================================================================
// 9. SplitTool
// ============================================================================

export type SplitMode = 'equal' | 'duration' | 'timestamps';

export interface PlannedSegment {
  index: number;
  start: number;
  end: number;
  duration: number;
  outputFileName: string;
}

/**
 * Parses a timestamp token (`SS`, `MM:SS`, `HH:MM:SS`, with optional `.ms`) into seconds.
 * Returns null if invalid.
 */
export function parseTimestampToken(raw: string): number | null {
  const token = raw.trim();
  if (!token) return null;
  if (/^\d+(?:\.\d+)?$/.test(token)) {
    return parseFloat(token);
  }
  const parts = token.split(':');
  if (parts.length === 2 && /^\d+$/.test(parts[0]) && /^\d+(?:\.\d+)?$/.test(parts[1])) {
    return parseInt(parts[0], 10) * 60 + parseFloat(parts[1]);
  }
  if (
    parts.length === 3 &&
    /^\d+$/.test(parts[0]) &&
    /^\d+$/.test(parts[1]) &&
    /^\d+(?:\.\d+)?$/.test(parts[2])
  ) {
    return parseInt(parts[0], 10) * 3600 + parseInt(parts[1], 10) * 60 + parseFloat(parts[2]);
  }
  return null;
}

export function parseSplitTimestamps(input: string, totalDuration: number): {
  points: number[];
  invalidTokens: string[];
} {
  const tokens = input
    .split(/[,\n]+/)
    .map((t) => t.trim())
    .filter(Boolean);

  const valid = new Set<number>();
  const invalidTokens: string[] = [];

  for (const tok of tokens) {
    const sec = parseTimestampToken(tok);
    if (sec === null || !Number.isFinite(sec)) {
      invalidTokens.push(tok);
      continue;
    }
    if (sec > 0.05 && sec < totalDuration - 0.05) {
      valid.add(Number(sec.toFixed(3)));
    }
  }

  return {
    points: Array.from(valid).sort((a, b) => a - b),
    invalidTokens,
  };
}

export function computeSplitSegments(opts: {
  mode: SplitMode;
  totalDuration: number;
  parts?: number;
  segmentDuration?: number;
  timestampsText?: string;
}): { segments: PlannedSegment[]; error: string | null } {
  const total = opts.totalDuration;
  if (!Number.isFinite(total) || total <= 0.1) {
    return { segments: [], error: 'Could not read video duration. Please reload the video file.' };
  }

  const boundaries: number[] = [0];

  if (opts.mode === 'equal') {
    const n = Math.round(sanitizeNumber(opts.parts, 2, 2, 50));
    const step = total / n;
    for (let i = 1; i < n; i++) {
      boundaries.push(Number((i * step).toFixed(3)));
    }
  } else if (opts.mode === 'duration') {
    const dur = Number(opts.segmentDuration);
    if (!Number.isFinite(dur) || dur <= 0) {
      return { segments: [], error: 'Segment duration must be greater than 0 seconds.' };
    }
    const maxSegments = 50;
    let cursor = dur;
    while (cursor < total - 0.05 && boundaries.length < maxSegments) {
      boundaries.push(Number(cursor.toFixed(3)));
      cursor += dur;
    }
  } else {
    const { points, invalidTokens } = parseSplitTimestamps(opts.timestampsText || '', total);
    if (invalidTokens.length > 0) {
      return {
        segments: [],
        error: `Invalid timestamp(s): ${invalidTokens.join(', ')}. Use seconds (e.g. 15) or MM:SS (e.g. 01:30).`,
      };
    }
    if (points.length === 0) {
      return {
        segments: [],
        error: 'Enter at least one split timestamp strictly between 0 and video duration.',
      };
    }
    boundaries.push(...points);
  }

  boundaries.push(Number(total.toFixed(3)));

  const segments: PlannedSegment[] = [];
  for (let i = 0; i < boundaries.length - 1; i++) {
    const start = boundaries[i];
    const end = boundaries[i + 1];
    const duration = Number((end - start).toFixed(3));
    if (duration <= 0.05) continue;
    segments.push({
      index: segments.length + 1,
      start,
      end,
      duration,
      outputFileName: `segment_${segments.length + 1}.mp4`,
    });
  }

  return { segments, error: null };
}

export function buildSplitCommands(
  segments: PlannedSegment[],
  fastCopy = true
): { args: string[]; outputFileName: string }[] {
  return segments.map((seg) => ({
    outputFileName: seg.outputFileName,
    args: fastCopy
      ? [
          '-ss', seg.start.toFixed(3),
          '-i', 'input',
          '-t', seg.duration.toFixed(3),
          '-c', 'copy',
          '-avoid_negative_ts', 'make_zero',
          '-y', seg.outputFileName,
        ]
      : [
          '-ss', seg.start.toFixed(3),
          '-i', 'input',
          '-t', seg.duration.toFixed(3),
          '-map', '0:v:0', '-map', '0:a:0?',
          '-c:v', 'libx264', '-crf', '22', '-preset', 'fast',
          '-pix_fmt', 'yuv420p',
          '-c:a', 'aac', '-b:a', '192k',
          '-movflags', '+faststart',
          '-y', seg.outputFileName,
        ],
  }));
}

// ============================================================================
// 10. SubtitlesTool & CaptionsProTool
// ============================================================================

function parseSubTimecode(tc: string): number | null {
  const clean = tc.trim().replace(',', '.');
  const m3 = clean.match(/^(\d{1,2}):(\d{2}):(\d{2})\.(\d{1,3})$/);
  if (m3) {
    const ms = m3[4].padEnd(3, '0');
    return +m3[1] * 3600 + +m3[2] * 60 + +m3[3] + +ms / 1000;
  }
  const m2 = clean.match(/^(\d{1,2}):(\d{2})\.(\d{1,3})$/);
  if (m2) {
    const ms = m2[3].padEnd(3, '0');
    return +m2[1] * 60 + +m2[2] + +ms / 1000;
  }
  return null;
}

/**
 * Robust SRT & WebVTT parser supporting BOM headers, `WEBVTT` / `NOTE` headers,
 * short WebVTT timestamps (`MM:SS.mmm`), cue settings (`align:start`), and validation.
 */
export function parseSubtitlesRobust(rawText: string): {
  cues: SubtitleCue[];
  warnings: string[];
} {
  const text = String(rawText ?? '').replace(/^\uFEFF/, '').replace(/\r\n/g, '\n').replace(/\r/g, '\n').trim();
  if (!text) return { cues: [], warnings: [] };

  const blocks = text.split(/\n\n+/);
  const cues: SubtitleCue[] = [];
  const warnings: string[] = [];

  for (const block of blocks) {
    const lines = block.split('\n').map((l) => l.trimEnd()).filter((l) => l.trim().length > 0);
    if (lines.length === 0) continue;
    const first = lines[0].trim();
    if (/^(WEBVTT|NOTE|STYLE|REGION)\b/i.test(first)) continue;

    const timeIdx = lines.findIndex((l) => l.includes('-->'));
    if (timeIdx === -1) continue;

    const timeLine = lines[timeIdx].trim();
    const [rawStart, rawRest] = timeLine.split('-->');
    if (!rawStart || !rawRest) continue;

    // Strip WebVTT cue settings (e.g. "00:05.000 align:start position:10%")
    const rawEnd = rawRest.trim().split(/\s+/)[0];
    const start = parseSubTimecode(rawStart);
    const end = parseSubTimecode(rawEnd);

    if (start === null || end === null) {
      warnings.push(`Skipped malformed timecode: "${timeLine}"`);
      continue;
    }
    if (end <= start) {
      warnings.push(`Skipped cue with end <= start (${timeLine})`);
      continue;
    }

    let subText = lines.slice(timeIdx + 1).join(' ');
    let prev: string;
    do {
      prev = subText;
      subText = subText.replace(/<[^>]+>/g, '');
    } while (subText !== prev);
    subText = subText.replace(/[<>]/g, '').trim();

    if (!subText) continue;
    cues.push({
      id: cues.length + 1,
      start: Number(start.toFixed(3)),
      end: Number(end.toFixed(3)),
      text: subText,
    });
  }

  return { cues, warnings };
}

function formatSrtTs(sec: number, sep: ',' | '.'): string {
  const s = Math.max(0, Number.isFinite(sec) ? sec : 0);
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const secs = Math.floor(s % 60);
  const ms = Math.round((s % 1) * 1000);
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}:${String(secs).padStart(2, '0')}${sep}${String(ms).padStart(3, '0')}`;
}

export function serializeSrtCues(cues: SubtitleCue[]): string {
  return cues
    .map((c, idx) => `${idx + 1}\n${formatSrtTs(c.start, ',')} --> ${formatSrtTs(c.end, ',')}\n${c.text}`)
    .join('\n\n');
}

export function serializeVttCues(cues: SubtitleCue[]): string {
  const body = cues
    .map((c, idx) => `${idx + 1}\n${formatSrtTs(c.start, '.')} --> ${formatSrtTs(c.end, '.')}\n${c.text}`)
    .join('\n\n');
  return `WEBVTT\n\n${body}`;
}

export interface SubtitleBurnStyle {
  fontSize: number;
  position: 'bottom' | 'center' | 'top';
  fontColor: string;
  outlineWidth: number;
  outlineColor: string;
  boxEnabled: boolean;
  boxColor: string;
}

export function buildSubtitlesBurnInArgs(
  cues: SubtitleCue[],
  style: SubtitleBurnStyle
): { args: string[]; outputFileName: string; extraInputs: ExtraInputFile[] } {
  const alignmentMap: Record<SubtitleBurnStyle['position'], number> = {
    top: 8,
    center: 5,
    bottom: 2,
  };
  const marginVMap: Record<SubtitleBurnStyle['position'], number> = {
    top: 36,
    center: 0,
    bottom: 48,
  };

  const alignment = alignmentMap[style.position] ?? 2;
  const marginV = marginVMap[style.position] ?? 48;
  const parsedBox = parseColorWithAlpha(sanitizeColor(style.boxColor, 'black@0.65'), '#000000', 0.65);

  const assContent = buildAssScript(
    {
      fontSize: sanitizeNumber(style.fontSize, 28, 12, 120),
      primaryColor: sanitizeColor(style.fontColor, 'white'),
      outlineWidth: sanitizeNumber(style.outlineWidth, 2, 0, 12),
      outlineColor: sanitizeColor(style.outlineColor, 'black'),
      bgEnabled: style.boxEnabled,
      bgColor: parsedBox.color,
      bgOpacity: style.boxEnabled ? parsedBox.opacity : 0,
      bgPadding: 8,
      bold: true,
      alignment,
      marginV,
    },
    cues.map((sub) => ({
      start: sub.start,
      end: sub.end,
      text: sub.text,
    })),
  );

  const outputFileName = 'subtitled_video.mp4';
  return {
    outputFileName,
    extraInputs: [{ name: CAPTIONS_ASS_FILE, data: assContent }],
    args: [
      '-i', 'input',
      '-map', '0:v:0', '-map', '0:a:0?',
      '-vf', buildAssFilter(),
      '-c:v', 'libx264', '-crf', '22', '-preset', 'fast',
      '-pix_fmt', 'yuv420p',
      '-c:a', 'aac', '-b:a', '192k',
      '-movflags', '+faststart',
      '-y', outputFileName,
    ],
  };
}

export function buildSubtitlesSoftMuxArgs(): { args: string[]; outputFileName: string } {
  const outputFileName = 'subtitled_soft.mkv';
  return {
    outputFileName,
    args: [
      '-i', 'input',
      '-i', 'subs.srt',
      '-map', '0:v:0', '-map', '0:a:0?', '-map', '1:0',
      '-c:v', 'copy',
      '-c:a', 'copy',
      '-c:s', 'srt',
      '-y', outputFileName,
    ],
  };
}

// ============================================================================
// 11. FrameRateTool
// ============================================================================

export type FrameRateMode = 'standard' | 'blend';

export const FPS_PRESETS: { fps: number; label: string; desc: string }[] = [
  { fps: 12, label: '12 FPS', desc: 'Stop-motion / tiny' },
  { fps: 15, label: '15 FPS', desc: 'Compact / screen' },
  { fps: 24, label: '24 FPS', desc: 'Cinema film' },
  { fps: 25, label: '25 FPS', desc: 'PAL broadcast' },
  { fps: 30, label: '30 FPS', desc: 'Web standard' },
  { fps: 60, label: '60 FPS', desc: 'Smooth motion' },
];

export function buildFrameRateArgs(opts: {
  fps: number;
  mode?: FrameRateMode;
}): { args: string[]; outputFileName: string; safeFps: number } {
  const safeFps = Math.round(sanitizeNumber(opts.fps, 30, 1, 120));
  const vf =
    opts.mode === 'blend'
      ? `fps=fps=${safeFps},tblend=all_mode=average,scale=trunc(iw/2)*2:trunc(ih/2)*2`
      : `fps=fps=${safeFps},scale=trunc(iw/2)*2:trunc(ih/2)*2`;
  const outputFileName = `video_${safeFps}fps.mp4`;
  return {
    safeFps,
    outputFileName,
    args: [
      '-i', 'input',
      '-map', '0:v:0', '-map', '0:a:0?',
      '-vf', vf,
      '-c:v', 'libx264', '-crf', '22', '-preset', 'fast',
      '-pix_fmt', 'yuv420p',
      '-c:a', 'copy',
      '-movflags', '+faststart',
      '-y', outputFileName,
    ],
  };
}

// ============================================================================
// 12. LoopTool
// ============================================================================

export type LoopMode = 'copy' | 'reencode' | 'boomerang';

export function buildLoopArgs(opts: {
  loops: number;
  mode?: LoopMode;
}): { args: string[]; outputFileName: string; safeLoops: number } {
  const safeLoops = Math.round(sanitizeNumber(opts.loops, 3, 2, 50));
  const mode = opts.mode ?? 'copy';

  if (mode === 'boomerang') {
    const outputFileName = `boomerang_${safeLoops}x.mp4`;
    // Create forward + reversed ping-pong cycle, then loop
    return {
      safeLoops,
      outputFileName,
      args: [
        '-stream_loop', String(safeLoops - 1),
        '-i', 'input',
        '-filter_complex', '[0:v]split[fwd][rev_in];[rev_in]reverse[rev];[fwd][rev]concat=n=2:v=1:a=0,scale=trunc(iw/2)*2:trunc(ih/2)*2[outv]',
        '-map', '[outv]',
        '-an',
        '-c:v', 'libx264', '-crf', '22', '-preset', 'fast',
        '-pix_fmt', 'yuv420p',
        '-movflags', '+faststart',
        '-y', outputFileName,
      ],
    };
  }

  const outputFileName = `looped_${safeLoops}x.mp4`;
  if (mode === 'reencode') {
    return {
      safeLoops,
      outputFileName,
      args: [
        '-stream_loop', String(safeLoops - 1),
        '-i', 'input',
        '-map', '0:v:0', '-map', '0:a:0?',
        '-vf', 'scale=trunc(iw/2)*2:trunc(ih/2)*2',
        '-c:v', 'libx264', '-crf', '22', '-preset', 'fast',
        '-pix_fmt', 'yuv420p',
        '-c:a', 'aac', '-b:a', '192k',
        '-movflags', '+faststart',
        '-y', outputFileName,
      ],
    };
  }

  return {
    safeLoops,
    outputFileName,
    args: [
      '-stream_loop', String(safeLoops - 1),
      '-i', 'input',
      '-c', 'copy',
      '-fflags', '+genpts',
      '-movflags', '+faststart',
      '-y', outputFileName,
    ],
  };
}

// ============================================================================
// 13. ReverseTool
// ============================================================================

export type ReverseMode = 'reverse' | 'boomerang';

export function buildReverseArgs(opts: {
  includeAudio: boolean;
  mode?: ReverseMode;
}): { args: string[]; outputFileName: string } {
  const mode = opts.mode ?? 'reverse';

  if (mode === 'boomerang') {
    const outputFileName = 'boomerang.mp4';
    return {
      outputFileName,
      args: [
        '-i', 'input',
        '-filter_complex', '[0:v]split[fwd][rev_in];[rev_in]reverse[rev];[fwd][rev]concat=n=2:v=1:a=0,scale=trunc(iw/2)*2:trunc(ih/2)*2[outv]',
        '-map', '[outv]',
        '-an',
        '-c:v', 'libx264', '-crf', '22', '-preset', 'fast',
        '-pix_fmt', 'yuv420p',
        '-movflags', '+faststart',
        '-y', outputFileName,
      ],
    };
  }

  const outputFileName = 'reversed.mp4';
  if (opts.includeAudio) {
    // Separate -vf and -af so runFFmpegCommand's silent-clip probe can safely strip -af to -an
    return {
      outputFileName,
      args: [
        '-i', 'input',
        '-vf', 'reverse,scale=trunc(iw/2)*2:trunc(ih/2)*2',
        '-af', 'areverse',
        '-c:v', 'libx264', '-crf', '22', '-preset', 'fast',
        '-pix_fmt', 'yuv420p',
        '-c:a', 'aac', '-b:a', '192k',
        '-movflags', '+faststart',
        '-y', outputFileName,
      ],
    };
  }

  return {
    outputFileName,
    args: [
      '-i', 'input',
      '-vf', 'reverse,scale=trunc(iw/2)*2:trunc(ih/2)*2',
      '-an',
      '-c:v', 'libx264', '-crf', '22', '-preset', 'fast',
      '-pix_fmt', 'yuv420p',
      '-movflags', '+faststart',
      '-y', outputFileName,
    ],
  };
}

// ============================================================================
// 14. UtilitiesTool
// ============================================================================

export function buildRotateArgs(filter: string): { args: string[]; outputFileName: string } {
  const allowed = new Set(['transpose=1', 'transpose=2', 'transpose=1,transpose=1', 'hflip', 'vflip']);
  const safeFilter = allowed.has(filter) ? filter : 'transpose=1';
  const outputFileName = 'rotated.mp4';
  return {
    outputFileName,
    args: [
      '-i', 'input',
      '-map', '0:v:0', '-map', '0:a:0?',
      '-vf', `${safeFilter},scale=trunc(iw/2)*2:trunc(ih/2)*2`,
      '-c:v', 'libx264', '-crf', '22', '-preset', 'fast',
      '-pix_fmt', 'yuv420p',
      '-c:a', 'aac', '-b:a', '192k',
      '-movflags', '+faststart',
      '-y', outputFileName,
    ],
  };
}

/**
 * Uses chained `atempo` stages (safe for 0.25x through 4x+) and separates `-vf`/`-af`
 * so `runFFmpegCommand` automatically adapts silent videos to `-an`.
 */
export function buildSpeedArgs(opts: {
  speed: number;
  muteAudio?: boolean;
}): { args: string[]; outputFileName: string; safeSpeed: number } {
  const safeSpeed = sanitizeNumber(opts.speed, 1, 0.25, 8);
  const pts = (1 / safeSpeed).toFixed(4);
  const outputFileName = `speed_${safeSpeed}x.mp4`;

  if (opts.muteAudio) {
    return {
      safeSpeed,
      outputFileName,
      args: [
        '-i', 'input',
        '-vf', `setpts=${pts}*PTS,scale=trunc(iw/2)*2:trunc(ih/2)*2`,
        '-an',
        '-c:v', 'libx264', '-crf', '22', '-preset', 'fast',
        '-pix_fmt', 'yuv420p',
        '-movflags', '+faststart',
        '-y', outputFileName,
      ],
    };
  }

  const atempo = buildAtempoChain(safeSpeed);
  return {
    safeSpeed,
    outputFileName,
    args: [
      '-i', 'input',
      '-vf', `setpts=${pts}*PTS,scale=trunc(iw/2)*2:trunc(ih/2)*2`,
      '-af', atempo,
      '-c:v', 'libx264', '-crf', '22', '-preset', 'fast',
      '-pix_fmt', 'yuv420p',
      '-c:a', 'aac', '-b:a', '192k',
      '-movflags', '+faststart',
      '-y', outputFileName,
    ],
  };
}

export function buildWatermarkArgs(opts: {
  position: string;
  scalePct?: number;
  opacity?: number;
}): { args: string[]; outputFileName: string } {
  const posMap: Record<string, string> = {
    tl: '20:20',
    tc: '(W-w)/2:20',
    tr: 'W-w-20:20',
    ml: '20:(H-h)/2',
    mc: '(W-w)/2:(H-h)/2',
    mr: 'W-w-20:(H-h)/2',
    bl: '20:H-h-20',
    bc: '(W-w)/2:H-h-20',
    br: 'W-w-20:H-h-20',
  };
  const pos = posMap[opts.position] ?? posMap.br;
  const scaleFactor = sanitizeNumber(opts.scalePct, 20, 5, 60) / 100;
  const alpha = sanitizeNumber(opts.opacity, 100, 10, 100) / 100;
  const outputFileName = 'watermarked_video.mp4';

  // Scale watermark relative to video width using scale2ref, apply alpha, overlay, ensure even dims
  const filterComplex = `[1:v]format=rgba,colorchannelmixer=aa=${alpha.toFixed(2)}[wm_a];[wm_a][0:v]scale2ref=w=main_w*${scaleFactor.toFixed(2)}:h=-1[wm_s][base];[base][wm_s]overlay=${pos},scale=trunc(iw/2)*2:trunc(ih/2)*2[outv]`;

  return {
    outputFileName,
    args: [
      '-i', 'input',
      '-i', 'wm.png',
      '-filter_complex', filterComplex,
      '-map', '[outv]', '-map', '0:a:0?',
      '-c:v', 'libx264', '-crf', '22', '-preset', 'fast',
      '-pix_fmt', 'yuv420p',
      '-c:a', 'aac', '-b:a', '192k',
      '-movflags', '+faststart',
      '-y', outputFileName,
    ],
  };
}

export function buildStripMetadataArgs(): { args: string[]; outputFileName: string } {
  return {
    outputFileName: 'clean_metadata.mp4',
    args: [
      '-i', 'input',
      '-map_metadata', '-1',
      '-c:v', 'copy',
      '-c:a', 'copy',
      '-movflags', '+faststart',
      '-y', 'clean_metadata.mp4',
    ],
  };
}

// ============================================================================
// 15. MetadataTool
// ============================================================================

export interface DetailedMediaProbe extends ParsedMediaProbe {
  containerFormat?: string;
  aspectRatio?: string;
  dar?: string;
  videoBitrate?: string;
  audioBitrate?: string;
  streamCount: number;
}

function gcd(a: number, b: number): number {
  let x = Math.abs(Math.round(a));
  let y = Math.abs(Math.round(b));
  while (y !== 0) {
    const t = y;
    y = x % y;
    x = t;
  }
  return x || 1;
}

export function computeAspectRatio(width?: number, height?: number): string | undefined {
  if (!width || !height || width <= 0 || height <= 0) return undefined;
  const d = gcd(width, height);
  const rw = Math.round(width / d);
  const rh = Math.round(height / d);
  return `${rw}:${rh}`;
}

export function parseDetailedMediaProbe(logs: string[]): DetailedMediaProbe {
  const base = parseFFmpegMetadataLogs(logs);
  const info: DetailedMediaProbe = { ...base, streamCount: 0 };

  for (const line of logs) {
    const inputMatch = line.match(/Input #0,\s*([^,]+(?:,[^,]+)*?),\s*from/);
    if (inputMatch && !info.containerFormat) {
      info.containerFormat = inputMatch[1].trim();
    }

    if (/Stream #\d+:\d+/.test(line)) {
      info.streamCount += 1;
    }

    if (/Stream #\d+:\d+.*Video:/.test(line)) {
      const darMatch = line.match(/DAR\s+(\d+:\d+)/);
      if (darMatch) info.dar = darMatch[1];
      const vbrMatch = line.match(/(\d+\s*kb\/s)/);
      if (vbrMatch) info.videoBitrate = vbrMatch[1];
    }

    if (/Stream #\d+:\d+.*Audio:/.test(line)) {
      const abrMatch = line.match(/(\d+\s*kb\/s)/);
      if (abrMatch) info.audioBitrate = abrMatch[1];
    }
  }

  if (info.dar) {
    info.aspectRatio = info.dar;
  } else if (info.resolution) {
    const m = info.resolution.match(/(\d+)x(\d+)/);
    if (m) {
      info.aspectRatio = computeAspectRatio(parseInt(m[1], 10), parseInt(m[2], 10));
    }
  }

  return info;
}
