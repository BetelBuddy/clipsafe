/**
 * Pure, zero-dependency, deeply frozen, CodeQL-clean SMPTE Timecode Calculator,
 * Drop-Frame Converter & Marker Cue-Sheet Exporter.
 *
 * Supports:
 * - 8 broadcast & cinema frame rates (23.976, 24, 25, 29.97 DF/NDF, 30, 59.94 DF, 60)
 * - SMPTE 12M drop-frame timecode formatting & parsing (29.97 DF & 59.94 DF)
 * - Safe offset arithmetic with finite non-negative clamping
 * - RFC-4180 CSV & Markdown marker cue-sheet export with formula-injection neutralization
 */

export type TimecodeRateId =
  | '23.976'
  | '24'
  | '25'
  | '29.97-df'
  | '29.97-ndf'
  | '30'
  | '59.94-df'
  | '60';

export interface TimecodeRatePreset {
  readonly id: TimecodeRateId;
  readonly label: string;
  readonly nominalFps: number;
  readonly exactFps: number;
  readonly dropFrame: boolean;
  readonly separator: ':' | ';';
}

export interface TimecodeOffsetResult {
  readonly seconds: number;
  readonly timecode: string;
}

export interface CueSheetMarkerInput {
  readonly id?: string;
  readonly time: number;
  readonly label?: string;
  readonly color?: string;
  readonly note?: string;
}

const DEFAULT_TIMECODE_RATE_ID: TimecodeRateId = '30';

export const TIMECODE_RATE_PRESETS: readonly TimecodeRatePreset[] = Object.freeze([
  Object.freeze({
    id: '23.976' as const,
    label: '23.976 fps',
    nominalFps: 24,
    exactFps: 24000 / 1001,
    dropFrame: false,
    separator: ':' as const,
  }),
  Object.freeze({
    id: '24' as const,
    label: '24 fps',
    nominalFps: 24,
    exactFps: 24,
    dropFrame: false,
    separator: ':' as const,
  }),
  Object.freeze({
    id: '25' as const,
    label: '25 fps',
    nominalFps: 25,
    exactFps: 25,
    dropFrame: false,
    separator: ':' as const,
  }),
  Object.freeze({
    id: '29.97-df' as const,
    label: '29.97 DF',
    nominalFps: 30,
    exactFps: 30000 / 1001,
    dropFrame: true,
    separator: ';' as const,
  }),
  Object.freeze({
    id: '29.97-ndf' as const,
    label: '29.97 NDF',
    nominalFps: 30,
    exactFps: 30000 / 1001,
    dropFrame: false,
    separator: ':' as const,
  }),
  Object.freeze({
    id: '30' as const,
    label: '30 fps',
    nominalFps: 30,
    exactFps: 30,
    dropFrame: false,
    separator: ':' as const,
  }),
  Object.freeze({
    id: '59.94-df' as const,
    label: '59.94 DF',
    nominalFps: 60,
    exactFps: 60000 / 1001,
    dropFrame: true,
    separator: ';' as const,
  }),
  Object.freeze({
    id: '60' as const,
    label: '60 fps',
    nominalFps: 60,
    exactFps: 60,
    dropFrame: false,
    separator: ':' as const,
  }),
]);

export const TIMECODE_RATE_PRESET_MAP: ReadonlyMap<TimecodeRateId, TimecodeRatePreset> = new Map(
  TIMECODE_RATE_PRESETS.map((preset) => [preset.id, preset]),
);

const DEFAULT_TIMECODE_PRESET: TimecodeRatePreset = TIMECODE_RATE_PRESET_MAP.get(
  DEFAULT_TIMECODE_RATE_ID,
) as TimecodeRatePreset;

/**
 * Safely resolve a `TimecodeRatePreset` by ID, falling back to `'30'`.
 */
export function getTimecodeRatePreset(id: string | TimecodeRateId | undefined): TimecodeRatePreset {
  if (typeof id !== 'string') {
    return DEFAULT_TIMECODE_PRESET;
  }
  return TIMECODE_RATE_PRESET_MAP.get(id as TimecodeRateId) ?? DEFAULT_TIMECODE_PRESET;
}

function clampFiniteNonNegative(value: number): number {
  if (!Number.isFinite(value) || value <= 0) {
    return 0;
  }
  return value;
}

function pad2(value: number): string {
  return String(Math.max(0, Math.floor(value))).padStart(2, '0');
}

function getDropFramesPerMinute(preset: TimecodeRatePreset): number {
  if (!preset.dropFrame) {
    return 0;
  }
  return preset.nominalFps === 60 ? 4 : 2;
}

/**
 * Format finite non-negative seconds as SMPTE timecode (`HH:MM:SS:FF` for NDF or
 * `HH:MM:SS;FF` for SMPTE drop-frame rates `29.97-df` and `59.94-df`).
 * Negative and non-finite inputs safely clamp to `0`.
 */
export function formatSecondsToTimecode(
  seconds: number,
  rateId: TimecodeRateId = DEFAULT_TIMECODE_RATE_ID,
): string {
  const preset = getTimecodeRatePreset(rateId);
  const safeSeconds = clampFiniteNonNegative(seconds);
  const rawFrameNumber = Math.round(safeSeconds * preset.exactFps);
  const frameNumber = Number.isFinite(rawFrameNumber) && rawFrameNumber > 0 ? rawFrameNumber : 0;

  let adjustedFrames = frameNumber;
  if (preset.dropFrame) {
    const dropFrames = getDropFramesPerMinute(preset);
    const framesPerMinute = preset.nominalFps * 60 - dropFrames;
    const framesPer10Minutes = preset.nominalFps * 600 - dropFrames * 9;
    const tenMinuteBlocks = Math.floor(frameNumber / framesPer10Minutes);
    const remainder = frameNumber % framesPer10Minutes;

    adjustedFrames =
      remainder < dropFrames
        ? frameNumber + dropFrames * 9 * tenMinuteBlocks
        : frameNumber +
          dropFrames * 9 * tenMinuteBlocks +
          dropFrames * Math.floor((remainder - dropFrames) / framesPerMinute);
  }

  const frames = adjustedFrames % preset.nominalFps;
  const totalSeconds = Math.floor(adjustedFrames / preset.nominalFps);
  const secs = totalSeconds % 60;
  const totalMinutes = Math.floor(totalSeconds / 60);
  const mins = totalMinutes % 60;
  const hours = Math.floor(totalMinutes / 60);

  return `${pad2(hours)}:${pad2(mins)}:${pad2(secs)}${preset.separator}${pad2(frames)}`;
}

function parseAsciiDigits(segment: string, minDigits: number, maxDigits: number): number | null {
  if (segment.length < minDigits || segment.length > maxDigits) {
    return null;
  }
  let value = 0;
  for (let i = 0; i < segment.length; i += 1) {
    const code = segment.charCodeAt(i);
    if (code < 0x30 || code > 0x39) {
      return null;
    }
    value = value * 10 + (code - 0x30);
  }
  return value;
}

/**
 * Parse a SMPTE timecode string (`HH:MM:SS:FF` or `HH:MM:SS;FF`) into seconds
 * for the given frame rate using pure deterministic character/digit validation.
 * Returns `null` for malformed, negative, empty, out-of-range, or dropped-frame inputs.
 */
export function parseTimecodeToSeconds(
  timecode: string,
  rateId: TimecodeRateId = DEFAULT_TIMECODE_RATE_ID,
): number | null {
  if (typeof timecode !== 'string') {
    return null;
  }
  const trimmed = timecode.trim();
  if (trimmed.length < 11) {
    return null;
  }

  const firstSep = trimmed.indexOf(':');
  if (firstSep < 2) {
    return null;
  }
  const secondSep = trimmed.indexOf(':', firstSep + 1);
  if (secondSep !== firstSep + 3) {
    return null;
  }
  const thirdSepIndex = secondSep + 3;
  if (thirdSepIndex >= trimmed.length) {
    return null;
  }
  const thirdSepChar = trimmed.charAt(thirdSepIndex);
  if (thirdSepChar !== ':' && thirdSepChar !== ';') {
    return null;
  }

  const hhStr = trimmed.slice(0, firstSep);
  const mmStr = trimmed.slice(firstSep + 1, secondSep);
  const ssStr = trimmed.slice(secondSep + 1, thirdSepIndex);
  const ffStr = trimmed.slice(thirdSepIndex + 1);

  const hours = parseAsciiDigits(hhStr, 2, 6);
  const minutes = parseAsciiDigits(mmStr, 2, 2);
  const secs = parseAsciiDigits(ssStr, 2, 2);
  const frames = parseAsciiDigits(ffStr, 2, 2);

  if (hours === null || minutes === null || secs === null || frames === null) {
    return null;
  }

  const preset = getTimecodeRatePreset(rateId);
  if (minutes >= 60 || secs >= 60 || frames >= preset.nominalFps) {
    return null;
  }

  const dropFrames = getDropFramesPerMinute(preset);
  if (preset.dropFrame && secs === 0 && minutes % 10 !== 0 && frames < dropFrames) {
    return null;
  }

  const totalMinutes = hours * 60 + minutes;
  const nominalFrames = (totalMinutes * 60 + secs) * preset.nominalFps + frames;
  const frameNumber = preset.dropFrame
    ? nominalFrames - dropFrames * (totalMinutes - Math.floor(totalMinutes / 10))
    : nominalFrames;

  if (!Number.isFinite(frameNumber) || frameNumber < 0) {
    return null;
  }

  return frameNumber / preset.exactFps;
}

/**
 * Add an offset (positive or negative) to a base timestamp in seconds,
 * clamping the result to `>= 0` (safe on `NaN`/`Infinity`) and returning a
 * deeply frozen `{ seconds, timecode }` result.
 */
export function addTimecodeOffset(
  baseSeconds: number,
  offsetSeconds: number,
  rateId: TimecodeRateId = DEFAULT_TIMECODE_RATE_ID,
): TimecodeOffsetResult {
  const safeBase = Number.isFinite(baseSeconds) ? baseSeconds : 0;
  const safeOffset = Number.isFinite(offsetSeconds) ? offsetSeconds : 0;
  const sum = safeBase + safeOffset;
  const clamped = Number.isFinite(sum) && sum > 0 ? sum : 0;

  return Object.freeze({
    seconds: clamped,
    timecode: formatSecondsToTimecode(clamped, rateId),
  });
}

/**
 * Strip ASCII C0 control characters (`\r`, `\n`, `\t`, `0x00`–`0x1F`) and DEL (`0x7F`),
 * collapsing replaced control runs into single spaces so exported cells remain
 * single-line and CodeQL-clean without regex backtracking.
 */
function stripControlChars(raw: string | undefined): string {
  if (typeof raw !== 'string' || raw.length === 0) {
    return '';
  }

  let out = '';
  let lastWasSpace = false;

  for (let i = 0; i < raw.length; i += 1) {
    const code = raw.charCodeAt(i);
    if (code < 0x20 || code === 0x7f) {
      if (out.length > 0 && !lastWasSpace) {
        out += ' ';
        lastWasSpace = true;
      }
    } else if (code === 0x20) {
      if (out.length > 0 && !lastWasSpace) {
        out += ' ';
        lastWasSpace = true;
      }
    } else {
      out += raw.charAt(i);
      lastWasSpace = false;
    }
  }

  return out.trim();
}

function neutralizeCsvFormula(text: string): string {
  if (text.length === 0) {
    return '';
  }
  const first = text.charAt(0);
  if (first === '=' || first === '+' || first === '-' || first === '@') {
    return `'${text}`;
  }
  return text;
}

function formatCsvCell(raw: string | undefined, fallback = ''): string {
  const cleaned = stripControlChars(raw) || fallback;
  const safe = neutralizeCsvFormula(cleaned);
  if (
    safe.includes(',') ||
    safe.includes('"') ||
    safe.includes('\r') ||
    safe.includes('\n')
  ) {
    return `"${safe.split('"').join('""')}"`;
  }
  return safe;
}

function formatMarkdownCell(raw: string | undefined, fallback = ''): string {
  const cleaned = stripControlChars(raw) || fallback;
  return cleaned.split('|').join('\\|');
}

interface NormalizedCueMarker {
  readonly index: number;
  readonly time: number;
  readonly timecode: string;
  readonly label: string | undefined;
  readonly color: string | undefined;
  readonly note: string | undefined;
}

function normalizeCueMarkers(
  markers: readonly CueSheetMarkerInput[],
  rateId: TimecodeRateId,
): readonly NormalizedCueMarker[] {
  if (!Array.isArray(markers) || markers.length === 0) {
    return Object.freeze([]);
  }

  const indexed = markers.map((marker, originalIndex) => ({
    time: clampFiniteNonNegative(marker.time),
    label: marker.label,
    color: marker.color,
    note: marker.note,
    originalIndex,
  }));

  indexed.sort((a, b) => a.time - b.time || a.originalIndex - b.originalIndex);

  return Object.freeze(
    indexed.map((entry, idx) =>
      Object.freeze({
        index: idx + 1,
        time: entry.time,
        timecode: formatSecondsToTimecode(entry.time, rateId),
        label: entry.label,
        color: entry.color,
        note: entry.note,
      }),
    ),
  );
}

/**
 * Export timeline markers as a clean, RFC-4180 compliant CSV cue sheet with
 * C0 control-char stripping and CSV formula-injection neutralization.
 */
export function exportMarkerCueSheetCsv(
  markers: readonly CueSheetMarkerInput[],
  rateId: TimecodeRateId = DEFAULT_TIMECODE_RATE_ID,
  projectTitle?: string,
): string {
  void projectTitle;
  const normalized = normalizeCueMarkers(markers, rateId);
  const rows: string[] = ['Index,Timecode,Seconds,Label,Color,Note'];

  for (const entry of normalized) {
    const labelCell = formatCsvCell(entry.label, `Marker ${entry.index}`);
    const colorCell = formatCsvCell(entry.color, '');
    const noteCell = formatCsvCell(entry.note, '');
    rows.push(
      `${entry.index},${entry.timecode},${entry.time.toFixed(3)},${labelCell},${colorCell},${noteCell}`,
    );
  }

  return rows.join('\r\n');
}

/**
 * Export timeline markers as a clean Markdown cue-sheet summary + table
 * with control-char stripping and escaped pipe characters.
 */
export function exportMarkerCueSheetMarkdown(
  markers: readonly CueSheetMarkerInput[],
  rateId: TimecodeRateId = DEFAULT_TIMECODE_RATE_ID,
  projectTitle?: string,
): string {
  const preset = getTimecodeRatePreset(rateId);
  const normalized = normalizeCueMarkers(markers, rateId);
  const safeTitle = formatMarkdownCell(projectTitle, 'ClipSafe Project');

  const lines: string[] = [
    `# ${safeTitle} — Marker Cue Sheet`,
    '',
    `- Frame Rate: ${preset.label}`,
    `- Markers: ${normalized.length}`,
    '',
    '| # | Timecode | Label | Note |',
    '| --- | --- | --- | --- |',
  ];

  for (const entry of normalized) {
    const labelCell = formatMarkdownCell(entry.label, `Marker ${entry.index}`);
    const noteCell = formatMarkdownCell(entry.note, '—');
    lines.push(`| ${entry.index} | ${entry.timecode} | ${labelCell} | ${noteCell} |`);
  }

  return lines.join('\n');
}
