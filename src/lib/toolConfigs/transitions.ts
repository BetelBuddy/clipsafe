import type { FilterToolConfig } from '@/components/tools/GenericFilterTool';
import { ensureEven, sanitizeColor } from '@/lib/ffmpegHelpers';
import { buildVideoFilterArgs, OUTPUT_FORMAT_PARAM, QUALITY_CRF_PARAM } from './shared';

interface TransitionSpec {
  key: string;
  id: string;
  title: string;
  description: string;
  xfadeType: string;
  singleMode: 'fade-black' | 'fade-white' | 'zoom-in' | 'zoom-out' | 'spin' | 'slide-left' | 'slide-right' | 'slide-up' | 'slide-down' | 'wipe-left' | 'wipe-right' | 'circle' | 'glitch' | 'burn' | 'blur';
}

const TRANSITION_SPECS: TransitionSpec[] = [
  { key: 'FadeBlackTransitionTool', id: 'fade-black-transition', title: 'Fade Black Transition', description: 'Smoothly transition through black between two clips, or fade-in/out a single clip.', xfadeType: 'fadeblack', singleMode: 'fade-black' },
  { key: 'FadeWhiteTransitionTool', id: 'fade-white-transition', title: 'Fade White Transition', description: 'Flash-cut fade through white between two clips, or white intro/outro on one clip.', xfadeType: 'fadewhite', singleMode: 'fade-white' },
  { key: 'CrossZoomTransitionTool', id: 'cross-zoom-transition', title: 'Cross Zoom Transition', description: 'Dynamic zoom-in cross transition between two clips or animated zoom intro.', xfadeType: 'zoomin', singleMode: 'zoom-in' },
  { key: 'Spin360TransitionTool', id: 'spin-360-transition', title: 'Spin 360 Transition', description: 'Radial / rotational spin transition between two clips or dynamic spin-in.', xfadeType: 'radial', singleMode: 'spin' },
  { key: 'SlideLeftTransitionTool', id: 'slide-left-transition', title: 'Slide Left Transition', description: 'Slide Clip 2 in from the right over Clip 1 (or animated slide-left reveal).', xfadeType: 'slideleft', singleMode: 'slide-left' },
  { key: 'SlideRightTransitionTool', id: 'slide-right-transition', title: 'Slide Right Transition', description: 'Slide Clip 2 in from the left over Clip 1 (or animated slide-right reveal).', xfadeType: 'slideright', singleMode: 'slide-right' },
  { key: 'SlideUpTransitionTool', id: 'slide-up-transition', title: 'Slide Up Transition', description: 'Slide Clip 2 upward over Clip 1 (or animated slide-up reveal).', xfadeType: 'slideup', singleMode: 'slide-up' },
  { key: 'SlideDownTransitionTool', id: 'slide-down-transition', title: 'Slide Down Transition', description: 'Slide Clip 2 downward over Clip 1 (or animated slide-down reveal).', xfadeType: 'slidedown', singleMode: 'slide-down' },
  { key: 'PushTransitionTool', id: 'push-transition', title: 'Push Transition', description: 'Smooth directional push transition between two clips.', xfadeType: 'smoothleft', singleMode: 'slide-left' },
  { key: 'WipeLeftTransitionTool', id: 'wipe-left-transition', title: 'Wipe Left Transition', description: 'Clean horizontal wipe-left transition between two clips.', xfadeType: 'wipeleft', singleMode: 'wipe-left' },
  { key: 'WipeRightTransitionTool', id: 'wipe-right-transition', title: 'Wipe Right Transition', description: 'Clean horizontal wipe-right transition between two clips.', xfadeType: 'wiperight', singleMode: 'wipe-right' },
  { key: 'CircleWipeTransitionTool', id: 'circle-wipe-transition', title: 'Circle Wipe Transition', description: 'Circular iris wipe transition between two clips.', xfadeType: 'circleopen', singleMode: 'circle' },
  { key: 'ClockWipeTransitionTool', id: 'clock-wipe-transition', title: 'Clock Wipe Transition', description: 'Radial clock-sweep transition between two clips.', xfadeType: 'radial', singleMode: 'spin' },
  { key: 'IrisInTransitionTool', id: 'iris-in-transition', title: 'Iris In Transition', description: 'Expanding circular iris reveal transition.', xfadeType: 'circleopen', singleMode: 'circle' },
  { key: 'IrisOutTransitionTool', id: 'iris-out-transition', title: 'Iris Out Transition', description: 'Closing circular iris transition.', xfadeType: 'circleclose', singleMode: 'circle' },
  { key: 'FilmBurnTransitionTool', id: 'film-burn-transition', title: 'Film Burn Transition', description: 'Warm overexposed film-burn flash transition between clips.', xfadeType: 'fadegrays', singleMode: 'burn' },
  { key: 'GlitchTransitionTool', id: 'glitch-transition', title: 'Glitch Transition', description: 'Digital pixelize & RGB glitch transition between clips.', xfadeType: 'pixelize', singleMode: 'glitch' },
  { key: 'WhipPanTransitionTool', id: 'whip-pan-transition', title: 'Whip Pan Transition', description: 'High-speed horizontal blur whip-pan transition.', xfadeType: 'hblur', singleMode: 'blur' },
  { key: 'ZoomInTransitionTool', id: 'zoom-in-transition', title: 'Zoom In Transition', description: 'Punchy zoom-in transition between two clips or animated zoom-in intro.', xfadeType: 'zoomin', singleMode: 'zoom-in' },
  { key: 'ZoomOutTransitionTool', id: 'zoom-out-transition', title: 'Zoom Out Transition', description: 'Smooth zoom-out dissolve transition between two clips or animated zoom-out.', xfadeType: 'squeezeh', singleMode: 'zoom-out' },
];

function makeTransitionConfig(spec: TransitionSpec): FilterToolConfig {
  return {
    id: spec.id,
    title: spec.title,
    description: spec.description,
    badge: '2-Clip xfade',
    multiInput: {
      label: 'Second Video Clip (Optional for 2-Clip Transition)',
      description: 'Add a 2nd clip to apply a true FFmpeg xfade transition between Clip 1 and Clip 2. Without a 2nd clip, applies an animated intro/outro transition.',
      accept: 'video/*',
      minExtra: 0,
      maxExtra: 1,
    },
    params: [
      { id: 'duration', label: 'Transition Duration', type: 'slider', defaultValue: 1.0, min: 0.3, max: 4.0, step: 0.1, unit: 's' },
      { id: 'offset', label: 'Transition Start Time (2-Clip)', type: 'number', defaultValue: 3, min: 0.2, max: 3600, step: 0.1, unit: 's', description: 'Timestamp in Clip 1 where Clip 2 begins transitioning in.' },
      { id: 'resolution', label: 'Output Resolution', type: 'select', defaultValue: '1280x720', options: [
        { label: '720p HD (1280×720)', value: '1280x720' },
        { label: '1080p Full HD (1920×1080)', value: '1920x1080' },
        { label: 'Vertical 9:16 (720×1280)', value: '720x1280' },
      ] },
      { id: 'bgColor', label: 'Canvas / Intro Color', type: 'color', defaultValue: '#000000' },
      QUALITY_CRF_PARAM,
      OUTPUT_FORMAT_PARAM,
    ],
    presets: [
      { label: 'Snappy (0.5s)', values: { duration: 0.5 } },
      { label: 'Standard (1.0s)', values: { duration: 1.0 } },
      { label: 'Cinematic (2.0s)', values: { duration: 2.0 } },
    ],
    buildArgs: (p, ext, ctx) => {
      const d = Math.max(0.2, Number(p.duration) || 1.0);
      const [rw, rh] = String(p.resolution || '1280x720').split('x').map((n) => ensureEven(Number(n), 320));
      const bg = sanitizeColor(String(p.bgColor), 'black');
      const hasSecond = (ctx?.extraVideoCount || 0) > 0 && (ctx?.extraVideoNames?.length || 0) > 0;

      if (hasSecond) {
        const secondName = ctx!.extraVideoNames![0];
        const offset = Math.max(0.1, Math.min(Number(p.offset) || 3, Math.max(0.5, (ctx?.duration || 10) - d)));
        const scale = `scale=${rw}:${rh}:force_original_aspect_ratio=decrease,pad=${rw}:${rh}:(ow-iw)/2:(oh-ih)/2:${bg},setsar=1,fps=30,format=yuv420p`;
        const fc = `[0:v]${scale}[v0];[1:v]${scale}[v1];[v0][v1]xfade=transition=${spec.xfadeType}:duration=${d}:offset=${offset}[v]`;
        const res = buildVideoFilterArgs(fc, { ...p, keepAudio: false }, ext, {
          extraInputs: [secondName],
          filterComplex: true,
          prefix: spec.id,
        });
        const idx = res.args.indexOf('-c:v');
        if (idx !== -1) res.args.splice(idx, 0, '-map', '[v]');
        return res;
      }

      // Single-clip real animated transition (uses xfade from a solid color card into the video!)
      const cardColor = spec.singleMode === 'fade-white' ? 'white' : bg;
      const scale = `scale=${rw}:${rh}:force_original_aspect_ratio=decrease,pad=${rw}:${rh}:(ow-iw)/2:(oh-ih)/2:${bg},setsar=1,fps=30,format=yuv420p`;
      const cardDur = (d + 0.1).toFixed(2);
      const fc = `color=c=${cardColor}:s=${rw}x${rh}:r=30:d=${cardDur},format=yuv420p[bg];[0:v]${scale}[v0];[bg][v0]xfade=transition=${spec.xfadeType}:duration=${d}:offset=0.05[v]`;
      const res = buildVideoFilterArgs(fc, { ...p, keepAudio: true }, ext, {
        filterComplex: true,
        prefix: spec.id,
      });
      const idx = res.args.indexOf('-c:v');
      if (idx !== -1) res.args.splice(idx, 0, '-map', '[v]', '-map', '0:a?');
      return res;
    },
  };
}

export const TRANSITIONS_CONFIGS: Record<string, FilterToolConfig> = Object.fromEntries(
  TRANSITION_SPECS.map((spec) => [spec.key, makeTransitionConfig(spec)])
);
