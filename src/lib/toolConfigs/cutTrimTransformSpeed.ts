import type { FilterToolConfig, ToolPreset } from '@/components/tools/GenericFilterTool';
import {
  buildAtempoChain,
  buildFitScaleFilter,
  ensureEven,
  parseSceneDetectLogs,
  sanitizeColor,
  validateTimeRange,
} from '@/lib/ffmpegHelpers';
import { buildAtempoFilterChain, formatCompactDuration } from '@/lib/speedUtils';
import {
  CROP_ASPECT_PRESETS,
  computeCenteredAspectCrop,
  formatCropLiveStatus,
} from '@/lib/cropPresets';
import {
  buildVideoFilterArgs,
  OUTPUT_FORMAT_PARAM,
  QUALITY_CRF_PARAM,
} from './shared';
import {
  BLUR_BG_STRENGTH_PARAM,
  buildBlurPadFilter,
  clampNum,
  EVEN_SCALE_FILTER,
  FIT_MODE_WITH_BLUR_PARAM,
  sanitizeOption,
  withEvenDimensions,
} from './videoFilterHelpers';

const REMOVE_SILENCE_PROFILE_LABELS: ReadonlyMap<string, string> = new Map<string, string>([
  ['jumpcut', 'YouTube Jump-Cut'],
  ['podcast', 'Podcast Tight'],
  ['natural', 'Natural Speech'],
  ['gentle', 'Gentle Dead Air'],
]);

const SCENE_DETECT_MODE_LABELS: ReadonlyMap<string, string> = new Map<string, string>([
  ['analyze', 'Timestamp Report (JSON)'],
  ['keyframes', 'Keyframe Storyboard (ZIP)'],
]);

const SCENE_DETECT_SENSITIVITY_LABELS: ReadonlyMap<string, string> = new Map<string, string>([
  ['sensitive', 'Sensitive Cuts'],
  ['standard', 'Standard Cuts'],
  ['major', 'Major Scenes Only'],
]);

const FADE_TO_BLACK_STYLE_LABELS: ReadonlyMap<string, string> = new Map<string, string>([
  ['quick', 'Quick Black'],
  ['cinema', 'Cinema Black'],
  ['white', 'Dreamy White'],
  ['slow', 'Slow Fade'],
]);

const EXTRACT_SEGMENT_MODE_LABELS: ReadonlyMap<string, string> = new Map<string, string>([
  ['copy', 'Lossless Stream Copy'],
  ['reencode', 'Frame-Accurate Re-encode'],
]);

const FLIP_DIRECTION_LABELS: ReadonlyMap<string, string> = new Map<string, string>([
  ['hflip', 'Horizontal Mirror (L↔R)'],
  ['vflip', 'Vertical Flip (Upside Down)'],
  ['hflip,vflip', '180° Both Axes (H+V)'],
]);

const PAD_BG_MODE_LABELS: ReadonlyMap<string, string> = new Map<string, string>([
  ['solid', 'Solid Bars'],
  ['blur', 'Blurred Video BG'],
]);

const FIT_CANVAS_MODE_LABELS: ReadonlyMap<string, string> = new Map<string, string>([
  ['pad', 'Solid Pad'],
  ['blur-pad', 'Blurred Video BG'],
  ['crop', 'Center Crop'],
  ['stretch', 'Stretch Fill'],
]);

const LENS_PROFILE_LABELS: ReadonlyMap<string, string> = new Map<string, string>([
  ['barrel', 'Barrel Defish'],
  ['pincushion', 'Pincushion Fix'],
  ['neutral', 'Neutral Geometry'],
]);

const ASPECT_RATIO_DIM_MAP: ReadonlyMap<string, readonly [number, number]> = new Map<
  string,
  readonly [number, number]
>([
  ['16:9', [1920, 1080]],
  ['9:16', [1080, 1920]],
  ['1:1', [1080, 1080]],
  ['4:5', [1080, 1350]],
  ['4:3', [1440, 1080]],
  ['21:9', [2560, 1080]],
]);

const ASPECT_RATIO_LABELS: ReadonlyMap<string, string> = new Map<string, string>([
  ['16:9', '16:9 Widescreen (1920×1080)'],
  ['9:16', '9:16 Vertical (1080×1920)'],
  ['1:1', '1:1 Square (1080×1080)'],
  ['4:5', '4:5 Portrait (1080×1350)'],
  ['4:3', '4:3 Classic (1440×1080)'],
  ['21:9', '21:9 Ultrawide (2560×1080)'],
]);

const STEP_PRINT_STYLE_LABELS: ReadonlyMap<string, string> = new Map<string, string>([
  ['subtle', 'Subtle Cinema'],
  ['stop-motion', 'Stop Motion'],
  ['strobe', 'Heavy Strobe'],
]);

const STEP_PRINT_TIMING_LABELS: ReadonlyMap<string, string> = new Map<string, string>([
  ['hold', 'Hold Duration'],
  ['fast', 'Condensed Fast-Cut'],
]);

const SLOW_MOTION_SPEED_TIER_LABELS: ReadonlyMap<string, string> = new Map<string, string>([
  ['0.25', 'Dramatic 4× Slow'],
  ['0.5', 'Cinematic 2× Slow'],
  ['0.75', 'Gentle Slow'],
]);

const SLOW_MOTION_AUDIO_LABELS: ReadonlyMap<string, string> = new Map<string, string>([
  ['keep', 'pitch-preserved audio'],
  ['mute', 'muted'],
]);

const TIMELAPSE_SPEED_TIER_LABELS: ReadonlyMap<string, string> = new Map<string, string>([
  ['4', 'Smooth Fast'],
  ['8', 'Cinematic Lapse'],
  ['16', 'Hyperlapse'],
  ['32', 'Cloud / Sunset'],
]);

const TIMELAPSE_AUDIO_LABELS: ReadonlyMap<string, string> = new Map<string, string>([
  ['keep', 'sped-up audio'],
  ['mute', 'muted'],
]);

const SCALE_2X_FACTOR_MAP: ReadonlyMap<string, number> = new Map<string, number>([
  ['1.5', 1.5],
  ['2', 2],
  ['3', 3],
]);

const SCALE_2X_ALGORITHM_LABELS: ReadonlyMap<string, string> = new Map<string, string>([
  ['lanczos', 'Lanczos'],
  ['bicubic', 'Bicubic'],
  ['spline', 'Spline'],
]);

const FREEZE_FRAME_FPS_MAP: ReadonlyMap<string, number> = new Map<string, number>([
  ['24', 24],
  ['30', 30],
  ['60', 60],
]);

const BOOMERANG_CYCLE_UNIT_LABELS: ReadonlyMap<number, string> = new Map<number, string>([
  [1, 'cycle'],
  [2, 'cycles'],
  [3, 'cycles'],
  [4, 'cycles'],
  [5, 'cycles'],
]);

const BOOMERANG_PACE_LABELS: ReadonlyMap<string, string> = new Map<string, string>([
  ['dream', 'Dreamy Slow-Mo'],
  ['natural', 'Natural Flow'],
  ['snappy', 'Snappy Social'],
  ['hyper', 'Hyper Bounce'],
]);

const KEN_BURNS_DIRECTION_LABELS: ReadonlyMap<string, string> = new Map<string, string>([
  ['zoom-in', 'Slow Zoom In'],
  ['zoom-out', 'Slow Zoom Out'],
  ['pan-right', 'Pan Left → Right'],
  ['pan-left', 'Pan Right → Left'],
]);

const KEN_BURNS_RESOLUTION_LABELS: ReadonlyMap<string, string> = new Map<string, string>([
  ['1280x720', '1280×720 HD'],
  ['1920x1080', '1920×1080 Full HD'],
  ['1080x1080', '1080×1080 Square'],
  ['1080x1920', '1080×1920 Vertical 9:16'],
]);

const ROTATE_ANGLE_LABELS: ReadonlyMap<string, string> = new Map<string, string>([
  ['90', 'Rotate 90° Clockwise'],
  ['270', 'Rotate 90° Counter-Clockwise'],
  ['180', 'Rotate 180° Upside Down'],
  ['hflip', 'Flip Horizontal (Mirror)'],
]);

function freezeToolPresets(presets: ReadonlyArray<ToolPreset>): ToolPreset[] {
  return Object.freeze(
    presets.map((preset) =>
      Object.freeze({
        ...preset,
        values: Object.freeze({ ...preset.values }),
      }),
    ),
  ) as unknown as ToolPreset[];
}

export const CUT_TRIM_TRANSFORM_SPEED_CONFIGS: Record<string, FilterToolConfig> = {
  // ==================== CUT & TRIM ====================
  RemoveSilenceTool: {
    id: 'remove-silence',
    title: 'Remove Silence',
    description: 'Automatically trim silent segments from audio/video based on dB threshold and minimum silence duration.',
    params: [
      { id: 'threshold', label: 'Silence Threshold', type: 'slider', defaultValue: -35, min: -60, max: -10, step: 1, unit: 'dB' },
      { id: 'minDuration', label: 'Min Silence Duration', type: 'slider', defaultValue: 0.6, min: 0.1, max: 5, step: 0.1, unit: 's' },
      { id: 'trimStart', label: 'Trim Leading Silence', type: 'toggle', defaultValue: true },
      QUALITY_CRF_PARAM,
      OUTPUT_FORMAT_PARAM,
    ],
    presets: freezeToolPresets([
      {
        label: 'Podcast Tight (-32 dB)',
        description: 'Removes pauses over 0.4s below -32 dB including leading dead air',
        values: { threshold: -32, minDuration: 0.4, trimStart: true },
      },
      {
        label: 'Natural Speech (-38 dB)',
        description: 'Preserves conversational breath pauses while trimming dead gaps over 0.8s',
        values: { threshold: -38, minDuration: 0.8, trimStart: true },
      },
      {
        label: 'YouTube Jump-Cut (-30 dB)',
        description: 'Fast-paced creator jump-cut trimming pauses over 0.3s below -30 dB',
        values: { threshold: -30, minDuration: 0.3, trimStart: true },
      },
      {
        label: 'Gentle Dead Air (-45 dB)',
        description: 'Only removes extended silence over 1.5s below -45 dB without trimming intro',
        values: { threshold: -45, minDuration: 1.5, trimStart: false },
      },
    ]),
    getLiveStatus: (p) => {
      const thresholdDb = Math.round(clampNum(p.threshold, -35, -60, -10, 0));
      const minDur = clampNum(p.minDuration, 0.6, 0.1, 5, 1);
      const profileKey =
        thresholdDb >= -30 && minDur <= 0.35
          ? 'jumpcut'
          : thresholdDb >= -34 && minDur <= 0.5
            ? 'podcast'
            : thresholdDb <= -43 || minDur >= 1.2
              ? 'gentle'
              : 'natural';
      const profileLabel = REMOVE_SILENCE_PROFILE_LABELS.get(profileKey) ?? 'Natural Speech';
      const leadLabel = p.trimStart ? 'Trim Lead' : 'Keep Lead';
      return `Remove Silence · ${profileLabel} · ${thresholdDb} dB · ≥${minDur.toFixed(1)}s · ${leadLabel}`;
    },
    buildArgs: (p, ext) => {
      const startPart = p.trimStart ? `start_periods=1:start_duration=${p.minDuration}:start_threshold=${p.threshold}dB:` : '';
      const af = `silenceremove=${startPart}stop_periods=-1:stop_duration=${p.minDuration}:stop_threshold=${p.threshold}dB`;
      return buildVideoFilterArgs('scale=trunc(iw/2)*2:trunc(ih/2)*2', p, ext, {
        audioArgs: ['-af', af],
        prefix: 'no_silence',
      });
    },
  },

  SceneDetectTool: {
    id: 'scene-detect',
    title: 'Scene Detect',
    description: 'Analyze video to detect exact scene cut timestamps and frame numbers using FFmpeg scene-change scoring.',
    badge: 'Analyzer',
    actionLabel: 'Detect Scenes',
    params: [
      { id: 'threshold', label: 'Scene Change Sensitivity', type: 'slider', defaultValue: 0.35, min: 0.1, max: 0.8, step: 0.05, description: 'Lower detects more subtle cuts; higher detects only hard cuts.' },
      { id: 'exportMode', label: 'Output Mode', type: 'select', defaultValue: 'analyze', options: [
        { label: 'Analyze & List Timestamps (Fast)', value: 'analyze' },
        { label: 'Extract Scene Keyframes (ZIP)', value: 'keyframes' },
      ] },
      { id: 'thumbWidth', label: 'Keyframe Width (ZIP mode)', type: 'slider', defaultValue: 640, min: 320, max: 1920, step: 80, unit: 'px' },
    ],
    presets: freezeToolPresets([
      {
        label: 'Sensitive Cuts (0.20)',
        description: 'Detects subtle camera cuts and B-roll transitions at 0.20 threshold',
        values: { threshold: 0.2, exportMode: 'analyze', thumbWidth: 640 },
      },
      {
        label: 'Standard Cuts (0.35)',
        description: 'Balanced scene cut detection at 0.35 threshold for typical edits',
        values: { threshold: 0.35, exportMode: 'analyze', thumbWidth: 640 },
      },
      {
        label: 'Major Scenes Only (0.55)',
        description: 'Detects only hard scene transitions and chapter breaks at 0.55 threshold',
        values: { threshold: 0.55, exportMode: 'analyze', thumbWidth: 640 },
      },
      {
        label: 'HD Keyframe Storyboard (ZIP)',
        description: 'Extracts 1280px PNG scene keyframes into a downloadable ZIP archive',
        values: { threshold: 0.35, exportMode: 'keyframes', thumbWidth: 1280 },
      },
    ]),
    getLiveStatus: (p) => {
      const th = clampNum(p.threshold, 0.35, 0.1, 0.8, 2);
      const modeKey = String(p.exportMode ?? 'analyze');
      const modeLabel = SCENE_DETECT_MODE_LABELS.get(modeKey) ?? 'Timestamp Report (JSON)';
      const sensKey = th <= 0.25 ? 'sensitive' : th >= 0.5 ? 'major' : 'standard';
      const sensLabel = SCENE_DETECT_SENSITIVITY_LABELS.get(sensKey) ?? 'Standard Cuts';
      if (modeKey === 'keyframes') {
        const w = ensureEven(clampNum(p.thumbWidth, 640, 320, 1920, 0), 320);
        return `Scene Detect · ${sensLabel} (${th.toFixed(2)}) · ${modeLabel} · ${w}px`;
      }
      return `Scene Detect · ${sensLabel} (${th.toFixed(2)}) · ${modeLabel}`;
    },
    buildArgs: (p) => {
      const th = Number(p.threshold);
      if (p.exportMode === 'keyframes') {
        const w = ensureEven(Number(p.thumbWidth), 320);
        return {
          args: ['-i', 'input', '-vf', `select='gt(scene,${th})',scale=${w}:-2`, '-vsync', 'vfr', 'scene_%04d.png'],
          outputFileName: 'scene_keyframes.zip',
          outputPattern: { prefix: 'scene_', ext: 'png', maxPreviews: 12 },
        };
      }
      return {
        args: ['-i', 'input', '-vf', `select='gt(scene,${th})',showinfo`, '-f', 'null', '-'],
        outputFileName: 'scene_report.json',
        analyzeOnly: true,
      };
    },
    parseAnalysis: (logs, p, ctx) => {
      const scenes = parseSceneDetectLogs(logs);
      return {
        headline: `Detected ${scenes.length} Scene Change${scenes.length === 1 ? '' : 's'}`,
        metrics: [
          { label: 'Scene Cuts', value: String(scenes.length) },
          { label: 'Threshold', value: String(p.threshold) },
          { label: 'Video Duration', value: `${ctx.duration.toFixed(1)}s` },
          { label: 'Avg Scene Length', value: scenes.length > 0 ? `${(ctx.duration / (scenes.length + 1)).toFixed(1)}s` : `${ctx.duration.toFixed(1)}s` },
        ],
        columns: ['#', 'Frame', 'Timestamp (s)'],
        rows: scenes.map((s) => [s.index, s.frame, `${s.time.toFixed(3)}s`]),
        rawJson: { threshold: p.threshold, totalScenes: scenes.length, scenes },
      };
    },
  },

  FadeToBlackTool: {
    id: 'fade-to-black',
    title: 'Fade to Black',
    description: 'Smoothly fade video (and optionally audio) to a solid color at the end of your clip.',
    params: [
      { id: 'start', label: 'Fade Start Time', type: 'number', defaultValue: 5, min: 0, max: 3600, step: 0.1, unit: 's' },
      { id: 'duration', label: 'Fade Duration', type: 'slider', defaultValue: 2, min: 0.2, max: 10, step: 0.1, unit: 's' },
      { id: 'color', label: 'Fade Color', type: 'color', defaultValue: '#000000' },
      { id: 'fadeAudio', label: 'Also Fade Out Audio', type: 'toggle', defaultValue: true },
      QUALITY_CRF_PARAM,
      OUTPUT_FORMAT_PARAM,
    ],
    presets: freezeToolPresets([
      {
        label: 'Quick 1s Black',
        description: 'Snappy 1.0s fade to black with synchronized audio fade-out',
        values: { duration: 1, color: '#000000', fadeAudio: true },
      },
      {
        label: 'Cinema 2.5s Black',
        description: 'Theatrical 2.5s fade to black with smooth audio tail',
        values: { duration: 2.5, color: '#000000', fadeAudio: true },
      },
      {
        label: 'Dreamy White (2s)',
        description: 'Soft 2.0s fade to pure white for flashback or highlight endings',
        values: { duration: 2, color: '#ffffff', fadeAudio: true },
      },
      {
        label: 'Silent 4s Slow Fade',
        description: 'Extended 4.0s visual fade to black while keeping original audio level',
        values: { duration: 4, color: '#000000', fadeAudio: false },
      },
    ]),
    getLiveStatus: (p) => {
      const startSec = clampNum(p.start, 5, 0, 3600, 1);
      const durSec = clampNum(p.duration, 2, 0.2, 10, 1);
      const colorHex = sanitizeColor(String(p.color ?? '#000000'), '#000000').toLowerCase();
      const styleKey =
        colorHex === '#ffffff' || colorHex === '0xffffff' || colorHex === 'white'
          ? 'white'
          : durSec <= 1.2
            ? 'quick'
            : durSec >= 3.5
              ? 'slow'
              : 'cinema';
      const styleLabel = FADE_TO_BLACK_STYLE_LABELS.get(styleKey) ?? 'Cinema Black';
      const audioLabel = p.fadeAudio ? 'Audio Fade' : 'Audio Intact';
      return `Fade to Black · ${styleLabel} · Start ${startSec.toFixed(1)}s · ${durSec.toFixed(1)}s · ${audioLabel}`;
    },
    validate: (p) => (Number(p.start) < 0 ? 'Fade start time cannot be negative.' : null),
    buildArgs: (p, ext) => {
      const color = sanitizeColor(String(p.color), 'black');
      const vf = `fade=t=out:st=${p.start}:d=${p.duration}:color=${color}`;
      return buildVideoFilterArgs(vf, p, ext, {
        audioArgs: p.fadeAudio ? ['-af', `afade=t=out:st=${p.start}:d=${p.duration}`] : undefined,
        prefix: 'fade_out',
      });
    },
  },

  ExtractSegmentTool: {
    id: 'extract-segment',
    title: 'Extract Segment',
    description: 'Extract an exact time range from your video with optional lossless stream copy or frame-accurate re-encoding.',
    params: [
      { id: 'start', label: 'Start Time', type: 'number', defaultValue: 0, min: 0, max: 36000, step: 0.1, unit: 's' },
      { id: 'end', label: 'End Time', type: 'number', defaultValue: 10, min: 0.1, max: 36000, step: 0.1, unit: 's' },
      { id: 'mode', label: 'Cut Mode', type: 'select', defaultValue: 'copy', options: [
        { label: 'Stream Copy (Instant & Lossless)', value: 'copy' },
        { label: 'Re-encode (Frame-Accurate)', value: 'reencode' },
      ] },
      QUALITY_CRF_PARAM,
      OUTPUT_FORMAT_PARAM,
    ],
    presets: freezeToolPresets([
      {
        label: 'Quick 10s Intro (Copy)',
        description: 'Instant lossless stream-copy of the first 10 seconds',
        values: { start: 0, end: 10, mode: 'copy' },
      },
      {
        label: 'Social 30s Hook (Copy)',
        description: 'Lossless 30-second clip ready for Shorts, Reels, or TikTok',
        values: { start: 0, end: 30, mode: 'copy' },
      },
      {
        label: '60s Highlight (Copy)',
        description: 'Lossless 60-second highlight extract with zero re-encoding',
        values: { start: 0, end: 60, mode: 'copy' },
      },
      {
        label: 'Frame-Accurate 15s (Re-encode)',
        description: 'Exact frame-accurate 15-second cut via clean re-encoding',
        values: { start: 0, end: 15, mode: 'reencode' },
      },
    ]),
    getLiveStatus: (p) => {
      const startSec = clampNum(p.start, 0, 0, 36000, 1);
      const endSec = clampNum(p.end, 10, 0.1, 36000, 1);
      const durSec = Math.max(0, endSec - startSec);
      const modeKey = String(p.mode ?? 'copy');
      const modeLabel = EXTRACT_SEGMENT_MODE_LABELS.get(modeKey) ?? 'Lossless Stream Copy';
      return `Extract Segment · ${startSec.toFixed(1)}s → ${endSec.toFixed(1)}s (${durSec.toFixed(1)}s) · ${modeLabel}`;
    },
    validate: (p, ctx) => validateTimeRange(Number(p.start), Number(p.end), ctx.duration),
    buildArgs: (p, ext) => {
      const start = Math.max(0, Number(p.start));
      const dur = Math.max(0.1, Number(p.end) - start);
      if (p.mode === 'copy') {
        const safeExt = ['mp4', 'mov', 'mkv', 'webm'].includes(ext) ? ext : 'mp4';
        const outName = `segment.${safeExt}`;
        return {
          args: ['-ss', String(start), '-i', 'input', '-t', String(dur), '-c', 'copy', '-avoid_negative_ts', 'make_zero', '-y', outName],
          outputFileName: outName,
        };
      }
      const res = buildVideoFilterArgs('scale=trunc(iw/2)*2:trunc(ih/2)*2', p, ext, { prefix: 'segment' });
      return {
        args: ['-ss', String(start), '-t', String(dur), ...res.args],
        outputFileName: res.outputFileName,
      };
    },
  },

  // ==================== TRANSFORM ====================
  CropTool: {
    id: 'crop',
    title: 'Crop Video',
    description: 'Crop video to an exact rectangular region with aspect ratio presets, automatic bounds clamping, and even-pixel safety.',
    params: [
      { id: 'w', label: 'Crop Width', type: 'number', defaultValue: 640, min: 32, max: 3840, step: 2, unit: 'px' },
      { id: 'h', label: 'Crop Height', type: 'number', defaultValue: 480, min: 32, max: 2160, step: 2, unit: 'px' },
      { id: 'x', label: 'Offset X', type: 'number', defaultValue: 0, min: 0, max: 3840, step: 2, unit: 'px' },
      { id: 'y', label: 'Offset Y', type: 'number', defaultValue: 0, min: 0, max: 2160, step: 2, unit: 'px' },
      { id: 'center', label: 'Center Crop Automatically', type: 'toggle', defaultValue: false },
      QUALITY_CRF_PARAM,
      OUTPUT_FORMAT_PARAM,
    ],
    presets: CROP_ASPECT_PRESETS.map((preset) => ({
      label: preset.label,
      description: preset.description,
      values: computeCenteredAspectCrop(1280, 720, preset.ratioW, preset.ratioH),
      getValues: (ctx) => computeCenteredAspectCrop(ctx.width, ctx.height, preset.ratioW, preset.ratioH),
    })),
    getLiveStatus: (p, ctx) => formatCropLiveStatus(Number(p.w), Number(p.h), ctx.width, ctx.height),
    validate: (p) => (Number(p.w) < 32 || Number(p.h) < 32 ? 'Crop width and height must be at least 32px.' : null),
    buildArgs: (p, ext) => {
      const w = ensureEven(clampNum(p.w, 640, 32, 3840, 0), 32);
      const h = ensureEven(clampNum(p.h, 480, 32, 2160, 0), 32);
      const x = Math.round(clampNum(p.x, 0, 0, 3840, 0));
      const y = Math.round(clampNum(p.y, 0, 0, 2160, 0));
      const xExpr = p.center ? `(iw-ow)/2` : `min(${x}\\,max(0\\,iw-ow))`;
      const yExpr = p.center ? `(ih-oh)/2` : `min(${y}\\,max(0\\,ih-oh))`;
      const vf = withEvenDimensions(`crop=min(iw\\,${w}):min(ih\\,${h}):${xExpr}:${yExpr}`);
      return buildVideoFilterArgs(vf, p, ext, { prefix: 'cropped' });
    },
  },

  RotateTool: {
    id: 'rotate',
    title: 'Rotate Video',
    description: 'Rotate video by 90°, 180°, 270°, mirror horizontally, or apply any custom angle with configurable background fill.',
    params: [
      { id: 'angle', label: 'Rotation Preset', type: 'select', defaultValue: '90', options: [
        { label: '90° Clockwise', value: '90' },
        { label: '180° (Upside Down)', value: '180' },
        { label: '270° (90° Counter-Clockwise)', value: '270' },
        { label: 'Flip Horizontal (Mirror)', value: 'hflip' },
        { label: 'Custom Angle', value: 'custom' },
      ] },
      { id: 'customDeg', label: 'Custom Angle', type: 'slider', defaultValue: 15, min: -180, max: 180, step: 1, unit: '°' },
      { id: 'bgColor', label: 'Fill Color (Custom)', type: 'color', defaultValue: '#000000' },
      QUALITY_CRF_PARAM,
      OUTPUT_FORMAT_PARAM,
    ],
    presets: freezeToolPresets([
      {
        label: '90° Clockwise',
        description:
          'Rotate footage 90° clockwise to convert sideways portrait phone recordings into upright viewing orientation.',
        values: { angle: '90' },
      },
      {
        label: '90° Counter-Clockwise',
        description:
          'Rotate footage 90° counter-clockwise (270° CW) to fix left-tilted camera mounts and vertical action clips.',
        values: { angle: '270' },
      },
      {
        label: '180° Upside Down',
        description:
          'Invert upside-down ceiling, gimbal, or dashcam recordings by 180° while keeping original width and height.',
        values: { angle: '180' },
      },
      {
        label: 'Flip Horizontal',
        description:
          'Mirror footage left-to-right to correct inverted selfie cameras, front-facing webcams, and studio demonstrations.',
        values: { angle: 'hflip' },
      },
    ]),
    getLiveStatus: (p, ctx) => {
      const mode = sanitizeOption(p.angle, ['90', '180', '270', 'hflip', 'custom'] as const, '90');
      const hasDims = ctx.width > 0 && ctx.height > 0;
      if (mode === 'custom') {
        const deg = clampNum(p.customDeg, 15, -180, 180, 0);
        return `Custom rotation: ${deg}°${hasDims ? ` · Source: ${ctx.width}×${ctx.height}` : ''}`;
      }
      const angleLabel = ROTATE_ANGLE_LABELS.get(mode) ?? 'Rotate 90° Clockwise';
      const swapsDims = mode === '90' || mode === '270';
      const outDims = hasDims
        ? ` · Output: ${swapsDims ? `${ctx.height}×${ctx.width}` : `${ctx.width}×${ctx.height}`}`
        : '';
      return `${angleLabel}${outDims}`;
    },
    getPreviewStyle: (p) => {
      if (p.angle === 'hflip') {
        return { transform: 'scaleX(-1)' };
      }
      const deg = p.angle === 'custom' ? clampNum(p.customDeg, 15, -180, 180, 0) : clampNum(p.angle, 90, 0, 360, 0);
      return { transform: `rotate(${deg}deg)` };
    },
    buildArgs: (p, ext) => {
      const mode = sanitizeOption(p.angle, ['90', '180', '270', 'hflip', 'custom'] as const, '90');
      let vf = 'transpose=1';
      if (mode === '180') vf = 'transpose=2,transpose=2';
      else if (mode === '270') vf = 'transpose=2';
      else if (mode === 'hflip') vf = 'hflip';
      else if (mode === 'custom') {
        const bg = sanitizeColor(String(p.bgColor), 'black');
        const deg = clampNum(p.customDeg, 15, -180, 180, 1);
        vf = `rotate=${deg}*PI/180:fillcolor=${bg}`;
      }
      return buildVideoFilterArgs(withEvenDimensions(vf), p, ext, { prefix: 'rotated' });
    },
  },

  FlipTool: {
    id: 'flip',
    title: 'Flip Video',
    description: 'Flip video horizontally, vertically, or both simultaneously with instant live preview.',
    params: [
      { id: 'direction', label: 'Flip Direction', type: 'select', defaultValue: 'hflip', options: [
        { label: 'Horizontal (Mirror Left ↔ Right)', value: 'hflip' },
        { label: 'Vertical (Upside Down ↕)', value: 'vflip' },
        { label: 'Both Horizontal & Vertical', value: 'hflip,vflip' },
      ] },
      QUALITY_CRF_PARAM,
      OUTPUT_FORMAT_PARAM,
    ],
    presets: freezeToolPresets([
      {
        label: 'Mirror Horizontal (Selfie Fix)',
        description: 'Flips video left-to-right to correct front-camera mirrored footage',
        values: { direction: 'hflip', crf: 18 },
      },
      {
        label: 'Vertical Flip (Upside Down)',
        description: 'Flips video top-to-bottom for inverted camera mounts',
        values: { direction: 'vflip', crf: 18 },
      },
      {
        label: '180° Invert (Both Axes)',
        description: 'Mirrors both horizontally and vertically for full 180-degree inversion',
        values: { direction: 'hflip,vflip', crf: 18 },
      },
      {
        label: 'Compact Mirror (CRF 23)',
        description: 'Horizontal mirror with balanced CRF 23 web compression',
        values: { direction: 'hflip', crf: 23 },
      },
    ]),
    getLiveStatus: (p) => {
      const dirKey = String(p.direction ?? 'hflip');
      const dirLabel = FLIP_DIRECTION_LABELS.get(dirKey) ?? 'Horizontal Mirror (L↔R)';
      const crf = Math.round(clampNum(p.crf, 18, 14, 35, 0));
      return `Flip Video · ${dirLabel} · CRF ${crf}`;
    },
    getPreviewStyle: (p) => {
      if (p.direction === 'hflip') return { transform: 'scaleX(-1)' };
      if (p.direction === 'vflip') return { transform: 'scaleY(-1)' };
      return { transform: 'scale(-1, -1)' };
    },
    buildArgs: (p, ext) => {
      const dir = sanitizeOption(p.direction, ['hflip', 'vflip', 'hflip,vflip'] as const, 'hflip');
      return buildVideoFilterArgs(withEvenDimensions(dir), p, ext, { prefix: 'flipped' });
    },
  },

  PadTool: {
    id: 'pad',
    title: 'Pad / Letterbox',
    description: 'Add solid-color or blurred-background letterbox/pillarbox padding to fit exact canvas dimensions without distorting aspect ratio.',
    params: [
      { id: 'w', label: 'Target Width', type: 'number', defaultValue: 1920, min: 128, max: 3840, step: 2, unit: 'px' },
      { id: 'h', label: 'Target Height', type: 'number', defaultValue: 1080, min: 128, max: 2160, step: 2, unit: 'px' },
      { id: 'bgMode', label: 'Background Style', type: 'select', defaultValue: 'solid', options: [
        { label: 'Solid Color Bars', value: 'solid' },
        { label: 'Blurred Video Background', value: 'blur' },
      ] },
      BLUR_BG_STRENGTH_PARAM,
      { id: 'color', label: 'Padding Color (Solid Mode)', type: 'color', defaultValue: '#000000' },
      QUALITY_CRF_PARAM,
      OUTPUT_FORMAT_PARAM,
    ],
    presets: freezeToolPresets([
      {
        label: '1080p Letterbox (16:9)',
        description: 'Classic 1920×1080 widescreen letterbox with matte black bars',
        values: { w: 1920, h: 1080, bgMode: 'solid', color: '#000000' },
      },
      {
        label: 'Vertical Blur (9:16)',
        description: '1080×1920 Reels/Shorts frame with smooth 24px blurred video backdrop',
        values: { w: 1080, h: 1920, bgMode: 'blur', blurStrength: 24 },
      },
      {
        label: 'Square Feed (1:1 White)',
        description: '1080×1080 square canvas with clean white gallery borders',
        values: { w: 1080, h: 1080, bgMode: 'solid', color: '#ffffff' },
      },
      {
        label: '4K Cinema Pillar (3840×2160)',
        description: 'Ultra-HD 3840×2160 master canvas with solid black pillarbox bars',
        values: { w: 3840, h: 2160, bgMode: 'solid', color: '#000000' },
      },
    ]),
    getLiveStatus: (p) => {
      const w = ensureEven(clampNum(p.w, 1920, 128, 3840, 0), 128);
      const h = ensureEven(clampNum(p.h, 1080, 128, 2160, 0), 128);
      const bgKey = String(p.bgMode ?? 'solid');
      const bgLabel = PAD_BG_MODE_LABELS.get(bgKey) ?? 'Solid Bars';
      if (bgKey === 'blur') {
        const blur = Math.round(clampNum(p.blurStrength, 24, 6, 50, 0));
        return `Pad / Letterbox · ${w}×${h} · ${bgLabel} (${blur}px)`;
      }
      const colorHex = sanitizeColor(String(p.color ?? '#000000'), '#000000')
        .toLowerCase()
        .replace(/^0x/, '#');
      return `Pad / Letterbox · ${w}×${h} · ${bgLabel} (${colorHex})`;
    },
    buildArgs: (p, ext) => {
      const w = ensureEven(clampNum(p.w, 1920, 128, 3840, 0), 128);
      const h = ensureEven(clampNum(p.h, 1080, 128, 2160, 0), 128);
      const bgMode = sanitizeOption(p.bgMode, ['solid', 'blur'] as const, 'solid');
      if (bgMode === 'blur') {
        const fc = buildBlurPadFilter(w, h, clampNum(p.blurStrength, 24, 6, 50, 0));
        return buildVideoFilterArgs(fc, p, ext, { filterComplex: true, prefix: 'padded' });
      }
      const vf = buildFitScaleFilter(w, h, 'pad', String(p.color));
      return buildVideoFilterArgs(vf, p, ext, { prefix: 'padded' });
    },
  },

  AspectRatioTool: {
    id: 'aspect-ratio',
    title: 'Aspect Ratio',
    description: 'Convert video to any target aspect ratio using solid pad, blurred social background, crop, or stretch.',
    params: [
      { id: 'ratio', label: 'Target Aspect Ratio', type: 'select', defaultValue: '16:9', options: [
        { label: '16:9 Widescreen (1920×1080)', value: '16:9' },
        { label: '9:16 Vertical (1080×1920)', value: '9:16' },
        { label: '1:1 Square (1080×1080)', value: '1:1' },
        { label: '4:5 Portrait (1080×1350)', value: '4:5' },
        { label: '4:3 Classic (1440×1080)', value: '4:3' },
        { label: '21:9 Ultrawide (2560×1080)', value: '21:9' },
      ] },
      FIT_MODE_WITH_BLUR_PARAM,
      BLUR_BG_STRENGTH_PARAM,
      { id: 'color', label: 'Pad Color (Pad Mode)', type: 'color', defaultValue: '#000000' },
      QUALITY_CRF_PARAM,
      OUTPUT_FORMAT_PARAM,
    ],
    presets: freezeToolPresets([
      {
        label: 'TikTok 9:16 Blur BG',
        description: 'Converts to 1080×1920 vertical frame with smooth 24px blurred video backdrop',
        values: { ratio: '9:16', fitMode: 'blur-pad', blurStrength: 24 },
      },
      {
        label: 'Instagram 4:5 Crop',
        description: 'Center-crops to 1080×1350 portrait feed dimensions with zero borders',
        values: { ratio: '4:5', fitMode: 'crop' },
      },
      {
        label: 'Square 1:1 Pad',
        description: 'Fits into 1080×1080 square canvas with matte black letterbox/pillarbox bars',
        values: { ratio: '1:1', fitMode: 'pad', color: '#000000' },
      },
      {
        label: 'Cinema 21:9 Letterbox',
        description: 'Ultrawide 2560×1080 cinematic canvas with solid black framing',
        values: { ratio: '21:9', fitMode: 'pad', color: '#000000' },
      },
    ]),
    getLiveStatus: (p) => {
      const ratio = sanitizeOption(p.ratio, ['16:9', '9:16', '1:1', '4:5', '4:3', '21:9'] as const, '16:9');
      const ratioLabel = ASPECT_RATIO_LABELS.get(ratio) ?? '16:9 Widescreen (1920×1080)';
      const modeKey = sanitizeOption(p.fitMode, ['pad', 'blur-pad', 'crop', 'stretch'] as const, 'pad');
      const modeLabel = FIT_CANVAS_MODE_LABELS.get(modeKey) ?? 'Solid Pad';
      if (modeKey === 'blur-pad') {
        const blur = Math.round(clampNum(p.blurStrength, 24, 6, 50, 0));
        return `Aspect Ratio · ${ratioLabel} · ${modeLabel} (${blur}px)`;
      }
      if (modeKey === 'pad') {
        const colorHex = sanitizeColor(String(p.color ?? '#000000'), '#000000')
          .toLowerCase()
          .replace(/^0x/, '#');
        return `Aspect Ratio · ${ratioLabel} · ${modeLabel} (${colorHex})`;
      }
      return `Aspect Ratio · ${ratioLabel} · ${modeLabel}`;
    },
    buildArgs: (p, ext) => {
      const ratio = sanitizeOption(p.ratio, ['16:9', '9:16', '1:1', '4:5', '4:3', '21:9'] as const, '16:9');
      const fitMode = sanitizeOption(p.fitMode, ['pad', 'blur-pad', 'crop', 'stretch'] as const, 'pad');
      const [w, h] = ASPECT_RATIO_DIM_MAP.get(ratio) ?? [1920, 1080];
      if (fitMode === 'blur-pad') {
        const fc = buildBlurPadFilter(w, h, clampNum(p.blurStrength, 24, 6, 50, 0));
        return buildVideoFilterArgs(fc, p, ext, { filterComplex: true, prefix: 'aspect' });
      }
      const vf = buildFitScaleFilter(w, h, fitMode, String(p.color));
      return buildVideoFilterArgs(vf, p, ext, { prefix: 'aspect' });
    },
  },

  Scale2xTool: {
    id: 'scale-2x',
    title: 'Scale 2x / Upscale',
    description: 'Upscale resolution with Lanczos/Spline interpolation and optional detail sharpening.',
    params: [
      { id: 'factor', label: 'Scale Multiplier', type: 'select', defaultValue: '2', options: [
        { label: '1.5× Scale', value: '1.5' },
        { label: '2× Double Resolution', value: '2' },
        { label: '3× Triple Resolution', value: '3' },
      ] },
      { id: 'algorithm', label: 'Scaling Algorithm', type: 'select', defaultValue: 'lanczos', options: [
        { label: 'Lanczos (Sharpest)', value: 'lanczos' },
        { label: 'Bicubic (Balanced)', value: 'bicubic' },
        { label: 'Spline (Smooth)', value: 'spline' },
      ] },
      { id: 'sharpen', label: 'Post-Scale Sharpening', type: 'slider', defaultValue: 0.4, min: 0, max: 2, step: 0.1 },
      QUALITY_CRF_PARAM,
      OUTPUT_FORMAT_PARAM,
    ],
    presets: freezeToolPresets([
      {
        label: '1.5× Gentle Boost',
        description:
          'Balanced 1.5× Bicubic resolution lift with subtle 0.2 sharpening for clean 720p-to-1080p web upscales.',
        values: { factor: '1.5', algorithm: 'bicubic', sharpen: 0.2 },
      },
      {
        label: '2× Crisp Lanczos',
        description:
          'Sharp 2× Lanczos resampling with 0.4 detail recovery for crisp screen recordings, tutorials, and 1080p-to-4K delivery.',
        values: { factor: '2', algorithm: 'lanczos', sharpen: 0.4 },
      },
      {
        label: '2× Smooth Spline',
        description:
          'Artifact-free 2× Spline interpolation with gentle 0.1 sharpening to preserve natural skin tones and soft gradients.',
        values: { factor: '2', algorithm: 'spline', sharpen: 0.1 },
      },
      {
        label: '3× Max Detail',
        description:
          'High-magnification 3× Lanczos upscale with 0.8 unsharp clarity for legacy SD clips, retro captures, and pixel detail.',
        values: { factor: '3', algorithm: 'lanczos', sharpen: 0.8 },
      },
    ]),
    getLiveStatus: (p, ctx) => {
      const factorKey = sanitizeOption(p.factor, ['1.5', '2', '3'] as const, '2');
      const factor = SCALE_2X_FACTOR_MAP.get(factorKey) ?? 2;
      const algKey = sanitizeOption(p.algorithm, ['lanczos', 'bicubic', 'spline'] as const, 'lanczos');
      const algName = SCALE_2X_ALGORITHM_LABELS.get(algKey) ?? 'Lanczos';
      const sharp = clampNum(p.sharpen, 0.4, 0, 2, 1);
      const sharpLabel = sharp > 0 ? `${sharp.toFixed(1)} sharpen` : 'No sharpen';
      if (ctx.width > 0 && ctx.height > 0) {
        const outW = Math.max(2, Math.trunc((ctx.width * factor) / 2) * 2);
        const outH = Math.max(2, Math.trunc((ctx.height * factor) / 2) * 2);
        return `Upscale ${factorKey}× · ${outW}×${outH} · ${algName} · ${sharpLabel}`;
      }
      return `Upscale ${factorKey}× · ${algName} · ${sharpLabel}`;
    },
    buildArgs: (p, ext) => {
      const f = Number(sanitizeOption(p.factor, ['1.5', '2', '3'] as const, '2'));
      const alg = sanitizeOption(p.algorithm, ['lanczos', 'bicubic', 'spline'] as const, 'lanczos');
      const sharpVal = clampNum(p.sharpen, 0.4, 0, 2, 2);
      const sharp = sharpVal > 0 ? `,unsharp=5:5:${sharpVal}:5:5:0` : '';
      const vf = `scale=trunc(iw*${f}/2)*2:trunc(ih*${f}/2)*2:flags=${alg}${sharp}`;
      return buildVideoFilterArgs(vf, p, ext, { prefix: 'scaled' });
    },
  },

  FitToCanvasTool: {
    id: 'fit-canvas',
    title: 'Fit to Canvas',
    description: 'Scale and pad (solid or blurred background) or crop your video to exact custom canvas dimensions.',
    params: [
      { id: 'width', label: 'Canvas Width', type: 'number', defaultValue: 1920, min: 128, max: 3840, step: 2, unit: 'px' },
      { id: 'height', label: 'Canvas Height', type: 'number', defaultValue: 1080, min: 128, max: 2160, step: 2, unit: 'px' },
      FIT_MODE_WITH_BLUR_PARAM,
      BLUR_BG_STRENGTH_PARAM,
      { id: 'color', label: 'Canvas Background (Pad Mode)', type: 'color', defaultValue: '#000000' },
      QUALITY_CRF_PARAM,
      OUTPUT_FORMAT_PARAM,
    ],
    presets: freezeToolPresets([
      {
        label: 'YouTube 1080p Pad',
        description: 'Fits any aspect ratio into a 1920×1080 canvas with matte black letterbox bars',
        values: { width: 1920, height: 1080, fitMode: 'pad', color: '#000000' },
      },
      {
        label: 'TikTok / Reels 9:16 Blur',
        description: '1080×1920 vertical canvas with smooth 24px blurred video background fill',
        values: { width: 1080, height: 1920, fitMode: 'blur-pad', blurStrength: 24 },
      },
      {
        label: 'Instagram Square Crop',
        description: '1080×1080 square frame center-cropped to fill edge-to-edge without bars',
        values: { width: 1080, height: 1080, fitMode: 'crop' },
      },
      {
        label: '4K Cinema Canvas (3840×2160)',
        description: 'Ultra-HD 3840×2160 mastering frame with solid black pillarbox/letterbox padding',
        values: { width: 3840, height: 2160, fitMode: 'pad', color: '#000000' },
      },
    ]),
    getLiveStatus: (p) => {
      const w = ensureEven(clampNum(p.width, 1920, 128, 3840, 0), 128);
      const h = ensureEven(clampNum(p.height, 1080, 128, 2160, 0), 128);
      const modeKey = String(p.fitMode ?? 'pad');
      const modeLabel = FIT_CANVAS_MODE_LABELS.get(modeKey) ?? 'Solid Pad';
      if (modeKey === 'blur-pad') {
        const blur = Math.round(clampNum(p.blurStrength, 24, 6, 50, 0));
        return `Fit to Canvas · ${w}×${h} · ${modeLabel} (${blur}px)`;
      }
      if (modeKey === 'pad') {
        const colorHex = sanitizeColor(String(p.color ?? '#000000'), '#000000')
          .toLowerCase()
          .replace(/^0x/, '#');
        return `Fit to Canvas · ${w}×${h} · ${modeLabel} (${colorHex})`;
      }
      return `Fit to Canvas · ${w}×${h} · ${modeLabel}`;
    },
    buildArgs: (p, ext) => {
      const w = ensureEven(clampNum(p.width, 1920, 128, 3840, 0), 128);
      const h = ensureEven(clampNum(p.height, 1080, 128, 2160, 0), 128);
      const fitMode = sanitizeOption(p.fitMode, ['pad', 'blur-pad', 'crop', 'stretch'] as const, 'pad');
      if (fitMode === 'blur-pad') {
        const fc = buildBlurPadFilter(w, h, clampNum(p.blurStrength, 24, 6, 50, 0));
        return buildVideoFilterArgs(fc, p, ext, { filterComplex: true, prefix: 'canvas' });
      }
      const vf = buildFitScaleFilter(w, h, fitMode, String(p.color));
      return buildVideoFilterArgs(vf, p, ext, { prefix: 'canvas' });
    },
  },

  LensCorrectionTool: {
    id: 'lens-correction',
    title: 'Lens Correction',
    description: 'Fix wide-angle barrel distortion (GoPro/action cam) or pincushion distortion.',
    params: [
      { id: 'k1', label: 'Quadratic Distortion (k1)', type: 'slider', defaultValue: -0.2, min: -0.5, max: 0.5, step: 0.02 },
      { id: 'k2', label: 'Quartic Distortion (k2)', type: 'slider', defaultValue: -0.05, min: -0.5, max: 0.5, step: 0.02 },
      { id: 'cx', label: 'Horizontal Center (cx)', type: 'slider', defaultValue: 0.5, min: 0.2, max: 0.8, step: 0.02 },
      { id: 'cy', label: 'Vertical Center (cy)', type: 'slider', defaultValue: 0.5, min: 0.2, max: 0.8, step: 0.02 },
      QUALITY_CRF_PARAM,
      OUTPUT_FORMAT_PARAM,
    ],
    presets: freezeToolPresets([
      {
        label: 'GoPro Wide Defish',
        description: 'Strong negative k1/k2 barrel correction for ultra-wide action-camera footage',
        values: { k1: -0.24, k2: -0.04, cx: 0.5, cy: 0.5 },
      },
      {
        label: 'Subtle Wide-Angle Fix',
        description: 'Gentle -0.12 barrel straightening for 16–24mm mirrorless and smartphone lenses',
        values: { k1: -0.12, k2: -0.02, cx: 0.5, cy: 0.5 },
      },
      {
        label: 'Telephoto Pincushion Fix',
        description: 'Positive k1/k2 correction to relax inward-bowed telephoto zoom distortion',
        values: { k1: 0.16, k2: 0.02, cx: 0.5, cy: 0.5 },
      },
      {
        label: 'Drone Horizon Straighten',
        description: 'Balanced -0.18 aerial wide-lens correction preserving crisp edge detail',
        values: { k1: -0.18, k2: -0.03, cx: 0.5, cy: 0.5 },
      },
    ]),
    getLiveStatus: (p) => {
      const k1 = clampNum(p.k1, -0.2, -0.5, 0.5, 2);
      const k2 = clampNum(p.k2, -0.05, -0.5, 0.5, 2);
      const cx = clampNum(p.cx, 0.5, 0.2, 0.8, 2);
      const cy = clampNum(p.cy, 0.5, 0.2, 0.8, 2);
      const profileKey = k1 < -0.01 ? 'barrel' : k1 > 0.01 ? 'pincushion' : 'neutral';
      const profileLabel = LENS_PROFILE_LABELS.get(profileKey) ?? 'Neutral Geometry';
      const k1Str = k1 > 0 ? `+${k1.toFixed(2)}` : k1.toFixed(2);
      const k2Str = k2 > 0 ? `+${k2.toFixed(2)}` : k2.toFixed(2);
      return `Lens Correction · ${profileLabel} · k1 ${k1Str} · k2 ${k2Str} · Center (${cx.toFixed(2)}, ${cy.toFixed(2)})`;
    },
    buildArgs: (p, ext) => {
      const cx = clampNum(p.cx, 0.5, 0.2, 0.8, 3);
      const cy = clampNum(p.cy, 0.5, 0.2, 0.8, 3);
      const k1 = clampNum(p.k1, -0.2, -0.5, 0.5, 3);
      const k2 = clampNum(p.k2, -0.05, -0.5, 0.5, 3);
      const vf = withEvenDimensions(`lenscorrection=cx=${cx}:cy=${cy}:k1=${k1}:k2=${k2}`);
      return buildVideoFilterArgs(vf, p, ext, { prefix: 'lens_fixed' });
    },
  },

  // ==================== SPEED & TIME ====================
  SpeedChangeTool: {
    id: 'speed-change',
    title: 'Speed Change',
    description: 'Change playback speed from 0.25× slow motion up to 8× fast forward with automatically chained audio tempo.',
    params: [
      { id: 'speed', label: 'Playback Speed', type: 'slider', defaultValue: 1.5, min: 0.25, max: 8, step: 0.25, unit: '×' },
      { id: 'keepAudio', label: 'Adjust & Keep Audio', type: 'toggle', defaultValue: true },
      QUALITY_CRF_PARAM,
      OUTPUT_FORMAT_PARAM,
    ],
    presets: [
      { label: '0.5x Slow-Mo', description: 'Half-speed smooth slow motion with synced audio', values: { speed: 0.5, keepAudio: true } },
      { label: '1.25x Crisp', description: 'Slightly brisker pace for tutorials and demos', values: { speed: 1.25, keepAudio: true } },
      { label: '1.5x Fast', description: 'Fast playback with pitch-preserved audio', values: { speed: 1.5, keepAudio: true } },
      { label: '2x Timelapse', description: 'Double-speed timelapse with synced audio', values: { speed: 2, keepAudio: true } },
      { label: '4x Hyperlapse', description: '4× fast-forward hyperlapse (muted by default)', values: { speed: 4, keepAudio: false } },
    ],
    getLiveStatus: (p, ctx) => {
      if (!ctx.duration || !Number.isFinite(ctx.duration) || ctx.duration <= 0) return null;
      const speed = clampNum(p.speed, 1.5, 0.25, 8, 3);
      const outDuration = Math.max(0.1, ctx.duration / speed);
      return `Output duration: ${formatCompactDuration(outDuration)} (from ${formatCompactDuration(ctx.duration)} at ${speed}x)`;
    },
    buildArgs: (p, ext) => {
      const speed = clampNum(p.speed, 1.5, 0.25, 8, 3);
      const pts = (1 / speed).toFixed(5);
      const vf = withEvenDimensions(`setpts=${pts}*PTS`);
      const af = buildAtempoFilterChain(speed, { max: 8 }) || 'atempo=1.0';
      return buildVideoFilterArgs(vf, p, ext, {
        audioArgs: p.keepAudio ? ['-af', af] : undefined,
        prefix: 'speed',
      });
    },
  },

  SlowMotionTool: {
    id: 'slow-motion',
    title: 'Slow Motion',
    description: 'Create smooth 0.25× to 0.75× slow motion with optional optical frame blending and chained pitch-preserved audio.',
    params: [
      { id: 'speed', label: 'Slow Motion Speed', type: 'select', defaultValue: '0.5', options: [
        { label: '0.25× (4× Slower)', value: '0.25' },
        { label: '0.5× (2× Slower)', value: '0.5' },
        { label: '0.75× (Gentle Slow)', value: '0.75' },
      ] },
      { id: 'smoothBlend', label: 'Smooth Frame Blending (fps + tblend)', type: 'toggle', defaultValue: false },
      { id: 'outFps', label: 'Target Frame Rate (Blend Mode)', type: 'select', defaultValue: '30', options: [
        { label: '30 fps', value: '30' },
        { label: '60 fps (Silky)', value: '60' },
      ] },
      { id: 'keepAudio', label: 'Slow Down Audio', type: 'toggle', defaultValue: true },
      QUALITY_CRF_PARAM,
      OUTPUT_FORMAT_PARAM,
    ],
    presets: freezeToolPresets([
      {
        label: 'Cinematic 0.5×',
        description: 'Classic 2× slow motion at native 30 fps with pitch-preserved audio',
        values: { speed: '0.5', smoothBlend: false, outFps: '30', keepAudio: true },
      },
      {
        label: 'Silky 60fps 0.5×',
        description: 'Smooth 2× slow motion with 60 fps optical frame blending and synced audio',
        values: { speed: '0.5', smoothBlend: true, outFps: '60', keepAudio: true },
      },
      {
        label: 'Dramatic 0.25×',
        description: 'Ultra-slow 4× motion with 60 fps frame blending (muted for crisp B-roll)',
        values: { speed: '0.25', smoothBlend: true, outFps: '60', keepAudio: false },
      },
      {
        label: 'Gentle 0.75×',
        description: 'Subtle 0.75× cinematic pacing with natural pitch-preserved dialogue',
        values: { speed: '0.75', smoothBlend: false, outFps: '30', keepAudio: true },
      },
    ]),
    getLiveStatus: (p, ctx) => {
      const speedKey = sanitizeOption(p.speed, ['0.25', '0.5', '0.75'] as const, '0.5');
      const speed = Number(speedKey);
      const outFps = Number(sanitizeOption(p.outFps, ['30', '60'] as const, '30'));
      const tierLabel = SLOW_MOTION_SPEED_TIER_LABELS.get(speedKey) ?? 'Cinematic 2× Slow';
      const blendLabel = p.smoothBlend ? `${outFps} fps frame blend` : 'native frames';
      const audioLabel = SLOW_MOTION_AUDIO_LABELS.get(p.keepAudio ? 'keep' : 'mute') ?? 'muted';
      const estDuration =
        ctx.duration > 0 ? ` · Est. ${(ctx.duration / speed).toFixed(1)}s output` : '';
      return `Slow Motion: ${speed}× speed (${tierLabel}) · ${blendLabel} · ${audioLabel}${estDuration}`;
    },
    buildArgs: (p, ext) => {
      const speed = Number(sanitizeOption(p.speed, ['0.25', '0.5', '0.75'] as const, '0.5'));
      const outFps = Number(sanitizeOption(p.outFps, ['30', '60'] as const, '30'));
      const pts = (1 / speed).toFixed(4);
      const blend = p.smoothBlend ? `,fps=${outFps},tblend=all_mode=average` : '';
      const vf = withEvenDimensions(`setpts=${pts}*PTS${blend}`);
      const af = buildAtempoChain(speed);
      return buildVideoFilterArgs(vf, p, ext, {
        audioArgs: p.keepAudio ? ['-af', af] : undefined,
        prefix: 'slowmo',
      });
    },
  },

  TimelapseTool: {
    id: 'timelapse',
    title: 'Timelapse',
    description: 'Accelerate long footage from 4× up to 32× speed with configurable output FPS and multi-stage audio tempo.',
    params: [
      { id: 'speed', label: 'Speedup Factor', type: 'select', defaultValue: '8', options: [
        { label: '4× Faster', value: '4' },
        { label: '8× Faster', value: '8' },
        { label: '16× Faster', value: '16' },
        { label: '32× Faster', value: '32' },
      ] },
      { id: 'fps', label: 'Output Frame Rate', type: 'select', defaultValue: '30', options: [
        { label: '24 fps (Cinematic)', value: '24' },
        { label: '30 fps (Standard)', value: '30' },
        { label: '60 fps (Ultra Smooth)', value: '60' },
      ] },
      { id: 'keepAudio', label: 'Keep Sped-Up Audio', type: 'toggle', defaultValue: false },
      QUALITY_CRF_PARAM,
      OUTPUT_FORMAT_PARAM,
    ],
    presets: freezeToolPresets([
      {
        label: '4× Smooth 30fps',
        description: 'Gentle 4× acceleration at 30 fps for cooking, art, and desk demos',
        values: { speed: '4', fps: '30', keepAudio: false },
      },
      {
        label: '8× Cinematic 24fps',
        description: 'Filmic 8× timelapse at 24 fps for cityscapes and travel B-roll',
        values: { speed: '8', fps: '24', keepAudio: false },
      },
      {
        label: '16× Hyperlapse 60fps',
        description: 'Silky 16× hyperlapse rendered at 60 fps for walking and driving shots',
        values: { speed: '16', fps: '60', keepAudio: false },
      },
      {
        label: '32× Cloud / Sunset',
        description: 'Extreme 32× condensation at 30 fps for sunsets, clouds, and sky timelapses',
        values: { speed: '32', fps: '30', keepAudio: false },
      },
    ]),
    getLiveStatus: (p, ctx) => {
      const speedKey = sanitizeOption(p.speed, ['4', '8', '16', '32'] as const, '8');
      const speed = Number(speedKey);
      const fps = Number(sanitizeOption(p.fps, ['24', '30', '60'] as const, '30'));
      const tierLabel = TIMELAPSE_SPEED_TIER_LABELS.get(speedKey) ?? 'Cinematic Lapse';
      const audioLabel = TIMELAPSE_AUDIO_LABELS.get(p.keepAudio ? 'keep' : 'mute') ?? 'muted';
      const estDuration =
        ctx.duration > 0 ? ` · Est. ${(ctx.duration / speed).toFixed(1)}s output` : '';
      return `Timelapse: ${speed}× speedup (${tierLabel}) · ${fps} fps · ${audioLabel}${estDuration}`;
    },
    buildArgs: (p, ext) => {
      const speed = Number(sanitizeOption(p.speed, ['4', '8', '16', '32'] as const, '8'));
      const fps = Number(sanitizeOption(p.fps, ['24', '30', '60'] as const, '30'));
      const pts = (1 / speed).toFixed(6);
      const vf = withEvenDimensions(`setpts=${pts}*PTS,fps=${fps}`);
      const af = buildAtempoChain(speed);
      return buildVideoFilterArgs(vf, p, ext, {
        audioArgs: p.keepAudio ? ['-af', af] : undefined,
        prefix: 'timelapse',
      });
    },
  },

  BoomerangTool: {
    id: 'boomerang',
    title: 'Boomerang',
    description: 'Play clip forward then backward seamlessly, with configurable repeat cycles and speed.',
    params: [
      { id: 'loops', label: 'Bounce Cycles', type: 'slider', defaultValue: 2, min: 1, max: 5, step: 1, unit: 'cycles' },
      { id: 'speed', label: 'Bounce Speed', type: 'slider', defaultValue: 1.25, min: 0.5, max: 3, step: 0.25, unit: '×' },
      QUALITY_CRF_PARAM,
      OUTPUT_FORMAT_PARAM,
    ],
    presets: freezeToolPresets([
      {
        label: 'Instagram Bounce',
        description:
          'Punchy 2-cycle forward-and-reverse bounce at 1.50× speed tailored for Stories, Reels, and social loops.',
        values: { loops: 2, speed: 1.5 },
      },
      {
        label: 'Smooth Single',
        description:
          'Clean 1-cycle real-time 1.00× forward-and-back boomerang ideal for product reveals and subtle motion.',
        values: { loops: 1, speed: 1 },
      },
      {
        label: 'Slow-Mo Dream',
        description:
          'Lush 2-cycle 0.75× slow-motion bounce for atmospheric hair flips, water splashes, and cinematic B-roll.',
        values: { loops: 2, speed: 0.75 },
      },
      {
        label: 'Hyper 4× Loop',
        description:
          'High-energy 4-cycle rapid bounce at 2.00× speed engineered for beat-synced edits and reaction GIFs.',
        values: { loops: 4, speed: 2 },
      },
    ]),
    getLiveStatus: (p, ctx) => {
      const loops = Math.round(clampNum(p.loops, 2, 1, 5, 0));
      const speed = clampNum(p.speed, 1.25, 0.5, 3, 2);
      const passes = loops * 2;
      const cycleUnit = BOOMERANG_CYCLE_UNIT_LABELS.get(loops) ?? 'cycles';
      const paceKey =
        speed < 1 ? 'dream' : speed <= 1.25 ? 'natural' : speed < 2 ? 'snappy' : 'hyper';
      const paceLabel = BOOMERANG_PACE_LABELS.get(paceKey) ?? 'Snappy Social';
      const estDuration =
        ctx.duration > 0 ? ` · Est. ${((ctx.duration * passes) / speed).toFixed(1)}s output` : '';
      return `Boomerang: ${loops} ${cycleUnit} (${passes} passes) · ${speed.toFixed(2)}× speed (${paceLabel})${estDuration}`;
    },
    buildArgs: (p, ext) => {
      const loops = Math.round(clampNum(p.loops, 2, 1, 5, 0));
      const speed = clampNum(p.speed, 1.25, 0.5, 3, 2);
      const pts = (1 / speed).toFixed(4);
      const fwdLabels = Array.from({ length: loops }, (_, i) => `[f${i}]`).join('');
      const revLabels = Array.from({ length: loops }, (_, i) => `[r${i}]`).join('');
      const concatPairs = Array.from({ length: loops }, (_, i) => `[f${i}][r${i}]`).join('');
      const fc = `[0:v]${EVEN_SCALE_FILTER},setpts=${pts}*PTS,split=${loops + 1}[base]${fwdLabels};[base]reverse,setpts=PTS-STARTPTS,split=${loops}${revLabels};${concatPairs}concat=n=${loops * 2}:v=1:a=0[v]`;
      const res = buildVideoFilterArgs(fc, { ...p, keepAudio: false }, ext, {
        filterComplex: true,
        prefix: 'boomerang',
      });
      // Insert -map [v] before codec args
      const idx = res.args.indexOf('-c:v');
      if (idx !== -1) res.args.splice(idx, 0, '-map', '[v]');
      return res;
    },
  },

  FreezeFrameTool: {
    id: 'freeze-frame',
    title: 'Freeze Frame',
    description: 'Capture an exact single still frame at a chosen timestamp and hold it as a smooth video clip for N seconds.',
    params: [
      { id: 'time', label: 'Capture Timestamp', type: 'number', defaultValue: 1, min: 0, max: 3600, step: 0.1, unit: 's' },
      { id: 'duration', label: 'Hold Duration', type: 'slider', defaultValue: 3, min: 0.5, max: 15, step: 0.5, unit: 's' },
      { id: 'fps', label: 'Frame Rate', type: 'select', defaultValue: '30', options: [
        { label: '24 fps', value: '24' },
        { label: '30 fps', value: '30' },
        { label: '60 fps', value: '60' },
      ] },
      QUALITY_CRF_PARAM,
      OUTPUT_FORMAT_PARAM,
    ],
    presets: freezeToolPresets([
      {
        label: 'Quick Pause (2s)',
        description:
          'Snappy 2.0-second 30 fps still-frame hold ideal for comic beats, tutorial callouts, and reaction pauses.',
        values: { duration: 2, fps: '30' },
      },
      {
        label: 'Cinema Hold (3s / 24fps)',
        description:
          'Filmic 3.0-second hold rendered at 24 fps to match narrative cinema timelines and dramatic freeze endings.',
        values: { duration: 3, fps: '24' },
      },
      {
        label: 'Title Card (5s / 30fps)',
        description:
          'Extended 5.0-second 30 fps still backdrop with ample reading time for chapter titles, lower thirds, and end-screen CTAs.',
        values: { duration: 5, fps: '30' },
      },
      {
        label: 'Smooth 60fps Hold (4s)',
        description:
          'High-frame-rate 4.0-second 60 fps freeze clip engineered for seamless splicing into 60 fps gameplay and sports edits.',
        values: { duration: 4, fps: '60' },
      },
    ]),
    getLiveStatus: (p) => {
      const t = clampNum(p.time, 1, 0, 3600, 1);
      const dur = clampNum(p.duration, 3, 0.5, 15, 1);
      const fpsKey = sanitizeOption(p.fps, ['24', '30', '60'] as const, '30');
      const fps = FREEZE_FRAME_FPS_MAP.get(fpsKey) ?? 30;
      const frames = Math.max(1, Math.round(dur * fps));
      return `Freeze @ ${t.toFixed(1)}s · Hold ${dur.toFixed(1)}s · ${fps} fps (${frames} frames · muted)`;
    },
    validate: (p) => (Number(p.time) < 0 ? 'Timestamp cannot be negative.' : null),
    buildArgs: (p, ext) => {
      const t = clampNum(p.time, 1, 0, 3600, 3);
      const fps = Number(sanitizeOption(p.fps, ['24', '30', '60'] as const, '30'));
      const dur = clampNum(p.duration, 3, 0.5, 15, 2);
      const vf = withEvenDimensions(`trim=start=${t},setpts=PTS-STARTPTS,trim=end_frame=1,tpad=stop_mode=clone:stop_duration=${dur},fps=${fps}`);
      return buildVideoFilterArgs(vf, { ...p, keepAudio: false }, ext, { prefix: 'freeze_frame' });
    },
  },

  StepPrintTool: {
    id: 'step-print',
    title: 'Step Printing / Strobe',
    description: 'Create Wong Kar-wai style stuttery stop-motion or posterize-time strobe by dropping frames and holding remaining frames.',
    params: [
      { id: 'step', label: 'Keep Every Nth Frame', type: 'slider', defaultValue: 4, min: 2, max: 16, step: 1, unit: 'frames' },
      { id: 'preserveDuration', label: 'Preserve Original Duration', type: 'toggle', defaultValue: true },
      QUALITY_CRF_PARAM,
      OUTPUT_FORMAT_PARAM,
    ],
    presets: freezeToolPresets([
      {
        label: 'Subtle Cinema (3f)',
        description: 'Keeps every 3rd frame while holding original runtime for dreamy step-printed motion',
        values: { step: 3, preserveDuration: true },
      },
      {
        label: 'Stop Motion (6f)',
        description: 'Classic posterize-time stop-motion stutter keeping every 6th frame',
        values: { step: 6, preserveDuration: true },
      },
      {
        label: 'Heavy Strobe (10f)',
        description: 'Bold 10-frame strobe cadence for music videos and stylized transitions',
        values: { step: 10, preserveDuration: true },
      },
      {
        label: 'Hyper Cut (4f Fast)',
        description: 'Drops 3 of every 4 frames without holding duration for punchy 4× jump-cut speed',
        values: { step: 4, preserveDuration: false },
      },
    ]),
    getLiveStatus: (p) => {
      const step = Math.round(clampNum(p.step, 4, 2, 16, 0));
      const styleKey = step <= 4 ? 'subtle' : step <= 8 ? 'stop-motion' : 'strobe';
      const styleLabel = STEP_PRINT_STYLE_LABELS.get(styleKey) ?? 'Stop Motion';
      const timingKey = p.preserveDuration === false ? 'fast' : 'hold';
      const timingLabel = STEP_PRINT_TIMING_LABELS.get(timingKey) ?? 'Hold Duration';
      return `Step Print · Every ${step} Frames · ${styleLabel} · ${timingLabel}`;
    },
    buildArgs: (p, ext) => {
      const step = Math.round(clampNum(p.step, 4, 2, 16, 0));
      const base = p.preserveDuration
        ? `framestep=${step},setpts=N*${step}/FRAME_RATE/TB`
        : `framestep=${step},setpts=N/FRAME_RATE/TB`;
      return buildVideoFilterArgs(withEvenDimensions(base), p, ext, { prefix: 'step_print' });
    },
  },

  KenBurnsTool: {
    id: 'ken-burns',
    title: 'Ken Burns Motion',
    description: 'Add smooth documentary-style slow zoom and pan motion to video or still clips.',
    params: [
      { id: 'direction', label: 'Motion Style', type: 'select', defaultValue: 'zoom-in', options: [
        { label: 'Slow Zoom In (Center)', value: 'zoom-in' },
        { label: 'Slow Zoom Out (Center)', value: 'zoom-out' },
        { label: 'Pan Left → Right', value: 'pan-right' },
        { label: 'Pan Right → Left', value: 'pan-left' },
      ] },
      { id: 'zoomAmount', label: 'Zoom Depth', type: 'slider', defaultValue: 1.25, min: 1.05, max: 1.6, step: 0.05, unit: '×' },
      { id: 'resolution', label: 'Output Resolution', type: 'select', defaultValue: '1280x720', options: [
        { label: '720p HD (1280×720)', value: '1280x720' },
        { label: '1080p Full HD (1920×1080)', value: '1920x1080' },
        { label: 'Square (1080×1080)', value: '1080x1080' },
        { label: 'Vertical 9:16 (1080×1920)', value: '1080x1920' },
      ] },
      QUALITY_CRF_PARAM,
      OUTPUT_FORMAT_PARAM,
    ],
    presets: freezeToolPresets([
      {
        label: 'Documentary Zoom In',
        description:
          'Classic 1.25× slow center push-in at 1280×720 HD for archival photos, interviews, and explainer callouts.',
        values: { direction: 'zoom-in', zoomAmount: 1.25, resolution: '1280x720' },
      },
      {
        label: 'Cinematic Zoom Out',
        description:
          'Dramatic 1.35× Full HD 1080p pull-back reveal that opens smoothly from detail to full establishing context.',
        values: { direction: 'zoom-out', zoomAmount: 1.35, resolution: '1920x1080' },
      },
      {
        label: 'Vertical 9:16 Pan',
        description:
          'Steady left-to-right 1.20× pan formatted at 1080×1920 vertical 9:16 for Reels, Shorts, and TikTok stories.',
        values: { direction: 'pan-right', zoomAmount: 1.2, resolution: '1080x1920' },
      },
      {
        label: '1080p Slow Reveal',
        description:
          'Measured right-to-left 1.30× Full HD 1080p tracking pan ideal for landscape panoramas and title cards.',
        values: { direction: 'pan-left', zoomAmount: 1.3, resolution: '1920x1080' },
      },
    ]),
    getLiveStatus: (p) => {
      const direction = sanitizeOption(p.direction, ['zoom-in', 'zoom-out', 'pan-right', 'pan-left'] as const, 'zoom-in');
      const zMax = clampNum(p.zoomAmount, 1.25, 1.05, 1.6, 2);
      const size = sanitizeOption(p.resolution, ['1280x720', '1920x1080', '1080x1080', '1080x1920'] as const, '1280x720');
      const dirLabel = KEN_BURNS_DIRECTION_LABELS.get(direction) ?? 'Slow Zoom In';
      const sizeLabel = KEN_BURNS_RESOLUTION_LABELS.get(size) ?? size.replace('x', '×');
      return `Ken Burns: ${dirLabel} · Zoom ${zMax.toFixed(2)}× · Output ${sizeLabel} @ 30fps`;
    },
    buildArgs: (p, ext) => {
      const direction = sanitizeOption(p.direction, ['zoom-in', 'zoom-out', 'pan-right', 'pan-left'] as const, 'zoom-in');
      const zMax = clampNum(p.zoomAmount, 1.25, 1.05, 1.6, 2);
      const step = ((zMax - 1) / 150).toFixed(5);
      const size = sanitizeOption(p.resolution, ['1280x720', '1920x1080', '1080x1080', '1080x1920'] as const, '1280x720');
      let zp = `zoompan=z='min(zoom+${step},${zMax})':d=1:x='iw/2-(iw/zoom/2)':y='ih/2-(ih/zoom/2)':s=${size}:fps=30,setsar=1`;
      if (direction === 'zoom-out') {
        zp = `zoompan=z='max(${zMax}-on*${step},1.0)':d=1:x='iw/2-(iw/zoom/2)':y='ih/2-(ih/zoom/2)':s=${size}:fps=30,setsar=1`;
      } else if (direction === 'pan-right') {
        zp = `zoompan=z='${zMax}':d=1:x='min(iw-iw/zoom,on*2)':y='ih/2-(ih/zoom/2)':s=${size}:fps=30,setsar=1`;
      } else if (direction === 'pan-left') {
        zp = `zoompan=z='${zMax}':d=1:x='max(0,iw-iw/zoom-on*2)':y='ih/2-(ih/zoom/2)':s=${size}:fps=30,setsar=1`;
      }
      return buildVideoFilterArgs(zp, p, ext, { prefix: 'ken_burns' });
    },
  },
};
