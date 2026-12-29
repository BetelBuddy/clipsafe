import type { AudioExtractFormat } from '@/lib/standaloneToolBuilders';

export interface AudioExtractPreset {
  id: string;
  label: string;
  description: string;
  format: AudioExtractFormat;
  bitrate: string;
}

export const AUDIO_EXTRACT_PRESETS: readonly AudioExtractPreset[] = [
  {
    id: 'podcast-mp3',
    label: 'Podcast MP3 (128k)',
    description: 'Compact universal MP3 ideal for voice & podcasts',
    format: 'mp3',
    bitrate: '128k',
  },
  {
    id: 'hq-mp3',
    label: 'High Quality MP3 (320k)',
    description: 'Maximum-bitrate MP3 for music & studio audio',
    format: 'mp3',
    bitrate: '320k',
  },
  {
    id: 'voice-m4a',
    label: 'Voice Note (M4A 96k)',
    description: 'Lightweight AAC / M4A for voice memos & sharing',
    format: 'aac',
    bitrate: '96k',
  },
  {
    id: 'lossless-wav',
    label: 'Lossless WAV',
    description: 'Uncompressed 16-bit stereo PCM WAV for DAWs & editing',
    format: 'wav',
    bitrate: '192k',
  },
] as const;

const BITRATE_KBPS_MAP = new Map<string, number>([
  ['64k', 64],
  ['96k', 96],
  ['128k', 128],
  ['192k', 192],
  ['256k', 256],
  ['320k', 320],
]);

/**
 * Estimates output audio file size in bytes for a given format, bitrate, and duration.
 * - Lossy formats (mp3, aac, ogg): `(kbps * 1000 / 8) * durationSec`
 * - WAV (16-bit stereo PCM): `sampleRate * 2 channels * 2 bytes * durationSec`
 * - FLAC (lossless compressed): ~60% of uncompressed 16-bit stereo PCM
 */
export function estimateAudioExtractBytes(
  format: AudioExtractFormat,
  bitrate: string,
  durationSec: number,
  sampleRate = 44100,
): number {
  if (!Number.isFinite(durationSec) || durationSec <= 0) return 0;
  const safeSampleRate = Number.isFinite(sampleRate) && sampleRate > 0 ? sampleRate : 44100;

  if (format === 'wav') {
    return Math.round(safeSampleRate * 2 * 2 * durationSec);
  }
  if (format === 'flac') {
    return Math.round(safeSampleRate * 2 * 2 * 0.6 * durationSec);
  }

  const kbps = BITRATE_KBPS_MAP.get(bitrate) ?? 192;
  return Math.round(((kbps * 1000) / 8) * durationSec);
}

function formatByteSize(bytes: number): string {
  if (bytes >= 1_000_000) {
    return `~${(bytes / 1_000_000).toFixed(2)} MB`;
  }
  if (bytes >= 1_000) {
    return `~${Math.round(bytes / 1_000)} KB`;
  }
  return `~${bytes} B`;
}

/**
 * Formats a polite live status summary for the Extract Audio tool.
 * Shows total estimated output size when `durationSec > 0`, or a per-minute estimate
 * (e.g. `~0.96 MB/min`) before media metadata / a file is loaded.
 */
export function formatAudioExtractStatus(
  format: AudioExtractFormat,
  bitrate: string,
  durationSec?: number,
  sampleRate = 44100,
): string {
  const formatLabel =
    format === 'aac'
      ? 'AAC / M4A'
      : format === 'wav'
        ? 'WAV (Lossless PCM)'
        : format === 'flac'
          ? 'FLAC (Lossless)'
          : format.toUpperCase();
  const isLossless = format === 'wav' || format === 'flac';
  const descriptor = isLossless ? formatLabel : `${formatLabel} · ${bitrate}`;

  if (durationSec !== undefined && Number.isFinite(durationSec) && durationSec > 0) {
    const bytes = estimateAudioExtractBytes(format, bitrate, durationSec, sampleRate);
    return `${descriptor} · Est. size: ${formatByteSize(bytes)}`;
  }

  const perMinBytes = estimateAudioExtractBytes(format, bitrate, 60, sampleRate);
  return `${descriptor} · ~${(perMinBytes / 1_000_000).toFixed(2)} MB/min`;
}
