export interface ExtraInputFile {
  name: string;
  data: File | Blob | Uint8Array | string;
}

export interface RunFFmpegOptions {
  /** Virtual filename written inside FFmpeg WASM FS (defaults to last element of args). */
  virtualOutputFileName?: string;
  /** Optional additional input files to write into FFmpeg WASM FS before execution. */
  extraInputs?: ExtraInputFile[];
}

export const DEFAULT_WASM_FONT_PATH = '/font.ttf';
export const DEFAULT_FONT_URL = '/fonts/default.ttf';
export const NO_AUDIO_STREAM_ERROR =
  'This clip has no audio track. Please upload a file that contains audio to use this tool.';

/**
 * Builds a valid FFmpeg `atempo` filter chain where every stage stays within [0.5, 2.0].
 */
export function buildAtempoFilter(speed: number): string {
  if (!Number.isFinite(speed) || speed <= 0) {
    throw new Error(`Invalid audio speed multiplier: ${speed}`);
  }

  const stages: string[] = [];
  let remaining = speed;

  while (remaining < 0.5) {
    stages.push('atempo=0.5');
    remaining /= 0.5;
  }

  while (remaining > 2.0) {
    stages.push('atempo=2.0');
    remaining /= 2.0;
  }

  const formatted = Number(remaining.toFixed(4));
  stages.push(`atempo=${formatted}`);
  return stages.join(',');
}

/**
 * Returns true if any argument in the FFmpeg command invokes the `drawtext` filter.
 */
export function commandUsesDrawtext(args: string[]): boolean {
  return args.some((arg) => /\bdrawtext=/.test(arg));
}

/**
 * Injects `fontfile=<fontPath>:` into every `drawtext=` filter occurrence that does not
 * already define a `fontfile=` option.
 */
export function injectDrawtextFontIntoFilter(
  filterExpr: string,
  fontPath = DEFAULT_WASM_FONT_PATH
): string {
  if (!/\bdrawtext=/.test(filterExpr)) {
    return filterExpr;
  }

  let result = '';
  let i = 0;

  while (i < filterExpr.length) {
    const matchIdx = filterExpr.indexOf('drawtext=', i);
    if (matchIdx === -1) {
      result += filterExpr.slice(i);
      break;
    }

    // Ensure `drawtext=` is not part of a longer identifier
    const prevChar = matchIdx > 0 ? filterExpr[matchIdx - 1] : '';
    if (prevChar && /[a-zA-Z0-9_]/.test(prevChar)) {
      result += filterExpr.slice(i, matchIdx + 'drawtext='.length);
      i = matchIdx + 'drawtext='.length;
      continue;
    }

    result += filterExpr.slice(i, matchIdx);

    const optionsStart = matchIdx + 'drawtext='.length;
    let cursor = optionsStart;
    let inSingleQuote = false;
    let escaped = false;

    while (cursor < filterExpr.length) {
      const ch = filterExpr[cursor];
      if (escaped) {
        escaped = false;
      } else if (ch === '\\') {
        escaped = true;
      } else if (ch === "'") {
        inSingleQuote = !inSingleQuote;
      } else if (!inSingleQuote && (ch === ',' || ch === ';')) {
        break;
      }
      cursor++;
    }

    const optionsSlice = filterExpr.slice(optionsStart, cursor);
    const hasFontFile = /(?:^|:)fontfile=/.test(optionsSlice);
    if (hasFontFile) {
      result += `drawtext=${optionsSlice}`;
    } else {
      result += `drawtext=fontfile=${fontPath}:${optionsSlice}`;
    }
    i = cursor;
  }

  return result;
}

/**
 * Returns a new args array with `fontfile=/font.ttf:` injected into any `drawtext=` filters.
 */
export function injectDrawtextFont(
  args: string[],
  fontPath = DEFAULT_WASM_FONT_PATH
): string[] {
  return args.map((arg) =>
    /\bdrawtext=/.test(arg) ? injectDrawtextFontIntoFilter(arg, fontPath) : arg
  );
}

const AUDIO_FILTER_FLAGS = new Set(['-af', '-filter:a']);
const VIDEO_FILTER_FLAGS = new Set(['-vf', '-filter:v', '-filter_complex']);
const AUDIO_OPTION_FLAGS_WITH_VALUE = new Set([
  '-af',
  '-filter:a',
  '-c:a',
  '-acodec',
  '-b:a',
  '-ar',
  '-ac',
]);

function usesAudioOnlyComplexFilter(args: string[]): boolean {
  for (let i = 0; i < args.length - 1; i++) {
    if (args[i] === '-filter_complex') {
      const expr = args[i + 1] || '';
      if (/\b(showwaves|showfreqs|avectorscope|showspectrum)\b/.test(expr)) {
        return true;
      }
    }
  }
  return false;
}

/**
 * Returns true if the command applies an audio filter or audio-only visualization
 * and therefore needs to know whether the input clip contains an audio stream.
 */
export function commandRequiresAudioProbe(args: string[]): boolean {
  if (args.some((arg) => AUDIO_FILTER_FLAGS.has(arg))) {
    return true;
  }
  return usesAudioOnlyComplexFilter(args);
}

/**
 * Returns true if the command is an audio-only processing tool (has an audio filter
 * without any video filter, or runs an audio-only visualizer).
 */
export function isAudioOnlyCommand(args: string[]): boolean {
  if (usesAudioOnlyComplexFilter(args)) {
    return true;
  }
  const hasAudioFilter = args.some((arg) => AUDIO_FILTER_FLAGS.has(arg));
  const hasVideoFilter = args.some((arg) => VIDEO_FILTER_FLAGS.has(arg));
  return hasAudioFilter && !hasVideoFilter;
}

/**
 * Adapts FFmpeg arguments for a silent input clip (no audio stream):
 * - For audio-only tools, throws a user-facing error explaining that the clip has no audio track.
 * - For mixed video + audio tools, strips audio filters/codec flags and inserts `-an`.
 */
export function adaptArgsForSilentClip(args: string[]): string[] {
  if (!commandRequiresAudioProbe(args)) {
    return [...args];
  }

  if (isAudioOnlyCommand(args)) {
    throw new Error(NO_AUDIO_STREAM_ERROR);
  }

  const adapted: string[] = [];
  for (let i = 0; i < args.length; i++) {
    const token = args[i];
    if (AUDIO_OPTION_FLAGS_WITH_VALUE.has(token)) {
      // Skip both the flag and its value
      i++;
      continue;
    }
    adapted.push(token);
  }

  if (!adapted.includes('-an') && adapted.length > 0) {
    adapted.splice(adapted.length - 1, 0, '-an');
  }

  return adapted;
}

/**
 * Extracts the virtual output filename from an FFmpeg argument array (last argument),
 * falling back to `fallback` if `args` is empty.
 */
export function resolveVirtualOutputFileName(args: string[], fallback: string): string {
  if (args.length === 0) return fallback;
  const last = args[args.length - 1];
  if (!last || last.startsWith('-')) return fallback;
  // Image sequence patterns like `frame_%04d.png` expand at runtime (e.g. `frame_0001.png`)
  if (/%\d*d/.test(last)) return fallback;
  return last;
}
