/**
 * Pure, zero-dependency Project Backup JSON Export/Import Schema Validator & Version Migrator.
 *
 * Security & static-analysis invariants:
 * - Zero runtime dependencies.
 * - Enforces byte-length cap (`MAX_PROJECT_BACKUP_BYTES`) before `JSON.parse`.
 * - Recursively rejects prototype-pollution keys (`__proto__`, `constructor`, `prototype`).
 * - Explicit allowlist field copying (zero dynamic `obj[key]` writes or lookups).
 * - Sanitizes all numeric fields via `Number.isFinite` and bounded clamps.
 * - Strips blob/data/http URLs and returns deeply frozen outputs.
 */

export const CURRENT_PROJECT_SCHEMA_VERSION = 2 as const;
export const MAX_PROJECT_BACKUP_BYTES = 10 * 1024 * 1024; // 10 MiB
export const PROJECT_BACKUP_FORMAT_ID = 'clipsafe.project.backup' as const;

const DEFAULT_APP_NAME = 'ClipSafe';
const MAX_RECURSION_DEPTH = 24;
const MAX_STRING_LENGTH = 256;
const MAX_TRACKS = 128;
const MAX_CLIPS = 5000;
const MAX_MARKERS = 2000;
const MAX_DURATION_SEC = 86_400; // 24 hours

const FORBIDDEN_KEYS: ReadonlySet<string> = new Set([
  '__proto__',
  'constructor',
  'prototype',
]);

const VALID_TRACK_TYPES: ReadonlySet<string> = new Set([
  'video',
  'audio',
  'text',
  'overlay',
]);

const VALID_CLIP_TYPES: ReadonlySet<string> = new Set([
  'video',
  'audio',
  'image',
  'text',
  'overlay',
]);

const ALLOWED_ENVELOPE_KEYS: ReadonlySet<string> = new Set([
  'format',
  'schemaVersion',
  'version',
  'exportedAt',
  'appName',
  'summary',
  'project',
]);

const ALLOWED_PROJECT_KEYS: ReadonlySet<string> = new Set([
  'name',
  'projectName',
  'fps',
  'width',
  'height',
  'durationSec',
  'duration',
  'tracks',
  'clips',
  'markers',
  'chapters',
]);

const ALLOWED_TRACK_KEYS: ReadonlySet<string> = new Set([
  'id',
  'type',
  'label',
  'name',
  'muted',
  'solo',
  'locked',
  'visible',
  'height',
  'volume',
  'clips',
]);

const ALLOWED_CLIP_KEYS: ReadonlySet<string> = new Set([
  'id',
  'trackId',
  'type',
  'label',
  'name',
  'sourceFileId',
  'sourceFileName',
  'start',
  'startOnTimeline',
  'startTime',
  'end',
  'duration',
  'trimStart',
  'trimEnd',
  'volume',
  'muted',
  'opacity',
  'speed',
  'disabled',
  'color',
]);

const ALLOWED_MARKER_KEYS: ReadonlySet<string> = new Set([
  'id',
  'time',
  'timeSec',
  'label',
  'name',
  'color',
]);

export type BackupTrackType = 'video' | 'audio' | 'text' | 'overlay';
export type BackupClipType = 'video' | 'audio' | 'image' | 'text' | 'overlay';

export interface BackupTrack {
  readonly id: string;
  readonly type: BackupTrackType;
  readonly label: string;
  readonly muted: boolean;
  readonly solo: boolean;
  readonly locked: boolean;
  readonly visible: boolean;
  readonly height: number;
  readonly volume: number;
}

export interface BackupClip {
  readonly id: string;
  readonly trackId: string;
  readonly type: BackupClipType;
  readonly label: string;
  readonly sourceFileId: string;
  readonly sourceFileName: string;
  readonly start: number;
  readonly end: number;
  readonly duration: number;
  readonly trimStart: number;
  readonly trimEnd: number;
  readonly volume: number;
  readonly muted: boolean;
  readonly opacity: number;
  readonly speed: number;
  readonly disabled: boolean;
  readonly color: string;
}

export interface BackupMarker {
  readonly id: string;
  readonly time: number;
  readonly label: string;
  readonly color: string;
}

export interface BackupProjectData {
  readonly name: string;
  readonly fps: number;
  readonly width: number;
  readonly height: number;
  readonly durationSec: number;
  readonly tracks: readonly BackupTrack[];
  readonly clips: readonly BackupClip[];
  readonly markers: readonly BackupMarker[];
}

export interface ProjectBackupSummaryMeta {
  readonly clipCount: number;
  readonly trackCount: number;
  readonly markerCount: number;
  readonly durationSec: number;
}

export interface ProjectBackupEnvelope {
  readonly format: typeof PROJECT_BACKUP_FORMAT_ID;
  readonly schemaVersion: typeof CURRENT_PROJECT_SCHEMA_VERSION;
  readonly exportedAt: string;
  readonly appName: string;
  readonly summary: ProjectBackupSummaryMeta;
  readonly project: BackupProjectData;
}

export interface SerializeProjectBackupOptions {
  readonly exportedAt?: string;
  readonly appName?: string;
  readonly pretty?: boolean;
}

export interface ProjectBackupTrackInput {
  readonly id?: unknown;
  readonly type?: unknown;
  readonly label?: unknown;
  readonly name?: unknown;
  readonly muted?: unknown;
  readonly solo?: unknown;
  readonly locked?: unknown;
  readonly visible?: unknown;
  readonly height?: unknown;
  readonly volume?: unknown;
}

export interface ProjectBackupClipInput {
  readonly id?: unknown;
  readonly trackId?: unknown;
  readonly type?: unknown;
  readonly label?: unknown;
  readonly name?: unknown;
  readonly sourceFileId?: unknown;
  readonly sourceFileName?: unknown;
  readonly start?: unknown;
  readonly startOnTimeline?: unknown;
  readonly startTime?: unknown;
  readonly end?: unknown;
  readonly duration?: unknown;
  readonly trimStart?: unknown;
  readonly trimEnd?: unknown;
  readonly volume?: unknown;
  readonly muted?: unknown;
  readonly opacity?: unknown;
  readonly speed?: unknown;
  readonly disabled?: unknown;
  readonly color?: unknown;
}

export interface ProjectBackupMarkerInput {
  readonly id?: unknown;
  readonly time?: unknown;
  readonly timeSec?: unknown;
  readonly label?: unknown;
  readonly name?: unknown;
  readonly color?: unknown;
}

export interface ProjectBackupInput {
  readonly name?: unknown;
  readonly projectName?: unknown;
  readonly fps?: unknown;
  readonly width?: unknown;
  readonly height?: unknown;
  readonly durationSec?: unknown;
  readonly duration?: unknown;
  readonly tracks?: readonly ProjectBackupTrackInput[] | unknown;
  readonly clips?:
    | readonly ProjectBackupClipInput[]
    | Readonly<Record<string, ProjectBackupClipInput>>
    | unknown;
  readonly markers?: readonly ProjectBackupMarkerInput[] | unknown;
  readonly chapters?: readonly ProjectBackupMarkerInput[] | unknown;
}

export interface ProjectBackupValidationSuccess {
  readonly ok: true;
  readonly schemaVersion: typeof CURRENT_PROJECT_SCHEMA_VERSION;
  readonly migratedFromVersion: number | null;
  readonly migrationsApplied: readonly string[];
  readonly warnings: readonly string[];
  readonly backup: ProjectBackupEnvelope;
}

export interface ProjectBackupValidationFailure {
  readonly ok: false;
  readonly errors: readonly string[];
}

export type ProjectBackupValidationResult =
  | ProjectBackupValidationSuccess
  | ProjectBackupValidationFailure;

export interface ProjectBackupUiSummary {
  readonly headline: string;
  readonly versionBadge: string;
  readonly migrationBadge: string | null;
  readonly clipCount: number;
  readonly trackCount: number;
  readonly markerCount: number;
  readonly durationSec: number;
}

function isPlainRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

function deepFreeze<T>(value: T): T {
  if (value === null || typeof value !== 'object') {
    return value;
  }
  if (Array.isArray(value)) {
    for (let i = 0; i < value.length; i += 1) {
      deepFreeze(value[i]);
    }
    return Object.freeze(value);
  }
  for (const propValue of Object.values(value as Record<string, unknown>)) {
    deepFreeze(propValue);
  }
  return Object.freeze(value);
}

function utf8ByteLength(input: string): number {
  if (typeof TextEncoder !== 'undefined') {
    return new TextEncoder().encode(input).byteLength;
  }
  let bytes = 0;
  for (let i = 0; i < input.length; i += 1) {
    const code = input.charCodeAt(i);
    if (code <= 0x7f) bytes += 1;
    else if (code <= 0x7ff) bytes += 2;
    else if (code >= 0xd800 && code <= 0xdbff) {
      bytes += 4;
      i += 1;
    } else {
      bytes += 3;
    }
  }
  return bytes;
}

function containsForbiddenKeys(value: unknown, depth = 0): string | null {
  if (depth > MAX_RECURSION_DEPTH) {
    return 'Payload exceeds maximum nesting depth.';
  }
  if (value === null || typeof value !== 'object') {
    return null;
  }
  if (Array.isArray(value)) {
    for (let i = 0; i < value.length; i += 1) {
      const err = containsForbiddenKeys(value[i], depth + 1);
      if (err) return err;
    }
    return null;
  }
  const ownKeys = Object.getOwnPropertyNames(value);
  for (let i = 0; i < ownKeys.length; i += 1) {
    const key = ownKeys[i];
    if (FORBIDDEN_KEYS.has(key)) {
      return `Rejected forbidden prototype-pollution key "${key}".`;
    }
  }
  const values = Object.values(value as Record<string, unknown>);
  for (let i = 0; i < values.length; i += 1) {
    const err = containsForbiddenKeys(values[i], depth + 1);
    if (err) return err;
  }
  return null;
}

function stripControlChars(value: string): string {
  let out = '';
  for (let i = 0; i < value.length; i += 1) {
    const code = value.charCodeAt(i);
    if ((code >= 0 && code <= 31) || code === 127) {
      out += ' ';
    } else {
      out += value[i];
    }
  }
  return out.trim();
}

function hasUnsafeUrlScheme(value: string): boolean {
  const lower = value.trim().toLowerCase();
  return (
    lower.startsWith('blob:') ||
    lower.startsWith('data:') ||
    lower.startsWith('file:') ||
    lower.startsWith('javascript:') ||
    lower.startsWith('vbscript:') ||
    lower.startsWith('http://') ||
    lower.startsWith('https://')
  );
}

function sanitizeSafeString(
  value: unknown,
  fallback: string,
  maxLength = MAX_STRING_LENGTH,
  warnings?: string[],
  fieldLabel?: string,
): string {
  if (typeof value !== 'string') return fallback;
  const cleaned = stripControlChars(value).slice(0, maxLength).trim();
  if (!cleaned) return fallback;
  if (hasUnsafeUrlScheme(cleaned)) {
    if (warnings && fieldLabel) {
      warnings.push(`Stripped unsafe/blob URL value from ${fieldLabel}.`);
    }
    return fallback;
  }
  return cleaned;
}

function round3(value: number): number {
  const rounded = Math.round(value * 1000) / 1000;
  return rounded === 0 ? 0 : rounded;
}

function sanitizeBoundedNumber(
  value: unknown,
  fallback: number,
  min: number,
  max: number,
  warnings?: string[],
  fieldLabel?: string,
): number {
  if (value === undefined || value === null) {
    return fallback;
  }
  if (typeof value !== 'number' || !Number.isFinite(value)) {
    if (warnings && fieldLabel) {
      warnings.push(`Sanitized non-finite numeric field "${fieldLabel}" to ${fallback}.`);
    }
    return fallback;
  }
  if (value < min) {
    if (warnings && fieldLabel) {
      warnings.push(`Clamped "${fieldLabel}" from ${value} to minimum ${min}.`);
    }
    return min;
  }
  if (value > max) {
    if (warnings && fieldLabel) {
      warnings.push(`Clamped "${fieldLabel}" from ${value} to maximum ${max}.`);
    }
    return max;
  }
  return round3(value);
}

function sanitizeTrackType(value: unknown): BackupTrackType {
  if (typeof value === 'string' && VALID_TRACK_TYPES.has(value)) {
    return value as BackupTrackType;
  }
  return 'video';
}

function sanitizeClipType(value: unknown): BackupClipType {
  if (typeof value === 'string' && VALID_CLIP_TYPES.has(value)) {
    return value as BackupClipType;
  }
  return 'video';
}

function warnUnknownKeys(
  record: Record<string, unknown>,
  allowed: ReadonlySet<string>,
  scopeLabel: string,
  warnings: string[],
): void {
  const keys = Object.keys(record);
  const stripped: string[] = [];
  for (let i = 0; i < keys.length; i += 1) {
    const key = keys[i];
    if (!allowed.has(key)) {
      stripped.push(key);
    }
  }
  if (stripped.length > 0) {
    warnings.push(`Stripped unknown ${scopeLabel} field(s): ${stripped.sort().join(', ')}.`);
  }
}

function normalizeTrack(
  raw: unknown,
  index: number,
  warnings?: string[],
): BackupTrack {
  const rec = isPlainRecord(raw) ? raw : {};
  if (warnings && isPlainRecord(raw)) {
    warnUnknownKeys(rec, ALLOWED_TRACK_KEYS, `track[${index}]`, warnings);
  }
  const id = sanitizeSafeString(rec.id, `track-${index + 1}`, 128, warnings, `track[${index}].id`);
  const type = sanitizeTrackType(rec.type);
  const label = sanitizeSafeString(
    rec.label ?? rec.name,
    type === 'audio' ? `A${index + 1}` : `V${index + 1}`,
    128,
    warnings,
    `track[${index}].label`,
  );
  return {
    id,
    type,
    label,
    muted: Boolean(rec.muted),
    solo: Boolean(rec.solo),
    locked: Boolean(rec.locked),
    visible: rec.visible === undefined ? true : Boolean(rec.visible),
    height: Math.round(
      sanitizeBoundedNumber(rec.height, 64, 24, 320, warnings, `track[${index}].height`),
    ),
    volume: sanitizeBoundedNumber(rec.volume, 1, 0, 4, warnings, `track[${index}].volume`),
  };
}

function normalizeClip(
  raw: unknown,
  index: number,
  fallbackTrackId: string,
  warnings?: string[],
): BackupClip {
  const rec = isPlainRecord(raw) ? raw : {};
  if (warnings && isPlainRecord(raw)) {
    warnUnknownKeys(rec, ALLOWED_CLIP_KEYS, `clip[${index}]`, warnings);
  }
  const id = sanitizeSafeString(rec.id, `clip-${index + 1}`, 128, warnings, `clip[${index}].id`);
  const trackId = sanitizeSafeString(
    rec.trackId,
    fallbackTrackId || 'v1',
    128,
    warnings,
    `clip[${index}].trackId`,
  );
  const type = sanitizeClipType(rec.type);
  const label = sanitizeSafeString(
    rec.label ?? rec.name ?? rec.sourceFileName,
    id,
    128,
    warnings,
    `clip[${index}].label`,
  );
  const sourceFileId = sanitizeSafeString(
    rec.sourceFileId,
    '',
    128,
    warnings,
    `clip[${index}].sourceFileId`,
  );
  const sourceFileName = sanitizeSafeString(
    rec.sourceFileName,
    label,
    MAX_STRING_LENGTH,
    warnings,
    `clip[${index}].sourceFileName`,
  );

  const rawStart =
    rec.start !== undefined
      ? rec.start
      : rec.startOnTimeline !== undefined
        ? rec.startOnTimeline
        : rec.startTime;
  const start = sanitizeBoundedNumber(
    rawStart,
    0,
    0,
    MAX_DURATION_SEC,
    warnings,
    `clip[${index}].start`,
  );

  let duration: number;
  let end: number;
  if (rec.duration !== undefined) {
    duration = sanitizeBoundedNumber(
      rec.duration,
      0,
      0,
      MAX_DURATION_SEC,
      warnings,
      `clip[${index}].duration`,
    );
    const derivedEnd = round3(Math.min(MAX_DURATION_SEC, start + duration));
    if (rec.end !== undefined) {
      const sanitizedEnd = sanitizeBoundedNumber(
        rec.end,
        derivedEnd,
        start,
        MAX_DURATION_SEC,
        warnings,
        `clip[${index}].end`,
      );
      end = sanitizedEnd;
      duration = round3(Math.max(0, end - start));
    } else {
      end = derivedEnd;
    }
  } else if (rec.end !== undefined) {
    end = sanitizeBoundedNumber(
      rec.end,
      start,
      start,
      MAX_DURATION_SEC,
      warnings,
      `clip[${index}].end`,
    );
    duration = round3(Math.max(0, end - start));
  } else {
    duration = 0;
    end = start;
  }

  const trimStart = sanitizeBoundedNumber(
    rec.trimStart,
    0,
    0,
    MAX_DURATION_SEC,
    warnings,
    `clip[${index}].trimStart`,
  );
  const trimEnd = sanitizeBoundedNumber(
    rec.trimEnd,
    0,
    0,
    MAX_DURATION_SEC,
    warnings,
    `clip[${index}].trimEnd`,
  );
  const volume = sanitizeBoundedNumber(rec.volume, 1, 0, 4, warnings, `clip[${index}].volume`);
  const opacity = sanitizeBoundedNumber(rec.opacity, 1, 0, 1, warnings, `clip[${index}].opacity`);
  const speed = sanitizeBoundedNumber(rec.speed, 1, 0.1, 16, warnings, `clip[${index}].speed`);
  const color = sanitizeSafeString(rec.color, '#3b82f6', 32, warnings, `clip[${index}].color`);

  return {
    id,
    trackId,
    type,
    label,
    sourceFileId,
    sourceFileName,
    start,
    end,
    duration,
    trimStart,
    trimEnd,
    volume,
    muted: Boolean(rec.muted),
    opacity,
    speed,
    disabled: Boolean(rec.disabled),
    color,
  };
}

function normalizeMarker(
  raw: unknown,
  index: number,
  warnings?: string[],
): BackupMarker {
  const rec = isPlainRecord(raw) ? raw : {};
  if (warnings && isPlainRecord(raw)) {
    warnUnknownKeys(rec, ALLOWED_MARKER_KEYS, `marker[${index}]`, warnings);
  }
  const id = sanitizeSafeString(rec.id, `marker-${index + 1}`, 128, warnings, `marker[${index}].id`);
  const rawTime = rec.time !== undefined ? rec.time : rec.timeSec;
  const time = sanitizeBoundedNumber(
    rawTime,
    0,
    0,
    MAX_DURATION_SEC,
    warnings,
    `marker[${index}].time`,
  );
  const label = sanitizeSafeString(
    rec.label ?? rec.name,
    `Marker ${index + 1}`,
    128,
    warnings,
    `marker[${index}].label`,
  );
  const color = sanitizeSafeString(rec.color, '#f59e0b', 32, warnings, `marker[${index}].color`);

  return {
    id,
    time,
    label,
    color,
  };
}

function normalizeProjectData(
  rawProject: Record<string, unknown>,
  warnings?: string[],
  migrationsApplied?: string[],
): BackupProjectData {
  if (warnings) {
    warnUnknownKeys(rawProject, ALLOWED_PROJECT_KEYS, 'project', warnings);
  }

  const name = sanitizeSafeString(
    rawProject.name ?? rawProject.projectName,
    'Untitled Project',
    MAX_STRING_LENGTH,
    warnings,
    'project.name',
  );
  const fps = sanitizeBoundedNumber(rawProject.fps, 30, 1, 240, warnings, 'project.fps');
  const width = Math.round(
    sanitizeBoundedNumber(rawProject.width, 1920, 16, 7680, warnings, 'project.width'),
  );
  const height = Math.round(
    sanitizeBoundedNumber(rawProject.height, 1080, 16, 4320, warnings, 'project.height'),
  );

  const rawTracks = Array.isArray(rawProject.tracks) ? rawProject.tracks.slice(0, MAX_TRACKS) : [];
  const tracks: BackupTrack[] = [];
  for (let i = 0; i < rawTracks.length; i += 1) {
    tracks.push(normalizeTrack(rawTracks[i], i, warnings));
  }

  const defaultTrackId = tracks[0]?.id ?? 'v1';
  const clips: BackupClip[] = [];
  const rawClips = rawProject.clips;

  if (Array.isArray(rawClips)) {
    const capped = rawClips.slice(0, MAX_CLIPS);
    for (let i = 0; i < capped.length; i += 1) {
      clips.push(normalizeClip(capped[i], i, defaultTrackId, warnings));
    }
  } else if (isPlainRecord(rawClips)) {
    const entries = Object.values(rawClips).slice(0, MAX_CLIPS);
    if (migrationsApplied && entries.length > 0) {
      migrationsApplied.push('Converted legacy clip dictionary map to normalized v2 clip array.');
    }
    for (let i = 0; i < entries.length; i += 1) {
      clips.push(normalizeClip(entries[i], i, defaultTrackId, warnings));
    }
  } else if (rawTracks.length > 0) {
    let nestedIdx = 0;
    for (let t = 0; t < rawTracks.length; t += 1) {
      const trackNode = rawTracks[t];
      if (!isPlainRecord(trackNode) || !Array.isArray(trackNode.clips)) continue;
      const trackId = tracks[t]?.id ?? defaultTrackId;
      for (let c = 0; c < trackNode.clips.length && clips.length < MAX_CLIPS; c += 1) {
        clips.push(normalizeClip(trackNode.clips[c], nestedIdx, trackId, warnings));
        nestedIdx += 1;
      }
    }
    if (migrationsApplied && nestedIdx > 0) {
      migrationsApplied.push('Flattened nested track.clips arrays into top-level v2 project.clips.');
    }
  }

  const rawMarkersSource = rawProject.markers ?? rawProject.chapters;
  const rawMarkers = Array.isArray(rawMarkersSource)
    ? rawMarkersSource.slice(0, MAX_MARKERS)
    : [];
  const markers: BackupMarker[] = [];
  for (let i = 0; i < rawMarkers.length; i += 1) {
    markers.push(normalizeMarker(rawMarkers[i], i, warnings));
  }
  markers.sort((a, b) => a.time - b.time || a.id.localeCompare(b.id));

  let computedDuration = 0;
  for (let i = 0; i < clips.length; i += 1) {
    if (clips[i].end > computedDuration) {
      computedDuration = clips[i].end;
    }
  }
  for (let i = 0; i < markers.length; i += 1) {
    if (markers[i].time > computedDuration) {
      computedDuration = markers[i].time;
    }
  }

  const explicitDurationRaw =
    rawProject.durationSec !== undefined ? rawProject.durationSec : rawProject.duration;
  const durationSec =
    explicitDurationRaw !== undefined
      ? sanitizeBoundedNumber(
          explicitDurationRaw,
          round3(computedDuration),
          0,
          MAX_DURATION_SEC,
          warnings,
          'project.durationSec',
        )
      : round3(computedDuration);

  return {
    name,
    fps,
    width,
    height,
    durationSec,
    tracks,
    clips,
    markers,
  };
}

/**
 * Builds a sanitized, deeply frozen v2 ProjectBackupEnvelope from an editor project input.
 */
export function buildProjectBackupEnvelope(
  project: ProjectBackupInput,
  options: SerializeProjectBackupOptions = {},
): ProjectBackupEnvelope {
  const safeRecord: Record<string, unknown> = isPlainRecord(project)
    ? (project as Record<string, unknown>)
    : {};
  const normalizedProject = normalizeProjectData(safeRecord);
  const exportedAt = sanitizeSafeString(
    options.exportedAt,
    new Date().toISOString(),
    64,
  );
  const appName = sanitizeSafeString(options.appName, DEFAULT_APP_NAME, 64);

  const envelope: ProjectBackupEnvelope = {
    format: PROJECT_BACKUP_FORMAT_ID,
    schemaVersion: CURRENT_PROJECT_SCHEMA_VERSION,
    exportedAt,
    appName,
    summary: {
      clipCount: normalizedProject.clips.length,
      trackCount: normalizedProject.tracks.length,
      markerCount: normalizedProject.markers.length,
      durationSec: normalizedProject.durationSec,
    },
    project: normalizedProject,
  };

  return deepFreeze(envelope);
}

/**
 * Serializes a project into a deterministic, clean v2 backup JSON string.
 */
export function serializeProjectBackup(
  project: ProjectBackupInput,
  options: SerializeProjectBackupOptions = {},
): string {
  const envelope = buildProjectBackupEnvelope(project, options);
  const indent = options.pretty === false ? 0 : 2;
  return JSON.stringify(envelope, null, indent);
}

/**
 * Validates and migrates a raw project backup JSON string or parsed object into a deeply frozen v2 envelope.
 */
export function validateAndMigrateProjectBackup(
  rawInput: string | unknown,
): ProjectBackupValidationResult {
  const errors: string[] = [];

  let parsed: unknown;
  if (typeof rawInput === 'string') {
    if (rawInput.trim().length === 0) {
      return deepFreeze({
        ok: false as const,
        errors: ['Backup JSON payload is empty.'],
      });
    }
    if (
      rawInput.length > MAX_PROJECT_BACKUP_BYTES ||
      utf8ByteLength(rawInput) > MAX_PROJECT_BACKUP_BYTES
    ) {
      return deepFreeze({
        ok: false as const,
        errors: [
          `Backup payload exceeds maximum allowed size of ${Math.round(MAX_PROJECT_BACKUP_BYTES / (1024 * 1024))} MiB.`,
        ],
      });
    }
    try {
      parsed = JSON.parse(rawInput);
    } catch {
      return deepFreeze({
        ok: false as const,
        errors: ['Malformed JSON: unable to parse project backup payload.'],
      });
    }
  } else {
    parsed = rawInput;
  }

  if (!isPlainRecord(parsed)) {
    return deepFreeze({
      ok: false as const,
      errors: ['Backup root must be a JSON object.'],
    });
  }

  const pollutionError = containsForbiddenKeys(parsed);
  if (pollutionError) {
    return deepFreeze({
      ok: false as const,
      errors: [pollutionError],
    });
  }

  const warnings: string[] = [];
  const migrationsApplied: string[] = [];

  const hasExplicitFormat = parsed.format !== undefined;
  if (hasExplicitFormat && parsed.format !== PROJECT_BACKUP_FORMAT_ID) {
    errors.push(
      `Unsupported backup format "${String(parsed.format)}". Expected "${PROJECT_BACKUP_FORMAT_ID}".`,
    );
  }

  const rawSchemaVersion =
    parsed.schemaVersion !== undefined ? parsed.schemaVersion : parsed.version;
  let detectedVersion: number;
  let isUnversionedV1 = false;

  if (rawSchemaVersion === undefined) {
    const looksLikeUnversionedV1 =
      Array.isArray(parsed.tracks) ||
      Array.isArray(parsed.clips) ||
      isPlainRecord(parsed.clips) ||
      isPlainRecord(parsed.project);
    if (!looksLikeUnversionedV1) {
      errors.push('Missing schemaVersion and unrecognized project backup structure.');
      return deepFreeze({ ok: false as const, errors });
    }
    detectedVersion = 1;
    isUnversionedV1 = true;
  } else if (
    typeof rawSchemaVersion !== 'number' ||
    !Number.isInteger(rawSchemaVersion) ||
    rawSchemaVersion < 1
  ) {
    errors.push(`Invalid schemaVersion "${String(rawSchemaVersion)}". Must be a positive integer.`);
    return deepFreeze({ ok: false as const, errors });
  } else if (rawSchemaVersion > CURRENT_PROJECT_SCHEMA_VERSION) {
    errors.push(
      `Unsupported future schemaVersion ${rawSchemaVersion}. Maximum supported version is ${CURRENT_PROJECT_SCHEMA_VERSION}.`,
    );
    return deepFreeze({ ok: false as const, errors });
  } else {
    detectedVersion = rawSchemaVersion;
  }

  if (errors.length > 0) {
    return deepFreeze({ ok: false as const, errors });
  }

  let projectSource: Record<string, unknown>;
  let exportedAt = new Date().toISOString();
  let appName = DEFAULT_APP_NAME;

  if (detectedVersion === 1) {
    if (isPlainRecord(parsed.project)) {
      warnUnknownKeys(parsed, ALLOWED_ENVELOPE_KEYS, 'envelope', warnings);
      projectSource = parsed.project;
      exportedAt = sanitizeSafeString(parsed.exportedAt, exportedAt, 64);
      appName = sanitizeSafeString(parsed.appName, DEFAULT_APP_NAME, 64);
      migrationsApplied.push(
        'Migrated schemaVersion 1 envelope to schemaVersion 2 with normalized summary and project schema.',
      );
    } else {
      projectSource = parsed;
      if (isUnversionedV1) {
        migrationsApplied.push(
          `Wrapped unversioned v1 project payload into ${PROJECT_BACKUP_FORMAT_ID} v2 envelope.`,
        );
      } else {
        migrationsApplied.push(
          `Migrated flat schemaVersion 1 payload into ${PROJECT_BACKUP_FORMAT_ID} v2 envelope.`,
        );
      }
    }
  } else {
    warnUnknownKeys(parsed, ALLOWED_ENVELOPE_KEYS, 'envelope', warnings);
    if (!isPlainRecord(parsed.project)) {
      return deepFreeze({
        ok: false as const,
        errors: ['Schema v2 backup must contain a "project" object.'],
      });
    }
    projectSource = parsed.project;
    exportedAt = sanitizeSafeString(parsed.exportedAt, exportedAt, 64);
    appName = sanitizeSafeString(parsed.appName, DEFAULT_APP_NAME, 64);
  }

  const normalizedProject = normalizeProjectData(projectSource, warnings, migrationsApplied);
  const migratedFromVersion = detectedVersion < CURRENT_PROJECT_SCHEMA_VERSION ? detectedVersion : null;

  const backup: ProjectBackupEnvelope = {
    format: PROJECT_BACKUP_FORMAT_ID,
    schemaVersion: CURRENT_PROJECT_SCHEMA_VERSION,
    exportedAt,
    appName,
    summary: {
      clipCount: normalizedProject.clips.length,
      trackCount: normalizedProject.tracks.length,
      markerCount: normalizedProject.markers.length,
      durationSec: normalizedProject.durationSec,
    },
    project: normalizedProject,
  };

  return deepFreeze({
    ok: true as const,
    schemaVersion: CURRENT_PROJECT_SCHEMA_VERSION,
    migratedFromVersion,
    migrationsApplied,
    warnings,
    backup,
  });
}

/**
 * Produces a concise, deeply frozen UI preflight summary for a validated project backup.
 */
export function summarizeProjectBackup(
  backup: ProjectBackupEnvelope,
  migratedFromVersion: number | null = null,
): ProjectBackupUiSummary {
  const { clipCount, trackCount, markerCount, durationSec } = backup.summary;
  const versionBadge = `v${backup.schemaVersion}`;
  const migrationBadge =
    migratedFromVersion !== null && migratedFromVersion < backup.schemaVersion
      ? `Migrated v${migratedFromVersion} → v${backup.schemaVersion}`
      : null;

  const clipWord = clipCount === 1 ? 'clip' : 'clips';
  const trackWord = trackCount === 1 ? 'track' : 'tracks';
  const markerWord = markerCount === 1 ? 'marker' : 'markers';
  const formattedDur = `${round3(durationSec)}s`;

  const prefix = migrationBadge ? `[${migrationBadge}] ` : `[${versionBadge}] `;
  const headline = `${prefix}${backup.project.name}: ${clipCount} ${clipWord} · ${trackCount} ${trackWord} · ${markerCount} ${markerWord} · ${formattedDur}`;

  return deepFreeze({
    headline,
    versionBadge,
    migrationBadge,
    clipCount,
    trackCount,
    markerCount,
    durationSec: round3(durationSec),
  });
}
