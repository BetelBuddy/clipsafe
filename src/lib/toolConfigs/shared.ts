import type { ToolParam, ParamRecord, BuildArgsResult } from '@/components/tools/GenericFilterTool';
import { getVideoEncodeArgs, sanitizeColor } from '@/lib/ffmpegHelpers';

export const OUTPUT_FORMAT_PARAM: ToolParam = {
  id: 'format',
  label: 'Output Format',
  type: 'select',
  defaultValue: 'mp4',
  options: [
    { label: 'MP4 (H.264 — Best Compatibility)', value: 'mp4' },
    { label: 'WebM (VP8 — Web Optimized)', value: 'webm' },
    { label: 'MOV (QuickTime H.264)', value: 'mov' },
    { label: 'MKV (Matroska H.264)', value: 'mkv' },
  ],
};

export const QUALITY_CRF_PARAM: ToolParam = {
  id: 'crf',
  label: 'Quality (CRF — lower is sharper)',
  type: 'slider',
  defaultValue: 22,
  min: 14,
  max: 36,
  step: 1,
  unit: 'CRF',
};

export const PRESERVE_AUDIO_PARAM: ToolParam = {
  id: 'keepAudio',
  label: 'Preserve Audio Track',
  type: 'toggle',
  defaultValue: true,
};

export const FIT_MODE_PARAM: ToolParam = {
  id: 'fitMode',
  label: 'Scaling Mode',
  type: 'select',
  defaultValue: 'pad',
  options: [
    { label: 'Fit & Pad (No Cropping)', value: 'pad' },
    { label: 'Fill & Crop (No Borders)', value: 'crop' },
    { label: 'Stretch to Fill', value: 'stretch' },
  ],
};

export const COLOR_SELECT_OPTIONS = [
  { label: 'White', value: 'white' },
  { label: 'Yellow', value: 'yellow' },
  { label: 'Cyan', value: 'cyan' },
  { label: 'Red', value: 'red' },
  { label: 'Lime Green', value: '0x00FF66' },
  { label: 'Orange', value: '0xFF8800' },
  { label: 'Magenta', value: 'magenta' },
  { label: 'Black', value: 'black' },
];

export const POSITION_SELECT_OPTIONS = [
  { label: 'Bottom Center', value: 'bottom-center' },
  { label: 'Top Center', value: 'top-center' },
  { label: 'Center', value: 'center' },
  { label: 'Top Left', value: 'top-left' },
  { label: 'Top Right', value: 'top-right' },
  { label: 'Bottom Left', value: 'bottom-left' },
  { label: 'Bottom Right', value: 'bottom-right' },
];

export function positionToXY(pos: string, margin = 36): { x: string; y: string } {
  switch (pos) {
    case 'top-left': return { x: String(margin), y: String(margin) };
    case 'top-center': return { x: '(w-text_w)/2', y: String(margin) };
    case 'top-right': return { x: `w-text_w-${margin}`, y: String(margin) };
    case 'center': return { x: '(w-text_w)/2', y: '(h-text_h)/2' };
    case 'bottom-left': return { x: String(margin), y: `h-text_h-${margin}` };
    case 'bottom-right': return { x: `w-text_w-${margin}`, y: `h-text_h-${margin}` };
    case 'bottom-center':
    default:
      return { x: '(w-text_w)/2', y: `h-text_h-${margin}` };
  }
}

/**
 * Helper to build a standard single-input video filter command with safe even dimensions,
 * configurable format/CRF, and optional audio preservation.
 */
export function buildVideoFilterArgs(
  vf: string,
  p: ParamRecord,
  fallbackExt = 'mp4',
  opts?: { audioArgs?: string[]; prefix?: string; extraInputs?: string[]; filterComplex?: boolean }
): BuildArgsResult {
  const format = typeof p.format === 'string' && p.format ? p.format : (['mp4', 'webm', 'mov', 'mkv'].includes(fallbackExt) ? fallbackExt : 'mp4');
  const crf = typeof p.crf === 'number' ? p.crf : 22;
  const keepAudio = p.keepAudio !== undefined ? Boolean(p.keepAudio) : true;
  const enc = getVideoEncodeArgs(format, crf, 'fast', keepAudio);
  const outName = `${opts?.prefix || 'output'}.${enc.ext}`;

  const args: string[] = ['-i', 'input'];
  if (opts?.extraInputs) {
    for (const inp of opts.extraInputs) {
      args.push('-i', inp);
    }
  }

  if (opts?.filterComplex) {
    args.push('-filter_complex', vf);
  } else {
    args.push('-vf', vf);
  }

  if (opts?.audioArgs && keepAudio) {
    args.push(...opts.audioArgs);
    // Include video encode args without -c:a since custom audio args are provided
    const vOnly = getVideoEncodeArgs(format, crf, 'fast', false).args.filter((a) => a !== '-an');
    args.push(...vOnly, '-c:a', enc.ext === 'webm' ? 'libvorbis' : 'aac');
  } else {
    args.push(...enc.args);
  }

  args.push('-y', outName);
  return { args, outputFileName: outName };
}

/**
 * Helper for audio-only filter commands that preserve video stream via `-c:v copy`.
 */
export function buildAudioFilterArgs(
  af: string,
  p: ParamRecord,
  inputExt = 'mp4',
  prefix = 'output'
): BuildArgsResult {
  const safeExt = ['mp4', 'mov', 'mkv', 'webm'].includes(inputExt.toLowerCase()) ? inputExt.toLowerCase() : 'mp4';
  const bitrate = typeof p.bitrate === 'string' ? p.bitrate : '192k';
  const acodec = safeExt === 'webm' ? 'libvorbis' : 'aac';
  const outName = `${prefix}.${safeExt}`;
  return {
    args: ['-i', 'input', '-af', af, '-c:v', 'copy', '-c:a', acodec, '-b:a', bitrate, '-y', outName],
    outputFileName: outName,
  };
}

export function hexToCss(color: string): string {
  const clean = sanitizeColor(color, 'white').split('@')[0];
  if (clean.startsWith('0x')) return `#${clean.slice(2)}`;
  return clean;
}
