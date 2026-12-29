export type FFmpegErrorCategory = 'network' | 'memory' | 'codec' | 'filter' | 'audio' | 'params' | 'unknown';

export interface ClassifiedFFmpegError {
  category: FFmpegErrorCategory;
  title: string;
  message: string;
  suggestion: string;
  technicalLogs: string[];
  rawError: string;
  timestamp: number;
}

export class JobCancelledError extends Error {
  readonly isJobCancelled = true;

  constructor(message = 'Job was cancelled by user') {
    super(message);
    this.name = 'JobCancelledError';
  }
}

export function isJobCancelledError(error: unknown): boolean {
  if (error instanceof JobCancelledError) return true;
  if (error && typeof error === 'object') {
    const maybe = error as { isJobCancelled?: boolean; name?: string; message?: string };
    if (maybe.isJobCancelled === true) return true;
    if (maybe.name === 'AbortError' || maybe.name === 'JobCancelledError') return true;
    if (typeof maybe.message === 'string' && /called FFmpeg\.terminate\(\)/i.test(maybe.message)) {
      return true;
    }
  }
  return false;
}

function extractErrorMessage(error: unknown): string {
  if (error instanceof Error) {
    return error.message || error.name || 'Unknown error';
  }
  if (typeof error === 'string') {
    return error;
  }
  try {
    return JSON.stringify(error);
  } catch {
    return String(error);
  }
}

const NETWORK_PATTERNS = [
  /failed to fetch/i,
  /networkerror/i,
  /network request failed/i,
  /err_internet_disconnected/i,
  /err_blocked_by_client/i,
  /err_connection/i,
  /err_name_not_resolved/i,
  /load failed/i,
  /tobloburl/i,
  /ffmpeg-core\.(js|wasm)/i,
  /http\s*(4\d\d|5\d\d)/i,
  /status\s*(4\d\d|5\d\d)/i,
  /timed?\s*out/i,
  /cors/i,
  /offline/i,
];

const MEMORY_PATTERNS = [
  /out of memory/i,
  /\boom\b/i,
  /cannot enlarge memory/i,
  /arraybuffer allocation failed/i,
  /allocating webassembly memory/i,
  /memory access out of bounds/i,
  /wasm memory/i,
  /rangeerror/i,
  /\benomem\b/i,
  /cannot allocate memory/i,
  /allocation failed/i,
  /maximum call stack/i,
];

const FILTER_PATTERNS = [
  /no such filter/i,
  /invalid filter/i,
  /error initializing filter/i,
  /filtergraph/i,
  /unable to parse graph/i,
  /error reinitializing filters/i,
  /failed to configure (input|output) pad/i,
  /error parsing filterchain/i,
  /invalid too big or non positive size/i,
  /width not divisible by 2/i,
  /height not divisible by 2/i,
  /avfilter/i,
  /option not found/i,
];

const AUDIO_PATTERNS = [
  /has no audio track/i,
  /no audio stream/i,
  /stream specifier :a/i,
  /stream map .*0:a.* matches no streams/i,
  /matches no streams.*audio/i,
  /audio stream not found/i,
];

const PARAMS_PATTERNS = [
  /start time cannot be negative/i,
  /end time must be greater than start time/i,
  /start time .* must be less than/i,
  /invalid audio speed multiplier/i,
  /invalid parameter/i,
  /value .* out of range/i,
  /invalid duration/i,
];

const CODEC_PATTERNS = [
  /unknown encoder/i,
  /unknown decoder/i,
  /invalid data found when processing input/i,
  /moov atom not found/i,
  /could not find tag for codec/i,
  /unsupported codec/i,
  /encoder .* not found/i,
  /decoder .* not found/i,
  /does not contain any stream/i,
  /output file does not contain/i,
  /could not write header/i,
  /invalid pixel format/i,
  /incompatible pixel format/i,
  /unable to find a suitable output format/i,
  /invalid argument/i,
];

function matchesAny(text: string, patterns: RegExp[]): boolean {
  return patterns.some((pattern) => pattern.test(text));
}

export function classifyFFmpegError(
  error: unknown,
  logs: string[] = [],
  context: 'load' | 'job' = 'job'
): ClassifiedFFmpegError {
  const rawError = extractErrorMessage(error).trim() || 'Unknown FFmpeg error';
  const recentLogs = logs
    .map((line) => line.trim())
    .filter((line) => line.length > 0)
    .slice(-25);

  const combined = `${rawError}\n${recentLogs.join('\n')}`;

  const technicalLogs = [...recentLogs];
  if (rawError && !technicalLogs.some((line) => line.includes(rawError))) {
    technicalLogs.push(rawError);
  }

  let category: FFmpegErrorCategory = 'unknown';

  if (matchesAny(combined, MEMORY_PATTERNS)) {
    category = 'memory';
  } else if (context === 'load' || matchesAny(combined, NETWORK_PATTERNS)) {
    category = 'network';
  } else if (matchesAny(combined, AUDIO_PATTERNS)) {
    category = 'audio';
  } else if (matchesAny(combined, PARAMS_PATTERNS)) {
    category = 'params';
  } else if (matchesAny(combined, FILTER_PATTERNS)) {
    category = 'filter';
  } else if (matchesAny(combined, CODEC_PATTERNS)) {
    category = 'codec';
  }

  const metadata: Record<FFmpegErrorCategory, { title: string; message: string; suggestion: string }> = {
    network: {
      title: 'Video engine failed to load',
      message: 'Could not download or initialize the browser WebAssembly video engine.',
      suggestion: 'Check your internet connection or refresh the page, then click Retry.',
    },
    memory: {
      title: 'Browser memory limit reached',
      message: 'The browser ran out of WebAssembly memory while processing this video.',
      suggestion: 'Try lowering Resolution to 720p or choosing Medium quality, then retry.',
    },
    audio: {
      title: 'Missing audio track',
      message: 'This input file does not contain an audio stream required by the selected operation.',
      suggestion: 'Upload a video or audio file with an audio track, or choose a video-only tool.',
    },
    params: {
      title: 'Invalid tool parameters',
      message: 'One or more parameter values are out of range or incompatible with this clip.',
      suggestion: 'Review your time range, dimensions, or speed settings, or click Reset Defaults and retry.',
    },
    codec: {
      title: 'Unsupported codec or container format',
      message: 'FFmpeg could not decode the input file or write the selected output format.',
      suggestion: 'Try switching the output format to MP4, disabling fast stream copy, or re-encoding the source clip.',
    },
    filter: {
      title: 'Video filter configuration failed',
      message: 'One of the video or audio filter settings could not be applied to this clip.',
      suggestion: 'Adjust your filter, resize, or caption settings (such as using even dimensions) and retry.',
    },
    unknown: {
      title: 'Video processing failed',
      message: 'The video engine encountered an unexpected error while processing your file.',
      suggestion: 'Try adjusting your settings or testing with a shorter clip, then retry.',
    },
  };

  const info = metadata[category];

  return {
    category,
    title: info.title,
    message: info.message,
    suggestion: info.suggestion,
    technicalLogs,
    rawError,
    timestamp: Date.now(),
  };
}
