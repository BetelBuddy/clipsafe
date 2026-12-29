/**
 * Pure Pro NLE export preset profiles and live output file-size estimator.
 *
 * Zero React/DOM dependencies — safe for unit testing and tree-shaking.
 */

import { calculateTargetCompressionPlan } from '@/lib/compressPresets';
import type { ExportFormat, FramingMode } from '@/lib/exportPipeline';

export type ExportPresetProfileId =
  | 'youtube-1080p'
  | 'tiktok-reels-9-16'
  | 'discord-10mb'
  | 'podcast-mp3'
  | 'lossless-wav';

export interface ExportPresetProfile {
  id: ExportPresetProfileId;
  label: string;
  shortLabel: string;
  badge: string;
  description: string;
  format: ExportFormat;
  resolution: string;
  fps: number;
  crf: number;
  quality: 'high' | 'medium' | 'low';
  framingMode?: FramingMode;
  audioBitrateKbps?: number;
  targetMaxMb?: number;
}

export interface ResolvedExportPresetSettings {
  presetId: ExportPresetProfileId;
  format: ExportFormat;
  resolution: string;
  fps: number;
  crf: number;
  quality: 'high' | 'medium' | 'low';
  framingMode?: FramingMode;
  videoBitrateKbps?: number;
  audioBitrateKbps?: number;
  targetMaxBytes?: number;
}

export interface ExportSizeEstimateInput {
  format: string;
  resolution: string;
  fps: number;
  crf: number;
  videoBitrateKbps?: number;
  audioBitrateKbps?: number;
  muted?: boolean;
}

export const EXPORT_PRESET_PROFILES: readonly ExportPresetProfile[] = [
  {
    id: 'youtube-1080p',
    label: 'YouTube 1080p',
    shortLabel: 'YouTube',
    badge: '1080p · H.264',
    description: 'High-quality 16:9 1080p MP4 tuned for YouTube uploads',
    format: 'mp4',
    resolution: '1920x1080',
    fps: 30,
    crf: 18,
    quality: 'high',
    framingMode: 'letterbox',
    audioBitrateKbps: 192,
  },
  {
    id: 'tiktok-reels-9-16',
    label: 'TikTok / Reels 9:16',
    shortLabel: 'TikTok / Reels',
    badge: '9:16 · 1080×1920',
    description: 'Crisp vertical 1080×1920 MP4 framed for TikTok, Reels & Shorts',
    format: 'mp4',
    resolution: '1080x1920',
    fps: 30,
    crf: 20,
    quality: 'high',
    framingMode: 'center-crop',
    audioBitrateKbps: 128,
  },
  {
    id: 'discord-10mb',
    label: 'Discord 10 MB',
    shortLabel: 'Discord 10 MB',
    badge: '< 10 MB · Auto',
    description: 'Duration-aware MP4 bitrate sized to fit under Discord’s 10 MB cap',
    format: 'mp4',
    resolution: '1280x720',
    fps: 30,
    crf: 28,
    quality: 'medium',
    framingMode: 'letterbox',
    audioBitrateKbps: 96,
    targetMaxMb: 10,
  },
  {
    id: 'podcast-mp3',
    label: 'Podcast Audio (MP3)',
    shortLabel: 'Podcast MP3',
    badge: 'Audio · 192k',
    description: 'Clean 192 kbps audio-only MP3 for podcasts and voiceovers',
    format: 'mp3',
    resolution: 'original',
    fps: 30,
    crf: 20,
    quality: 'high',
    audioBitrateKbps: 192,
  },
  {
    id: 'lossless-wav',
    label: 'Lossless Audio (WAV)',
    shortLabel: 'Lossless WAV',
    badge: 'Audio · PCM',
    description: 'Uncompressed 48 kHz 16-bit stereo PCM WAV for DAWs & mastering',
    format: 'wav',
    resolution: 'original',
    fps: 30,
    crf: 18,
    quality: 'high',
  },
] as const;

const PRESET_BY_ID = new Map<ExportPresetProfileId, ExportPresetProfile>(
  EXPORT_PRESET_PROFILES.map((p) => [p.id, p]),
);

/** Returns true when the export format produces an audio-only file. */
export function isAudioOnlyExportFormat(format: string): boolean {
  return format === 'mp3' || format === 'wav';
}

/**
 * Resolve concrete export settings for a given preset profile and clip/timeline duration.
 * For `discord-10mb`, reuses `calculateTargetCompressionPlan` so the target video & audio
 * bitrates and recommended resolution dynamically fit under 10 MB.
 */
export function resolveExportPresetSettings(
  presetId: ExportPresetProfileId,
  durationSec: number,
): ResolvedExportPresetSettings {
  const preset = PRESET_BY_ID.get(presetId) ?? EXPORT_PRESET_PROFILES[0];
  const safeDuration = Number.isFinite(durationSec) && durationSec > 0 ? durationSec : 0;

  if (preset.targetMaxMb && preset.targetMaxMb > 0) {
    const plan = calculateTargetCompressionPlan(preset.targetMaxMb, safeDuration, 0, false);
    const resolution =
      plan.recommendedMaxHeight === 480
        ? '854x480'
        : plan.recommendedMaxHeight === 720
          ? '1280x720'
          : '1920x1080';

    return {
      presetId: preset.id,
      format: preset.format,
      resolution,
      fps: preset.fps,
      crf: plan.crfFallback,
      quality: plan.crfFallback <= 24 ? 'medium' : 'low',
      framingMode: preset.framingMode,
      videoBitrateKbps: plan.targetVideoBitrateKbps,
      audioBitrateKbps: plan.targetAudioBitrateKbps,
      targetMaxBytes: Math.round(preset.targetMaxMb * 1024 * 1024),
    };
  }

  return {
    presetId: preset.id,
    format: preset.format,
    resolution: preset.resolution,
    fps: preset.fps,
    crf: preset.crf,
    quality: preset.quality,
    framingMode: preset.framingMode,
    audioBitrateKbps: preset.audioBitrateKbps,
  };
}

/** Base H.264 video bitrate (kbps) at 30 fps and CRF 20 for common resolutions. */
function getBaseVideoBitrateKbps(resolution: string): number {
  switch (resolution) {
    case '3840x2160':
      return 18000;
    case '1920x1080':
      return 6000;
    case '1080x1920':
      return 5500;
    case '1280x720':
      return 3000;
    case '854x480':
      return 1500;
    case 'original':
    default: {
      const match = /^(\d+)x(\d+)$/.exec(resolution);
      if (match) {
        const pixels = Number(match[1]) * Number(match[2]);
        if (Number.isFinite(pixels) && pixels > 0) {
          // Proportional to 1080p (2,073,600 px -> 6000 kbps)
          return Math.max(800, Math.min(25000, Math.round((pixels / 2073600) * 6000)));
        }
      }
      return 5000;
    }
  }
}

/**
 * Estimate the exported output file size in bytes from duration and export settings.
 * Returns `0` when duration is non-positive or non-finite.
 */
export function estimateExportFileSizeBytes(
  durationSec: number,
  settings: ExportSizeEstimateInput,
): number {
  if (!Number.isFinite(durationSec) || durationSec <= 0) return 0;

  const format = settings.format.toLowerCase();

  // Lossless PCM WAV: 48 kHz * 2 channels * 16-bit (2 bytes) = 192,000 B/s + 44 B RIFF header
  if (format === 'wav') {
    return Math.round(durationSec * 48000 * 2 * 2) + 44;
  }

  // Audio-only MP3
  if (format === 'mp3') {
    const audioKbps =
      settings.audioBitrateKbps && Number.isFinite(settings.audioBitrateKbps) && settings.audioBitrateKbps > 0
        ? settings.audioBitrateKbps
        : 192;
    return Math.max(1024, Math.round((audioKbps * 1000 * durationSec) / 8));
  }

  // Animated GIF (uncompressed palette-indexed frames, heavily dependent on resolution & FPS)
  if (format === 'gif') {
    const gifFps = Math.min(Math.max(1, Number.isFinite(settings.fps) ? settings.fps : 15), 24);
    const baseKbps = getBaseVideoBitrateKbps(settings.resolution);
    const gifBytesPerSec = Math.max(80_000, Math.round((baseKbps / 6000) * gifFps * 32_000));
    return Math.max(2048, Math.round(gifBytesPerSec * durationSec));
  }

  const audioKbps = settings.muted
    ? 0
    : settings.audioBitrateKbps !== undefined && Number.isFinite(settings.audioBitrateKbps)
      ? Math.max(0, settings.audioBitrateKbps)
      : 128;

  // Explicit target video bitrate (e.g. Discord 10 MB preset)
  if (
    settings.videoBitrateKbps !== undefined &&
    Number.isFinite(settings.videoBitrateKbps) &&
    settings.videoBitrateKbps > 0
  ) {
    const rawBytes = ((settings.videoBitrateKbps + audioKbps) * 1000 * durationSec) / 8;
    // Include ~3% MP4 container overhead
    return Math.max(1024, Math.round(rawBytes * 1.03));
  }

  // CRF-based estimate for MP4 / MOV / WebM
  const safeFps = Number.isFinite(settings.fps) && settings.fps > 0 ? settings.fps : 30;
  const safeCrf = Number.isFinite(settings.crf) ? Math.max(0, Math.min(51, settings.crf)) : 20;
  const baseVideoKbps = getBaseVideoBitrateKbps(settings.resolution);
  const fpsFactor = Math.pow(safeFps / 30, 0.7);
  const crfFactor = Math.pow(2, (20 - safeCrf) / 6);
  const codecFactor = format === 'webm' ? 0.8 : 1.0;

  const estimatedVideoKbps = Math.max(150, baseVideoKbps * fpsFactor * crfFactor * codecFactor);
  const totalBytes = ((estimatedVideoKbps + audioKbps) * 1000 * durationSec) / 8;
  return Math.max(1024, Math.round(totalBytes));
}
