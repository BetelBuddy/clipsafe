/**
 * Pure, zero-dependency Broadcast & Social Delivery Export Presets Engine.
 *
 * Provides curated platform delivery specifications with target LUFS loudness,
 * finite output file-size estimation, and human-readable summary formatting.
 */

export type DeliveryPresetId =
  | 'youtube-4k60'
  | 'tiktok-reels-9-16'
  | 'broadcast-1080p24'
  | 'podcast-web-1080p';

export interface DeliveryPreset {
  readonly id: DeliveryPresetId;
  readonly name: string;
  readonly platform: string;
  readonly width: number;
  readonly height: number;
  readonly fps: number;
  readonly videoBitrateMbps: number;
  readonly audioBitrateKbps: number;
  readonly targetLufs: number;
  readonly container: 'mp4' | 'webm';
  readonly aspectRatio: string;
  readonly description: string;
}

/** 4 curated broadcast & social delivery presets (frozen readonly array). */
export const DELIVERY_PRESETS: readonly DeliveryPreset[] = Object.freeze([
  Object.freeze({
    id: 'youtube-4k60',
    name: 'YouTube 4K 60fps',
    platform: 'YouTube',
    width: 3840,
    height: 2160,
    fps: 60,
    videoBitrateMbps: 45,
    audioBitrateKbps: 384,
    targetLufs: -14,
    container: 'mp4',
    aspectRatio: '16:9',
    description:
      'High-bitrate 4K UHD 60fps MP4 tuned for YouTube mastering with -14 LUFS loudness target.',
  }),
  Object.freeze({
    id: 'tiktok-reels-9-16',
    name: 'TikTok / Reels 9:16',
    platform: 'TikTok / Reels / Shorts',
    width: 1080,
    height: 1920,
    fps: 30,
    videoBitrateMbps: 12,
    audioBitrateKbps: 192,
    targetLufs: -14,
    container: 'mp4',
    aspectRatio: '9:16',
    description:
      'Vertical 1080×1920 30fps MP4 optimized for TikTok, Instagram Reels, and YouTube Shorts (-14 LUFS).',
  }),
  Object.freeze({
    id: 'broadcast-1080p24',
    name: 'Broadcast 1080p24',
    platform: 'Broadcast / Cinema',
    width: 1920,
    height: 1080,
    fps: 24,
    videoBitrateMbps: 25,
    audioBitrateKbps: 320,
    targetLufs: -23,
    container: 'mp4',
    aspectRatio: '16:9',
    description:
      'EBU R128 broadcast-compliant 1080p 24fps MP4 with -23 LUFS loudness target.',
  }),
  Object.freeze({
    id: 'podcast-web-1080p',
    name: 'Podcast & Web 1080p',
    platform: 'Podcast / Web',
    width: 1920,
    height: 1080,
    fps: 30,
    videoBitrateMbps: 8,
    audioBitrateKbps: 192,
    targetLufs: -16,
    container: 'webm',
    aspectRatio: '16:9',
    description:
      'Bandwidth-efficient 1080p 30fps WebM for video podcasts and web delivery (-16 LUFS target).',
  }),
]);

/** CodeQL-clean ReadonlyMap lookup (zero dynamic object bracket indexing). */
export const DELIVERY_PRESET_MAP: ReadonlyMap<DeliveryPresetId, DeliveryPreset> = new Map(
  DELIVERY_PRESETS.map((preset) => [preset.id, preset]),
);

export function getDeliveryPreset(id: string): DeliveryPreset | undefined {
  return DELIVERY_PRESET_MAP.get(id as DeliveryPresetId);
}

/**
 * Estimates exported file size in megabytes (decimal MB, 1 MB = 8 megabits)
 * from duration and video/audio bitrates. Returns `0` on invalid or non-positive inputs.
 */
export function estimateExportFileSizeMb(
  durationSeconds: number,
  videoBitrateMbps: number,
  audioBitrateKbps: number,
): number {
  if (
    !Number.isFinite(durationSeconds) ||
    durationSeconds <= 0 ||
    !Number.isFinite(videoBitrateMbps) ||
    videoBitrateMbps < 0 ||
    !Number.isFinite(audioBitrateKbps) ||
    audioBitrateKbps < 0
  ) {
    return 0;
  }

  const totalMbps = videoBitrateMbps + audioBitrateKbps / 1000;
  if (totalMbps <= 0) {
    return 0;
  }

  const mb = (totalMbps * durationSeconds) / 8;
  return Number.isFinite(mb) && mb > 0 ? Math.round(mb * 100) / 100 : 0;
}

/**
 * Formats a concise human-readable summary of a delivery preset's video/audio
 * specs, LUFS loudness target, and estimated output size for a given duration.
 */
export function formatDeliveryPresetSummary(
  preset: DeliveryPreset,
  durationSeconds: number,
): string {
  const estimatedMb = estimateExportFileSizeMb(
    durationSeconds,
    preset.videoBitrateMbps,
    preset.audioBitrateKbps,
  );
  const sizeLabel = estimatedMb > 0 ? `~${estimatedMb.toFixed(1)} MB` : '—';

  return `${preset.name} · ${preset.width}×${preset.height} @ ${preset.fps}fps · ${preset.container.toUpperCase()} · ${preset.videoBitrateMbps} Mbps / ${preset.audioBitrateKbps} kbps · ${preset.targetLufs} LUFS · Est. ${sizeLabel}`;
}
