import type { FilterToolConfig, ToolPreset } from '@/components/tools/GenericFilterTool';
import { ensureEven, sanitizeColor } from '@/lib/ffmpegHelpers';
import { buildAudioFilterArgs, buildVideoFilterArgs, OUTPUT_FORMAT_PARAM, QUALITY_CRF_PARAM } from './shared';
import {
  clampNum,
  sanitizeOption,
  withEvenDimensions,
} from './videoFilterHelpers';

const DESHAKE_EDGE_LABELS: ReadonlyMap<string, string> = new Map<string, string>([
  ['mirror', 'Mirror Edges'],
  ['clamp', 'Clamp Original'],
  ['blank', 'Black Border'],
]);

const DESHAKE_TIER_LABELS: ReadonlyMap<string, string> = new Map<string, string>([
  ['gentle', 'Gentle Gimbal'],
  ['handheld', 'Walking Handheld'],
  ['heavy', 'Heavy Action'],
]);

const AV_SYNC_BITRATE_LABELS: ReadonlyMap<string, string> = new Map<string, string>([
  ['192k', '192 kbps'],
  ['320k', '320 kbps'],
]);

const AV_SYNC_DIRECTION_LABELS: ReadonlyMap<string, string> = new Map<string, string>([
  ['delay', 'Delay Audio'],
  ['advance', 'Advance Audio'],
  ['zero', 'Zero Offset'],
]);

const AUTO_ROTATE_MODE_LABELS: ReadonlyMap<string, string> = new Map<string, string>([
  ['cw90', '90° Clockwise'],
  ['ccw90', '90° Counter-Clockwise'],
  ['180', '180° Upright'],
]);

const AUTO_ENHANCE_TIER_LABELS: ReadonlyMap<string, string> = new Map<string, string>([
  ['subtle', 'Natural Polish'],
  ['balanced', 'Balanced Clarity'],
  ['vivid', 'Vivid Social Pop'],
  ['high', 'High Impact'],
]);

const AUTO_REFRAME_PRESET_LABELS: ReadonlyMap<string, string> = new Map<string, string>([
  ['1080x1920', '9:16 Vertical (1080×1920)'],
  ['1080x1080', '1:1 Square (1080×1080)'],
  ['1080x1350', '4:5 Portrait (1080×1350)'],
  ['1920x1080', '16:9 Landscape (1920×1080)'],
]);

const AUTO_REFRAME_ANCHOR_LABELS: ReadonlyMap<string, string> = new Map<string, string>([
  ['left', 'Left Third'],
  ['center', 'Center Anchor'],
  ['right', 'Right Third'],
]);

const BG_REMOVE_ENGINE_LABELS: ReadonlyMap<string, string> = new Map<string, string>([
  ['chromakey', 'YUV Chroma Key'],
  ['colorkey', 'RGB Color Key'],
]);

const BG_REMOVE_DESPILL_LABELS: ReadonlyMap<string, string> = new Map<string, string>([
  ['green', 'Green Despill'],
  ['blue', 'Blue Despill'],
  ['off', 'Despill Off'],
]);

const AUDIO_HUM_FREQ_LABELS: ReadonlyMap<string, string> = new Map<string, string>([
  ['60', '60 Hz (Americas)'],
  ['50', '50 Hz (EU/Asia)'],
]);

const AUDIO_HUM_HARMONICS_LABELS: ReadonlyMap<string, string> = new Map<string, string>([
  ['full', 'Notch + 2nd & 3rd Harmonics'],
  ['fundamental', 'Fundamental Only'],
]);

const AUDIO_CLICK_TIER_LABELS: ReadonlyMap<string, string> = new Map<string, string>([
  ['aggressive', 'Aggressive'],
  ['balanced', 'Balanced'],
  ['gentle', 'Gentle'],
]);

const SHAKE_REDUCE_TIER_LABELS: ReadonlyMap<string, string> = new Map<string, string>([
  ['light', 'Light Tripod'],
  ['mount', 'Phone / Mount'],
  ['drone', 'Drone Vibration'],
  ['heavy', 'Heavy Jitter'],
]);

const ROLLING_SHUTTER_TIER_LABELS: ReadonlyMap<string, string> = new Map<string, string>([
  ['panning', 'Phone Panning'],
  ['action', 'Action Jello'],
  ['drone', 'Drone Prop Wobble'],
  ['heavy', 'Heavy CMOS Skew'],
]);

const HORIZON_TILT_TIER_LABELS: ReadonlyMap<string, string> = new Map<string, string>([
  ['subtle', 'Subtle Tilt'],
  ['level', 'Standard Level'],
  ['dutch', 'Dutch Angle'],
]);

const HORIZON_CROP_MODE_LABELS: ReadonlyMap<string, string> = new Map<string, string>([
  ['auto', 'Auto-zoom'],
  ['none', 'No auto-crop (black corners)'],
]);

const FLICKER_MODE_LABELS: ReadonlyMap<string, string> = new Map<string, string>([
  ['am', 'Arithmetic Mean'],
  ['gm', 'Geometric Mean (Smooth)'],
  ['median', 'Median (Spike Resistant)'],
]);

const FLICKER_WINDOW_TIER_LABELS: ReadonlyMap<string, string> = new Map<string, string>([
  ['fast', 'LED / Indoor'],
  ['standard', 'Fluorescent 60Hz'],
  ['wide', 'Timelapse Smooth'],
]);

const DEAD_PIXEL_RADIUS_TIER_LABELS: ReadonlyMap<string, string> = new Map<string, string>([
  ['1', 'Pinpoint Hot Pixel'],
  ['2', 'Medium Speckle'],
  ['3', 'Heavy Sensor Cluster'],
]);

const DEAD_PIXEL_DENOISE_TIER_LABELS: ReadonlyMap<string, string> = new Map<string, string>([
  ['none', 'median only (no spatial denoise)'],
  ['light', 'Light Spatial Polish'],
  ['medium', 'Balanced Sensor Polish'],
  ['heavy', 'Aggressive Night Polish'],
]);

const OBJECT_BLUR_STYLE_LABELS: ReadonlyMap<string, string> = new Map<string, string>([
  ['blur', 'Smooth Gaussian Blur'],
  ['pixelate', 'Mosaic Pixelate'],
]);

const OBJECT_BLUR_INTENSITY_TIER_LABELS: ReadonlyMap<string, string> = new Map<string, string>([
  ['subtle', 'Soft Conceal'],
  ['standard', 'Privacy Safe'],
  ['heavy', 'Maximum Redaction'],
]);

const SMART_CROP_RATIO_LABELS: ReadonlyMap<string, string> = new Map<string, string>([
  ['9:16', '9:16 Vertical (TikTok / Reels)'],
  ['1:1', '1:1 Square Feed'],
  ['4:5', '4:5 Instagram Portrait'],
  ['16:9', '16:9 Widescreen'],
]);

const SMART_CROP_ANCHOR_LABELS: ReadonlyMap<string, string> = new Map<string, string>([
  ['left', 'Left Third'],
  ['center', 'Center Anchor'],
  ['right', 'Right Third'],
]);

const AUTO_COLOR_PROFILE_LABELS: ReadonlyMap<string, string> = new Map<string, string>([
  ['natural', 'Natural Balance'],
  ['vivid', 'Vivid Boost'],
  ['rescue', 'Strong Rescue'],
]);

const FACE_TRACK_FRAMING_LABELS: ReadonlyMap<string, string> = new Map<string, string>([
  ['subtle', 'Subtle Punch-In'],
  ['medium', 'Medium Framing'],
  ['closeup', 'Tight Close-Up'],
]);

const FACE_TRACK_ANCHOR_LABELS: ReadonlyMap<string, string> = new Map<string, string>([
  ['left', 'Left Third'],
  ['center', 'Center Anchor'],
  ['right', 'Right Third'],
]);

const UPSCALE_SCALE_LABELS: ReadonlyMap<string, string> = new Map<string, string>([
  ['1.5', '1.5× Lanczos'],
  ['2', '2× Lanczos'],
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

export const STABILIZE_AI_CONFIGS: Record<string, FilterToolConfig> = {
  // ==================== STABILIZE & FIX ====================
  VideoStabilizeTool: {
    id: 'video-stabilize',
    title: 'Video Stabilize (Deshake)',
    description: 'Smooth handheld camera jitter using FFmpeg motion-vector deshake stabilization.',
    params: [
      { id: 'rx', label: 'Horizontal Search Range', type: 'slider', defaultValue: 24, min: 8, max: 64, step: 4, unit: 'px' },
      { id: 'ry', label: 'Vertical Search Range', type: 'slider', defaultValue: 24, min: 8, max: 64, step: 4, unit: 'px' },
      { id: 'edge', label: 'Edge Fill Mode', type: 'select', defaultValue: 'mirror', options: [
        { label: 'Mirror Edges (Cleanest)', value: 'mirror' },
        { label: 'Clamp Original', value: 'clamp' },
        { label: 'Black Border', value: 'blank' },
      ] },
      QUALITY_CRF_PARAM,
      OUTPUT_FORMAT_PARAM,
    ],
    presets: freezeToolPresets([
      {
        label: 'Gentle Gimbal (16px)',
        description: 'Light 16px horizontal and vertical motion smoothing with seamless mirrored edges',
        values: { rx: 16, ry: 16, edge: 'mirror' },
      },
      {
        label: 'Walking Handheld (32px)',
        description: 'Balanced 32px handheld step stabilization for vlogs and walk-and-talk clips',
        values: { rx: 32, ry: 32, edge: 'mirror' },
      },
      {
        label: 'Heavy Action Shake (56px)',
        description: 'Maximum 56px motion-vector search range for intense sports or vehicle vibration',
        values: { rx: 56, ry: 56, edge: 'mirror' },
      },
      {
        label: 'Clamp Edge Lock (24px)',
        description: '24px deshake with clamped original border pixels to avoid mirror reflections',
        values: { rx: 24, ry: 24, edge: 'clamp' },
      },
    ]),
    getLiveStatus: (p) => {
      const rx = Math.round(clampNum(p.rx, 24, 8, 64, 0));
      const ry = Math.round(clampNum(p.ry, 24, 8, 64, 0));
      const edge = sanitizeOption(p.edge, ['mirror', 'clamp', 'blank'] as const, 'mirror');
      const edgeLabel = DESHAKE_EDGE_LABELS.get(edge) ?? 'Mirror Edges';
      const maxSearch = Math.max(rx, ry);
      const tierKey = maxSearch <= 20 ? 'gentle' : maxSearch >= 44 ? 'heavy' : 'handheld';
      const tierLabel = DESHAKE_TIER_LABELS.get(tierKey) ?? 'Walking Handheld';
      return `Video Stabilize · ${rx}×${ry}px search (${tierLabel}) · ${edgeLabel}`;
    },
    buildArgs: (p, ext) => {
      const rx = Math.round(clampNum(p.rx, 24, 8, 64, 0));
      const ry = Math.round(clampNum(p.ry, 24, 8, 64, 0));
      const edge = sanitizeOption(p.edge, ['mirror', 'clamp', 'blank'] as const, 'mirror');
      return buildVideoFilterArgs(withEvenDimensions(`deshake=rx=${rx}:ry=${ry}:edge=${edge}`), p, ext, { prefix: 'stabilized' });
    },
  },

  ShakeReduceTool: {
    id: 'shake-reduce',
    title: 'Micro-Shake Reducer',
    description: 'Target high-frequency micro-vibrations from tripods, drones, or phone mounts with subtle crop zoom.',
    params: [
      { id: 'strength', label: 'Vibration Damping', type: 'slider', defaultValue: 16, min: 4, max: 48, step: 4, unit: 'px' },
      { id: 'cropZoom', label: 'Edge Trim Zoom', type: 'slider', defaultValue: 1.05, min: 1.0, max: 1.2, step: 0.01, unit: '×' },
      QUALITY_CRF_PARAM,
      OUTPUT_FORMAT_PARAM,
    ],
    presets: freezeToolPresets([
      {
        label: 'Tripod Wind (8px, 1.02×)',
        description: 'Subtle 8px micro-vibration damping with 1.02× edge trim for windy tripod shots',
        values: { strength: 8, cropZoom: 1.02 },
      },
      {
        label: 'Phone Mount (16px, 1.05×)',
        description: 'Balanced 16px damping and 1.05× edge zoom for car dashboards and phone mounts',
        values: { strength: 16, cropZoom: 1.05 },
      },
      {
        label: 'Drone Vibration (28px, 1.08×)',
        description: 'Strong 28px rotor vibration damping with 1.08× edge crop for aerial footage',
        values: { strength: 28, cropZoom: 1.08 },
      },
      {
        label: 'Heavy Jitter (40px, 1.12×)',
        description: 'Maximum 40px high-frequency stabilization and 1.12× crop for rough handheld motion',
        values: { strength: 40, cropZoom: 1.12 },
      },
    ]),
    getLiveStatus: (p) => {
      const strength = Math.round(clampNum(p.strength, 16, 4, 48, 0));
      const z = clampNum(p.cropZoom, 1.05, 1.0, 1.2, 2);
      const tierKey =
        strength <= 12 ? 'light' : strength <= 20 ? 'mount' : strength <= 32 ? 'drone' : 'heavy';
      const tierLabel = SHAKE_REDUCE_TIER_LABELS.get(tierKey) ?? 'Phone / Mount';
      const cropLabel = z > 1 ? `${z.toFixed(2)}× edge crop` : 'No edge crop';
      return `Micro-Shake Reduce · ${strength}px damping (${tierLabel}) · ${cropLabel}`;
    },
    buildArgs: (p, ext) => {
      const strength = Math.round(clampNum(p.strength, 16, 4, 48, 0));
      const z = clampNum(p.cropZoom, 1.05, 1.0, 1.2, 2);
      const cropPart = z > 1 ? `,scale=trunc(iw*${z}/2)*2:trunc(ih*${z}/2)*2,crop=trunc(iw/${z}/2)*2:trunc(ih/${z}/2)*2` : '';
      const vf = withEvenDimensions(`deshake=rx=${strength}:ry=${strength}:edge=mirror${cropPart}`);
      return buildVideoFilterArgs(vf, p, ext, { prefix: 'shake_reduced' });
    },
  },

  RollingShutterFixTool: {
    id: 'rolling-shutter-fix',
    title: 'Rolling Shutter & Jello Fix',
    description: 'Mitigate CMOS rolling-shutter wobble and wide-lens edge warping using lens correction + deshake.',
    params: [
      { id: 'warp', label: 'Edge Warp Correction', type: 'slider', defaultValue: 0.12, min: 0.02, max: 0.4, step: 0.02 },
      { id: 'deshake', label: 'Wobble Stabilization', type: 'slider', defaultValue: 16, min: 4, max: 40, step: 4, unit: 'px' },
      QUALITY_CRF_PARAM,
      OUTPUT_FORMAT_PARAM,
    ],
    presets: freezeToolPresets([
      {
        label: 'Phone Panning (0.08, 12px)',
        description: 'Gentle 0.08 edge warp and 12px wobble damping for handheld smartphone pans',
        values: { warp: 0.08, deshake: 12 },
      },
      {
        label: 'Action Cam Jello (0.14, 16px)',
        description: 'Calibrated 0.14 CMOS skew fix and 16px deshake for action cameras',
        values: { warp: 0.14, deshake: 16 },
      },
      {
        label: 'Drone Prop Wobble (0.22, 24px)',
        description: 'Targeted 0.22 edge warp correction and 24px damping for drone propeller jello',
        values: { warp: 0.22, deshake: 24 },
      },
      {
        label: 'Heavy CMOS Skew (0.32, 32px)',
        description: 'Aggressive 0.32 rolling-shutter correction and 32px stabilization for severe skew',
        values: { warp: 0.32, deshake: 32 },
      },
    ]),
    getLiveStatus: (p) => {
      const w = clampNum(p.warp, 0.12, 0.02, 0.4, 2);
      const ds = Math.round(clampNum(p.deshake, 16, 4, 40, 0));
      const tierKey = w <= 0.1 ? 'panning' : w <= 0.18 ? 'action' : w <= 0.26 ? 'drone' : 'heavy';
      const tierLabel = ROLLING_SHUTTER_TIER_LABELS.get(tierKey) ?? 'Action Jello';
      return `Rolling Shutter Fix: ${w.toFixed(2)} edge warp correction (${tierLabel}) · ${ds}px wobble damping`;
    },
    buildArgs: (p, ext) => {
      const w = clampNum(p.warp, 0.12, 0.02, 0.4, 3);
      const ds = Math.round(clampNum(p.deshake, 16, 4, 40, 0));
      const vf = withEvenDimensions(`deshake=rx=${ds}:ry=${ds}:edge=mirror,lenscorrection=k1=${(-w).toFixed(3)}:k2=${(w / 2).toFixed(3)}`);
      return buildVideoFilterArgs(vf, p, ext, { prefix: 'rolling_shutter_fixed' });
    },
  },

  HorizonLevelTool: {
    id: 'horizon-level',
    title: 'Horizon Leveler',
    description: 'Straighten tilted horizons with fine degree rotation and automatic zoom-crop to hide black corners.',
    params: [
      { id: 'angle', label: 'Tilt Correction Angle', type: 'slider', defaultValue: 2.0, min: -25, max: 25, step: 0.5, unit: '°' },
      { id: 'autoZoom', label: 'Auto-Zoom to Remove Corners', type: 'toggle', defaultValue: true },
      QUALITY_CRF_PARAM,
      OUTPUT_FORMAT_PARAM,
    ],
    presets: freezeToolPresets([
      {
        label: 'Subtle Tilt (+1.5°)',
        description: 'Gently corrects minor tripod or gimbal horizon drift with clean auto-zoom crop',
        values: { angle: 1.5, autoZoom: true },
      },
      {
        label: 'Level Right (+3°)',
        description: 'Straightens rightward handheld tilt by +3° while automatically hiding black corners',
        values: { angle: 3, autoZoom: true },
      },
      {
        label: 'Level Left (-3°)',
        description: 'Straightens leftward handheld tilt by -3° with automatic edge-fill zoom',
        values: { angle: -3, autoZoom: true },
      },
      {
        label: 'Dutch Angle (+8°, No Crop)',
        description: 'Applies a bold +8° stylized Dutch tilt preserving the full uncropped frame',
        values: { angle: 8, autoZoom: false },
      },
    ]),
    getLiveStatus: (p) => {
      const deg = clampNum(p.angle, 2.0, -25, 25, 1);
      const sign = deg > 0 ? '+' : '';
      const absDeg = Math.abs(deg);
      const tierKey = absDeg <= 2 ? 'subtle' : absDeg <= 5 ? 'level' : 'dutch';
      const tierLabel = HORIZON_TILT_TIER_LABELS.get(tierKey) ?? 'Standard Level';
      const zoomPct = p.autoZoom ? Math.round((1 + absDeg * 0.022) * 100) : 100;
      const cropKey = p.autoZoom ? 'auto' : 'none';
      const baseCropLabel = HORIZON_CROP_MODE_LABELS.get(cropKey) ?? 'Auto-zoom';
      const cropLabel = p.autoZoom ? `${baseCropLabel} ${zoomPct}%` : baseCropLabel;
      return `Horizon Level · ${sign}${deg.toFixed(1)}° (${tierLabel}) · ${cropLabel}`;
    },
    getPreviewStyle: (p) => {
      const deg = clampNum(p.angle, 2.0, -25, 25, 1);
      const zoom = p.autoZoom ? 1 + Math.abs(deg) * 0.02 : 1;
      return { transform: `rotate(${deg}deg) scale(${zoom.toFixed(2)})` };
    },
    buildArgs: (p, ext) => {
      const deg = clampNum(p.angle, 2.0, -25, 25, 2);
      const zoom = p.autoZoom ? (1 + Math.abs(deg) * 0.022).toFixed(3) : '1';
      const zoomPart = p.autoZoom && Math.abs(deg) > 0
        ? `,scale=trunc(iw*${zoom}/2)*2:trunc(ih*${zoom}/2)*2,crop=trunc(iw/${zoom}/2)*2:trunc(ih/${zoom}/2)*2`
        : '';
      const vf = withEvenDimensions(`rotate=${deg}*PI/180:fillcolor=black${zoomPart}`);
      return buildVideoFilterArgs(vf, p, ext, { prefix: 'horizon_leveled' });
    },
  },

  AutoRotateFixTool: {
    id: 'auto-rotate-fix',
    title: 'Orientation Fix',
    description: 'Correct sideways or upside-down phone recordings cleanly and re-encode upright.',
    params: [
      { id: 'mode', label: 'Correction Direction', type: 'select', defaultValue: 'cw90', options: [
        { label: 'Rotate 90° Clockwise', value: 'cw90' },
        { label: 'Rotate 90° Counter-Clockwise', value: 'ccw90' },
        { label: 'Flip 180° Upright', value: '180' },
      ] },
      QUALITY_CRF_PARAM,
      OUTPUT_FORMAT_PARAM,
    ],
    presets: freezeToolPresets([
      {
        label: 'Rotate 90° CW',
        description: 'Turns sideways left-tilted smartphone video 90 degrees clockwise to upright',
        values: { mode: 'cw90', crf: 20 },
      },
      {
        label: 'Rotate 90° CCW',
        description: 'Turns sideways right-tilted smartphone video 90 degrees counter-clockwise to upright',
        values: { mode: 'ccw90', crf: 20 },
      },
      {
        label: 'Flip 180° Upright',
        description: 'Corrects upside-down handheld or mounted camera footage cleanly',
        values: { mode: '180', crf: 20 },
      },
      {
        label: 'High-Quality 90° CW',
        description: '90° clockwise upright correction at high-fidelity CRF 18 encoding',
        values: { mode: 'cw90', crf: 18 },
      },
    ]),
    getLiveStatus: (p) => {
      const mode = sanitizeOption(p.mode, ['cw90', 'ccw90', '180'] as const, 'cw90');
      const modeLabel = AUTO_ROTATE_MODE_LABELS.get(mode) ?? '90° Clockwise';
      const crf = Math.round(clampNum(p.crf, 20, 14, 35, 0));
      return `Orientation Fix · ${modeLabel} · Quality CRF ${crf}`;
    },
    getPreviewStyle: (p) => ({
      transform: p.mode === 'cw90' ? 'rotate(90deg)' : p.mode === 'ccw90' ? 'rotate(-90deg)' : 'rotate(180deg)',
    }),
    buildArgs: (p, ext) => {
      const mode = sanitizeOption(p.mode, ['cw90', 'ccw90', '180'] as const, 'cw90');
      const vf = mode === 'ccw90' ? 'transpose=2' : mode === '180' ? 'transpose=2,transpose=2' : 'transpose=1';
      return buildVideoFilterArgs(withEvenDimensions(vf), p, ext, { prefix: 'orientation_fixed' });
    },
  },

  FlickerRemoveTool: {
    id: 'flicker-remove',
    title: 'Flicker Remover',
    description: 'Eliminate LED/fluorescent lighting flicker and timelapse exposure pulsing using FFmpeg deflicker.',
    params: [
      { id: 'size', label: 'Temporal Averaging Window', type: 'slider', defaultValue: 7, min: 2, max: 30, step: 1, unit: 'frames' },
      { id: 'mode', label: 'Averaging Mode', type: 'select', defaultValue: 'am', options: [
        { label: 'Arithmetic Mean (Standard)', value: 'am' },
        { label: 'Geometric Mean (Smooth)', value: 'gm' },
        { label: 'Median (Spike Resistant)', value: 'median' },
      ] },
      QUALITY_CRF_PARAM,
      OUTPUT_FORMAT_PARAM,
    ],
    presets: freezeToolPresets([
      {
        label: 'LED / Indoor (5f Mean)',
        description: 'Fast 5-frame arithmetic mean averaging to eliminate indoor LED PWM flicker',
        values: { size: 5, mode: 'am' },
      },
      {
        label: 'Fluorescent 60Hz (7f Smooth)',
        description: 'Smooth 7-frame geometric mean deflicker tuned for 50/60 Hz fluorescent banding',
        values: { size: 7, mode: 'gm' },
      },
      {
        label: 'Timelapse Smooth (15f Smooth)',
        description: 'Wide 15-frame geometric averaging to smooth sunrise and sunset timelapse exposure steps',
        values: { size: 15, mode: 'gm' },
      },
      {
        label: 'Heavy Spike Guard (11f Median)',
        description: '11-frame spike-resistant median deflicker that rejects sudden strobe or flash pulses',
        values: { size: 11, mode: 'median' },
      },
    ]),
    getLiveStatus: (p) => {
      const size = Math.round(clampNum(p.size, 7, 2, 30, 0));
      const mode = sanitizeOption(p.mode, ['am', 'gm', 'median'] as const, 'am');
      const modeLabel = FLICKER_MODE_LABELS.get(mode) ?? 'Arithmetic Mean';
      const windowKey = size <= 5 ? 'fast' : size <= 11 ? 'standard' : 'wide';
      const windowLabel = FLICKER_WINDOW_TIER_LABELS.get(windowKey) ?? 'Fluorescent 60Hz';
      return `Deflicker · ${size}-frame window (${windowLabel}) · ${modeLabel}`;
    },
    buildArgs: (p, ext) => {
      const size = Math.round(clampNum(p.size, 7, 2, 30, 0));
      const mode = sanitizeOption(p.mode, ['am', 'gm', 'median'] as const, 'am');
      return buildVideoFilterArgs(withEvenDimensions(`deflicker=s=${size}:m=${mode}`), p, ext, { prefix: 'deflickered' });
    },
  },

  DeadPixelFixTool: {
    id: 'dead-pixel-fix',
    title: 'Hot / Dead Pixel Fix',
    description: 'Remove stuck sensor hot pixels and salt-and-pepper speckles using median + spatial denoising.',
    params: [
      { id: 'radius', label: 'Median Filter Radius', type: 'slider', defaultValue: 1, min: 1, max: 3, step: 1, unit: 'px' },
      { id: 'denoise', label: 'Spatial Polish (hqdn3d)', type: 'slider', defaultValue: 3, min: 0, max: 10, step: 1 },
      QUALITY_CRF_PARAM,
      OUTPUT_FORMAT_PARAM,
    ],
    presets: freezeToolPresets([
      {
        label: 'Light Hot Pixel (1px, 0)',
        description: 'Pure 1px median replacement for isolated stuck sensor pixels without softening fine detail',
        values: { radius: 1, denoise: 0 },
      },
      {
        label: 'Standard Sensor Fix (1px, 3)',
        description: '1px median hot-pixel removal paired with balanced 3/10 hqdn3d spatial polish',
        values: { radius: 1, denoise: 3 },
      },
      {
        label: 'Heavy Speckle (2px, 5)',
        description: '2px median kernel with 5/10 spatial denoising for multi-pixel salt-and-pepper speckles',
        values: { radius: 2, denoise: 5 },
      },
      {
        label: 'Aggressive Night Sensor (3px, 8)',
        description: '3px median cluster suppression and 8/10 hqdn3d cleanup for high-ISO low-light footage',
        values: { radius: 3, denoise: 8 },
      },
    ]),
    getLiveStatus: (p) => {
      const radius = Math.round(clampNum(p.radius, 1, 1, 3, 0));
      const denoise = Math.round(clampNum(p.denoise, 3, 0, 10, 0));
      const radiusLabel = DEAD_PIXEL_RADIUS_TIER_LABELS.get(String(radius)) ?? 'Pinpoint Hot Pixel';
      const denoiseKey =
        denoise === 0 ? 'none' : denoise <= 3 ? 'light' : denoise <= 6 ? 'medium' : 'heavy';
      const denoiseTier = DEAD_PIXEL_DENOISE_TIER_LABELS.get(denoiseKey) ?? 'Balanced Sensor Polish';
      const polish =
        denoise > 0 ? `hqdn3d polish ${denoise}/10 (${denoiseTier})` : denoiseTier;
      return `Hot / Dead Pixel Fix: ${radius}px median radius (${radiusLabel}) · ${polish}`;
    },
    buildArgs: (p, ext) => {
      const radius = Math.round(clampNum(p.radius, 1, 1, 3, 0));
      const denoise = Math.round(clampNum(p.denoise, 3, 0, 10, 0));
      const parts = [`median=radius=${radius}`];
      if (denoise > 0) parts.push(`hqdn3d=${denoise}:${denoise}:2:2`);
      return buildVideoFilterArgs(withEvenDimensions(parts.join(',')), p, ext, { prefix: 'dead_pixel_fixed' });
    },
  },

  AudioHumRemoveTool: {
    id: 'audio-hum-remove',
    title: 'Audio Hum Remover (50/60 Hz)',
    description: 'Surgically notch out 50Hz/60Hz AC mains electrical hum and its 2nd & 3rd harmonics without thinning bass.',
    params: [
      { id: 'freq', label: 'Mains Frequency', type: 'select', defaultValue: '60', options: [
        { label: '60 Hz (North America / Americas)', value: '60' },
        { label: '50 Hz (Europe / Asia / Australia)', value: '50' },
      ] },
      { id: 'harmonics', label: 'Also Notch 2nd & 3rd Harmonics', type: 'toggle', defaultValue: true },
      { id: 'bitrate', label: 'Audio Bitrate', type: 'select', defaultValue: '192k', options: [
        { label: '192 kbps', value: '192k' },
        { label: '320 kbps', value: '320k' },
      ] },
    ],
    presets: freezeToolPresets([
      {
        label: '60 Hz Full Notch',
        description: 'Removes 60 Hz AC mains hum plus 120 Hz & 180 Hz harmonics (Americas)',
        values: { freq: '60', harmonics: true, bitrate: '192k' },
      },
      {
        label: '50 Hz Full Notch',
        description: 'Removes 50 Hz AC mains hum plus 100 Hz & 150 Hz harmonics (EU/Asia)',
        values: { freq: '50', harmonics: true, bitrate: '192k' },
      },
      {
        label: '60 Hz Fundamental Only',
        description: 'Surgical single 60 Hz notch preserving low-mid vocal warmth',
        values: { freq: '60', harmonics: false, bitrate: '192k' },
      },
      {
        label: '50 Hz Studio 320k',
        description: 'Full 50 Hz harmonic notch with archival 320 kbps audio encoding',
        values: { freq: '50', harmonics: true, bitrate: '320k' },
      },
    ]),
    getLiveStatus: (p) => {
      const freq = sanitizeOption(p.freq, ['60', '50'] as const, '60');
      const freqLabel = AUDIO_HUM_FREQ_LABELS.get(freq) ?? '60 Hz (Americas)';
      const harmonicsKey = p.harmonics ? 'full' : 'fundamental';
      const harmonicsLabel =
        AUDIO_HUM_HARMONICS_LABELS.get(harmonicsKey) ?? 'Notch + 2nd & 3rd Harmonics';
      const bitrate = sanitizeOption(p.bitrate, ['192k', '320k'] as const, '192k');
      const bitrateLabel = AV_SYNC_BITRATE_LABELS.get(bitrate) ?? '192 kbps';
      return `Audio Hum Remover · ${freqLabel} · ${harmonicsLabel} · ${bitrateLabel}`;
    },
    buildArgs: (p, ext) => {
      const f = Number(p.freq) || 60;
      const filters = [`bandreject=f=${f}:t=q:w=6`];
      if (p.harmonics) {
        filters.push(`bandreject=f=${f * 2}:t=q:w=6`, `bandreject=f=${f * 3}:t=q:w=6`);
      }
      return buildAudioFilterArgs(filters.join(','), p, ext, 'hum_removed');
    },
  },

  AudioClickRemoveTool: {
    id: 'audio-click-remove',
    title: 'Audio Click & Pop Remover',
    description: 'Repair microphone pops, vinyl crackle, and digital audio clicks using FFmpeg adeclick.',
    params: [
      { id: 'threshold', label: 'Click Detection Sensitivity', type: 'slider', defaultValue: 2, min: 1, max: 10, step: 0.5 },
      { id: 'window', label: 'Analysis Window', type: 'slider', defaultValue: 55, min: 20, max: 100, step: 5, unit: 'ms' },
      { id: 'bitrate', label: 'Audio Bitrate', type: 'select', defaultValue: '192k', options: [
        { label: '192 kbps', value: '192k' },
        { label: '320 kbps', value: '320k' },
      ] },
    ],
    presets: freezeToolPresets([
      {
        label: 'Light Voice Pops',
        description: 'Gentle threshold (3.5) and 45 ms window for subtle vocal plosives and mouth ticks',
        values: { threshold: 3.5, window: 45, bitrate: '192k' },
      },
      {
        label: 'Balanced De-Click',
        description: 'Default 2.0 threshold and 55 ms window for everyday dialogue & mic clicks',
        values: { threshold: 2, window: 55, bitrate: '192k' },
      },
      {
        label: 'Vinyl Crackle Repair',
        description: 'Sensitive 1.5 threshold and 70 ms window for dense vinyl crackle and static pops',
        values: { threshold: 1.5, window: 70, bitrate: '192k' },
      },
      {
        label: 'Studio Master 320k',
        description: 'Balanced click/pop repair exported at studio 320 kbps audio bitrate',
        values: { threshold: 2, window: 55, bitrate: '320k' },
      },
    ]),
    getLiveStatus: (p) => {
      const threshold = clampNum(p.threshold, 2, 1, 10, 1);
      const windowMs = Math.round(clampNum(p.window, 55, 20, 100, 0));
      const tierKey = threshold <= 1.5 ? 'aggressive' : threshold >= 3.5 ? 'gentle' : 'balanced';
      const tierLabel = AUDIO_CLICK_TIER_LABELS.get(tierKey) ?? 'Balanced';
      const bitrate = sanitizeOption(p.bitrate, ['192k', '320k'] as const, '192k');
      const bitrateLabel = AV_SYNC_BITRATE_LABELS.get(bitrate) ?? '192 kbps';
      return `Audio Click & Pop Remover · Threshold ${threshold.toFixed(1)} (${tierLabel}) · ${windowMs} ms window · ${bitrateLabel}`;
    },
    buildArgs: (p, ext) => buildAudioFilterArgs(`adeclick=w=${p.window}:t=${p.threshold}`, p, ext, 'declicked'),
  },

  SyncAudioVideoTool: {
    id: 'sync-audio-video',
    title: 'Sync Audio & Video',
    description: 'Fix lip-sync drift by shifting audio earlier or later in milliseconds while keeping video lossless.',
    params: [
      { id: 'delay', label: 'Audio Offset (+ delays, - advances)', type: 'slider', defaultValue: 200, min: -2500, max: 2500, step: 25, unit: 'ms' },
      { id: 'bitrate', label: 'Audio Bitrate', type: 'select', defaultValue: '192k', options: [
        { label: '192 kbps', value: '192k' },
        { label: '320 kbps', value: '320k' },
      ] },
    ],
    presets: freezeToolPresets([
      {
        label: 'Delay Audio +150ms',
        description: 'Shifts early Bluetooth or capture-card audio later by 150ms to match lip movement',
        values: { delay: 150, bitrate: '192k' },
      },
      {
        label: 'Delay Audio +350ms',
        description: 'Corrects heavier 350ms early-audio drift from wireless mics or screen recorders',
        values: { delay: 350, bitrate: '192k' },
      },
      {
        label: 'Advance Audio -150ms',
        description: 'Pulls lagging audio 150ms earlier by trimming the leading audio offset cleanly',
        values: { delay: -150, bitrate: '192k' },
      },
      {
        label: 'Studio 320k (+200ms)',
        description: '200ms lip-sync delay with high-fidelity 320 kbps audio re-encoding',
        values: { delay: 200, bitrate: '320k' },
      },
    ]),
    getLiveStatus: (p) => {
      const delayMs = Math.round(clampNum(p.delay, 200, -2500, 2500, 0));
      const dirKey = delayMs > 0 ? 'delay' : delayMs < 0 ? 'advance' : 'zero';
      const dirLabel = AV_SYNC_DIRECTION_LABELS.get(dirKey) ?? 'Zero Offset';
      const bitrate = sanitizeOption(p.bitrate, ['192k', '320k'] as const, '192k');
      const bitrateLabel = AV_SYNC_BITRATE_LABELS.get(bitrate) ?? '192 kbps';
      const signed = delayMs > 0 ? `+${delayMs} ms` : `${delayMs} ms`;
      return `Sync Audio & Video · ${dirLabel} (${signed}) · ${bitrateLabel} · Lossless Video`;
    },
    buildArgs: (p, ext) => {
      const d = Math.round(Number(p.delay) || 0);
      if (d >= 0) return buildAudioFilterArgs(`adelay=${d}|${d}`, p, ext, 'av_synced');
      return buildAudioFilterArgs(`atrim=start=${(Math.abs(d) / 1000).toFixed(3)},asetpts=PTS-STARTPTS`, p, ext, 'av_synced');
    },
  },

  // ==================== ENHANCEMENT & SMART FILTERS ====================
  AutoEnhanceTool: {
    id: 'auto-enhance',
    title: 'Auto Enhance',
    description: 'One-click automatic clarity, dynamic contrast, color vibrance, and optional FFmpeg noise cleanup.',
    params: [
      { id: 'strength', label: 'Enhancement Intensity', type: 'slider', defaultValue: 0.6, min: 0.1, max: 1.5, step: 0.1 },
      { id: 'denoise', label: 'Clean Sensor Noise (hqdn3d)', type: 'toggle', defaultValue: true },
      { id: 'sharpen', label: 'Crisp Micro-Detail (unsharp)', type: 'toggle', defaultValue: true },
      QUALITY_CRF_PARAM,
      OUTPUT_FORMAT_PARAM,
    ],
    presets: freezeToolPresets([
      {
        label: 'Natural Polish (0.4)',
        description: 'Subtle clarity, light contrast lift, sensor denoise, and gentle unsharp detail',
        values: { strength: 0.4, denoise: true, sharpen: true },
      },
      {
        label: 'Balanced Clarity (0.6)',
        description: 'All-around contrast, natural vibrance, hqdn3d cleanup, and crisp micro-detail',
        values: { strength: 0.6, denoise: true, sharpen: true },
      },
      {
        label: 'Vivid Social Pop (0.9)',
        description: 'Punchy color saturation and contrast tailored for YouTube Shorts, Reels, and TikTok',
        values: { strength: 0.9, denoise: true, sharpen: true },
      },
      {
        label: 'High Impact Crisp (1.3)',
        description: 'Bold dynamic contrast and strong unsharp micro-detail without smoothing texture',
        values: { strength: 1.3, denoise: false, sharpen: true },
      },
    ]),
    getLiveStatus: (p) => {
      const s = clampNum(p.strength, 0.6, 0.1, 1.5, 1);
      const tierKey = s <= 0.45 ? 'subtle' : s <= 0.75 ? 'balanced' : s <= 1.1 ? 'vivid' : 'high';
      const tierLabel = AUTO_ENHANCE_TIER_LABELS.get(tierKey) ?? 'Balanced Clarity';
      const denoiseLabel = p.denoise ? 'Denoise On' : 'Denoise Off';
      const sharpenLabel = p.sharpen ? 'Sharpen On' : 'Sharpen Off';
      return `Auto Enhance · ${s.toFixed(1)}× (${tierLabel}) · ${denoiseLabel} · ${sharpenLabel}`;
    },
    getPreviewStyle: (p) => {
      const s = clampNum(p.strength, 0.6, 0.1, 1.5, 2);
      return { filter: `contrast(${(1 + s * 0.14).toFixed(2)}) saturate(${(1 + s * 0.2).toFixed(2)}) brightness(${(1 + s * 0.04).toFixed(2)})` };
    },
    buildArgs: (p, ext) => {
      const s = clampNum(p.strength, 0.6, 0.1, 1.5, 2);
      const parts: string[] = [];
      if (p.denoise) parts.push('hqdn3d=2:1.5:3:2.5');
      parts.push(`eq=contrast=${(1 + s * 0.14).toFixed(2)}:brightness=${(s * 0.025).toFixed(3)}:saturation=${(1 + s * 0.22).toFixed(2)}`);
      if (p.sharpen) parts.push(`unsharp=5:5:${(0.4 + s * 0.6).toFixed(2)}:5:5:0`);
      return buildVideoFilterArgs(withEvenDimensions(parts.join(',')), p, ext, { prefix: 'auto_enhanced' });
    },
  },

  SmartCropAiTool: {
    id: 'smart-crop-ai',
    title: 'Center Aspect Crop',
    description: 'Crop video to vertical, square, or portrait aspect ratios with configurable horizontal focus offset using FFmpeg crop.',
    badge: 'Filter Preset',
    params: [
      { id: 'ratio', label: 'Target Aspect Ratio', type: 'select', defaultValue: '9:16', options: [
        { label: '9:16 Vertical (TikTok / Reels)', value: '9:16' },
        { label: '1:1 Square', value: '1:1' },
        { label: '4:5 Instagram Portrait', value: '4:5' },
        { label: '16:9 Widescreen', value: '16:9' },
      ] },
      { id: 'focusX', label: 'Subject Horizontal Focus', type: 'slider', defaultValue: 50, min: 0, max: 100, step: 5, unit: '%' },
      QUALITY_CRF_PARAM,
      OUTPUT_FORMAT_PARAM,
    ],
    presets: freezeToolPresets([
      {
        label: 'TikTok / Reels 9:16 Center',
        description: 'Center-anchored 9:16 vertical crop optimized for TikTok, Instagram Reels, and YouTube Shorts',
        values: { ratio: '9:16', focusX: 50, crf: 20 },
      },
      {
        label: 'Square Feed 1:1 Center',
        description: 'Balanced 1:1 square center crop for LinkedIn, X, and Instagram grid video posts',
        values: { ratio: '1:1', focusX: 50, crf: 20 },
      },
      {
        label: 'Instagram 4:5 Portrait',
        description: 'High-clarity 4:5 feed portrait crop at CRF 19 maximizing vertical mobile screen space',
        values: { ratio: '4:5', focusX: 50, crf: 19 },
      },
      {
        label: 'Vertical 9:16 Left Subject',
        description: 'Left-third 30% horizontal focus anchor keeping off-center interview subjects framed in 9:16',
        values: { ratio: '9:16', focusX: 30, crf: 19 },
      },
    ]),
    getLiveStatus: (p) => {
      const ratio = sanitizeOption(p.ratio, ['9:16', '1:1', '4:5', '16:9'] as const, '9:16');
      const focusX = Math.round(clampNum(p.focusX, 50, 0, 100, 0));
      const crf = clampNum(p.crf, 20, 14, 35, 0);
      const ratioLabel = SMART_CROP_RATIO_LABELS.get(ratio) ?? '9:16 Vertical (TikTok / Reels)';
      const anchorKey = focusX <= 35 ? 'left' : focusX >= 65 ? 'right' : 'center';
      const anchorLabel = SMART_CROP_ANCHOR_LABELS.get(anchorKey) ?? 'Center Anchor';
      return `Center Aspect Crop · ${ratioLabel} · Focus ${focusX}% (${anchorLabel}) · Quality CRF ${crf}`;
    },
    buildArgs: (p, ext) => {
      const ratio = sanitizeOption(p.ratio, ['9:16', '1:1', '4:5', '16:9'] as const, '9:16');
      const [rw, rh] = ratio.split(':').map(Number);
      const fx = clampNum(p.focusX, 50, 0, 100, 0) / 100;
      const cw = `trunc(min(iw\\,ih*${rw}/${rh})/2)*2`;
      const ch = `trunc(min(ih\\,iw*${rh}/${rw})/2)*2`;
      const vf = `crop=${cw}:${ch}:(iw-ow)*${fx.toFixed(2)}:(ih-oh)/2,setsar=1`;
      return buildVideoFilterArgs(vf, p, ext, { prefix: 'smart_cropped' });
    },
  },

  AutoColorCorrectAiTool: {
    id: 'auto-color-correct-ai',
    title: 'Auto Color Correct',
    description: 'Automatically expand flat tonal range and restore natural saturation using FFmpeg histogram equalization.',
    params: [
      { id: 'strength', label: 'Correction Strength', type: 'slider', defaultValue: 0.3, min: 0.05, max: 0.9, step: 0.05 },
      { id: 'saturation', label: 'Natural Vibrance', type: 'slider', defaultValue: 1.12, min: 0.7, max: 1.6, step: 0.04 },
      QUALITY_CRF_PARAM,
      OUTPUT_FORMAT_PARAM,
    ],
    presets: freezeToolPresets([
      {
        label: 'Subtle Recovery',
        description: 'Gentle 15% histogram equalization and 1.04× vibrance lift for naturally lit interviews',
        values: { strength: 0.15, saturation: 1.04 },
      },
      {
        label: 'Balanced Daylight',
        description: 'Standard 30% tonal expansion and 1.12× natural vibrance for everyday outdoor or indoor clips',
        values: { strength: 0.3, saturation: 1.12 },
      },
      {
        label: 'Vivid Punch',
        description: 'Energetic 55% histogram contrast lift and 1.28× saturation boost for social reels and travel footage',
        values: { strength: 0.55, saturation: 1.28 },
      },
      {
        label: 'Rescue Flat Log',
        description: 'Strong 75% dynamic-range recovery and 1.36× vibrance restoration for washed-out or flat log video',
        values: { strength: 0.75, saturation: 1.36 },
      },
    ]),
    getLiveStatus: (p) => {
      const strength = clampNum(p.strength, 0.3, 0.05, 0.9, 2);
      const sat = clampNum(p.saturation, 1.12, 0.7, 1.6, 2);
      const profileKey = strength >= 0.65 ? 'rescue' : strength >= 0.4 ? 'vivid' : 'natural';
      const profile = AUTO_COLOR_PROFILE_LABELS.get(profileKey) ?? 'Natural Balance';
      return `Auto Color Correct · ${profile} (${Math.round(strength * 100)}% equalization) · Vibrance ${sat.toFixed(2)}×`;
    },
    buildArgs: (p, ext) => {
      const strength = clampNum(p.strength, 0.3, 0.05, 0.9, 2);
      const sat = clampNum(p.saturation, 1.12, 0.7, 1.6, 2);
      return buildVideoFilterArgs(withEvenDimensions(`histeq=strength=${strength}:intensity=0.22,eq=saturation=${sat}`), p, ext, { prefix: 'auto_color' });
    },
  },

  ObjectBlurTool: {
    id: 'object-blur',
    title: 'Region / Privacy Blur',
    description: 'Blur or pixelate a specific rectangular region (face, license plate, watermark) with X, Y, Width, Height, and intensity controls.',
    badge: 'Filter Preset',
    params: [
      { id: 'style', label: 'Censor Style', type: 'select', defaultValue: 'blur', options: [
        { label: 'Smooth Gaussian Blur', value: 'blur' },
        { label: 'Mosaic Pixelate', value: 'pixelate' },
      ] },
      { id: 'xPct', label: 'Region X Position', type: 'slider', defaultValue: 35, min: 0, max: 90, step: 5, unit: '%' },
      { id: 'yPct', label: 'Region Y Position', type: 'slider', defaultValue: 25, min: 0, max: 90, step: 5, unit: '%' },
      { id: 'wPct', label: 'Region Width', type: 'slider', defaultValue: 30, min: 10, max: 80, step: 5, unit: '%' },
      { id: 'hPct', label: 'Region Height', type: 'slider', defaultValue: 30, min: 10, max: 80, step: 5, unit: '%' },
      { id: 'blur', label: 'Blur / Mosaic Intensity', type: 'slider', defaultValue: 16, min: 4, max: 35, step: 2, unit: 'px' },
      QUALITY_CRF_PARAM,
      OUTPUT_FORMAT_PARAM,
    ],
    presets: freezeToolPresets([
      {
        label: 'Center Face Blur',
        description: 'Smooth 18px Gaussian blur centered on talking-head or subject face region',
        values: { style: 'blur', xPct: 35, yPct: 20, wPct: 30, hPct: 35, blur: 18 },
      },
      {
        label: 'License Plate Mosaic',
        description: '14px mosaic pixelation positioned over lower-center vehicle license plate zones',
        values: { style: 'pixelate', xPct: 30, yPct: 65, wPct: 40, hPct: 20, blur: 14 },
      },
      {
        label: 'Top-Right Logo Blur',
        description: 'Clean 16px Gaussian blur targeting broadcast bugs and corner watermarks',
        values: { style: 'blur', xPct: 75, yPct: 5, wPct: 20, hPct: 15, blur: 16 },
      },
      {
        label: 'Lower-Third Privacy Bar',
        description: 'Wide 20px mosaic strip redacting sensitive names, tickers, or screen-recording footers',
        values: { style: 'pixelate', xPct: 5, yPct: 75, wPct: 80, hPct: 20, blur: 20 },
      },
    ]),
    getLiveStatus: (p) => {
      const style = sanitizeOption(p.style, ['blur', 'pixelate'] as const, 'blur');
      const styleLabel = OBJECT_BLUR_STYLE_LABELS.get(style) ?? 'Smooth Gaussian Blur';
      const xPct = Math.round(clampNum(p.xPct, 35, 0, 90, 0));
      const yPct = Math.round(clampNum(p.yPct, 25, 0, 90, 0));
      const wPct = Math.round(clampNum(p.wPct, 30, 10, 80, 0));
      const hPct = Math.round(clampNum(p.hPct, 30, 10, 80, 0));
      const blur = Math.round(clampNum(p.blur, 16, 4, 35, 0));
      const intensityKey = blur <= 10 ? 'subtle' : blur <= 20 ? 'standard' : 'heavy';
      const intensityTier = OBJECT_BLUR_INTENSITY_TIER_LABELS.get(intensityKey) ?? 'Privacy Safe';
      return `Region Privacy Blur · ${styleLabel} · Box ${xPct}%, ${yPct}% (${wPct}%×${hPct}%) · ${blur}px intensity (${intensityTier})`;
    },
    buildArgs: (p, ext, ctx) => {
      const style = sanitizeOption(p.style, ['blur', 'pixelate'] as const, 'blur');
      const vw = ensureEven(ctx?.width || 1280, 128);
      const vh = ensureEven(ctx?.height || 720, 128);
      const wPct = clampNum(p.wPct, 30, 10, 80, 0);
      const hPct = clampNum(p.hPct, 30, 10, 80, 0);
      const xPct = clampNum(p.xPct, 35, 0, 90, 0);
      const yPct = clampNum(p.yPct, 25, 0, 90, 0);
      const rw = ensureEven(Math.round((vw * wPct) / 100), 32);
      const rh = ensureEven(Math.round((vh * hPct) / 100), 32);
      const rx = Math.max(0, Math.min(vw - rw, Math.round((vw * xPct) / 100)));
      const ry = Math.max(0, Math.min(vh - rh, Math.round((vh * yPct) / 100)));
      const b = Math.round(clampNum(p.blur, 16, 4, 35, 0));
      const regionFilter = style === 'pixelate'
        ? `scale=max(2\\,trunc(iw/${b})):max(2\\,trunc(ih/${b})):flags=neighbor,scale=${rw}:${rh}:flags=neighbor`
        : `gblur=sigma=${b}`;
      const fc = `[0:v]scale=${vw}:${vh},split[base][reg];[reg]crop=${rw}:${rh}:${rx}:${ry},${regionFilter}[blurred];[base][blurred]overlay=${rx}:${ry}`;
      return buildVideoFilterArgs(fc, p, ext, { filterComplex: true, prefix: 'privacy_blur' });
    },
  },

  FaceTrackZoomTool: {
    id: 'face-track-zoom',
    title: 'Dynamic Subject Zoom',
    description: 'Punch-in crop and Lanczos rescale centered on a configurable subject anchor point.',
    badge: 'Filter Preset',
    params: [
      { id: 'zoom', label: 'Zoom Level', type: 'slider', defaultValue: 1.35, min: 1.05, max: 2.2, step: 0.05, unit: '×' },
      { id: 'focusX', label: 'Horizontal Focus', type: 'slider', defaultValue: 50, min: 15, max: 85, step: 5, unit: '%' },
      { id: 'focusY', label: 'Vertical Focus', type: 'slider', defaultValue: 40, min: 15, max: 85, step: 5, unit: '%' },
      QUALITY_CRF_PARAM,
      OUTPUT_FORMAT_PARAM,
    ],
    presets: freezeToolPresets([
      {
        label: 'Subtle Punch-In (1.15×)',
        description: 'Gentle 1.15× Lanczos punch-in centered on upper-middle talking-head framing',
        values: { zoom: 1.15, focusX: 50, focusY: 40, crf: 20 },
      },
      {
        label: 'Talking Head Center (1.35×)',
        description: 'Balanced 1.35× medium framing anchored on a centered speaker for tutorials and podcasts',
        values: { zoom: 1.35, focusX: 50, focusY: 40, crf: 20 },
      },
      {
        label: 'Close-Up Interview (1.65×)',
        description: 'Tight 1.65× close-up punch-in at CRF 19 anchored slightly higher for dramatic interview emphasis',
        values: { zoom: 1.65, focusX: 50, focusY: 35, crf: 19 },
      },
      {
        label: 'Off-Center Left Subject (1.5×)',
        description: '1.5× rule-of-thirds punch-in tracking a left-third interview subject with crisp Lanczos scaling',
        values: { zoom: 1.5, focusX: 35, focusY: 40, crf: 19 },
      },
    ]),
    getLiveStatus: (p) => {
      const zoom = clampNum(p.zoom, 1.35, 1.05, 2.2, 2);
      const focusX = Math.round(clampNum(p.focusX, 50, 15, 85, 0));
      const focusY = Math.round(clampNum(p.focusY, 40, 15, 85, 0));
      const crf = clampNum(p.crf, 20, 14, 35, 0);
      const framingKey = zoom <= 1.2 ? 'subtle' : zoom >= 1.6 ? 'closeup' : 'medium';
      const framingLabel = FACE_TRACK_FRAMING_LABELS.get(framingKey) ?? 'Medium Framing';
      const anchorKey = focusX <= 40 ? 'left' : focusX >= 60 ? 'right' : 'center';
      const anchorLabel = FACE_TRACK_ANCHOR_LABELS.get(anchorKey) ?? 'Center Anchor';
      return `Dynamic Subject Zoom · ${zoom.toFixed(2)}× (${framingLabel}) · Anchor ${focusX}%, ${focusY}% (${anchorLabel}) · Quality CRF ${crf}`;
    },
    buildArgs: (p, ext) => {
      const z = clampNum(p.zoom, 1.35, 1.05, 2.2, 2);
      const fx = clampNum(p.focusX, 50, 15, 85, 0) / 100;
      const fy = clampNum(p.focusY, 40, 15, 85, 0) / 100;
      const vf = `scale=trunc(iw*${z}/2)*2:trunc(ih*${z}/2)*2:flags=lanczos,crop=trunc(iw/${z}/2)*2:trunc(ih/${z}/2)*2:(iw-ow)*${fx.toFixed(2)}:(ih-oh)*${fy.toFixed(2)}`;
      return buildVideoFilterArgs(vf, p, ext, { prefix: 'subject_zoom' });
    },
  },

  AutoReframeTool: {
    id: 'auto-reframe',
    title: 'Auto Reframe for Socials',
    description: 'Reframe widescreen footage into vertical, square, or portrait deliverables using on-device subject tracking or manual pan offset.',
    badge: 'On-Device Tracking',
    params: [
      { id: 'preset', label: 'Social Aspect Preset', type: 'select', defaultValue: '1080x1920', options: [
        { label: '9:16 Vertical (1080×1920)', value: '1080x1920' },
        { label: '1:1 Square (1080×1080)', value: '1080x1080' },
        { label: '4:5 Portrait (1080×1350)', value: '1080x1350' },
        { label: '16:9 Landscape (1920×1080)', value: '1920x1080' },
      ] },
      { id: 'focusX', label: 'Pan Offset', type: 'slider', defaultValue: 50, min: 0, max: 100, step: 5, unit: '%' },
      QUALITY_CRF_PARAM,
      OUTPUT_FORMAT_PARAM,
    ],
    presets: freezeToolPresets([
      {
        label: 'TikTok / Reels 9:16',
        description: 'Centers 16:9 footage into crisp 1080×1920 vertical video for TikTok, Reels, and YouTube Shorts',
        values: { preset: '1080x1920', focusX: 50, crf: 20 },
      },
      {
        label: 'Square Feed 1:1',
        description: 'Reframes widescreen clips to 1080×1080 square with centered subject framing',
        values: { preset: '1080x1080', focusX: 50, crf: 20 },
      },
      {
        label: 'Instagram 4:5 Portrait',
        description: 'High-clarity 1080×1350 feed portrait framing at CRF 19',
        values: { preset: '1080x1350', focusX: 50, crf: 19 },
      },
      {
        label: '9:16 Left-Third Pan',
        description: 'Tracks an off-center left-third interview subject into 9:16 vertical framing',
        values: { preset: '1080x1920', focusX: 30, crf: 19 },
      },
    ]),
    getLiveStatus: (p) => {
      const preset = sanitizeOption(
        p.preset,
        ['1080x1920', '1080x1080', '1080x1350', '1920x1080'] as const,
        '1080x1920',
      );
      const presetLabel = AUTO_REFRAME_PRESET_LABELS.get(preset) ?? '9:16 Vertical (1080×1920)';
      const focusX = Math.round(clampNum(p.focusX, 50, 0, 100, 0));
      const anchorKey = focusX <= 35 ? 'left' : focusX >= 65 ? 'right' : 'center';
      const anchorLabel = AUTO_REFRAME_ANCHOR_LABELS.get(anchorKey) ?? 'Center Anchor';
      const crf = Math.round(clampNum(p.crf, 20, 14, 35, 0));
      return `Auto Reframe · ${presetLabel} · Pan ${focusX}% (${anchorLabel}) · Quality CRF ${crf}`;
    },
    buildArgs: (p, ext) => {
      const preset = sanitizeOption(p.preset, ['1080x1920', '1080x1080', '1080x1350', '1920x1080'] as const, '1080x1920');
      const [w, h] = preset.split('x').map((n) => ensureEven(Number(n), 320));
      const fx = clampNum(p.focusX, 50, 0, 100, 0) / 100;
      const vf = `scale=${w}:${h}:force_original_aspect_ratio=increase:flags=lanczos,crop=${w}:${h}:(iw-${w})*${fx.toFixed(2)}:(ih-${h})/2,setsar=1`;
      return buildVideoFilterArgs(vf, p, ext, { prefix: 'reframed' });
    },
  },

  BackgroundRemoveTool: {
    id: 'background-remove',
    title: 'Chroma Key Removal',
    description: 'Key out solid studio backgrounds using YUV chromakey or RGB colorkey with spill suppression and custom color backdrop.',
    badge: 'Chroma Key',
    params: [
      { id: 'keyMode', label: 'Keying Engine', type: 'select', defaultValue: 'chromakey', options: [
        { label: 'YUV Chroma Key (Video)', value: 'chromakey' },
        { label: 'RGB Color Key (Graphics)', value: 'colorkey' },
      ] },
      { id: 'keyColor', label: 'Background Color to Remove', type: 'color', defaultValue: '#00ff00' },
      { id: 'similarity', label: 'Color Tolerance', type: 'slider', defaultValue: 0.22, min: 0.04, max: 0.55, step: 0.02 },
      { id: 'blend', label: 'Edge Feathering', type: 'slider', defaultValue: 0.1, min: 0, max: 0.4, step: 0.02 },
      { id: 'despill', label: 'Spill Suppression', type: 'select', defaultValue: 'green', options: [
        { label: 'Suppress Green Spill', value: 'green' },
        { label: 'Suppress Blue Spill', value: 'blue' },
        { label: 'Off', value: 'off' },
      ] },
      { id: 'replaceColor', label: 'New Backdrop Color', type: 'color', defaultValue: '#0f172a' },
      QUALITY_CRF_PARAM,
      OUTPUT_FORMAT_PARAM,
    ],
    presets: freezeToolPresets([
      {
        label: 'Green Screen Studio',
        description: 'Balanced YUV green-screen key with green spill suppression and dark slate backdrop',
        values: { keyMode: 'chromakey', keyColor: '#00ff00', similarity: 0.22, blend: 0.1, despill: 'green', replaceColor: '#0f172a' },
      },
      {
        label: 'Blue Screen Cinema',
        description: 'Studio blue-screen YUV chroma key with blue spill suppression for green wardrobe shoots',
        values: { keyMode: 'chromakey', keyColor: '#0047ff', similarity: 0.24, blend: 0.12, despill: 'blue', replaceColor: '#0f172a' },
      },
      {
        label: 'Crisp Graphics Key',
        description: 'Tight RGB colorkey tolerance for flat motion graphics, lower-thirds, and screen overlays',
        values: { keyMode: 'colorkey', keyColor: '#00ff00', similarity: 0.14, blend: 0.04, despill: 'green', replaceColor: '#000000' },
      },
      {
        label: 'Soft Edge Green Key',
        description: 'Wider tolerance and softer edge feathering for uneven home-office green screen lighting',
        values: { keyMode: 'chromakey', keyColor: '#00ff00', similarity: 0.3, blend: 0.18, despill: 'green', replaceColor: '#1e293b' },
      },
    ]),
    getLiveStatus: (p) => {
      const keyMode = sanitizeOption(p.keyMode, ['chromakey', 'colorkey'] as const, 'chromakey');
      const engineLabel = BG_REMOVE_ENGINE_LABELS.get(keyMode) ?? 'YUV Chroma Key';
      const despill = sanitizeOption(p.despill, ['green', 'blue', 'off'] as const, 'green');
      const despillLabel = BG_REMOVE_DESPILL_LABELS.get(despill) ?? 'Green Despill';
      const sim = clampNum(p.similarity, 0.22, 0.04, 0.55, 2);
      const blend = clampNum(p.blend, 0.1, 0, 0.4, 2);
      return `Chroma Key Removal · ${engineLabel} · Tol ${sim.toFixed(2)} · Feather ${blend.toFixed(2)} · ${despillLabel}`;
    },
    buildArgs: (p, ext, ctx) => {
      const keyMode = sanitizeOption(p.keyMode, ['chromakey', 'colorkey'] as const, 'chromakey');
      const despill = sanitizeOption(p.despill, ['green', 'blue', 'off'] as const, 'off');
      const key = sanitizeColor(String(p.keyColor), '0x00ff00');
      const bg = sanitizeColor(String(p.replaceColor), '0x0f172a');
      const sim = clampNum(p.similarity, 0.22, 0.04, 0.55, 3);
      const blend = clampNum(p.blend, 0.1, 0, 0.4, 3);
      const w = ensureEven(ctx?.width || 1280, 64);
      const h = ensureEven(ctx?.height || 720, 64);
      const despillPart = despill !== 'off' ? `,despill=type=${despill}` : '';
      const fc = `color=c=${bg}:s=${w}x${h}[bg];[0:v]scale=${w}:${h},${keyMode}=${key}:${sim}:${blend}${despillPart}[fg];[bg][fg]overlay=shortest=1`;
      return buildVideoFilterArgs(fc, p, ext, { filterComplex: true, prefix: 'bg_replaced' });
    },
  },

  UpscaleAiTool: {
    id: 'upscale-ai',
    title: 'Sharpened Upscale',
    description: 'Upscale low-resolution video using FFmpeg Lanczos interpolation, hqdn3d noise cleanup, and unsharp edge recovery.',
    badge: 'Filter Preset',
    params: [
      { id: 'scale', label: 'Upscale Factor', type: 'select', defaultValue: '2', options: [
        { label: '1.5× Lanczos Upscale', value: '1.5' },
        { label: '2× Lanczos Detail Upscale', value: '2' },
      ] },
      { id: 'sharpen', label: 'Detail Recovery', type: 'slider', defaultValue: 0.9, min: 0, max: 2.2, step: 0.1 },
      { id: 'denoise', label: 'Pre-Upscale Denoise', type: 'slider', defaultValue: 2.5, min: 0, max: 8, step: 0.5 },
      QUALITY_CRF_PARAM,
      OUTPUT_FORMAT_PARAM,
    ],
    presets: freezeToolPresets([
      {
        label: 'Subtle 1.5× Clean',
        description: 'Gentle 1.5× Lanczos upscale with light hqdn3d cleanup and subtle 0.6 unsharp edge recovery',
        values: { scale: '1.5', sharpen: 0.6, denoise: 1.5, crf: 20 },
      },
      {
        label: 'Balanced 2× HD',
        description: 'All-purpose 2× Lanczos HD upscale balancing 2.5 pre-denoise and 0.9 detail sharpening',
        values: { scale: '2', sharpen: 0.9, denoise: 2.5, crf: 20 },
      },
      {
        label: 'Crisp 2× Detail',
        description: 'High-clarity 2× Lanczos upscale with 1.5 unsharp edge recovery at CRF 18 for archival or screen clips',
        values: { scale: '2', sharpen: 1.5, denoise: 2.0, crf: 18 },
      },
      {
        label: 'Rescue Noisy 2×',
        description: 'Strong 5.5 hqdn3d pre-denoise paired with 2× Lanczos upscale and 1.1 detail recovery for low-light footage',
        values: { scale: '2', sharpen: 1.1, denoise: 5.5, crf: 19 },
      },
    ]),
    getLiveStatus: (p) => {
      const scale = sanitizeOption(p.scale, ['1.5', '2'] as const, '2');
      const scaleLabel = UPSCALE_SCALE_LABELS.get(scale) ?? '2× Lanczos';
      const sharpen = clampNum(p.sharpen, 0.9, 0, 2.2, 1);
      const denoise = clampNum(p.denoise, 2.5, 0, 8, 1);
      const crf = clampNum(p.crf, 20, 14, 35, 0);
      return `Sharpened Upscale · ${scaleLabel} · Detail ${sharpen.toFixed(1)} · Denoise ${denoise.toFixed(1)} · Quality CRF ${crf}`;
    },
    buildArgs: (p, ext) => {
      const s = Number(sanitizeOption(p.scale, ['1.5', '2'] as const, '2'));
      const denoise = clampNum(p.denoise, 2.5, 0, 8, 1);
      const sharpen = clampNum(p.sharpen, 0.9, 0, 2.2, 2);
      const parts: string[] = [];
      if (denoise > 0) parts.push(`hqdn3d=${denoise}:${denoise}:3:3`);
      parts.push(`scale=trunc(iw*${s}/2)*2:trunc(ih*${s}/2)*2:flags=lanczos`);
      if (sharpen > 0) parts.push(`unsharp=5:5:${sharpen}:5:5:0`);
      return buildVideoFilterArgs(parts.join(','), p, ext, { prefix: 'upscaled' });
    },
  },
};
