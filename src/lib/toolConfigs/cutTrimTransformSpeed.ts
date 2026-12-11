import type { FilterToolConfig } from '@/components/tools/GenericFilterTool';
import {
  buildAtempoChain,
  buildFitScaleFilter,
  ensureEven,
  parseSceneDetectLogs,
  sanitizeColor,
  validateTimeRange,
} from '@/lib/ffmpegHelpers';
import {
  buildVideoFilterArgs,
  FIT_MODE_PARAM,
  OUTPUT_FORMAT_PARAM,
  QUALITY_CRF_PARAM,
} from './shared';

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
    presets: [
      { label: 'Podcast Tight', values: { threshold: -32, minDuration: 0.4, trimStart: true } },
      { label: 'Natural Speech', values: { threshold: -38, minDuration: 0.8, trimStart: true } },
      { label: 'Gentle', values: { threshold: -45, minDuration: 1.5, trimStart: false } },
    ],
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
    presets: [
      { label: 'Sensitive Cuts', values: { threshold: 0.2 } },
      { label: 'Standard Cuts', values: { threshold: 0.35 } },
      { label: 'Major Scenes Only', values: { threshold: 0.55 } },
    ],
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
    presets: [
      { label: 'Quick 1s Black', values: { duration: 1, color: '#000000', fadeAudio: true } },
      { label: 'Cinema 2.5s Black', values: { duration: 2.5, color: '#000000', fadeAudio: true } },
      { label: 'Dreamy White', values: { duration: 2, color: '#ffffff', fadeAudio: true } },
    ],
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
    description: 'Crop video to an exact rectangular region with aspect ratio presets and even-pixel safety.',
    params: [
      { id: 'w', label: 'Crop Width', type: 'number', defaultValue: 640, min: 32, max: 3840, step: 2, unit: 'px' },
      { id: 'h', label: 'Crop Height', type: 'number', defaultValue: 480, min: 32, max: 2160, step: 2, unit: 'px' },
      { id: 'x', label: 'Offset X', type: 'number', defaultValue: 0, min: 0, max: 3840, step: 2, unit: 'px' },
      { id: 'y', label: 'Offset Y', type: 'number', defaultValue: 0, min: 0, max: 2160, step: 2, unit: 'px' },
      { id: 'center', label: 'Center Crop Automatically', type: 'toggle', defaultValue: false },
      QUALITY_CRF_PARAM,
      OUTPUT_FORMAT_PARAM,
    ],
    presets: [
      { label: 'Square 1080', values: { w: 1080, h: 1080, center: true } },
      { label: 'Vertical 720×1280', values: { w: 720, h: 1280, center: true } },
      { label: 'HD 1280×720', values: { w: 1280, h: 720, center: true } },
    ],
    validate: (p) => (Number(p.w) < 32 || Number(p.h) < 32 ? 'Crop width and height must be at least 32px.' : null),
    buildArgs: (p, ext) => {
      const w = ensureEven(Number(p.w), 32);
      const h = ensureEven(Number(p.h), 32);
      const xExpr = p.center ? `(iw-min(iw,${w}))/2` : String(Math.max(0, Number(p.x)));
      const yExpr = p.center ? `(ih-min(ih,${h}))/2` : String(Math.max(0, Number(p.y)));
      const vf = `crop=min(iw\\,${w}):min(ih\\,${h}):${xExpr}:${yExpr},scale=trunc(iw/2)*2:trunc(ih/2)*2`;
      return buildVideoFilterArgs(vf, p, ext, { prefix: 'cropped' });
    },
  },

  RotateTool: {
    id: 'rotate',
    title: 'Rotate Video',
    description: 'Rotate video by 90°, 180°, 270°, or any custom angle with configurable background fill.',
    params: [
      { id: 'angle', label: 'Rotation Preset', type: 'select', defaultValue: '90', options: [
        { label: '90° Clockwise', value: '90' },
        { label: '180° (Upside Down)', value: '180' },
        { label: '270° (90° Counter-Clockwise)', value: '270' },
        { label: 'Custom Angle', value: 'custom' },
      ] },
      { id: 'customDeg', label: 'Custom Angle', type: 'slider', defaultValue: 15, min: -180, max: 180, step: 1, unit: '°' },
      { id: 'bgColor', label: 'Fill Color (Custom)', type: 'color', defaultValue: '#000000' },
      QUALITY_CRF_PARAM,
      OUTPUT_FORMAT_PARAM,
    ],
    getPreviewStyle: (p) => {
      const deg = p.angle === 'custom' ? Number(p.customDeg) : Number(p.angle);
      return { transform: `rotate(${deg}deg)` };
    },
    buildArgs: (p, ext) => {
      let vf = 'transpose=1';
      if (p.angle === '180') vf = 'transpose=2,transpose=2';
      else if (p.angle === '270') vf = 'transpose=2';
      else if (p.angle === 'custom') {
        const bg = sanitizeColor(String(p.bgColor), 'black');
        vf = `rotate=${Number(p.customDeg)}*PI/180:fillcolor=${bg},scale=trunc(iw/2)*2:trunc(ih/2)*2`;
      }
      return buildVideoFilterArgs(vf, p, ext, { prefix: 'rotated' });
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
    getPreviewStyle: (p) => {
      if (p.direction === 'hflip') return { transform: 'scaleX(-1)' };
      if (p.direction === 'vflip') return { transform: 'scaleY(-1)' };
      return { transform: 'scale(-1, -1)' };
    },
    buildArgs: (p, ext) => buildVideoFilterArgs(String(p.direction), p, ext, { prefix: 'flipped' }),
  },

  PadTool: {
    id: 'pad',
    title: 'Pad / Letterbox',
    description: 'Add letterbox or pillarbox padding to fit exact canvas dimensions without distorting aspect ratio.',
    params: [
      { id: 'w', label: 'Target Width', type: 'number', defaultValue: 1920, min: 128, max: 3840, step: 2, unit: 'px' },
      { id: 'h', label: 'Target Height', type: 'number', defaultValue: 1080, min: 128, max: 2160, step: 2, unit: 'px' },
      { id: 'color', label: 'Padding Color', type: 'color', defaultValue: '#000000' },
      QUALITY_CRF_PARAM,
      OUTPUT_FORMAT_PARAM,
    ],
    presets: [
      { label: '1080p (16:9)', values: { w: 1920, h: 1080, color: '#000000' } },
      { label: 'Vertical (9:16)', values: { w: 1080, h: 1920, color: '#000000' } },
      { label: 'Square (1:1)', values: { w: 1080, h: 1080, color: '#ffffff' } },
    ],
    buildArgs: (p, ext) => {
      const vf = buildFitScaleFilter(Number(p.w), Number(p.h), 'pad', String(p.color));
      return buildVideoFilterArgs(vf, p, ext, { prefix: 'padded' });
    },
  },

  AspectRatioTool: {
    id: 'aspect-ratio',
    title: 'Aspect Ratio',
    description: 'Convert video to any target aspect ratio using pad, crop, or stretch with resolution control.',
    params: [
      { id: 'ratio', label: 'Target Aspect Ratio', type: 'select', defaultValue: '16:9', options: [
        { label: '16:9 Widescreen (1920×1080)', value: '16:9' },
        { label: '9:16 Vertical (1080×1920)', value: '9:16' },
        { label: '1:1 Square (1080×1080)', value: '1:1' },
        { label: '4:5 Portrait (1080×1350)', value: '4:5' },
        { label: '4:3 Classic (1440×1080)', value: '4:3' },
        { label: '21:9 Ultrawide (2560×1080)', value: '21:9' },
      ] },
      FIT_MODE_PARAM,
      { id: 'color', label: 'Pad Color', type: 'color', defaultValue: '#000000' },
      QUALITY_CRF_PARAM,
      OUTPUT_FORMAT_PARAM,
    ],
    buildArgs: (p, ext) => {
      const dimMap: Record<string, [number, number]> = {
        '16:9': [1920, 1080],
        '9:16': [1080, 1920],
        '1:1': [1080, 1080],
        '4:5': [1080, 1350],
        '4:3': [1440, 1080],
        '21:9': [2560, 1080],
      };
      const [w, h] = dimMap[String(p.ratio)] || [1920, 1080];
      const vf = buildFitScaleFilter(w, h, p.fitMode as 'pad' | 'crop' | 'stretch', String(p.color));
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
    buildArgs: (p, ext) => {
      const f = Number(p.factor) || 2;
      const sharp = Number(p.sharpen) > 0 ? `,unsharp=5:5:${p.sharpen}:5:5:0` : '';
      const vf = `scale=trunc(iw*${f}/2)*2:trunc(ih*${f}/2)*2:flags=${p.algorithm}${sharp}`;
      return buildVideoFilterArgs(vf, p, ext, { prefix: 'scaled' });
    },
  },

  FitToCanvasTool: {
    id: 'fit-canvas',
    title: 'Fit to Canvas',
    description: 'Scale and pad or crop your video to exact custom canvas dimensions with background color control.',
    params: [
      { id: 'width', label: 'Canvas Width', type: 'number', defaultValue: 1920, min: 128, max: 3840, step: 2, unit: 'px' },
      { id: 'height', label: 'Canvas Height', type: 'number', defaultValue: 1080, min: 128, max: 2160, step: 2, unit: 'px' },
      FIT_MODE_PARAM,
      { id: 'color', label: 'Canvas Background', type: 'color', defaultValue: '#000000' },
      QUALITY_CRF_PARAM,
      OUTPUT_FORMAT_PARAM,
    ],
    presets: [
      { label: 'YouTube 1080p', values: { width: 1920, height: 1080, fitMode: 'pad' } },
      { label: 'TikTok / Reels', values: { width: 1080, height: 1920, fitMode: 'pad' } },
      { label: 'Instagram Square', values: { width: 1080, height: 1080, fitMode: 'crop' } },
    ],
    buildArgs: (p, ext) => {
      const vf = buildFitScaleFilter(Number(p.width), Number(p.height), p.fitMode as 'pad' | 'crop' | 'stretch', String(p.color));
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
    presets: [
      { label: 'GoPro Wide Fix', values: { k1: -0.24, k2: -0.04, cx: 0.5, cy: 0.5 } },
      { label: 'Subtle Defish', values: { k1: -0.12, k2: -0.02, cx: 0.5, cy: 0.5 } },
      { label: 'Pincushion Fix', values: { k1: 0.16, k2: 0.02, cx: 0.5, cy: 0.5 } },
    ],
    buildArgs: (p, ext) => {
      const vf = `lenscorrection=cx=${p.cx}:cy=${p.cy}:k1=${p.k1}:k2=${p.k2},scale=trunc(iw/2)*2:trunc(ih/2)*2`;
      return buildVideoFilterArgs(vf, p, ext, { prefix: 'lens_fixed' });
    },
  },

  // ==================== SPEED & TIME ====================
  SpeedChangeTool: {
    id: 'speed-change',
    title: 'Speed Change',
    description: 'Change playback speed from 0.25× slow motion up to 8× fast forward with properly chained audio tempo.',
    params: [
      { id: 'speed', label: 'Playback Speed', type: 'slider', defaultValue: 1.5, min: 0.25, max: 8, step: 0.25, unit: '×' },
      { id: 'keepAudio', label: 'Adjust & Keep Audio', type: 'toggle', defaultValue: true },
      QUALITY_CRF_PARAM,
      OUTPUT_FORMAT_PARAM,
    ],
    presets: [
      { label: '0.5× Half Speed', values: { speed: 0.5, keepAudio: true } },
      { label: '1.5× Fast', values: { speed: 1.5, keepAudio: true } },
      { label: '2× Double', values: { speed: 2, keepAudio: true } },
      { label: '4× Hyperlapse', values: { speed: 4, keepAudio: false } },
    ],
    buildArgs: (p, ext) => {
      const speed = Math.max(0.25, Math.min(8, Number(p.speed) || 1));
      const pts = (1 / speed).toFixed(5);
      const vf = `setpts=${pts}*PTS`;
      const af = buildAtempoChain(speed);
      return buildVideoFilterArgs(vf, p, ext, {
        audioArgs: p.keepAudio ? ['-af', af] : undefined,
        prefix: 'speed',
      });
    },
  },

  SlowMotionTool: {
    id: 'slow-motion',
    title: 'Slow Motion',
    description: 'Create smooth 0.25× to 0.75× slow motion with optional frame blending and pitch-preserved audio.',
    params: [
      { id: 'speed', label: 'Slow Motion Speed', type: 'select', defaultValue: '0.5', options: [
        { label: '0.25× (4× Slower)', value: '0.25' },
        { label: '0.5× (2× Slower)', value: '0.5' },
        { label: '0.75× (Gentle Slow)', value: '0.75' },
      ] },
      { id: 'smoothBlend', label: 'Smooth Frame Blending (tblend)', type: 'toggle', defaultValue: false },
      { id: 'keepAudio', label: 'Slow Down Audio', type: 'toggle', defaultValue: true },
      QUALITY_CRF_PARAM,
      OUTPUT_FORMAT_PARAM,
    ],
    buildArgs: (p, ext) => {
      const speed = Number(p.speed) || 0.5;
      const pts = (1 / speed).toFixed(4);
      const blend = p.smoothBlend ? ',tblend=all_mode=average' : '';
      const vf = `setpts=${pts}*PTS${blend}`;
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
    description: 'Accelerate long footage from 4× up to 32× speed with configurable output FPS.',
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
    buildArgs: (p, ext) => {
      const speed = Number(p.speed) || 8;
      const pts = (1 / speed).toFixed(6);
      const vf = `setpts=${pts}*PTS,fps=${p.fps}`;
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
    presets: [
      { label: 'Instagram Bounce', values: { loops: 2, speed: 1.5 } },
      { label: 'Smooth Single', values: { loops: 1, speed: 1 } },
      { label: 'Hyper 4× Loop', values: { loops: 4, speed: 2 } },
    ],
    buildArgs: (p, ext) => {
      const loops = Math.max(1, Math.min(5, Math.round(Number(p.loops) || 1)));
      const speed = Math.max(0.5, Math.min(3, Number(p.speed) || 1));
      const pts = (1 / speed).toFixed(4);
      const cycleInputs = Array.from({ length: loops }, () => '[fwd][rev]').join('');
      const fc = `[0:v]setpts=${pts}*PTS,split=${loops + 1}[base]${Array.from({ length: loops }, (_, i) => `[f${i}]`).join('')};[base]reverse,split=${loops}${Array.from({ length: loops }, (_, i) => `[r${i}]`).join('')};${Array.from({ length: loops }, (_, i) => `[f${i}][r${i}]`).join('')}concat=n=${loops * 2}:v=1:a=0[v]`;
      void cycleInputs;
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
    description: 'Capture a still frame at a chosen timestamp and hold it as a smooth video clip for N seconds.',
    params: [
      { id: 'time', label: 'Capture Timestamp', type: 'number', defaultValue: 1, min: 0, max: 3600, step: 0.1, unit: 's' },
      { id: 'duration', label: 'Hold Duration', type: 'slider', defaultValue: 3, min: 0.5, max: 15, step: 0.5, unit: 's' },
      { id: 'fps', label: 'Frame Rate', type: 'select', defaultValue: '30', options: [
        { label: '24 fps', value: '24' },
        { label: '30 fps', value: '30' },
      ] },
      QUALITY_CRF_PARAM,
      OUTPUT_FORMAT_PARAM,
    ],
    validate: (p) => (Number(p.time) < 0 ? 'Timestamp cannot be negative.' : null),
    buildArgs: (p, ext) => {
      const fps = Number(p.fps) || 30;
      const dur = Math.max(0.5, Number(p.duration) || 3);
      const vf = `trim=start=${p.time}:duration=0.05,setpts=PTS-STARTPTS,tpad=stop_mode=clone:stop_duration=${dur},fps=${fps},scale=trunc(iw/2)*2:trunc(ih/2)*2`;
      return buildVideoFilterArgs(vf, { ...p, keepAudio: false }, ext, { prefix: 'freeze_frame' });
    },
  },

  StepPrintTool: {
    id: 'step-print',
    title: 'Step Printing',
    description: 'Create Wong Kar-wai style stuttery stop-motion by dropping frames and stretching remaining frames.',
    params: [
      { id: 'step', label: 'Keep Every Nth Frame', type: 'slider', defaultValue: 4, min: 2, max: 16, step: 1, unit: 'frames' },
      { id: 'preserveDuration', label: 'Preserve Original Duration', type: 'toggle', defaultValue: true },
      QUALITY_CRF_PARAM,
      OUTPUT_FORMAT_PARAM,
    ],
    presets: [
      { label: 'Subtle Cinema', values: { step: 3, preserveDuration: true } },
      { label: 'Stop Motion', values: { step: 6, preserveDuration: true } },
      { label: 'Heavy Stutter', values: { step: 10, preserveDuration: true } },
    ],
    buildArgs: (p, ext) => {
      const step = Math.max(2, Math.round(Number(p.step) || 4));
      const vf = p.preserveDuration
        ? `framestep=${step},setpts=N*${step}/FRAME_RATE/TB`
        : `framestep=${step},setpts=N/FRAME_RATE/TB`;
      return buildVideoFilterArgs(vf, p, ext, { prefix: 'step_print' });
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
      ] },
      QUALITY_CRF_PARAM,
      OUTPUT_FORMAT_PARAM,
    ],
    buildArgs: (p, ext) => {
      const zMax = Number(p.zoomAmount) || 1.25;
      const step = ((zMax - 1) / 150).toFixed(5);
      const size = String(p.resolution || '1280x720');
      let zp = `zoompan=z='min(zoom+${step},${zMax})':d=1:x='iw/2-(iw/zoom/2)':y='ih/2-(ih/zoom/2)':s=${size}:fps=30`;
      if (p.direction === 'zoom-out') {
        zp = `zoompan=z='max(${zMax}-on*${step},1.0)':d=1:x='iw/2-(iw/zoom/2)':y='ih/2-(ih/zoom/2)':s=${size}:fps=30`;
      } else if (p.direction === 'pan-right') {
        zp = `zoompan=z='${zMax}':d=1:x='min(iw-iw/zoom,on*2)':y='ih/2-(ih/zoom/2)':s=${size}:fps=30`;
      } else if (p.direction === 'pan-left') {
        zp = `zoompan=z='${zMax}':d=1:x='max(0,iw-iw/zoom-on*2)':y='ih/2-(ih/zoom/2)':s=${size}:fps=30`;
      }
      return buildVideoFilterArgs(zp, p, ext, { prefix: 'ken_burns' });
    },
  },
};
