import type { FilterToolConfig } from '../GenericFilterTool';

/**
 * Builds FFmpeg arguments to scale a video while preserving aspect ratio
 * and pad it to exact target dimensions with black bars.
 */
export function buildScalePadArgs(width: number, height: number): FilterToolConfig['buildArgs'] {
  const filter = `scale=${width}:${height}:force_original_aspect_ratio=decrease,pad=${width}:${height}:(ow-iw)/2:(oh-ih)/2:black`;
  return (_p, ext) => ({
    args: ['-i', 'input', '-vf', filter, '-c:a', 'copy', `output.${ext}`],
    outputFileName: `output.${ext}`,
  });
}

/**
 * Builds FFmpeg arguments to center-crop a video to a target `width:height` aspect ratio
 * supplied via `p.ratio` (e.g. `'9:16'`, `'1:1'`, `'16:9'`).
 */
export const buildAspectRatioCropArgs: FilterToolConfig['buildArgs'] = (p, ext) => {
  const [rw, rh] = String(p.ratio).split(':').map(Number);
  return {
    args: ['-i', 'input', '-vf', `crop='min(iw,ih*${rw}/${rh})':'min(ih,iw*${rh}/${rw})'`, '-c:a', 'copy', `output.${ext}`],
    outputFileName: `output.${ext}`,
  };
};
