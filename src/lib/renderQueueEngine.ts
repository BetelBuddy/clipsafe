/**
 * Pure, zero-dependency, immutable Multi-Format Batch Render Queue & Delivery Planner.
 *
 * Builds on `src/lib/deliveryPresets.ts` to create sanitized per-preset render jobs,
 * estimate output sizes and WebCodecs vs FFmpeg.wasm render durations, and manage
 * immutable queue operations with deduplication and max-length caps.
 */

import {
  DELIVERY_PRESETS,
  getDeliveryPreset,
  estimateExportFileSizeMb,
  type DeliveryPresetId,
} from '@/lib/deliveryPresets';

export type RenderQueueJobStatus = 'queued' | 'rendering' | 'done' | 'failed' | 'cancelled';

export interface RenderQueueJob {
  readonly id: string;
  readonly presetId: DeliveryPresetId;
  readonly label: string;
  readonly outputFilename: string;
  readonly durationSeconds: number;
  readonly estimatedSizeMb: number;
  readonly estimatedRenderSeconds: number;
  readonly status: RenderQueueJobStatus;
}

export interface CreateRenderQueueJobInput {
  readonly id: string;
  readonly presetId: string;
  readonly projectName: string;
  readonly durationSeconds: number;
  readonly hardwareAccelerated?: boolean;
}

export interface RenderQueueSummary {
  readonly totalJobs: number;
  readonly queuedCount: number;
  readonly completedCount: number;
  readonly totalEstimatedSizeMb: number;
  readonly totalEstimatedRenderSeconds: number;
  readonly summary: string;
}

const DEFAULT_MAX_RENDER_QUEUE_JOBS = 12;
const MAX_SLUG_LENGTH = 64;
const BASE_PIXEL_RATE_1080P30 = 1920 * 1080 * 30;
const WEBCODECS_BASE_REALTIME_FACTOR = 0.25;
const FFMPEG_BASE_REALTIME_FACTOR = 1.1;

const VALID_JOB_STATUSES: ReadonlySet<RenderQueueJobStatus> = new Set<RenderQueueJobStatus>([
  'queued',
  'rendering',
  'done',
  'failed',
  'cancelled',
]);

/**
 * Sanitizes an arbitrary project name into a safe, lowercase ASCII slug
 * suitable for local file downloads (char-code based, zero ReDoS risk).
 */
export function sanitizeProjectFilenameSlug(projectName: string): string {
  const lower = typeof projectName === 'string' ? projectName.trim().toLowerCase() : '';
  let slug = '';
  let lastWasHyphen = false;

  for (let i = 0; i < lower.length && slug.length < MAX_SLUG_LENGTH; i++) {
    const code = lower.charCodeAt(i);
    const isLowerAlpha = code >= 97 && code <= 122;
    const isDigit = code >= 48 && code <= 57;

    if (isLowerAlpha || isDigit) {
      slug += lower[i];
      lastWasHyphen = false;
    } else if (slug.length > 0 && !lastWasHyphen) {
      slug += '-';
      lastWasHyphen = true;
    }
  }

  while (slug.endsWith('-')) {
    slug = slug.slice(0, -1);
  }

  return slug.length > 0 ? slug : 'clipsafe-export';
}

function estimateRenderDurationSeconds(
  durationSeconds: number,
  width: number,
  height: number,
  fps: number,
  hardwareAccelerated: boolean,
): number {
  if (!Number.isFinite(durationSeconds) || durationSeconds <= 0) {
    return 0;
  }

  const pixelRate =
    Number.isFinite(width) && Number.isFinite(height) && Number.isFinite(fps) && width > 0 && height > 0 && fps > 0
      ? (width * height * fps) / BASE_PIXEL_RATE_1080P30
      : 1;

  const complexityScale = Math.sqrt(Math.max(0.25, pixelRate));
  const engineFactor = hardwareAccelerated ? WEBCODECS_BASE_REALTIME_FACTOR : FFMPEG_BASE_REALTIME_FACTOR;
  const rawSeconds = durationSeconds * engineFactor * complexityScale;

  if (!Number.isFinite(rawSeconds) || rawSeconds <= 0) {
    return 0;
  }

  return Math.max(0.1, Math.round(rawSeconds * 10) / 10);
}

/**
 * Creates a frozen `RenderQueueJob` from a delivery preset and project metadata.
 */
export function createRenderQueueJob(input: CreateRenderQueueJobInput): RenderQueueJob {
  const preset = getDeliveryPreset(input.presetId) ?? DELIVERY_PRESETS[0];
  const safeId = typeof input.id === 'string' && input.id.trim().length > 0 ? input.id.trim() : `job-${preset.id}`;
  const safeDuration =
    Number.isFinite(input.durationSeconds) && input.durationSeconds > 0
      ? Math.round(input.durationSeconds * 100) / 100
      : 0;

  const slug = sanitizeProjectFilenameSlug(input.projectName);
  const outputFilename = `${slug}-${preset.id}.${preset.container}`;
  const estimatedSizeMb = estimateExportFileSizeMb(
    safeDuration,
    preset.videoBitrateMbps,
    preset.audioBitrateKbps,
  );
  const estimatedRenderSeconds = estimateRenderDurationSeconds(
    safeDuration,
    preset.width,
    preset.height,
    preset.fps,
    input.hardwareAccelerated === true,
  );

  return Object.freeze({
    id: safeId,
    presetId: preset.id,
    label: preset.name,
    outputFilename,
    durationSeconds: safeDuration,
    estimatedSizeMb,
    estimatedRenderSeconds,
    status: 'queued',
  });
}

/**
 * Appends a job to an immutable render queue, deduplicating by `job.id`
 * and enforcing a maximum queue size (default `12`).
 */
export function addRenderQueueJob(
  queue: readonly RenderQueueJob[],
  job: RenderQueueJob,
  maxJobs: number = DEFAULT_MAX_RENDER_QUEUE_JOBS,
): readonly RenderQueueJob[] {
  const safeMax = Number.isFinite(maxJobs) ? Math.max(0, Math.floor(maxJobs)) : DEFAULT_MAX_RENDER_QUEUE_JOBS;
  if (safeMax === 0) {
    return Object.freeze([]);
  }

  const capped = queue.slice(0, safeMax);
  if (capped.some((existing) => existing.id === job.id)) {
    return Object.freeze([...capped]);
  }
  if (capped.length >= safeMax) {
    return Object.freeze([...capped]);
  }

  return Object.freeze([...capped, Object.freeze({ ...job })]);
}

/**
 * Removes a job by `jobId` from an immutable render queue.
 */
export function removeRenderQueueJob(
  queue: readonly RenderQueueJob[],
  jobId: string,
): readonly RenderQueueJob[] {
  return Object.freeze(queue.filter((job) => job.id !== jobId));
}

/**
 * Updates the status of a specific job in an immutable render queue.
 */
export function updateRenderQueueJobStatus(
  queue: readonly RenderQueueJob[],
  jobId: string,
  status: RenderQueueJobStatus,
): readonly RenderQueueJob[] {
  if (!VALID_JOB_STATUSES.has(status)) {
    return Object.freeze([...queue]);
  }

  return Object.freeze(
    queue.map((job) => (job.id === jobId ? Object.freeze({ ...job, status }) : job)),
  );
}

/**
 * Computes aggregate counts, estimated total size/render duration, and a
 * human-readable status summary for a batch render queue.
 */
export function summarizeRenderQueue(queue: readonly RenderQueueJob[]): RenderQueueSummary {
  const totalJobs = queue.length;
  let queuedCount = 0;
  let completedCount = 0;
  let rawSizeMb = 0;
  let rawRenderSeconds = 0;

  for (const job of queue) {
    if (job.status === 'queued') {
      queuedCount += 1;
    } else if (job.status === 'done') {
      completedCount += 1;
    }
    if (Number.isFinite(job.estimatedSizeMb) && job.estimatedSizeMb > 0) {
      rawSizeMb += job.estimatedSizeMb;
    }
    if (Number.isFinite(job.estimatedRenderSeconds) && job.estimatedRenderSeconds > 0) {
      rawRenderSeconds += job.estimatedRenderSeconds;
    }
  }

  const totalEstimatedSizeMb = Math.round(rawSizeMb * 100) / 100;
  const totalEstimatedRenderSeconds = Math.round(rawRenderSeconds * 10) / 10;

  const summary =
    totalJobs === 0
      ? 'Render queue is empty. Select a delivery preset and add it to plan multi-format exports.'
      : `${totalJobs} ${totalJobs === 1 ? 'job' : 'jobs'} (${queuedCount} queued, ${completedCount} done) · Est. ~${totalEstimatedSizeMb.toFixed(1)} MB · ~${Math.round(totalEstimatedRenderSeconds)}s total render`;

  return Object.freeze({
    totalJobs,
    queuedCount,
    completedCount,
    totalEstimatedSizeMb,
    totalEstimatedRenderSeconds,
    summary,
  });
}
