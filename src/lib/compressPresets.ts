/**
 * Pure one-click target-size compression presets and bitrate planner for
 * Discord (10 MB), WhatsApp (16 MB), Email (25 MB), and Slack (50 MB).
 *
 * Zero React/DOM dependencies — safe for unit testing and tree-shaking.
 */

import { ensureEven } from './ffmpegHelpers';
import { sanitizeNumber } from './ffmpegSanitize';

export interface TargetSizePreset {
  id: 'target-discord-10mb' | 'target-whatsapp-16mb' | 'target-email-25mb' | 'target-slack-50mb';
  label: string;
  platform: string;
  targetMb: number;
  description: string;
}

export const TARGET_SIZE_PRESETS: readonly TargetSizePreset[] = [
  {
    id: 'target-discord-10mb',
    label: 'Discord (10 MB)',
    platform: 'Discord',
    targetMb: 10,
    description: 'Fits Discord free 10 MB upload limit with container margin',
  },
  {
    id: 'target-whatsapp-16mb',
    label: 'WhatsApp (16 MB)',
    platform: 'WhatsApp',
    targetMb: 16,
    description: 'Fits WhatsApp 16 MB video sharing cap cleanly',
  },
  {
    id: 'target-email-25mb',
    label: 'Email (25 MB)',
    platform: 'Email',
    targetMb: 25,
    description: 'Fits Gmail and standard 25 MB email attachment limits',
  },
  {
    id: 'target-slack-50mb',
    label: 'Slack (50 MB)',
    platform: 'Slack',
    targetMb: 50,
    description: 'Compact 50 MB cap for fast Slack channel uploads',
  },
] as const;

export interface TargetCompressionPlan {
  alreadyUnderTarget: boolean;
  targetVideoBitrateKbps: number;
  targetAudioBitrateKbps: number;
  recommendedMaxHeight: number | null;
  estimatedOutputBytes: number;
  crfFallback: number;
}

const CONTAINER_SAFETY_MARGIN = 0.92;
const MIN_VIDEO_BITRATE_KBPS = 150;
const MAX_VIDEO_BITRATE_KBPS = 25000;

/**
 * Compute a safe target-size compression plan for a given MB cap, clip duration,
 * and source file size.
 *
 * - Reserves an 8% (`0.92`) safety margin for MP4 container/moov overhead.
 * - Enforces a minimum video bitrate floor (`150 kbps`) and upper clamp (`25000 kbps`).
 * - Recommends 720p (`< 1100 kbps`) or 480p (`< 450 kbps`) downscaling on long clips
 *   so H.264 output stays sharp instead of macro-blocking.
 */
export function calculateTargetCompressionPlan(
  targetMb: number,
  durationSeconds: number,
  fileSizeBytes: number,
  removeAudio = false,
): TargetCompressionPlan {
  const safeTargetMb = sanitizeNumber(targetMb, 10, 0.5, 4096);
  const safeDuration = Number.isFinite(durationSeconds) && durationSeconds > 0.1 ? durationSeconds : 0;
  const safeFileSize = Number.isFinite(fileSizeBytes) && fileSizeBytes > 0 ? fileSizeBytes : 0;

  const targetBytes = safeTargetMb * 1024 * 1024;
  const usableTargetBytes = Math.round(targetBytes * CONTAINER_SAFETY_MARGIN);
  const alreadyUnderTarget = safeFileSize > 0 && safeFileSize <= targetBytes;

  const crfFallback =
    safeTargetMb <= 10 ? 28 : safeTargetMb <= 16 ? 26 : safeTargetMb <= 25 ? 24 : 22;

  if (safeDuration <= 0) {
    const targetAudioBitrateKbps = removeAudio ? 0 : 128;
    const targetVideoBitrateKbps = 1200;
    return {
      alreadyUnderTarget,
      targetVideoBitrateKbps,
      targetAudioBitrateKbps,
      recommendedMaxHeight: null,
      estimatedOutputBytes: safeFileSize > 0 ? Math.min(safeFileSize, usableTargetBytes) : usableTargetBytes,
      crfFallback,
    };
  }

  const totalBits = safeTargetMb * CONTAINER_SAFETY_MARGIN * 8 * 1024 * 1024;
  const totalKbps = totalBits / safeDuration / 1000;

  let targetAudioBitrateKbps = 0;
  if (!removeAudio) {
    if (totalKbps < 350) targetAudioBitrateKbps = 48;
    else if (totalKbps < 700) targetAudioBitrateKbps = 64;
    else if (totalKbps < 1500) targetAudioBitrateKbps = 96;
    else targetAudioBitrateKbps = 128;
  }

  const targetVideoBitrateKbps = Math.max(
    MIN_VIDEO_BITRATE_KBPS,
    Math.min(MAX_VIDEO_BITRATE_KBPS, Math.floor(totalKbps - targetAudioBitrateKbps)),
  );

  let recommendedMaxHeight: number | null = null;
  if (targetVideoBitrateKbps < 450) {
    recommendedMaxHeight = 480;
  } else if (targetVideoBitrateKbps < 1100) {
    recommendedMaxHeight = 720;
  }

  const plannedBytes = Math.round(
    ((targetVideoBitrateKbps + targetAudioBitrateKbps) * 1000 * safeDuration) / 8,
  );
  const estimatedOutputBytes =
    safeFileSize > 0 && alreadyUnderTarget
      ? Math.min(safeFileSize, plannedBytes)
      : plannedBytes;

  return {
    alreadyUnderTarget,
    targetVideoBitrateKbps,
    targetAudioBitrateKbps,
    recommendedMaxHeight,
    estimatedOutputBytes,
    crfFallback,
  };
}

/**
 * Build deterministic FFmpeg CLI arguments for a target-size compression plan,
 * using explicit `-b:v`, `-maxrate`, `-bufsize`, and `-b:a` flags when duration
 * is known, or falling back to `plan.crfFallback` when duration is unavailable.
 */
export function buildTargetSizeCompressArgs(
  plan: TargetCompressionPlan,
  durationSeconds: number,
  removeAudio = false,
): { args: string[]; outputFileName: string } {
  const outputFileName = 'output.mp4';
  const args: string[] = ['-i', 'input', '-map', '0:v:0'];

  if (!removeAudio) {
    args.push('-map', '0:a:0?');
  }

  if (Number.isFinite(durationSeconds) && durationSeconds > 0.1) {
    const maxrate = Math.round(plan.targetVideoBitrateKbps * 1.25);
    const bufsize = Math.round(plan.targetVideoBitrateKbps * 2);
    args.push(
      '-c:v', 'libx264',
      '-b:v', `${plan.targetVideoBitrateKbps}k`,
      '-maxrate', `${maxrate}k`,
      '-bufsize', `${bufsize}k`,
      '-preset', 'fast',
      '-pix_fmt', 'yuv420p',
    );
  } else {
    args.push(
      '-c:v', 'libx264',
      '-crf', String(plan.crfFallback),
      '-preset', 'fast',
      '-pix_fmt', 'yuv420p',
    );
  }

  if (plan.recommendedMaxHeight) {
    args.push('-vf', `scale=-2:'min(ih,${ensureEven(plan.recommendedMaxHeight, 120)})':flags=lanczos`);
  } else {
    args.push('-vf', 'scale=trunc(iw/2)*2:trunc(ih/2)*2');
  }

  if (removeAudio || plan.targetAudioBitrateKbps <= 0) {
    args.push('-an');
  } else {
    args.push('-c:a', 'aac', '-b:a', `${plan.targetAudioBitrateKbps}k`);
  }

  args.push('-movflags', '+faststart', '-y', outputFileName);
  return { args, outputFileName };
}
