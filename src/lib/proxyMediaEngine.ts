/**
 * Background 4K Proxy Media Generator powered lazily by `mediabunny` WebCodecs.
 *
 * Generates lightweight fast-seek 540p/720p MP4 proxies so editors can scrub
 * giant 4K source footage smoothly in Proxy mode while exporting from Original masters.
 */

import { detectWebCodecsCapabilities, transcodeWithWebCodecs } from './webcodecsEngine';

export type ProxyStatus = 'idle' | 'generating' | 'ready' | 'unavailable' | 'error';
export type ProxyResolution = '540p' | '720p';
export type ProxyPlaybackMode = boolean | 'proxy' | 'original';

export interface ProxyPlaybackAsset {
  url: string;
  proxyUrl?: string;
  proxyStatus?: ProxyStatus;
}

/**
 * Resolves the active playback URL for a media asset given the current proxy mode.
 * Returns `asset.proxyUrl` when proxy mode is enabled and the proxy is ready,
 * seamlessly falling back to `asset.url` otherwise.
 */
export function resolveMediaPlaybackUrl(
  asset: ProxyPlaybackAsset | null | undefined,
  proxyMode: ProxyPlaybackMode,
): string {
  if (!asset) return '';
  const isProxyActive = proxyMode === true || proxyMode === 'proxy';
  if (isProxyActive && asset.proxyStatus === 'ready' && Boolean(asset.proxyUrl)) {
    return asset.proxyUrl!;
  }
  return asset.url;
}

export interface ProxyTargetSpec {
  resolution: ProxyResolution;
  width: number;
  height: number;
  videoBitrateBps: number;
  audioBitrateBps: number;
}

export const PROXY_RESOLUTION_TARGETS: ReadonlyMap<ProxyResolution, ProxyTargetSpec> = new Map([
  [
    '540p',
    {
      resolution: '540p',
      width: 960,
      height: 540,
      videoBitrateBps: 1_500_000,
      audioBitrateBps: 96_000,
    },
  ],
  [
    '720p',
    {
      resolution: '720p',
      width: 1280,
      height: 720,
      videoBitrateBps: 2_500_000,
      audioBitrateBps: 128_000,
    },
  ],
]);

export function getProxyTargetSpec(resolution: ProxyResolution = '540p'): ProxyTargetSpec {
  return PROXY_RESOLUTION_TARGETS.get(resolution) ?? PROXY_RESOLUTION_TARGETS.get('540p')!;
}

const activeProxyUrls = new Map<string, string>();

function safeRevokeObjectUrl(url: string): void {
  if (url.startsWith('blob:') && typeof URL !== 'undefined' && typeof URL.revokeObjectURL === 'function') {
    try {
      URL.revokeObjectURL(url);
    } catch {
      // Ignore revocation errors
    }
  }
}

export function getProxyObjectUrl(mediaId: string): string | undefined {
  return activeProxyUrls.get(mediaId);
}

export function getActiveProxyCount(): number {
  return activeProxyUrls.size;
}

export function revokeProxyMedia(mediaId: string): boolean {
  const existing = activeProxyUrls.get(mediaId);
  if (!existing) return false;
  activeProxyUrls.delete(mediaId);
  safeRevokeObjectUrl(existing);
  return true;
}

export function revokeAllProxyMedia(): number {
  const count = activeProxyUrls.size;
  for (const url of activeProxyUrls.values()) {
    safeRevokeObjectUrl(url);
  }
  activeProxyUrls.clear();
  return count;
}

export interface GenerateProxyMediaOptions {
  mediaId: string;
  file: File | Blob;
  resolution?: ProxyResolution;
  signal?: AbortSignal;
  onProgress?: (progress: number) => void;
  onStatusChange?: (status: ProxyStatus) => void;
}

export type GenerateProxyMediaResult =
  | {
      status: 'ready';
      mediaId: string;
      proxyUrl: string;
      resolution: ProxyResolution;
      sizeBytes: number;
    }
  | {
      status: 'cancelled';
      mediaId: string;
    }
  | {
      status: 'unavailable';
      mediaId: string;
      reason: string;
    }
  | {
      status: 'error';
      mediaId: string;
      reason: string;
    };

/**
 * Generates a fast-seek 540p or 720p MP4 proxy using WebCodecs (`transcodeWithWebCodecs`).
 * Manages `ObjectURL` lifecycle cleanly and degrades gracefully when WebCodecs is unavailable.
 */
export async function generateProxyMedia(
  options: GenerateProxyMediaOptions,
): Promise<GenerateProxyMediaResult> {
  const {
    mediaId,
    file,
    resolution = '540p',
    signal,
    onProgress,
    onStatusChange,
  } = options;

  if (signal?.aborted) {
    onStatusChange?.('idle');
    return { status: 'cancelled', mediaId };
  }

  const capabilities = detectWebCodecsCapabilities();
  if (!capabilities.supported) {
    onStatusChange?.('error');
    return {
      status: 'unavailable',
      mediaId,
      reason: 'Browser WebCodecs hardware encoding is unavailable for background proxy generation.',
    };
  }

  const spec = getProxyTargetSpec(resolution);
  onStatusChange?.('generating');
  onProgress?.(0);

  try {
    const result = await transcodeWithWebCodecs({
      file,
      format: 'mp4',
      width: spec.width,
      height: spec.height,
      videoBitrateBps: spec.videoBitrateBps,
      audioBitrateBps: spec.audioBitrateBps,
      onProgress,
      signal,
    });

    if (signal?.aborted || result.status === 'cancelled') {
      onStatusChange?.('idle');
      return { status: 'cancelled', mediaId };
    }

    if (result.status === 'fallback') {
      onStatusChange?.('error');
      return {
        status: 'error',
        mediaId,
        reason: result.reason,
      };
    }

    if (typeof URL === 'undefined' || typeof URL.createObjectURL !== 'function') {
      onStatusChange?.('error');
      return {
        status: 'error',
        mediaId,
        reason: 'URL.createObjectURL is unavailable in this environment.',
      };
    }

    // Revoke any previous proxy URL for this media item before replacing
    const previousUrl = activeProxyUrls.get(mediaId);
    if (previousUrl) {
      safeRevokeObjectUrl(previousUrl);
    }

    const proxyUrl = URL.createObjectURL(result.blob);
    activeProxyUrls.set(mediaId, proxyUrl);
    onProgress?.(1);
    onStatusChange?.('ready');

    return {
      status: 'ready',
      mediaId,
      proxyUrl,
      resolution: spec.resolution,
      sizeBytes: result.blob.size,
    };
  } catch (err) {
    if (signal?.aborted) {
      onStatusChange?.('idle');
      return { status: 'cancelled', mediaId };
    }
    onStatusChange?.('error');
    return {
      status: 'error',
      mediaId,
      reason: err instanceof Error && err.message ? err.message : 'Proxy generation failed.',
    };
  }
}

export interface ProxyMediaCandidate {
  id: string;
  type: 'video' | 'audio' | 'image';
  file?: File | Blob;
  proxyStatus?: ProxyStatus;
}

export type SetMediaProxyStateFn = (
  mediaId: string,
  patch: {
    proxyUrl?: string;
    proxyStatus?: ProxyStatus;
    proxyResolution?: ProxyResolution;
    proxyProgress?: number;
  },
) => void;

const inFlightProxyJobs = new Map<string, Promise<GenerateProxyMediaResult>>();

export function getInFlightProxyJobCount(): number {
  return inFlightProxyJobs.size;
}

/**
 * Lazily triggers background proxy generation for video media assets that have a local `file`
 * and have not yet generated a proxy (`proxyStatus` is `undefined` or `'idle'`).
 * Deduplicates concurrent jobs per `mediaId` and degrades gracefully when WebCodecs is unavailable.
 */
export async function ensureProxiesForMediaLibrary(
  mediaLibrary: readonly ProxyMediaCandidate[],
  setMediaProxyState: SetMediaProxyStateFn,
  signal?: AbortSignal,
  resolution: ProxyResolution = '540p',
): Promise<GenerateProxyMediaResult[]> {
  if (signal?.aborted) return [];

  const jobs: Promise<GenerateProxyMediaResult>[] = [];

  for (const asset of mediaLibrary) {
    if (signal?.aborted) break;
    if (asset.type !== 'video' || !asset.file) continue;
    if (asset.proxyStatus !== undefined && asset.proxyStatus !== 'idle') continue;

    const existing = inFlightProxyJobs.get(asset.id);
    if (existing) {
      jobs.push(existing);
      continue;
    }

    setMediaProxyState(asset.id, {
      proxyStatus: 'generating',
      proxyProgress: 0,
    });

    const job = generateProxyMedia({
      mediaId: asset.id,
      file: asset.file,
      resolution,
      signal,
      onProgress: (progress) => {
        setMediaProxyState(asset.id, { proxyProgress: progress });
      },
    })
      .then((res) => {
        if (res.status === 'ready') {
          setMediaProxyState(asset.id, {
            proxyStatus: 'ready',
            proxyUrl: res.proxyUrl,
            proxyResolution: res.resolution,
            proxyProgress: 1,
          });
        } else if (res.status === 'cancelled') {
          setMediaProxyState(asset.id, {
            proxyStatus: 'idle',
            proxyProgress: 0,
          });
        } else if (res.status === 'unavailable') {
          setMediaProxyState(asset.id, {
            proxyStatus: 'unavailable',
            proxyProgress: 0,
          });
        } else {
          setMediaProxyState(asset.id, {
            proxyStatus: 'error',
            proxyProgress: 0,
          });
        }
        return res;
      })
      .finally(() => {
        inFlightProxyJobs.delete(asset.id);
      });

    inFlightProxyJobs.set(asset.id, job);
    jobs.push(job);
  }

  return Promise.all(jobs);
}
