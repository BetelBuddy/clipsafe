import { formatBytes } from '@/lib/formatBytes';

/** 500 MiB soft memory warning threshold for in-browser FFmpeg.wasm processing. */
export const LARGE_FILE_WARNING_BYTES = 500 * 1024 * 1024;

/** 1.5 GiB critical threshold approaching 32-bit WebAssembly ~2 GB heap limits. */
export const CRITICAL_FILE_WARNING_BYTES = Math.round(1.5 * 1024 * 1024 * 1024);

export interface MediaSizeWarning {
  severity: 'warning' | 'critical';
  role: 'status' | 'alert';
  title: string;
  message: string;
}

export interface MediaFormatGuidance {
  title: string;
  message: string;
  suggestedToolPath: string;
  suggestedToolLabel: string;
}

const LIMITED_BROWSER_DECODE_EXTENSIONS = new Set([
  '.mkv',
  '.hevc',
  '.h265',
  '.avi',
  '.flv',
  '.wmv',
  '.mxf',
  '.ts',
  '.m2ts',
  '.mts',
  '.prores',
]);

function getExtension(fileName: string): string {
  const cleaned = String(fileName || '').trim().toLowerCase();
  const dotIdx = cleaned.lastIndexOf('.');
  return dotIdx >= 0 ? cleaned.slice(dotIdx) : '';
}

/**
 * Evaluates a loaded file against browser/WASM memory guard thresholds.
 * Returns null for normal-sized files (<= 500 MiB).
 */
export function evaluateFileSizeGuard(file: { name: string; size: number }): MediaSizeWarning | null {
  if (!Number.isFinite(file.size) || file.size <= LARGE_FILE_WARNING_BYTES) {
    return null;
  }

  const sizeLabel = formatBytes(file.size);

  if (file.size > CRITICAL_FILE_WARNING_BYTES) {
    return {
      severity: 'critical',
      role: 'alert',
      title: `Very large file (${sizeLabel})`,
      message:
        'Files over 1.5 GB approach the 32-bit WebAssembly (~2 GB) browser memory limit and may fail during encoding. Try Compress or Trim first, or keep other browser tabs closed.',
    };
  }

  return {
    severity: 'warning',
    role: 'status',
    title: `Large file detected (${sizeLabel})`,
    message:
      'Processing files over 500 MB locally uses significant browser memory. For faster results, try Compress or Trim first, or keep other tabs closed.',
  };
}

/**
 * Surfaces actionable container/codec guidance when a browser cannot natively
 * decode a video (e.g. HEVC, MKV, ProRes, AVI) or when metadata decode fails.
 */
export function evaluateFormatDecodeGuidance(
  file: { name: string; type?: string },
  options?: { decodeFailed?: boolean },
): MediaFormatGuidance | null {
  const ext = getExtension(file.name);
  const decodeFailed = Boolean(options?.decodeFailed);

  if (decodeFailed) {
    return {
      title: 'Browser cannot preview this codec or container',
      message:
        `Your browser could not natively decode "${file.name}" (common with HEVC/H.265, MKV, AVI, or ProRes files). You can still process it locally, or use ClipSafe's Convert to MP4 tool for universal playback.`,
      suggestedToolPath: '/app/convert',
      suggestedToolLabel: 'Convert to MP4',
    };
  }

  if (LIMITED_BROWSER_DECODE_EXTENSIONS.has(ext)) {
    const extLabel = ext.slice(1).toUpperCase();
    return {
      title: `Limited browser preview for ${extLabel}`,
      message:
        `Browsers often lack native hardware decode for ${extLabel}, HEVC, or ProRes streams. If preview stays blank, use ClipSafe's Convert to MP4 tool first.`,
      suggestedToolPath: '/app/convert',
      suggestedToolLabel: 'Convert to MP4',
    };
  }

  return null;
}
