import type { FilterToolConfig, ToolPreset } from '@/components/tools/GenericFilterTool';
import { buildPosterizeFilter, ensureEven, sanitizeColor } from '@/lib/ffmpegHelpers';
import { buildVideoFilterArgs, OUTPUT_FORMAT_PARAM, QUALITY_CRF_PARAM } from './shared';
import {
  clampNum,
  EVEN_SCALE_FILTER,
  sanitizeOption,
  withEvenDimensions,
} from './videoFilterHelpers';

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

const COLOR_BALANCE_CAST_LABELS: ReadonlyMap<string, string> = new Map([
  ['neutral', 'Neutral'],
  ['teal-orange', 'Teal & Orange'],
  ['warm', 'Warm Cast'],
  ['cool', 'Cool Cast'],
  ['green', 'Green Tint'],
  ['custom', 'Custom Balance'],
]);

const CHROMA_KEY_ENGINE_LABELS: ReadonlyMap<string, string> = new Map([
  ['chromakey', 'YUV Chroma Key'],
  ['colorkey', 'RGB Color Key'],
]);

const CHROMA_KEY_DESPILL_LABELS: ReadonlyMap<string, string> = new Map([
  ['green', 'Green Despill'],
  ['blue', 'Blue Despill'],
  ['off', 'Despill Off'],
]);

const CHROMA_KEY_EDGE_TIER_LABELS: ReadonlyMap<string, string> = new Map([
  ['crisp', 'Crisp Matte'],
  ['balanced', 'Balanced Feather'],
  ['soft', 'Soft Hair Feather'],
]);

const SHARPEN_TIER_LABELS: ReadonlyMap<string, string> = new Map([
  ['subtle', 'Subtle Clarity'],
  ['crisp', 'Crisp Web'],
  ['punchy', 'Punchy'],
  ['ultra', 'Ultra Detail'],
]);

const SHARPEN_KERNEL_LABELS: ReadonlyMap<string, string> = new Map([
  ['3', '3×3'],
  ['5', '5×5'],
  ['7', '7×7'],
]);

const DENOISE_METHOD_LABELS: ReadonlyMap<string, string> = new Map([
  ['hqdn3d', '3D Spatial-Temporal (hqdn3d)'],
  ['nlmeans', 'Non-Local Means (nlmeans)'],
]);

const DENOISE_HQDN3D_TIER_LABELS: ReadonlyMap<string, string> = new Map([
  ['light', 'Light Clean'],
  ['balanced', 'Balanced 3D'],
  ['heavy', 'Heavy Low-Light'],
]);

const DENOISE_NLMEANS_TIER_LABELS: ReadonlyMap<string, string> = new Map([
  ['gentle', 'Gentle NL-Means'],
  ['studio', 'Studio NL-Means'],
  ['strong', 'Strong NL-Means'],
]);

const CURVES_PRESET_LABELS: ReadonlyMap<string, string> = new Map([
  ['vintage', 'Vintage Film'],
  ['strong_contrast', 'Strong Contrast'],
  ['medium_contrast', 'Medium Contrast'],
  ['cross_process', 'Cross Process'],
  ['lighter', 'Lighter Lift'],
  ['darker', 'Darker Mood'],
  ['linear_contrast', 'Linear Contrast'],
]);

const CURVES_SATURATION_TIER_LABELS: ReadonlyMap<string, string> = new Map([
  ['muted', 'Muted Film'],
  ['balanced', 'Balanced Color'],
  ['vivid', 'Vivid Grade'],
]);

const CHROMATIC_ABERRATION_TIER_LABELS: ReadonlyMap<string, string> = new Map([
  ['subtle', 'Subtle Lens'],
  ['crt', 'CRT Phosphor Fringe'],
  ['music', 'Music Video'],
  ['extreme', 'Extreme 3D'],
]);

const AUTO_LEVELS_TIER_LABELS: ReadonlyMap<string, string> = new Map([
  ['subtle', 'Subtle Balance'],
  ['natural', 'Natural Pop'],
  ['punchy', 'Punchy Contrast'],
  ['rescue', 'High-Contrast Rescue'],
]);

const NIGHT_VISION_TIER_LABELS: ReadonlyMap<string, string> = new Map([
  ['bright', 'Full-Frame Bright'],
  ['heavy', 'Heavy Grain NVG'],
  ['clean', 'Clean Recon'],
  ['tactical', 'Tactical Scope'],
]);

const HALFTONE_TIER_LABELS: ReadonlyMap<string, string> = new Map([
  ['fine', 'Fine Print'],
  ['classic', 'Classic Screen'],
  ['bold', 'Bold Poster'],
]);

const TILT_SHIFT_TIER_LABELS: ReadonlyMap<string, string> = new Map([
  ['diorama', 'City Diorama'],
  ['toytown', 'Toy Town Strong'],
  ['shallow', 'Subtle Shallow DOF'],
  ['horizon', 'Horizon Focus'],
]);

const MOTION_BLUR_MODE_LABELS: ReadonlyMap<string, string> = new Map([
  ['tmix', 'Frame Average (tmix)'],
  ['lighten', 'Lighten Trails (tblend)'],
  ['screen', 'Screen Glow (tblend)'],
]);

const MOTION_BLUR_TIER_LABELS: ReadonlyMap<string, string> = new Map([
  ['shutter', 'Cinematic Shutter'],
  ['long', 'Silky Long Trail'],
  ['neon', 'Neon Light Trails'],
  ['dreamy', 'Dreamy Screen Glow'],
]);

const HALFTONE_MODE_LABELS: ReadonlyMap<string, string> = new Map([
  ['mono', 'B&W Newspaper'],
  ['color', 'Color CMYK Screen'],
]);

const MIRROR_DIRECTION_LABELS: ReadonlyMap<string, string> = new Map([
  ['left-right', 'Left → Right Mirror'],
  ['top-bottom', 'Top → Bottom Mirror'],
  ['quad', '4-Way Kaleidoscope Quad'],
]);

const EMBOSS_DEPTH_LABELS: ReadonlyMap<string, string> = new Map([
  ['subtle', 'Subtle Relief'],
  ['medium', 'Standard 3D'],
  ['strong', 'Deep Sculpted'],
]);

const EMBOSS_TONE_LABELS: ReadonlyMap<string, string> = new Map([
  ['gray', 'Grayscale Stone'],
  ['color', 'Color Relief'],
]);

const CARTOON_TIER_LABELS: ReadonlyMap<string, string> = new Map([
  ['bold', 'Bold Cel'],
  ['subtle', 'Subtle Stylized'],
  ['balanced', 'Balanced Cel'],
]);

const DITHER_TIER_LABELS: ReadonlyMap<string, string> = new Map([
  ['1bit', '1-Bit Lo-Fi'],
  ['retro', 'Retro Palette'],
  ['subtle', 'Fine Ordered Dither'],
]);

const OIL_PAINT_STYLE_LABELS: ReadonlyMap<string, string> = new Map([
  ['impasto', 'Heavy Impasto'],
  ['impressionist', 'Impressionist'],
  ['wash', 'Subtle Wash'],
  ['classic', 'Classic Oil'],
]);

const PENCIL_SKETCH_TIER_LABELS: ReadonlyMap<string, string> = new Map([
  ['charcoal', 'Bold Charcoal'],
  ['light', 'Light Graphite'],
  ['balanced', 'Balanced Sketch'],
]);

const FADE_MODE_LABELS: ReadonlyMap<string, string> = new Map([
  ['in', 'Fade In Only'],
  ['out', 'Fade Out Only'],
  ['both', 'Fade In & Out'],
]);

const FADE_COLOR_LABELS: ReadonlyMap<string, string> = new Map([
  ['#000000', 'Black'],
  ['black', 'Black'],
  ['#ffffff', 'White'],
  ['white', 'White'],
]);

const VIGNETTE_MODE_LABELS: ReadonlyMap<string, string> = new Map([
  ['forward', 'Darken Edges'],
  ['backward', 'Brighten Edges'],
]);

const VIGNETTE_TIER_LABELS: ReadonlyMap<string, string> = new Map([
  ['bright-halo', 'Bright Halo'],
  ['subtle', 'Subtle Film'],
  ['cinema', 'Cinema Focus'],
  ['dramatic', 'Dramatic'],
]);

const HUE_SHIFT_LOOK_LABELS: ReadonlyMap<string, string> = new Map([
  ['original', 'Original Colors'],
  ['invert', 'Color Invert'],
  ['warm', 'Warm Shift'],
  ['cool', 'Cool Teal'],
  ['creative', 'Creative Shift'],
]);

const SEPIA_PROFILE_LABELS: ReadonlyMap<string, string> = new Map([
  ['daguerreotype', 'Deep Daguerreotype'],
  ['nostalgia', 'Warm Nostalgia'],
  ['parchment', 'Soft Parchment'],
  ['classic', 'Classic Antique'],
]);

const DUOTONE_PAIR_LABELS: ReadonlyMap<string, string> = new Map([
  ['cyber', 'Cyber Purple & Cyan'],
  ['sunset', 'Sunset Navy & Orange'],
  ['emerald', 'Emerald & Gold'],
  ['crimson', 'Crimson & Cream'],
  ['indigo', 'Indigo & Pink'],
]);

const DUOTONE_CONTRAST_TIER_LABELS: ReadonlyMap<string, string> = new Map([
  ['soft', 'Soft Poster'],
  ['balanced', 'Balanced Poster'],
  ['bold', 'High-Contrast Print'],
]);

const EDGE_DETECT_MODE_LABELS: ReadonlyMap<string, string> = new Map([
  ['wires', 'Wireframe (White on Black)'],
  ['colormix', 'Color Mix (Neon Glow)'],
  ['canny', 'Canny Clean'],
]);

const EDGE_DETECT_SENSITIVITY_LABELS: ReadonlyMap<string, string> = new Map([
  ['fine', 'Fine Detail'],
  ['balanced', 'Balanced Outline'],
  ['bold', 'Bold Sketch'],
]);

const THERMAL_PALETTE_LABELS: ReadonlyMap<string, string> = new Map([
  ['inferno', 'Inferno'],
  ['magma', 'Magma'],
  ['plasma', 'Plasma'],
  ['viridis', 'Viridis'],
  ['turbo', 'Turbo'],
]);

const THERMAL_CONTRAST_TIER_LABELS: ReadonlyMap<string, string> = new Map([
  ['soft', 'Soft Heat'],
  ['balanced', 'Balanced Heat'],
  ['high', 'High Contrast'],
]);

const BLACK_WHITE_PROFILE_LABELS: ReadonlyMap<string, string> = new Map([
  ['noir', 'Noir High Contrast'],
  ['silver', 'Silver Halide'],
  ['documentary', 'Soft Documentary'],
  ['classic', 'Clean Classic'],
]);

const VINTAGE_ERA_LABELS: ReadonlyMap<string, string> = new Map([
  ['vhs', '80s VHS Tape'],
  ['polaroid', 'Faded Polaroid'],
  ['super8', '70s Super 8'],
  ['nostalgia', 'Soft Nostalgia'],
]);

const INVERT_MODE_LABELS: ReadonlyMap<string, string> = new Map([
  ['all', 'Full Color Negative'],
  ['gray', 'Grayscale Negative'],
]);

const INVERT_PROFILE_LABELS: ReadonlyMap<string, string> = new Map([
  ['xray', 'X-Ray Monochrome'],
  ['high-contrast', 'High-Contrast Negative'],
  ['soft', 'Soft Film Negative'],
  ['classic', 'Classic Negative'],
]);

const BLUR_ALGO_LABELS: ReadonlyMap<string, string> = new Map([
  ['gblur', 'Gaussian Blur'],
  ['boxblur', 'Box Blur'],
  ['hblur', 'Horizontal Motion Blur'],
  ['vblur', 'Vertical Motion Blur'],
]);

const BLUR_STRENGTH_TIER_LABELS: ReadonlyMap<string, string> = new Map([
  ['soft', 'Soft Focus'],
  ['bokeh', 'Background Bokeh'],
  ['privacy', 'Privacy Blur'],
  ['censorship', 'Heavy Censorship'],
]);

const FILM_GRAIN_CHARACTER_LABELS: ReadonlyMap<string, string> = new Map([
  ['t+u', 'Organic Uniform (35mm)'],
  ['t', 'Gritty Fine (16mm)'],
  ['t+a', 'Averaged Soft'],
]);

const FILM_GRAIN_PROFILE_LABELS: ReadonlyMap<string, string> = new Map([
  ['fine35mm', 'Fine 35mm'],
  ['documentary', 'Soft Documentary'],
  ['classic16mm', 'Classic 16mm'],
  ['gritty', 'Heavy Gritty'],
]);

const GLITCH_PROFILE_LABELS: ReadonlyMap<string, string> = new Map([
  ['vhs', 'VHS Subtle'],
  ['arcade', 'Arcade CRT'],
  ['cyberpunk', 'Cyberpunk'],
  ['corrupted', 'Corrupted Signal'],
]);

const GLITCH_SCANLINES_LABELS: ReadonlyMap<string, string> = new Map([
  ['on', 'On'],
  ['off', 'Off'],
]);

const SOLARIZE_TIER_LABELS: ReadonlyMap<string, string> = new Map([
  ['deep', 'Deep Inversion'],
  ['classic', 'Classic Sabattier'],
  ['subtle', 'Highlight Accent'],
]);

const POSTERIZE_TIER_LABELS: ReadonlyMap<string, string> = new Map([
  ['silkscreen', 'Bold Silkscreen'],
  ['popart', 'Pop Art'],
  ['comic', 'Comic Book'],
  ['subtle', 'Subtle Banding'],
]);

const PIXELATE_TIER_LABELS: ReadonlyMap<string, string> = new Map([
  ['subtle', 'Subtle Mosaic'],
  ['16bit', '16-Bit Arcade'],
  ['8bit', '8-Bit Game'],
  ['censor', 'Heavy Censor'],
]);

const PIXELATE_PALETTE_LABELS: ReadonlyMap<string, string> = new Map([
  ['retro', '8-Bit Palette On'],
  ['full', 'Full Color'],
]);

export const COLOR_FILTERS_CONFIGS: Record<string, FilterToolConfig> = {
  BlurTool: {
    id: 'blur',
    title: 'Blur Video',
    description: 'Apply smooth Gaussian, Box, or directional motion blur with real-time live preview.',
    params: [
      { id: 'type', label: 'Blur Algorithm', type: 'select', defaultValue: 'gblur', options: [
        { label: 'Gaussian Blur (Smooth)', value: 'gblur' },
        { label: 'Box Blur (Fast)', value: 'boxblur' },
        { label: 'Horizontal Motion Blur', value: 'hblur' },
        { label: 'Vertical Motion Blur', value: 'vblur' },
      ] },
      { id: 'intensity', label: 'Blur Strength', type: 'slider', defaultValue: 6, min: 1, max: 30, step: 1, unit: 'px' },
      QUALITY_CRF_PARAM,
      OUTPUT_FORMAT_PARAM,
    ],
    presets: freezeToolPresets([
      {
        label: 'Soft Focus',
        description:
          'Gentle 3 px Gaussian sigma glow that smooths harsh digital sensor aliasing, skin texture, and screen-recording shimmer while keeping typography legible.',
        values: { type: 'gblur', intensity: 3 },
      },
      {
        label: 'Privacy Blur',
        description:
          'Balanced 12 px Gaussian diffusion designed to obscure emails, dashboards, badges, and background passersby before publishing tutorials or demos.',
        values: { type: 'gblur', intensity: 12 },
      },
      {
        label: 'Heavy Censorship',
        description:
          'Strong 24 px fast Box Blur anonymization built to completely redact sensitive credentials, faces, license plates, and confidential documents offline.',
        values: { type: 'boxblur', intensity: 24 },
      },
      {
        label: 'Background Bokeh',
        description:
          'Smooth 8 px optical-style Gaussian blur ideal for full-frame background plates, lyric videos, podcast visualizers, and picture-in-picture backdrops.',
        values: { type: 'gblur', intensity: 8 },
      },
    ]),
    getLiveStatus: (p) => {
      const type = sanitizeOption(p.type, ['gblur', 'boxblur', 'hblur', 'vblur'] as const, 'gblur');
      const intensity = clampNum(p.intensity, 6, 1, 30, 1);
      const crf = Math.round(clampNum(p.crf, 22, 14, 35, 0));
      const algoLabel = BLUR_ALGO_LABELS.get(type) ?? 'Gaussian Blur';
      const tierKey =
        intensity <= 4
          ? 'soft'
          : intensity <= 10
            ? 'bokeh'
            : intensity <= 18
              ? 'privacy'
              : 'censorship';
      const strengthTier = BLUR_STRENGTH_TIER_LABELS.get(tierKey) ?? 'Background Bokeh';
      return `${algoLabel} · Strength: ${intensity}px (${strengthTier}) · CRF ${crf}`;
    },
    getPreviewStyle: (p) => ({ filter: `blur(${Math.min(18, clampNum(p.intensity, 6, 1, 30, 1) * 0.6)}px)` }),
    buildArgs: (p, ext) => {
      const type = sanitizeOption(p.type, ['gblur', 'boxblur', 'hblur', 'vblur'] as const, 'gblur');
      const r = clampNum(p.intensity, 6, 1, 30, 1);
      const vf = type === 'boxblur'
        ? `boxblur=luma_radius=min(${Math.round(r)}\\,min(w\\,h)/2-1):luma_power=1`
        : type === 'hblur'
        ? `gblur=sigma=${r}:sigmaV=0.5`
        : type === 'vblur'
        ? `gblur=sigma=0.5:sigmaV=${r}`
        : `gblur=sigma=${r}`;
      return buildVideoFilterArgs(withEvenDimensions(vf), p, ext, { prefix: 'blurred' });
    },
  },

  SharpenTool: {
    id: 'sharpen',
    title: 'Sharpen Video',
    description: 'Enhance fine edges and clarity using an unsharp mask filter.',
    params: [
      { id: 'intensity', label: 'Sharpen Amount', type: 'slider', defaultValue: 1.2, min: 0.2, max: 3.5, step: 0.1 },
      { id: 'radius', label: 'Kernel Size', type: 'select', defaultValue: '5', options: [
        { label: 'Fine Detail (3×3)', value: '3' },
        { label: 'Standard (5×5)', value: '5' },
        { label: 'Broad Clarity (7×7)', value: '7' },
      ] },
      QUALITY_CRF_PARAM,
      OUTPUT_FORMAT_PARAM,
    ],
    presets: freezeToolPresets([
      {
        label: 'Subtle Clarity',
        description:
          'Light 0.5 unsharp mask with a tight 3×3 kernel that restores micro-contrast after H.264 compression without introducing edge halos on skin tones.',
        values: { intensity: 0.5, radius: '3' },
      },
      {
        label: 'Crisp Web',
        description:
          'Clean 0.9 unsharp amount on a fine 3×3 matrix tailored for UI screen captures, code tutorials, and 1080p/4K YouTube talking-head exports.',
        values: { intensity: 0.9, radius: '3' },
      },
      {
        label: 'Punchy',
        description:
          'Assertive 1.8 unsharp boost across a standard 5×5 kernel to bring out architectural detail, product textures, and slightly soft handheld camera footage.',
        values: { intensity: 1.8, radius: '5' },
      },
      {
        label: 'Ultra Detail',
        description:
          'High-acutance 2.8 unsharp mask with a broad 7×7 kernel built to rescue heavily softened archival clips, sports action, and upscaled low-res video.',
        values: { intensity: 2.8, radius: '7' },
      },
    ]),
    getLiveStatus: (p) => {
      const radiusKey = sanitizeOption(p.radius, ['3', '5', '7'] as const, '5');
      const kernelLabel = SHARPEN_KERNEL_LABELS.get(radiusKey) ?? '5×5';
      const amount = clampNum(p.intensity, 1.2, 0.2, 3.5, 2);
      const crf = Math.round(clampNum(p.crf, 22, 14, 35, 0));
      const tierKey =
        amount <= 0.65
          ? 'subtle'
          : amount <= 1.35
            ? 'crisp'
            : amount <= 2.3
              ? 'punchy'
              : 'ultra';
      const tier = SHARPEN_TIER_LABELS.get(tierKey) ?? 'Crisp Web';
      return `Unsharp Mask · Amount: ${amount.toFixed(1)} · Kernel: ${kernelLabel} (${tier}) · CRF ${crf}`;
    },
    buildArgs: (p, ext) => {
      const r = Number(sanitizeOption(p.radius, ['3', '5', '7'] as const, '5'));
      const amount = clampNum(p.intensity, 1.2, 0.2, 3.5, 2);
      const vf = withEvenDimensions(`unsharp=${r}:${r}:${amount}:${r}:${r}:0`);
      return buildVideoFilterArgs(vf, p, ext, { prefix: 'sharpened' });
    },
  },

  DenoiseTool: {
    id: 'denoise',
    title: 'Denoise Video',
    description: 'Reduce low-light sensor noise and compression grain using fast 3D denoising (hqdn3d) or high-quality Non-Local Means (nlmeans).',
    params: [
      { id: 'method', label: 'Denoise Algorithm', type: 'select', defaultValue: 'hqdn3d', options: [
        { label: 'Fast 3D Spatial-Temporal (hqdn3d)', value: 'hqdn3d' },
        { label: 'High-Quality Non-Local Means (nlmeans)', value: 'nlmeans' },
      ] },
      { id: 'lumaSpatial', label: 'Spatial Luma Denoise', type: 'slider', defaultValue: 4, min: 0.5, max: 16, step: 0.5 },
      { id: 'chromaSpatial', label: 'Spatial Chroma Denoise (hqdn3d)', type: 'slider', defaultValue: 3, min: 0, max: 16, step: 0.5 },
      { id: 'lumaTemporal', label: 'Temporal Smoothness (hqdn3d)', type: 'slider', defaultValue: 6, min: 0, max: 20, step: 0.5 },
      QUALITY_CRF_PARAM,
      OUTPUT_FORMAT_PARAM,
    ],
    presets: freezeToolPresets([
      {
        label: 'Light Clean',
        description:
          'Gentle 3D spatial-temporal hqdn3d pass (2/1.5/3) that lifts mild ISO shimmer from well-lit DSLR and mirrorless footage while preserving crisp skin and fabric texture.',
        values: { method: 'hqdn3d', lumaSpatial: 2, chromaSpatial: 1.5, lumaTemporal: 3 },
      },
      {
        label: 'Balanced 3D',
        description:
          'Versatile everyday hqdn3d denoising (4/3/6) tuned for indoor interviews, screen-plus-webcam recordings, and slightly compressed 1080p/4K social clips.',
        values: { method: 'hqdn3d', lumaSpatial: 4, chromaSpatial: 3, lumaTemporal: 6 },
      },
      {
        label: 'Heavy Low-Light',
        description:
          'Aggressive spatial-temporal hqdn3d cleanup (9/7/12) designed to rescue high-ISO night video, dark venue shoots, and noisy smartphone clips without cloud uploads.',
        values: { method: 'hqdn3d', lumaSpatial: 9, chromaSpatial: 7, lumaTemporal: 12 },
      },
      {
        label: 'Studio NL-Means',
        description:
          'High-precision Non-Local Means patch-matching denoiser (strength 6.0) that removes stubborn chroma blotches and sensor grain while retaining fine architectural edges.',
        values: { method: 'nlmeans', lumaSpatial: 5 },
      },
    ]),
    getLiveStatus: (p) => {
      const method = sanitizeOption(p.method, ['hqdn3d', 'nlmeans'] as const, 'hqdn3d');
      const methodLabel = DENOISE_METHOD_LABELS.get(method) ?? '3D Spatial-Temporal (hqdn3d)';
      const ls = clampNum(p.lumaSpatial, 4, 0.5, 16, 1);
      const crf = Math.round(clampNum(p.crf, 22, 14, 35, 0));
      if (method === 'nlmeans') {
        const strength = clampNum(ls * 1.2, 4.8, 1, 20, 1);
        const tierKey = strength <= 4 ? 'gentle' : strength <= 8 ? 'studio' : 'strong';
        const tier = DENOISE_NLMEANS_TIER_LABELS.get(tierKey) ?? 'Studio NL-Means';
        return `${methodLabel} · Strength: ${strength.toFixed(1)} (${tier}) · CRF ${crf}`;
      }
      const cs = clampNum(p.chromaSpatial, 3, 0, 16, 1);
      const lt = clampNum(p.lumaTemporal, 6, 0, 20, 1);
      const tierKey = ls <= 2.5 ? 'light' : ls <= 6 ? 'balanced' : 'heavy';
      const tier = DENOISE_HQDN3D_TIER_LABELS.get(tierKey) ?? 'Balanced 3D';
      return `${methodLabel} · Luma: ${ls} · Chroma: ${cs} · Temporal: ${lt} (${tier}) · CRF ${crf}`;
    },
    buildArgs: (p, ext) => {
      const method = sanitizeOption(p.method, ['hqdn3d', 'nlmeans'] as const, 'hqdn3d');
      const ls = clampNum(p.lumaSpatial, 4, 0.5, 16, 2);
      if (method === 'nlmeans') {
        const strength = clampNum(ls * 1.2, 4.8, 1, 20, 2);
        return buildVideoFilterArgs(withEvenDimensions(`nlmeans=s=${strength}:p=5:r=9`), p, ext, { prefix: 'denoised' });
      }
      const cs = clampNum(p.chromaSpatial, 3, 0, 16, 2);
      const lt = clampNum(p.lumaTemporal, 6, 0, 20, 2);
      const ct = Number((lt * 0.75).toFixed(2));
      const vf = withEvenDimensions(`hqdn3d=${ls}:${cs}:${lt}:${ct}`);
      return buildVideoFilterArgs(vf, p, ext, { prefix: 'denoised' });
    },
  },

  VignetteTool: {
    id: 'vignette',
    title: 'Vignette',
    description: 'Add cinematic darkened edges to focus attention toward the center of the frame.',
    params: [
      { id: 'angle', label: 'Vignette Strength', type: 'slider', defaultValue: 0.5, min: 0.1, max: 1.4, step: 0.05, unit: 'rad' },
      { id: 'mode', label: 'Vignette Mode', type: 'select', defaultValue: 'forward', options: [
        { label: 'Darken Edges (Classic)', value: 'forward' },
        { label: 'Brighten Edges (Reverse)', value: 'backward' },
      ] },
      QUALITY_CRF_PARAM,
      OUTPUT_FORMAT_PARAM,
    ],
    presets: freezeToolPresets([
      {
        label: 'Subtle Film',
        description:
          'Natural 0.35 rad forward corner falloff modeled after vintage prime glass to softly frame talking-head interviews and documentary shots without darkening shadows.',
        values: { angle: 0.35, mode: 'forward' },
      },
      {
        label: 'Cinema Focus',
        description:
          'Balanced 0.60 rad theatrical vignette that draws viewer attention toward the center subject in narrative scenes, product reels, and graded b-roll sequences.',
        values: { angle: 0.6, mode: 'forward' },
      },
      {
        label: 'Dramatic',
        description:
          'Deep 0.85 rad spotlight-style corner darkening crafted for moody noir sequences, stage performances, music videos, and high-contrast dramatic reveals.',
        values: { angle: 0.85, mode: 'forward' },
      },
      {
        label: 'Bright Halo',
        description:
          'Reverse 0.50 rad backward vignette that gently lifts outer frame edges into an airy white halo for dream sequences, wedding highlights, and nostalgic promos.',
        values: { angle: 0.5, mode: 'backward' },
      },
    ]),
    getLiveStatus: (p) => {
      const angle = clampNum(p.angle, 0.5, 0.1, 1.4, 2);
      const mode = sanitizeOption(p.mode, ['forward', 'backward'] as const, 'forward');
      const crf = Math.round(clampNum(p.crf, 22, 14, 35, 0));
      const modeLabel = VIGNETTE_MODE_LABELS.get(mode) ?? 'Darken Edges';
      const tierKey =
        mode === 'backward'
          ? 'bright-halo'
          : angle <= 0.45
            ? 'subtle'
            : angle <= 0.72
              ? 'cinema'
              : 'dramatic';
      const tier = VIGNETTE_TIER_LABELS.get(tierKey) ?? 'Cinema Focus';
      return `${modeLabel} · Strength: ${angle.toFixed(2)} rad (${tier}) · CRF ${crf}`;
    },
    buildArgs: (p, ext) => {
      const angle = clampNum(p.angle, 0.5, 0.1, 1.4, 3);
      const mode = sanitizeOption(p.mode, ['forward', 'backward'] as const, 'forward');
      return buildVideoFilterArgs(withEvenDimensions(`vignette=angle=${angle}:mode=${mode}`), p, ext, { prefix: 'vignette' });
    },
  },

  FadeTool: {
    id: 'fade',
    title: 'Fade In / Out',
    description: 'Apply smooth fade-in, fade-out, or both to your video with customizable color and audio fade.',
    params: [
      { id: 'type', label: 'Fade Direction', type: 'select', defaultValue: 'both', options: [
        { label: 'Fade In at Start', value: 'in' },
        { label: 'Fade Out at End', value: 'out' },
        { label: 'Both Fade In & Fade Out', value: 'both' },
      ] },
      { id: 'duration', label: 'Fade Duration', type: 'slider', defaultValue: 1.5, min: 0.2, max: 8, step: 0.1, unit: 's' },
      { id: 'color', label: 'Fade Color', type: 'color', defaultValue: '#000000' },
      { id: 'fadeAudio', label: 'Sync Audio Fade', type: 'toggle', defaultValue: true },
      QUALITY_CRF_PARAM,
      OUTPUT_FORMAT_PARAM,
    ],
    presets: freezeToolPresets([
      {
        label: 'Quick Black (0.5s)',
        description:
          'Snappy 0.5s black fade-in and fade-out with synchronized audio ramps for brisk social edits and B-roll cuts.',
        values: { type: 'both', duration: 0.5, color: '#000000', fadeAudio: true },
      },
      {
        label: 'Cinema Black (1.5s)',
        description:
          'Theatrical 1.5s black opening and closing envelope with matched audio fade-in/out for smooth scene transitions.',
        values: { type: 'both', duration: 1.5, color: '#000000', fadeAudio: true },
      },
      {
        label: 'White Flash (1.0s)',
        description:
          'Dreamy 1.0s dip-to-white bookend transition with synced audio ramps for flashbacks, promos, and travel reels.',
        values: { type: 'both', duration: 1.0, color: '#ffffff', fadeAudio: true },
      },
      {
        label: 'Fade Out Only (2.0s)',
        description:
          'Gradual 2.0s end-of-clip fade to black with gentle audio tail-out while keeping the opening frame untouched.',
        values: { type: 'out', duration: 2.0, color: '#000000', fadeAudio: true },
      },
    ]),
    getLiveStatus: (p, ctx) => {
      const type = sanitizeOption(p.type, ['in', 'out', 'both'] as const, 'both');
      const d = clampNum(p.duration, 1.5, 0.2, 8, 1);
      const rawColor = String(p.color ?? '#000000').trim().toLowerCase();
      const colorLabel = FADE_COLOR_LABELS.get(rawColor) ?? sanitizeColor(rawColor, 'black');
      const modeLabel = FADE_MODE_LABELS.get(type) ?? 'Fade In & Out';
      const audioLabel = p.fadeAudio ? 'Audio Synced' : 'Video Only';
      const durationNote = ctx?.duration && ctx.duration > 0 ? ` · Clip: ${ctx.duration.toFixed(1)}s` : '';
      return `${modeLabel} · ${d.toFixed(1)}s · Color: ${colorLabel} · ${audioLabel}${durationNote}`;
    },
    buildArgs: (p, ext, ctx) => {
      const type = sanitizeOption(p.type, ['in', 'out', 'both'] as const, 'both');
      const d = clampNum(p.duration, 1.5, 0.2, 8, 2);
      const total = Math.max(d * 2, ctx?.duration || 10);
      const outStart = Math.max(0, Number((total - d).toFixed(2)));
      const color = sanitizeColor(String(p.color), 'black');
      const vParts: string[] = [];
      const aParts: string[] = [];
      if (type === 'in' || type === 'both') {
        vParts.push(`fade=t=in:st=0:d=${d}:color=${color}`);
        aParts.push(`afade=t=in:st=0:d=${d}`);
      }
      if (type === 'out' || type === 'both') {
        vParts.push(`fade=t=out:st=${outStart}:d=${d}:color=${color}`);
        aParts.push(`afade=t=out:st=${outStart}:d=${d}`);
      }
      return buildVideoFilterArgs(withEvenDimensions(vParts.join(',')), p, ext, {
        audioArgs: p.fadeAudio ? ['-af', aParts.join(',')] : undefined,
        prefix: 'faded',
      });
    },
  },

  VintageTool: {
    id: 'vintage',
    title: 'Vintage Film / VHS',
    description: 'Classic retro look combining warm tonal shift, film grain, vignette, and optional VHS scanlines.',
    params: [
      { id: 'intensity', label: 'Vintage Warmth', type: 'slider', defaultValue: 0.7, min: 0.1, max: 1, step: 0.05 },
      { id: 'grain', label: 'Film Grain', type: 'slider', defaultValue: 12, min: 0, max: 40, step: 2 },
      { id: 'vignette', label: 'Edge Vignette', type: 'slider', defaultValue: 0.45, min: 0, max: 1.2, step: 0.05 },
      { id: 'vhsScanlines', label: 'Retro VHS Scanlines', type: 'toggle', defaultValue: false },
      QUALITY_CRF_PARAM,
      OUTPUT_FORMAT_PARAM,
    ],
    presets: freezeToolPresets([
      {
        label: '70s Super 8',
        description:
          'Rich 85% amber warmth with organic 22-strength 8mm film grain and 0.65 rad corner vignette crafted for nostalgic travel reels, home-movie tributes, and indie music videos.',
        values: { intensity: 0.85, grain: 22, vignette: 0.65, vhsScanlines: false },
      },
      {
        label: '80s VHS Tape',
        description:
          'Authentic 75% retro warmth paired with heavy 26-strength tape noise, 0.55 rad edge falloff, and horizontal CRT scanlines for lo-fi synthwave edits and camcorder throwbacks.',
        values: { intensity: 0.75, grain: 26, vignette: 0.55, vhsScanlines: true },
      },
      {
        label: 'Soft Nostalgia',
        description:
          'Subtle 50% golden warmth with light 8-strength grain and gentle 0.30 rad vignette that adds timeless analog character to weddings and lifestyle vlogs without muddying skin tones.',
        values: { intensity: 0.5, grain: 8, vignette: 0.3, vhsScanlines: false },
      },
      {
        label: 'Faded Polaroid',
        description:
          'High 90% faded instant-film warmth with balanced 14-strength grain and 0.50 rad vignette evoking sun-bleached prints, dreamy flashbacks, and editorial portrait montages.',
        values: { intensity: 0.9, grain: 14, vignette: 0.5, vhsScanlines: false },
      },
    ]),
    getLiveStatus: (p) => {
      const warmth = clampNum(p.intensity, 0.7, 0.1, 1, 2);
      const grain = Math.round(clampNum(p.grain, 12, 0, 40, 0));
      const vignette = clampNum(p.vignette, 0.45, 0, 1.2, 2);
      const scanlines = Boolean(p.vhsScanlines);
      const crf = Math.round(clampNum(p.crf, 22, 14, 36, 0));
      const eraKey = scanlines
        ? 'vhs'
        : warmth >= 0.88
          ? 'polaroid'
          : warmth >= 0.75
            ? 'super8'
            : 'nostalgia';
      const eraLabel = VINTAGE_ERA_LABELS.get(eraKey) ?? '70s Super 8';
      const scanlineLabel = scanlines ? 'VHS Scanlines On' : 'Film Clean';
      return `Vintage Film / VHS · ${eraLabel} · Warmth ${Math.round(warmth * 100)}% · Grain ${grain} · Vignette ${vignette.toFixed(2)} · ${scanlineLabel} · Quality CRF ${crf}`;
    },
    getPreviewStyle: (p) => {
      const k = clampNum(p.intensity, 0.7, 0.1, 1, 2);
      return { filter: `sepia(${(k * 0.65).toFixed(2)}) contrast(1.06) saturate(${(1 - k * 0.25).toFixed(2)})` };
    },
    buildArgs: (p, ext) => {
      const k = clampNum(p.intensity, 0.7, 0.1, 1, 2);
      const grain = Math.round(clampNum(p.grain, 12, 0, 40, 0));
      const vig = clampNum(p.vignette, 0.45, 0, 1.2, 2);
      const sat = (1 - k * 0.35).toFixed(2);
      const parts = [
        `eq=saturation=${sat}:gamma=${(1 + k * 0.12).toFixed(2)}:contrast=1.06`,
        `colorbalance=rs=${(k * 0.18).toFixed(2)}:gs=${(-k * 0.04).toFixed(2)}:bs=${(-k * 0.18).toFixed(2)}`,
      ];
      if (grain > 0) parts.push(`noise=alls=${grain}:allf=t`);
      if (p.vhsScanlines) parts.push('drawgrid=h=4:t=1:c=black@0.22');
      if (vig > 0) parts.push(`vignette=angle=${vig}`);
      return buildVideoFilterArgs(withEvenDimensions(parts.join(',')), p, ext, { prefix: 'vintage' });
    },
  },

  BlackWhiteTool: {
    id: 'bw',
    title: 'Black & White',
    description: 'Convert video to crisp monochrome with contrast, brightness, and optional film grain.',
    params: [
      { id: 'contrast', label: 'Contrast', type: 'slider', defaultValue: 1.15, min: 0.5, max: 2.2, step: 0.05 },
      { id: 'brightness', label: 'Brightness', type: 'slider', defaultValue: 0, min: -0.3, max: 0.3, step: 0.02 },
      { id: 'grain', label: 'Monochrome Grain', type: 'slider', defaultValue: 0, min: 0, max: 30, step: 2 },
      QUALITY_CRF_PARAM,
      OUTPUT_FORMAT_PARAM,
    ],
    presets: freezeToolPresets([
      {
        label: 'Clean Classic',
        description:
          'Balanced 1.10× monochrome contrast with neutral brightness and zero artificial grain for crisp corporate interviews, architectural reels, and timeless editorial portraits.',
        values: { contrast: 1.1, brightness: 0, grain: 0 },
      },
      {
        label: 'Noir High Contrast',
        description:
          'Dramatic 1.55× crushed-shadow contrast with -0.04 brightness lift and 12-strength film grain tailored for moody detective cinema, stage performances, and bold street visuals.',
        values: { contrast: 1.55, brightness: -0.04, grain: 12 },
      },
      {
        label: 'Silver Halide',
        description:
          'Tactile 1.30× darkroom silver-gelatin contrast paired with +0.02 highlight sheen and pronounced 18-strength monochrome grain modeled after classic 35mm Tri-X stock.',
        values: { contrast: 1.3, brightness: 0.02, grain: 18 },
      },
      {
        label: 'Soft Documentary',
        description:
          'Gentle 0.95× low-contrast tonal curve with +0.04 shadow lift and subtle 6-strength grain that preserves highlight rolloff and midtone skin detail in candid documentary footage.',
        values: { contrast: 0.95, brightness: 0.04, grain: 6 },
      },
    ]),
    getLiveStatus: (p) => {
      const contrast = clampNum(p.contrast, 1.15, 0.5, 2.2, 2);
      const brightness = clampNum(p.brightness, 0, -0.3, 0.3, 2);
      const grain = Math.round(clampNum(p.grain, 0, 0, 30, 0));
      const crf = Math.round(clampNum(p.crf, 22, 14, 35, 0));
      const sign = brightness > 0 ? `+${brightness.toFixed(2)}` : brightness.toFixed(2);
      const profileKey =
        contrast >= 1.45
          ? 'noir'
          : grain >= 14
            ? 'silver'
            : contrast <= 1.0
              ? 'documentary'
              : 'classic';
      const profile = BLACK_WHITE_PROFILE_LABELS.get(profileKey) ?? 'Clean Classic';
      const grainLabel = grain > 0 ? `Grain: ${grain}` : 'Grain: Off';
      return `Monochrome (${profile}) · Contrast: ${contrast.toFixed(2)}× · Brightness: ${sign} · ${grainLabel} · CRF ${crf}`;
    },
    getPreviewStyle: (p) => ({
      filter: `grayscale(1) contrast(${clampNum(p.contrast, 1.15, 0.5, 2.2, 2)}) brightness(${(1 + clampNum(p.brightness, 0, -0.3, 0.3, 2)).toFixed(2)})`,
    }),
    buildArgs: (p, ext) => {
      const contrast = clampNum(p.contrast, 1.15, 0.5, 2.2, 2);
      const brightness = clampNum(p.brightness, 0, -0.3, 0.3, 3);
      const grain = Math.round(clampNum(p.grain, 0, 0, 30, 0));
      const parts = [`eq=saturation=0:contrast=${contrast}:brightness=${brightness}`];
      if (grain > 0) parts.push(`noise=alls=${grain}:allf=t`);
      return buildVideoFilterArgs(withEvenDimensions(parts.join(',')), p, ext, { prefix: 'bw' });
    },
  },

  MirrorTool: {
    id: 'mirror',
    title: 'Mirror Symmetry',
    description: 'Create kaleidoscopic left/right, top/bottom, or 4-way quad mirror reflections.',
    params: [
      { id: 'direction', label: 'Mirror Axis', type: 'select', defaultValue: 'left-right', options: [
        { label: 'Left → Right Mirror', value: 'left-right' },
        { label: 'Top → Bottom Mirror', value: 'top-bottom' },
        { label: '4-Way Kaleidoscope Quad', value: 'quad' },
      ] },
      QUALITY_CRF_PARAM,
      OUTPUT_FORMAT_PARAM,
    ],
    presets: freezeToolPresets([
      {
        label: 'Left → Right Mirror',
        description:
          'Classic horizontal bilateral reflection mirroring the left half cleanly across the vertical center axis.',
        values: { direction: 'left-right', crf: 22 },
      },
      {
        label: 'Top → Bottom Reflection',
        description:
          'Water-surface vertical reflection mirroring the upper frame smoothly across the horizontal horizon line.',
        values: { direction: 'top-bottom', crf: 22 },
      },
      {
        label: '4-Way Kaleidoscope',
        description:
          'Balanced four-quadrant geometric symmetry reflecting the top-left quadrant horizontally and vertically.',
        values: { direction: 'quad', crf: 22 },
      },
      {
        label: 'Crisp Master Quad',
        description:
          'High-bitrate CRF 18 four-way kaleidoscope master export preserving sharp diagonal seams and motion detail.',
        values: { direction: 'quad', crf: 18 },
      },
    ]),
    getLiveStatus: (p) => {
      const dir = sanitizeOption(p.direction, ['left-right', 'top-bottom', 'quad'] as const, 'left-right');
      const crf = Math.round(clampNum(p.crf, 22, 16, 35, 0));
      const dirLabel = MIRROR_DIRECTION_LABELS.get(dir) ?? 'Left → Right Mirror';
      return `Mirror Symmetry · ${dirLabel} · Quality CRF ${crf}`;
    },
    buildArgs: (p, ext) => {
      const dir = sanitizeOption(p.direction, ['left-right', 'top-bottom', 'quad'] as const, 'left-right');
      let fc = '[0:v]crop=trunc(iw/4)*2:trunc(ih/2)*2:0:0,split[l][r];[r]hflip[rf];[l][rf]hstack';
      if (dir === 'top-bottom') {
        fc = '[0:v]crop=trunc(iw/2)*2:trunc(ih/4)*2:0:0,split[t][b];[b]vflip[bf];[t][bf]vstack';
      } else if (dir === 'quad') {
        fc = '[0:v]crop=trunc(iw/4)*2:trunc(ih/4)*2:0:0,split[a][b];[b]hflip[bf];[a][bf]hstack,split[top][bot];[bot]vflip[botf];[top][botf]vstack';
      }
      return buildVideoFilterArgs(fc, p, ext, { filterComplex: true, prefix: 'mirror' });
    },
  },

  EdgeDetectTool: {
    id: 'edge-detect',
    title: 'Edge Detect',
    description: 'Extract glowing neon, wireframe, or color-mixed edges from your video.',
    params: [
      { id: 'mode', label: 'Edge Style', type: 'select', defaultValue: 'wires', options: [
        { label: 'Wireframe (White on Black)', value: 'wires' },
        { label: 'Color Mix (Neon Glow)', value: 'colormix' },
        { label: 'Canny Clean', value: 'canny' },
      ] },
      { id: 'low', label: 'Low Threshold', type: 'slider', defaultValue: 0.1, min: 0.02, max: 0.4, step: 0.02 },
      { id: 'high', label: 'High Threshold', type: 'slider', defaultValue: 0.3, min: 0.1, max: 0.9, step: 0.05 },
      QUALITY_CRF_PARAM,
      OUTPUT_FORMAT_PARAM,
    ],
    presets: freezeToolPresets([
      {
        label: 'Wireframe Clean',
        description:
          'Crisp white-on-black architectural wireframe contour extraction (0.10–0.30 thresholds) tailored for HUD overlays, technical explainers, and motion-graphics transitions.',
        values: { mode: 'wires', low: 0.1, high: 0.3 },
      },
      {
        label: 'Neon Color Glow',
        description:
          'Vibrant colormix edge extraction (0.08–0.25 thresholds) that preserves original scene hues along glowing silhouette contours for synthwave edits and music videos.',
        values: { mode: 'colormix', low: 0.08, high: 0.25 },
      },
      {
        label: 'Fine Detail Canny',
        description:
          'High-sensitivity Canny edge detector (0.06–0.20 thresholds) tuned to capture delicate facial contours, foliage texture, and subtle architectural lines cleanly.',
        values: { mode: 'canny', low: 0.06, high: 0.2 },
      },
      {
        label: 'Bold Sketch Outline',
        description:
          'High-threshold wireframe extraction (0.18–0.50) that filters out background noise and isolates bold foreground subject outlines for comic and rotoscope workflows.',
        values: { mode: 'wires', low: 0.18, high: 0.5 },
      },
    ]),
    getLiveStatus: (p) => {
      const mode = sanitizeOption(p.mode, ['wires', 'colormix', 'canny'] as const, 'wires');
      const high = clampNum(p.high, 0.3, 0.1, 0.95, 2);
      const rawLow = clampNum(p.low, 0.1, 0.01, 0.4, 2);
      const low = Math.max(0.01, Math.min(rawLow, Number((high - 0.02).toFixed(2))));
      const crf = Math.round(clampNum(p.crf, 22, 14, 35, 0));
      const modeLabel = EDGE_DETECT_MODE_LABELS.get(mode) ?? 'Wireframe (White on Black)';
      const sensitivityKey = high <= 0.22 ? 'fine' : high >= 0.45 ? 'bold' : 'balanced';
      const sensitivityLabel =
        EDGE_DETECT_SENSITIVITY_LABELS.get(sensitivityKey) ?? 'Balanced Outline';
      return `Edge Detect · ${modeLabel} · Thresholds ${low.toFixed(2)}–${high.toFixed(2)} (${sensitivityLabel}) · CRF ${crf}`;
    },
    buildArgs: (p, ext) => {
      const mode = sanitizeOption(p.mode, ['wires', 'colormix', 'canny'] as const, 'wires');
      const high = clampNum(p.high, 0.3, 0.1, 0.95, 2);
      const rawLow = clampNum(p.low, 0.1, 0.01, 0.4, 2);
      const low = Math.max(0.01, Math.min(rawLow, Number((high - 0.02).toFixed(2))));
      const vf = withEvenDimensions(`edgedetect=mode=${mode}:low=${low.toFixed(2)}:high=${high.toFixed(2)}`);
      return buildVideoFilterArgs(vf, p, ext, { prefix: 'edges' });
    },
  },

  PosterizeTool: {
    id: 'posterize',
    title: 'Posterize',
    description: 'Reduce color levels for bold graphic-novel and pop-art posterization using RGB LUT quantization.',
    params: [
      { id: 'levels', label: 'Color Levels per Channel', type: 'slider', defaultValue: 5, min: 2, max: 16, step: 1, unit: 'levels' },
      { id: 'saturation', label: 'Color Boost', type: 'slider', defaultValue: 1.2, min: 0.5, max: 2.2, step: 0.1 },
      QUALITY_CRF_PARAM,
      OUTPUT_FORMAT_PARAM,
    ],
    presets: freezeToolPresets([
      {
        label: 'Bold Silkscreen (2 Levels)',
        description:
          'Stark 2-level per-channel RGB quantization paired with 1.75× color boost to recreate bold Andy Warhol screenprint posters and high-impact title cards offline.',
        values: { levels: 2, saturation: 1.75 },
      },
      {
        label: 'Pop Art (3 Levels)',
        description:
          'Punchy 3-level color banding with vibrant 1.50× saturation crafted for retro pop-art promos, concert visuals, and stylized social media hooks with clean tonal blocks.',
        values: { levels: 3, saturation: 1.5 },
      },
      {
        label: 'Comic Book (5 Levels)',
        description:
          'Balanced 5-level graphic-novel posterization with 1.25× color lift that keeps skin tones recognizable while flattening gradients into crisp illustrated cel planes.',
        values: { levels: 5, saturation: 1.25 },
      },
      {
        label: 'Subtle Banding (8)',
        description:
          'Refined 8-level RGB LUT quantization with gentle 1.10× vibrance that adds editorial risograph-style tonal stepping without losing fine subject detail or readability.',
        values: { levels: 8, saturation: 1.1 },
      },
    ]),
    getLiveStatus: (p) => {
      const levels = Math.round(clampNum(p.levels, 5, 2, 16, 0));
      const sat = clampNum(p.saturation, 1.2, 0.5, 2.2, 2);
      const crf = Math.round(clampNum(p.crf, 22, 14, 36, 0));
      const tierKey = levels <= 2 ? 'silkscreen' : levels <= 4 ? 'popart' : levels <= 6 ? 'comic' : 'subtle';
      const tierLabel = POSTERIZE_TIER_LABELS.get(tierKey) ?? 'Comic Book';
      return `Posterize · ${tierLabel} · ${levels} levels/ch · Color Boost ${sat.toFixed(2)}× · Quality CRF ${crf}`;
    },
    getPreviewStyle: (p) => ({
      filter: `contrast(${(1 + (16 - clampNum(p.levels, 5, 2, 16, 0)) * 0.05).toFixed(2)}) saturate(${clampNum(p.saturation, 1.2, 0.5, 2.2, 2)})`,
    }),
    buildArgs: (p, ext) => {
      const levels = Math.round(clampNum(p.levels, 5, 2, 16, 0));
      const sat = clampNum(p.saturation, 1.2, 0.5, 2.2, 2);
      const vf = withEvenDimensions(`eq=saturation=${sat},${buildPosterizeFilter(levels)}`);
      return buildVideoFilterArgs(vf, p, ext, { prefix: 'posterized' });
    },
  },

  PixelateTool: {
    id: 'pixelate',
    title: 'Pixelate / Mosaic',
    description: 'Apply retro 8-bit pixelation or censor mosaic effect across the frame.',
    params: [
      { id: 'size', label: 'Pixel Block Size', type: 'slider', defaultValue: 12, min: 2, max: 48, step: 2, unit: 'px' },
      { id: 'retroPalette', label: 'Quantize Colors (8-bit Look)', type: 'toggle', defaultValue: false },
      QUALITY_CRF_PARAM,
      OUTPUT_FORMAT_PARAM,
    ],
    presets: freezeToolPresets([
      {
        label: 'Subtle Mosaic',
        description:
          'Crisp 8 px nearest-neighbor mosaic with full 24-bit color preserved, ideal for stylized documentary transitions, abstract backdrops, and mild background anonymization.',
        values: { size: 8, retroPalette: false },
      },
      {
        label: '16-Bit Arcade',
        description:
          'Nostalgic 12 px chunky arcade pixel grid paired with quantized retro color banding crafted for gaming highlights, chiptune music videos, and SNES-era title cards.',
        values: { size: 12, retroPalette: true },
      },
      {
        label: '8-Bit Game',
        description:
          'Bold 16 px classic console pixel blocks with 6-level retro palette quantization that transforms live-action clips into punchy NES-inspired pixel art offline.',
        values: { size: 16, retroPalette: true },
      },
      {
        label: 'Heavy Censor',
        description:
          'Aggressive 32 px full-color privacy mosaic engineered to completely obscure faces, license plates, screens, and confidential badges without uploading sensitive footage.',
        values: { size: 32, retroPalette: false },
      },
    ]),
    getLiveStatus: (p) => {
      const size = Math.round(clampNum(p.size, 12, 2, 48, 0));
      const retroPalette = Boolean(p.retroPalette);
      const crf = Math.round(clampNum(p.crf, 22, 14, 36, 0));
      const tierKey = size >= 26 ? 'censor' : size >= 14 ? '8bit' : size >= 10 ? '16bit' : 'subtle';
      const tierLabel = PIXELATE_TIER_LABELS.get(tierKey) ?? '16-Bit Arcade';
      const paletteLabel = PIXELATE_PALETTE_LABELS.get(retroPalette ? 'retro' : 'full') ?? 'Full Color';
      return `Pixelate / Mosaic · ${tierLabel} · ${size}px blocks · ${paletteLabel} · Quality CRF ${crf}`;
    },
    buildArgs: (p, ext) => {
      const s = Math.round(clampNum(p.size, 12, 2, 48, 0));
      const quant = p.retroPalette ? `,${buildPosterizeFilter(6)}` : '';
      const vf = `scale=max(2\\,trunc(iw/${s})):max(2\\,trunc(ih/${s})):flags=neighbor,scale=trunc(iw*${s}/2)*2:trunc(ih*${s}/2)*2:flags=neighbor${quant}`;
      return buildVideoFilterArgs(vf, p, ext, { prefix: 'pixelated' });
    },
  },

  GlitchTool: {
    id: 'glitch',
    title: 'RGB Glitch & CRT',
    description: 'Digital glitch aesthetic combining RGB channel shift, static noise, optional CRT scanlines, and contrast boost.',
    params: [
      { id: 'offset', label: 'RGB Shift Offset', type: 'slider', defaultValue: 10, min: 2, max: 40, step: 1, unit: 'px' },
      { id: 'noise', label: 'Static Noise', type: 'slider', defaultValue: 12, min: 0, max: 50, step: 2 },
      { id: 'contrast', label: 'Glitch Contrast', type: 'slider', defaultValue: 1.15, min: 0.8, max: 1.8, step: 0.05 },
      { id: 'scanlines', label: 'CRT Scanlines', type: 'toggle', defaultValue: false },
      QUALITY_CRF_PARAM,
      OUTPUT_FORMAT_PARAM,
    ],
    presets: freezeToolPresets([
      {
        label: 'VHS Subtle',
        description:
          'Gentle 5 px horizontal RGB chroma drift with light 10-strength tape static, 1.05× contrast, and fine CRT scanlines for authentic 90s camcorder throwbacks and lo-fi vlogs.',
        values: { offset: 5, noise: 10, contrast: 1.05, scanlines: true },
      },
      {
        label: 'Cyberpunk',
        description:
          'Vibrant 14 px chromatic RGB separation paired with 18-strength digital static, punchy 1.25× neon contrast, and horizontal CRT scanlines for sci-fi trailers and synthwave edits.',
        values: { offset: 14, noise: 18, contrast: 1.25, scanlines: true },
      },
      {
        label: 'Arcade CRT',
        description:
          'Crisp 8 px RGB phosphor misalignment with clean 6-strength grain, 1.15× contrast, and classic CRT scanlines tailored for retro gaming intros and esports highlight reels.',
        values: { offset: 8, noise: 6, contrast: 1.15, scanlines: true },
      },
      {
        label: 'Corrupted Signal',
        description:
          'Extreme 28 px RGB channel tear with heavy 35-strength static noise and bold 1.40× contrast engineered for horror stingers, beat-drop transitions, and broadcast-failure sequences.',
        values: { offset: 28, noise: 35, contrast: 1.4, scanlines: false },
      },
    ]),
    getLiveStatus: (p) => {
      const offset = Math.round(clampNum(p.offset, 10, 2, 40, 0));
      const noise = Math.round(clampNum(p.noise, 12, 0, 50, 0));
      const contrast = clampNum(p.contrast, 1.15, 0.8, 1.8, 2);
      const crf = Math.round(clampNum(p.crf, 22, 14, 35, 0));
      const scanlines = Boolean(p.scanlines);
      const profileKey =
        offset >= 22 || noise >= 28
          ? 'corrupted'
          : offset >= 12
            ? 'cyberpunk'
            : noise <= 8 && scanlines
              ? 'arcade'
              : 'vhs';
      const profile = GLITCH_PROFILE_LABELS.get(profileKey) ?? 'VHS Subtle';
      const scanlinesLabel = GLITCH_SCANLINES_LABELS.get(scanlines ? 'on' : 'off') ?? 'Off';
      return `RGB Glitch (${profile}) · Shift: ${offset}px · Static: ${noise} · Contrast: ${contrast.toFixed(2)}× · CRT Scanlines: ${scanlinesLabel} · CRF ${crf}`;
    },
    buildArgs: (p, ext) => {
      const o = Math.round(clampNum(p.offset, 10, 2, 40, 0));
      const v = Math.round(o / 2);
      const noise = Math.round(clampNum(p.noise, 12, 0, 50, 0));
      const contrast = clampNum(p.contrast, 1.15, 0.8, 1.8, 2);
      const parts = [`rgbashift=rh=${o}:bh=-${o}:rv=${v}:bv=-${v}`, `eq=contrast=${contrast}`];
      if (noise > 0) parts.push(`noise=alls=${noise}:allf=t`);
      if (p.scanlines) parts.push('drawgrid=h=4:t=1:c=black@0.25');
      return buildVideoFilterArgs(withEvenDimensions(parts.join(',')), p, ext, { prefix: 'glitch' });
    },
  },

  SepiaTool: {
    id: 'sepia',
    title: 'Sepia Tone',
    description: 'Apply warm brown antique sepia toning with real adjustable blend intensity.',
    params: [
      { id: 'intensity', label: 'Sepia Intensity', type: 'slider', defaultValue: 0.85, min: 0.1, max: 1, step: 0.05 },
      { id: 'contrast', label: 'Contrast', type: 'slider', defaultValue: 1.05, min: 0.7, max: 1.6, step: 0.05 },
      QUALITY_CRF_PARAM,
      OUTPUT_FORMAT_PARAM,
    ],
    presets: freezeToolPresets([
      {
        label: 'Warm Nostalgia',
        description:
          'Gentle 45% antique sepia blend with neutral 1.00× contrast that warms wedding highlights, family memories, and golden-hour travel clips while preserving subtle original color nuance.',
        values: { intensity: 0.45, contrast: 1.0 },
      },
      {
        label: 'Classic Antique',
        description:
          'Balanced 85% sepia toning paired with crisp 1.05× contrast crafted for historical documentaries, flashback sequences, and vintage editorial storytelling with natural midtone separation.',
        values: { intensity: 0.85, contrast: 1.05 },
      },
      {
        label: 'Deep Daguerreotype',
        description:
          'Full 100% sepia saturation combined with bold 1.30× darkroom contrast that sculpts dramatic 19th-century archival portraits, moody stage visuals, and high-impact silent-film titles.',
        values: { intensity: 1.0, contrast: 1.3 },
      },
      {
        label: 'Soft Parchment',
        description:
          'Muted 65% warm brown sepia tint with softened 0.90× contrast designed for airy matte-paper transitions, lyric backdrops, and dreamy sunlit montage reels without harsh shadow clipping.',
        values: { intensity: 0.65, contrast: 0.9 },
      },
    ]),
    getLiveStatus: (p) => {
      const intensity = clampNum(p.intensity, 0.85, 0.1, 1, 2);
      const contrast = clampNum(p.contrast, 1.05, 0.7, 1.6, 2);
      const crf = Math.round(clampNum(p.crf, 22, 14, 35, 0));
      const pct = Math.round(intensity * 100);
      const profileKey =
        intensity >= 0.95 && contrast >= 1.2
          ? 'daguerreotype'
          : intensity <= 0.5
            ? 'nostalgia'
            : contrast <= 0.95
              ? 'parchment'
              : 'classic';
      const profile = SEPIA_PROFILE_LABELS.get(profileKey) ?? 'Classic Antique';
      return `Sepia Tone (${profile}) · Intensity: ${pct}% · Contrast: ${contrast.toFixed(2)}× · CRF ${crf}`;
    },
    getPreviewStyle: (p) => ({
      filter: `sepia(${clampNum(p.intensity, 0.85, 0.1, 1, 2)}) contrast(${clampNum(p.contrast, 1.05, 0.7, 1.6, 2)})`,
    }),
    buildArgs: (p, ext) => {
      const k = clampNum(p.intensity, 0.85, 0, 1, 3);
      const contrast = clampNum(p.contrast, 1.05, 0.7, 1.6, 2);
      const inv = 1 - k;
      // Linearly interpolate identity matrix -> sepia matrix by k
      const rr = (inv + k * 0.393).toFixed(3);
      const rg = (k * 0.769).toFixed(3);
      const rb = (k * 0.189).toFixed(3);
      const gr = (k * 0.349).toFixed(3);
      const gg = (inv + k * 0.686).toFixed(3);
      const gb = (k * 0.168).toFixed(3);
      const br = (k * 0.272).toFixed(3);
      const bg = (k * 0.534).toFixed(3);
      const bb = (inv + k * 0.131).toFixed(3);
      const vf = withEvenDimensions(`colorchannelmixer=${rr}:${rg}:${rb}:0:${gr}:${gg}:${gb}:0:${br}:${bg}:${bb}:0,eq=contrast=${contrast}`);
      return buildVideoFilterArgs(vf, p, ext, { prefix: 'sepia' });
    },
  },

  InvertTool: {
    id: 'invert',
    title: 'Invert / Negative',
    description: 'Invert all RGB color channels or luminance for a film-negative look.',
    params: [
      { id: 'mode', label: 'Invert Mode', type: 'select', defaultValue: 'all', options: [
        { label: 'Full Color Negative', value: 'all' },
        { label: 'Grayscale Negative', value: 'gray' },
      ] },
      { id: 'contrast', label: 'Contrast', type: 'slider', defaultValue: 1.0, min: 0.6, max: 1.8, step: 0.05 },
      QUALITY_CRF_PARAM,
      OUTPUT_FORMAT_PARAM,
    ],
    presets: freezeToolPresets([
      {
        label: 'Classic Negative',
        description:
          'True 1.00× full-color RGB channel inversion reproducing raw photochemical color-negative strips for avant-garde music videos, darkroom inspection, and surreal creative cuts.',
        values: { mode: 'all', contrast: 1.0 },
      },
      {
        label: 'High-Contrast Negative',
        description:
          'Punchy 1.40× color-negative inversion that amplifies neon cyan-amber complementary edges for bold concert visuals, sci-fi glitch intros, and energetic motion-graphics bumpers.',
        values: { mode: 'all', contrast: 1.4 },
      },
      {
        label: 'X-Ray Monochrome',
        description:
          'Desaturated grayscale luminance inversion with crisp 1.25× contrast modeled after diagnostic radiographic film plates for medical explainers, thriller titles, and graphic silhouettes.',
        values: { mode: 'gray', contrast: 1.25 },
      },
      {
        label: 'Soft Film Negative',
        description:
          'Low-contrast 0.85× full-color negative curve that keeps inverted highlights and shadow detail gently rolled off for atmospheric dream sequences and subtle experimental overlays.',
        values: { mode: 'all', contrast: 0.85 },
      },
    ]),
    getLiveStatus: (p) => {
      const mode = sanitizeOption(p.mode, ['all', 'gray'] as const, 'all');
      const contrast = clampNum(p.contrast, 1.0, 0.6, 1.8, 2);
      const crf = Math.round(clampNum(p.crf, 22, 14, 35, 0));
      const modeLabel = INVERT_MODE_LABELS.get(mode) ?? 'Full Color Negative';
      const profileKey =
        mode === 'gray'
          ? 'xray'
          : contrast >= 1.3
            ? 'high-contrast'
            : contrast <= 0.9
              ? 'soft'
              : 'classic';
      const profile = INVERT_PROFILE_LABELS.get(profileKey) ?? 'Classic Negative';
      return `${modeLabel} (${profile}) · Contrast: ${contrast.toFixed(2)}× · CRF ${crf}`;
    },
    getPreviewStyle: (p) => ({
      filter: `${p.mode === 'gray' ? 'grayscale(1) ' : ''}invert(1) contrast(${clampNum(p.contrast, 1.0, 0.6, 1.8, 2)})`,
    }),
    buildArgs: (p, ext) => {
      const mode = sanitizeOption(p.mode, ['all', 'gray'] as const, 'all');
      const contrast = clampNum(p.contrast, 1.0, 0.6, 1.8, 2);
      const vf = mode === 'gray'
        ? `eq=saturation=0:contrast=${contrast},negate`
        : `negate,eq=contrast=${contrast}`;
      return buildVideoFilterArgs(withEvenDimensions(vf), p, ext, { prefix: 'inverted' });
    },
  },

  ColorBalanceTool: {
    id: 'color-balance',
    title: 'Color Balance',
    description: 'Fine-tune Red, Green, and Blue balance independently across shadows and midtones.',
    params: [
      { id: 'rs', label: 'Shadow Red', type: 'slider', defaultValue: 0, min: -0.5, max: 0.5, step: 0.02 },
      { id: 'gs', label: 'Shadow Green', type: 'slider', defaultValue: 0, min: -0.5, max: 0.5, step: 0.02 },
      { id: 'bs', label: 'Shadow Blue', type: 'slider', defaultValue: 0, min: -0.5, max: 0.5, step: 0.02 },
      { id: 'rm', label: 'Midtone Red', type: 'slider', defaultValue: 0, min: -0.5, max: 0.5, step: 0.02 },
      { id: 'gm', label: 'Midtone Green', type: 'slider', defaultValue: 0, min: -0.5, max: 0.5, step: 0.02 },
      { id: 'bm', label: 'Midtone Blue', type: 'slider', defaultValue: 0, min: -0.5, max: 0.5, step: 0.02 },
      QUALITY_CRF_PARAM,
      OUTPUT_FORMAT_PARAM,
    ],
    presets: freezeToolPresets([
      {
        label: 'Warm Sunset',
        description:
          'Golden-hour shadow (+0.15 R / -0.15 B) and midtone (+0.12 R / -0.10 B) warmth tailored for travel vlogs, outdoor portraits, and nostalgic golden-hour b-roll.',
        values: { rs: 0.15, gs: 0.03, bs: -0.15, rm: 0.12, gm: 0.02, bm: -0.1 },
      },
      {
        label: 'Cool Moonlight',
        description:
          'Crisp nocturnal shadow (-0.12 R / +0.20 B) and midtone (-0.08 R / +0.14 B) slate-blue balance crafted for night exteriors, moody sci-fi scenes, and winter reels.',
        values: { rs: -0.12, gs: 0, bs: 0.2, rm: -0.08, gm: 0.02, bm: 0.14 },
      },
      {
        label: 'Matrix Green',
        description:
          'Stylized emerald-green shadow (+0.18 G) and midtone (+0.12 G) cyberpunk cast built for tech explainers, arcade edits, thriller trailers, and industrial music videos.',
        values: { rs: -0.1, gs: 0.18, bs: -0.1, rm: -0.05, gm: 0.12, bm: -0.05 },
      },
      {
        label: 'Teal & Orange',
        description:
          'Blockbuster complementary grade pairing cool teal shadows (-0.14 R / +0.16 B) with warm amber skin-tone midtones (+0.16 R / -0.12 B) for high-impact cinema trailers.',
        values: { rs: -0.14, gs: 0.02, bs: 0.16, rm: 0.16, gm: 0.04, bm: -0.12 },
      },
    ]),
    getLiveStatus: (p) => {
      const rs = clampNum(p.rs, 0, -0.5, 0.5, 2);
      const gs = clampNum(p.gs, 0, -0.5, 0.5, 2);
      const bs = clampNum(p.bs, 0, -0.5, 0.5, 2);
      const rm = clampNum(p.rm, 0, -0.5, 0.5, 2);
      const gm = clampNum(p.gm, 0, -0.5, 0.5, 2);
      const bm = clampNum(p.bm, 0, -0.5, 0.5, 2);
      const crf = Math.round(clampNum(p.crf, 20, 14, 35, 0));
      const fmt = (v: number) => `${v > 0 ? '+' : ''}${v.toFixed(2)}`;
      const isNeutral = [rs, gs, bs, rm, gm, bm].every((v) => Math.abs(v) < 0.005);
      const castKey = isNeutral
        ? 'neutral'
        : rm - bm > 0.15 && bs - rs > 0.15
          ? 'teal-orange'
          : rs + rm > bs + bm + 0.12
            ? 'warm'
            : bs + bm > rs + rm + 0.12
              ? 'cool'
              : gs + gm > 0.12
                ? 'green'
                : 'custom';
      const cast = COLOR_BALANCE_CAST_LABELS.get(castKey) ?? 'Custom Balance';
      return `Shadows R${fmt(rs)}/G${fmt(gs)}/B${fmt(bs)} · Midtones R${fmt(rm)}/G${fmt(gm)}/B${fmt(bm)} (${cast}) · CRF ${crf}`;
    },
    buildArgs: (p, ext) => {
      const rs = clampNum(p.rs, 0, -0.5, 0.5, 2);
      const gs = clampNum(p.gs, 0, -0.5, 0.5, 2);
      const bs = clampNum(p.bs, 0, -0.5, 0.5, 2);
      const rm = clampNum(p.rm, 0, -0.5, 0.5, 2);
      const gm = clampNum(p.gm, 0, -0.5, 0.5, 2);
      const bm = clampNum(p.bm, 0, -0.5, 0.5, 2);
      const vf = withEvenDimensions(`colorbalance=rs=${rs}:gs=${gs}:bs=${bs}:rm=${rm}:gm=${gm}:bm=${bm}`);
      return buildVideoFilterArgs(vf, p, ext, { prefix: 'color_balance' });
    },
  },

  HueShiftTool: {
    id: 'hue-shift',
    title: 'Hue Shift',
    description: 'Rotate the color wheel by any degree and adjust saturation with real-time preview.',
    params: [
      { id: 'angle', label: 'Hue Rotation', type: 'slider', defaultValue: 45, min: -180, max: 180, step: 5, unit: '°' },
      { id: 'saturation', label: 'Saturation', type: 'slider', defaultValue: 1.0, min: 0, max: 2.5, step: 0.05 },
      QUALITY_CRF_PARAM,
      OUTPUT_FORMAT_PARAM,
    ],
    presets: freezeToolPresets([
      {
        label: 'Warm Shift',
        description:
          'Subtle +20° golden color-wheel rotation with 115% saturation lift to warm up cool indoor lighting, lifestyle footage, and sunlit product showcases without clipping.',
        values: { angle: 20, saturation: 1.15 },
      },
      {
        label: 'Cool Teal',
        description:
          'Measured -35° cyan-teal hue rotation with 110% saturation boost designed for sleek automotive reels, architectural b-roll, and crisp tech product demos.',
        values: { angle: -35, saturation: 1.1 },
      },
      {
        label: 'Cyber Neon',
        description:
          'Bold +120° triadic spectrum shift paired with vivid 160% saturation punch for synthwave music videos, gaming highlights, and surreal motion-graphics backdrops.',
        values: { angle: 120, saturation: 1.6 },
      },
      {
        label: 'Color Invert',
        description:
          'Full 180° opposite-wheel complementary hue flip at neutral 100% saturation for psychedelic transitions, experimental art loops, and eye-catching title cards.',
        values: { angle: 180, saturation: 1.0 },
      },
    ]),
    getLiveStatus: (p) => {
      const angle = clampNum(p.angle, 45, -180, 180, 0);
      const sat = clampNum(p.saturation, 1.0, 0, 2.5, 2);
      const crf = Math.round(clampNum(p.crf, 22, 14, 35, 0));
      const sign = angle > 0 ? '+' : '';
      const satPct = Math.round(sat * 100);
      const lookKey =
        angle === 0 && Math.abs(sat - 1) < 0.02
          ? 'original'
          : Math.abs(angle) >= 150
            ? 'invert'
            : angle > 0 && angle <= 45
              ? 'warm'
              : angle < 0 && angle >= -60
                ? 'cool'
                : 'creative';
      const look = HUE_SHIFT_LOOK_LABELS.get(lookKey) ?? 'Creative Shift';
      return `Hue: ${sign}${angle}° · Saturation: ${satPct}% (${look}) · CRF ${crf}`;
    },
    getPreviewStyle: (p) => ({
      filter: `hue-rotate(${clampNum(p.angle, 45, -180, 180, 0)}deg) saturate(${clampNum(p.saturation, 1.0, 0, 2.5, 2)})`,
    }),
    buildArgs: (p, ext) => {
      const angle = clampNum(p.angle, 45, -180, 180, 1);
      const sat = clampNum(p.saturation, 1.0, 0, 2.5, 2);
      return buildVideoFilterArgs(withEvenDimensions(`hue=h=${angle}:s=${sat}`), p, ext, { prefix: 'hue' });
    },
  },

  CurvesTool: {
    id: 'curves',
    title: 'Tone Curves',
    description: 'Apply studio color grading tone curve presets with adjustable saturation.',
    params: [
      { id: 'preset', label: 'Curve Preset', type: 'select', defaultValue: 'vintage', options: [
        { label: 'Vintage Film', value: 'vintage' },
        { label: 'Strong Contrast', value: 'strong_contrast' },
        { label: 'Medium Contrast', value: 'medium_contrast' },
        { label: 'Cross Process', value: 'cross_process' },
        { label: 'Lighter', value: 'lighter' },
        { label: 'Darker', value: 'darker' },
        { label: 'Linear Contrast', value: 'linear_contrast' },
      ] },
      { id: 'saturation', label: 'Saturation', type: 'slider', defaultValue: 1.0, min: 0.2, max: 2, step: 0.05 },
      QUALITY_CRF_PARAM,
      OUTPUT_FORMAT_PARAM,
    ],
    presets: freezeToolPresets([
      {
        label: 'Vintage Film Look',
        description:
          'Classic warm-highlight vintage tone curve paired with restrained 0.90× saturation for nostalgic travel reels, documentary montages, and analog-inspired portraits.',
        values: { preset: 'vintage', saturation: 0.9 },
      },
      {
        label: 'Cinematic Punch',
        description:
          'Deep strong-contrast S-curve with boosted 1.15× color saturation that tightens shadows and adds theatrical depth to trailers, product reels, and graded B-roll.',
        values: { preset: 'strong_contrast', saturation: 1.15 },
      },
      {
        label: 'Cross-Process Pop',
        description:
          'Bold slide-in-negative cross-process curve combined with vivid 1.25× saturation for stylized music videos, fashion edits, and high-energy social promos.',
        values: { preset: 'cross_process', saturation: 1.25 },
      },
      {
        label: 'Bright Airy Lift',
        description:
          'Clean lifted-midtone exposure curve with gentle 1.05× saturation tailored to rescue dim indoor interviews, lifestyle vlogs, and bright editorial sequences.',
        values: { preset: 'lighter', saturation: 1.05 },
      },
    ]),
    getLiveStatus: (p) => {
      const preset = sanitizeOption(
        p.preset,
        ['vintage', 'strong_contrast', 'medium_contrast', 'cross_process', 'lighter', 'darker', 'linear_contrast'] as const,
        'vintage',
      );
      const sat = clampNum(p.saturation, 1.0, 0.2, 2, 2);
      const crf = Math.round(clampNum(p.crf, 22, 14, 35, 0));
      const presetLabel = CURVES_PRESET_LABELS.get(preset) ?? 'Vintage Film';
      const satTierKey = sat < 0.95 ? 'muted' : sat >= 1.2 ? 'vivid' : 'balanced';
      const satTier = CURVES_SATURATION_TIER_LABELS.get(satTierKey) ?? 'Balanced Color';
      return `Tone Curves · ${presetLabel} · Saturation ${sat.toFixed(2)}× (${satTier}) · CRF ${crf}`;
    },
    buildArgs: (p, ext) => {
      const preset = sanitizeOption(
        p.preset,
        ['vintage', 'strong_contrast', 'medium_contrast', 'cross_process', 'lighter', 'darker', 'linear_contrast'] as const,
        'vintage'
      );
      const sat = clampNum(p.saturation, 1.0, 0.2, 2, 2);
      return buildVideoFilterArgs(withEvenDimensions(`curves=preset=${preset},eq=saturation=${sat}`), p, ext, { prefix: 'curves' });
    },
  },

  ChromaticAberrationTool: {
    id: 'chromatic-aberration',
    title: 'Chromatic Aberration',
    description: 'Shift Red and Blue channels horizontally and vertically for a retro lens fringe look.',
    params: [
      { id: 'rh', label: 'Red Horizontal Shift', type: 'slider', defaultValue: 8, min: -30, max: 30, step: 1, unit: 'px' },
      { id: 'bh', label: 'Blue Horizontal Shift', type: 'slider', defaultValue: -8, min: -30, max: 30, step: 1, unit: 'px' },
      { id: 'rv', label: 'Vertical Fringe', type: 'slider', defaultValue: 2, min: -15, max: 15, step: 1, unit: 'px' },
      QUALITY_CRF_PARAM,
      OUTPUT_FORMAT_PARAM,
    ],
    presets: freezeToolPresets([
      {
        label: 'Subtle Lens',
        description:
          'Restrained ±3 px horizontal red/blue dispersion with zero vertical shift modeled after wide-open vintage prime glass while keeping titles and faces crisp.',
        values: { rh: 3, bh: -3, rv: 0 },
      },
      {
        label: 'CRT Phosphor Fringe',
        description:
          'Authentic ±6 px horizontal and +1 px vertical RGB misconvergence recreating classic cathode-ray television phosphor bleed for retro vlogs and synthwave edits.',
        values: { rh: 6, bh: -6, rv: 1 },
      },
      {
        label: 'Music Video',
        description:
          'Energetic ±10 px horizontal and +3 px vertical channel split crafted for stylized performance cuts, beat-synced transitions, and high-impact concert reels.',
        values: { rh: 10, bh: -10, rv: 3 },
      },
      {
        label: 'Extreme 3D',
        description:
          'Dramatic ±22 px horizontal and +6 px vertical anaglyph-style RGB separation engineered for bold glitch hits, title reveals, and surreal transition bursts.',
        values: { rh: 22, bh: -22, rv: 6 },
      },
    ]),
    getLiveStatus: (p) => {
      const rh = Math.round(clampNum(p.rh, 8, -30, 30, 0));
      const bh = Math.round(clampNum(p.bh, -8, -30, 30, 0));
      const rv = Math.round(clampNum(p.rv, 2, -15, 15, 0));
      const crf = Math.round(clampNum(p.crf, 22, 14, 36, 0));
      const spread = Math.max(Math.abs(rh), Math.abs(bh));
      const tierKey = spread <= 4 ? 'subtle' : spread <= 8 ? 'crt' : spread <= 15 ? 'music' : 'extreme';
      const tierLabel = CHROMATIC_ABERRATION_TIER_LABELS.get(tierKey) ?? 'CRT Phosphor Fringe';
      return `Chromatic Aberration · ${tierLabel} (R ${rh}px, B ${bh}px, V ${rv}px) · Quality CRF ${crf}`;
    },
    buildArgs: (p, ext) => {
      const rh = Math.round(clampNum(p.rh, 8, -30, 30, 0));
      const bh = Math.round(clampNum(p.bh, -8, -30, 30, 0));
      const rv = Math.round(clampNum(p.rv, 2, -15, 15, 0));
      const vf = withEvenDimensions(`rgbashift=rh=${rh}:bh=${bh}:rv=${rv}:bv=${-rv}`);
      return buildVideoFilterArgs(vf, p, ext, { prefix: 'chromatic' });
    },
  },

  FilmGrainTool: {
    id: 'film-grain',
    title: 'Film Grain',
    description: 'Add organic temporal 16mm/35mm film grain texture to digital footage.',
    params: [
      { id: 'strength', label: 'Grain Strength', type: 'slider', defaultValue: 16, min: 2, max: 60, step: 2 },
      { id: 'flags', label: 'Grain Character', type: 'select', defaultValue: 't+u', options: [
        { label: 'Organic Uniform (35mm)', value: 't+u' },
        { label: 'Gritty Fine (16mm)', value: 't' },
        { label: 'Averaged Soft', value: 't+a' },
      ] },
      QUALITY_CRF_PARAM,
      OUTPUT_FORMAT_PARAM,
    ],
    presets: freezeToolPresets([
      {
        label: 'Fine 35mm',
        description:
          'Subtle strength-10 organic uniform temporal 35mm cinema stock grain that breaks up digital banding while keeping skin textures and fine titles crisp.',
        values: { strength: 10, flags: 't+u' },
      },
      {
        label: 'Soft Documentary',
        description:
          'Balanced strength-14 temporally averaged grain tuned for handheld interviews, indie documentaries, and natural daylight footage without harsh chroma noise.',
        values: { strength: 14, flags: 't+a' },
      },
      {
        label: 'Classic 16mm',
        description:
          'Pronounced strength-22 gritty temporal 16mm emulsion texture adding tactile vintage celluloid movement for music videos, travel reels, and flashback sequences.',
        values: { strength: 22, flags: 't' },
      },
      {
        label: 'Heavy Gritty',
        description:
          'Aggressive strength-40 pushed high-ISO 16mm grain profile delivering raw underground cinema grit and unmistakable archival texture on dark scenes.',
        values: { strength: 40, flags: 't' },
      },
    ]),
    getLiveStatus: (p) => {
      const strength = Math.round(clampNum(p.strength, 16, 2, 60, 0));
      const flags = sanitizeOption(p.flags, ['t+u', 't', 't+a'] as const, 't+u');
      const crf = Math.round(clampNum(p.crf, 22, 14, 35, 0));
      const characterLabel = FILM_GRAIN_CHARACTER_LABELS.get(flags) ?? 'Organic Uniform (35mm)';
      const profileKey =
        strength <= 12
          ? 'fine35mm'
          : strength <= 18
            ? 'documentary'
            : strength <= 30
              ? 'classic16mm'
              : 'gritty';
      const profile = FILM_GRAIN_PROFILE_LABELS.get(profileKey) ?? 'Classic 16mm';
      return `Grain Strength: ${strength} · ${characterLabel} (${profile}) · CRF ${crf}`;
    },
    buildArgs: (p, ext) => {
      const strength = Math.round(clampNum(p.strength, 16, 2, 60, 0));
      const flags = sanitizeOption(p.flags, ['t+u', 't', 't+a'] as const, 't+u');
      return buildVideoFilterArgs(withEvenDimensions(`noise=alls=${strength}:allf=${flags}`), p, ext, { prefix: 'grain' });
    },
  },

  EmbossTool: {
    id: 'emboss',
    title: 'Emboss Relief',
    description: 'Apply a 3D sculptural emboss convolution filter with adjustable relief depth.',
    params: [
      { id: 'strength', label: 'Emboss Depth', type: 'select', defaultValue: 'medium', options: [
        { label: 'Subtle Relief', value: 'subtle' },
        { label: 'Standard 3D Emboss', value: 'medium' },
        { label: 'Deep Sculpted', value: 'strong' },
      ] },
      { id: 'grayscale', label: 'Grayscale Stone Look', type: 'toggle', defaultValue: false },
      QUALITY_CRF_PARAM,
      OUTPUT_FORMAT_PARAM,
    ],
    presets: freezeToolPresets([
      {
        label: 'Subtle Color Relief',
        description:
          'Delicate 3×3 directional emboss highlighting fine contours while retaining full original color saturation.',
        values: { strength: 'subtle', grayscale: false, crf: 20 },
      },
      {
        label: 'Classic 3D Emboss',
        description:
          'Balanced bas-relief convolution depth that raises edges with crisp shadow-and-highlight bevels in color.',
        values: { strength: 'medium', grayscale: false, crf: 20 },
      },
      {
        label: 'Stone Carving B&W',
        description:
          'Monochrome chiseled stone relief converting luminance to matte grayscale before applying standard 3D emboss.',
        values: { strength: 'medium', grayscale: true, crf: 19 },
      },
      {
        label: 'Deep Sculpted B&W',
        description:
          'High-contrast deep-relief sculptural convolution in crisp CRF 18 grayscale for bold metallic and stone textures.',
        values: { strength: 'strong', grayscale: true, crf: 18 },
      },
    ]),
    getLiveStatus: (p) => {
      const strength = sanitizeOption(p.strength, ['subtle', 'medium', 'strong'] as const, 'medium');
      const depthLabel = EMBOSS_DEPTH_LABELS.get(strength) ?? 'Standard 3D';
      const toneLabel = EMBOSS_TONE_LABELS.get(p.grayscale ? 'gray' : 'color') ?? 'Color Relief';
      const crf = clampNum(p.crf, 20, 14, 35, 0);
      return `Emboss Relief · ${depthLabel} · ${toneLabel} · Quality CRF ${crf}`;
    },
    buildArgs: (p, ext) => {
      const strength = sanitizeOption(p.strength, ['subtle', 'medium', 'strong'] as const, 'medium');
      const k = strength === 'subtle'
        ? '-1 0 0 0 1 0 0 0 1'
        : strength === 'strong'
        ? '-3 -2 0 -2 1 2 0 2 3'
        : '-2 -1 0 -1 1 1 0 1 2';
      const conv = `convolution=${k}:${k}:${k}:${k}`;
      const vf = p.grayscale ? `format=gray,${conv},format=yuv420p` : conv;
      return buildVideoFilterArgs(withEvenDimensions(vf), p, ext, { prefix: 'emboss' });
    },
  },

  ThermalTool: {
    id: 'thermal',
    title: 'Thermal / Heat Map',
    description: 'Transform luminance into false-color infrared heat-map palettes.',
    params: [
      { id: 'preset', label: 'Thermal Palette', type: 'select', defaultValue: 'inferno', options: [
        { label: 'Inferno (Black → Purple → Orange → Yellow)', value: 'inferno' },
        { label: 'Magma (Infrared)', value: 'magma' },
        { label: 'Plasma (High Contrast)', value: 'plasma' },
        { label: 'Viridis (Scientific)', value: 'viridis' },
        { label: 'Turbo (Rainbow Thermal)', value: 'turbo' },
      ] },
      { id: 'contrast', label: 'Thermal Contrast', type: 'slider', defaultValue: 1.15, min: 0.6, max: 2, step: 0.05 },
      QUALITY_CRF_PARAM,
      OUTPUT_FORMAT_PARAM,
    ],
    presets: freezeToolPresets([
      {
        label: 'Classic Inferno',
        description:
          'Perceptually uniform black-to-purple-to-orange-yellow Inferno false-color thermal ramp at 1.15× contrast for recognizable FLIR-style heat-map visuals.',
        values: { preset: 'inferno', contrast: 1.15 },
      },
      {
        label: 'Infrared Magma',
        description:
          'Deep nocturnal violet-to-incandescent peach Magma thermal palette at 1.35× contrast emphasizing bright hotspots against moody low-light shadows.',
        values: { preset: 'magma', contrast: 1.35 },
      },
      {
        label: 'High-Contrast Plasma',
        description:
          'Bold 1.55× contrast indigo-magenta-gold Plasma heat map engineered for high-energy music videos, sci-fi HUD overlays, and dramatic thermal cutaways.',
        values: { preset: 'plasma', contrast: 1.55 },
      },
      {
        label: 'Scientific Viridis',
        description:
          'Colorblind-safe blue-teal-green-yellow Viridis scientific luminance mapping at balanced 1.05× contrast for clean analytical and technical visualizations.',
        values: { preset: 'viridis', contrast: 1.05 },
      },
    ]),
    getLiveStatus: (p) => {
      const palette = sanitizeOption(p.preset, ['inferno', 'magma', 'plasma', 'viridis', 'turbo'] as const, 'inferno');
      const contrast = clampNum(p.contrast, 1.15, 0.6, 2, 2);
      const crf = Math.round(clampNum(p.crf, 22, 14, 35, 0));
      const paletteName = THERMAL_PALETTE_LABELS.get(palette) ?? 'Inferno';
      const tierKey = contrast >= 1.5 ? 'high' : contrast <= 0.9 ? 'soft' : 'balanced';
      const intensity = THERMAL_CONTRAST_TIER_LABELS.get(tierKey) ?? 'Balanced Heat';
      return `Thermal · ${paletteName} palette · ${contrast.toFixed(2)}× contrast (${intensity}) · CRF ${crf}`;
    },
    buildArgs: (p, ext) => {
      const preset = sanitizeOption(p.preset, ['inferno', 'magma', 'plasma', 'viridis', 'turbo'] as const, 'inferno');
      const contrast = clampNum(p.contrast, 1.15, 0.6, 2, 2);
      return buildVideoFilterArgs(withEvenDimensions(`eq=contrast=${contrast},pseudocolor=preset=${preset}`), p, ext, { prefix: 'thermal' });
    },
  },

  SolarizeTool: {
    id: 'solarize',
    title: 'Solarize',
    description: 'Invert pixel intensities above a chosen luminance threshold (Sabattier darkroom effect).',
    params: [
      { id: 'threshold', label: 'Inversion Threshold', type: 'slider', defaultValue: 128, min: 32, max: 224, step: 4 },
      { id: 'saturation', label: 'Color Intensity', type: 'slider', defaultValue: 1.2, min: 0.5, max: 2, step: 0.1 },
      QUALITY_CRF_PARAM,
      OUTPUT_FORMAT_PARAM,
    ],
    presets: freezeToolPresets([
      {
        label: 'Subtle Highlight Invert',
        description:
          'Gentle high-threshold 176 luminance fold that solarizes only specular highlights while keeping midtones intact.',
        values: { threshold: 176, saturation: 1.0, crf: 20 },
      },
      {
        label: 'Classic Sabattier',
        description:
          'Balanced darkroom Sabattier 128 mid-tone inversion with crisp metallic edge reversals and 1.2× color saturation.',
        values: { threshold: 128, saturation: 1.2, crf: 20 },
      },
      {
        label: 'Neon Acid Pop',
        description:
          'Punchy 112-threshold psychedelic solarization boosted to 1.8× saturation for music videos and bold title cards.',
        values: { threshold: 112, saturation: 1.8, crf: 19 },
      },
      {
        label: 'Deep Shadow Flip',
        description:
          'Aggressive low-threshold 64 shadow-to-midtone reversal with 1.5× color punch and high-detail CRF 18 encoding.',
        values: { threshold: 64, saturation: 1.5, crf: 18 },
      },
    ]),
    getLiveStatus: (p) => {
      const threshold = Math.round(clampNum(p.threshold, 128, 32, 224, 0));
      const saturation = clampNum(p.saturation, 1.2, 0.5, 2, 1);
      const crf = Math.round(clampNum(p.crf, 20, 14, 35, 0));
      const tierKey = threshold <= 80 ? 'deep' : threshold >= 160 ? 'subtle' : 'classic';
      const tierLabel = SOLARIZE_TIER_LABELS.get(tierKey) ?? 'Classic Sabattier';
      return `Solarize · Threshold ${threshold} (${tierLabel}) · Saturation ${saturation.toFixed(1)}× · Quality CRF ${crf}`;
    },
    buildArgs: (p, ext) => {
      const th = Math.round(clampNum(p.threshold, 128, 32, 224, 0));
      const sat = clampNum(p.saturation, 1.2, 0.5, 2, 2);
      const expr = `if(gt(val\\,${th})\\,255-val\\,val)`;
      const vf = withEvenDimensions(`lutrgb=r=${expr}:g=${expr}:b=${expr},eq=saturation=${sat}`);
      return buildVideoFilterArgs(vf, p, ext, { prefix: 'solarize' });
    },
  },

  CartoonTool: {
    id: 'cartoon',
    title: 'Cartoon / Cel Shade',
    description: 'Stylized comic-book & cel-shaded look using color quantization, smoothing, and contrast boost.',
    params: [
      { id: 'levels', label: 'Color Quantization Levels', type: 'slider', defaultValue: 6, min: 3, max: 12, step: 1, unit: 'levels' },
      { id: 'smooth', label: 'Surface Smoothing', type: 'slider', defaultValue: 2, min: 1, max: 6, step: 1 },
      { id: 'saturation', label: 'Vibrance', type: 'slider', defaultValue: 1.35, min: 0.8, max: 2.2, step: 0.05 },
      QUALITY_CRF_PARAM,
      OUTPUT_FORMAT_PARAM,
    ],
    presets: freezeToolPresets([
      {
        label: 'Comic Book',
        description:
          'Punchy 5-level graphic-novel color quantization with crisp contours and vibrant 1.50× saturation.',
        values: { levels: 5, smooth: 2, saturation: 1.5 },
      },
      {
        label: 'Anime Cel',
        description:
          'Clean 6-level cel-shaded animation palette with silky surface smoothing and balanced 1.35× vibrance.',
        values: { levels: 6, smooth: 3, saturation: 1.35 },
      },
      {
        label: 'Bold Pop Art',
        description:
          'High-impact 3-level silkscreen posterization with heavy smoothing and vivid 1.90× pop-art color.',
        values: { levels: 3, smooth: 4, saturation: 1.9 },
      },
      {
        label: 'Soft Pastel',
        description:
          'Gentle 9-level illustrated pastel palette preserving subtle skin-tone gradients at natural 1.05× vibrance.',
        values: { levels: 9, smooth: 2, saturation: 1.05 },
      },
    ]),
    getLiveStatus: (p) => {
      const levels = Math.round(clampNum(p.levels, 6, 3, 12, 0));
      const smooth = Math.round(clampNum(p.smooth, 2, 1, 6, 0));
      const sat = clampNum(p.saturation, 1.35, 0.8, 2.2, 2);
      const tierKey = levels <= 4 ? 'bold' : levels >= 8 ? 'subtle' : 'balanced';
      const tier = CARTOON_TIER_LABELS.get(tierKey) ?? 'Balanced Cel';
      return `Cartoon · ${levels} color levels · smooth ${smooth} · ${sat.toFixed(2)}× vibrance (${tier})`;
    },
    buildArgs: (p, ext) => {
      const smooth = Math.round(clampNum(p.smooth, 2, 1, 6, 0));
      const sat = clampNum(p.saturation, 1.35, 0.8, 2.2, 2);
      const levels = Math.round(clampNum(p.levels, 6, 3, 12, 0));
      const vf = withEvenDimensions(`hqdn3d=${smooth * 3}:${smooth * 2}:4:4,eq=saturation=${sat}:contrast=1.18,${buildPosterizeFilter(levels)}`);
      return buildVideoFilterArgs(vf, p, ext, { prefix: 'cartoon' });
    },
  },

  DitherTool: {
    id: 'dither',
    title: 'Retro Dither',
    description: 'Apply retro ordered-dither & limited-palette pixel-art aesthetic.',
    params: [
      { id: 'levels', label: 'Palette Depth', type: 'slider', defaultValue: 4, min: 2, max: 12, step: 1, unit: 'levels' },
      { id: 'grain', label: 'Dither Pattern Noise', type: 'slider', defaultValue: 18, min: 4, max: 45, step: 2 },
      { id: 'pixelScale', label: 'Retro Pixelation', type: 'slider', defaultValue: 2, min: 1, max: 8, step: 1, unit: '×' },
      QUALITY_CRF_PARAM,
      OUTPUT_FORMAT_PARAM,
    ],
    presets: freezeToolPresets([
      {
        label: 'Subtle Print Grain',
        description:
          'Fine 8-level ordered dither at native 1× pixel resolution for vintage editorial print texture.',
        values: { levels: 8, grain: 10, pixelScale: 1, crf: 20 },
      },
      {
        label: 'Classic 16-Bit Dither',
        description:
          'Authentic 4-level 16-bit console dithering with balanced 2× pixelation and crisp retro grain.',
        values: { levels: 4, grain: 18, pixelScale: 2, crf: 20 },
      },
      {
        label: 'Chunky 8-Bit Arcade',
        description:
          'Bold 3-level arcade pixel-art palette with chunky 4× nearest-neighbor blocks and lively dither noise.',
        values: { levels: 3, grain: 26, pixelScale: 4, crf: 19 },
      },
      {
        label: '1-Bit Newspaper Lo-Fi',
        description:
          'Stark 2-level 1-bit monochrome-style dithering with heavy 36 grain and sharp CRF 18 zine aesthetic.',
        values: { levels: 2, grain: 36, pixelScale: 3, crf: 18 },
      },
    ]),
    getLiveStatus: (p) => {
      const levels = Math.round(clampNum(p.levels, 4, 2, 12, 0));
      const grain = Math.round(clampNum(p.grain, 18, 4, 45, 0));
      const pixelScale = Math.round(clampNum(p.pixelScale, 2, 1, 8, 0));
      const crf = clampNum(p.crf, 20, 14, 35, 0);
      const tierKey = levels <= 2 ? '1bit' : levels <= 5 ? 'retro' : 'subtle';
      const tierLabel = DITHER_TIER_LABELS.get(tierKey) ?? 'Retro Palette';
      return `Retro Dither · ${levels} levels (${tierLabel}) · Grain ${grain} · ${pixelScale}× pixel scale · Quality CRF ${crf}`;
    },
    buildArgs: (p, ext) => {
      const s = Math.round(clampNum(p.pixelScale, 2, 1, 8, 0));
      const grain = Math.round(clampNum(p.grain, 18, 4, 45, 0));
      const levels = Math.round(clampNum(p.levels, 4, 2, 12, 0));
      const scalePart = s > 1
        ? `scale=max(2\\,trunc(iw/${s})):max(2\\,trunc(ih/${s})):flags=neighbor,scale=trunc(iw*${s}/2)*2:trunc(ih*${s}/2)*2:flags=neighbor,`
        : `${EVEN_SCALE_FILTER},`;
      const vf = `${scalePart}noise=alls=${grain}:allf=u,${buildPosterizeFilter(levels)}`;
      return buildVideoFilterArgs(vf, p, ext, { prefix: 'dither' });
    },
  },

  DuotoneTool: {
    id: 'duotone',
    title: 'Duotone',
    description: 'Map shadows and highlights to two contrasting artistic colors (Spotify / poster style).',
    params: [
      { id: 'preset', label: 'Color Pair', type: 'select', defaultValue: 'cyber', options: [
        { label: 'Cyber Purple & Cyan', value: 'cyber' },
        { label: 'Sunset Navy & Orange', value: 'sunset' },
        { label: 'Emerald & Gold', value: 'emerald' },
        { label: 'Crimson & Cream', value: 'crimson' },
        { label: 'Indigo & Pink', value: 'indigo' },
      ] },
      { id: 'contrast', label: 'Tonal Contrast', type: 'slider', defaultValue: 1.25, min: 0.8, max: 2, step: 0.05 },
      QUALITY_CRF_PARAM,
      OUTPUT_FORMAT_PARAM,
    ],
    presets: freezeToolPresets([
      {
        label: 'Cyber Neon',
        description:
          'Electric purple shadows paired with glowing cyan highlights at 1.35× tonal contrast for synthwave and promo reels.',
        values: { preset: 'cyber', contrast: 1.35 },
      },
      {
        label: 'Sunset Poster',
        description:
          'Deep twilight navy shadows and warm tangerine highlights at 1.30× contrast inspired by Spotify playlist cover art.',
        values: { preset: 'sunset', contrast: 1.3 },
      },
      {
        label: 'Emerald Gold',
        description:
          'Rich forest-emerald low tones balanced against luminous champagne-gold highlights at refined 1.25× editorial contrast.',
        values: { preset: 'emerald', contrast: 1.25 },
      },
      {
        label: 'Crimson Print',
        description:
          'High-impact crimson ink shadows and warm cream highlights pushed to 1.45× contrast for bold screenprint visuals.',
        values: { preset: 'crimson', contrast: 1.45 },
      },
    ]),
    getLiveStatus: (p) => {
      const preset = sanitizeOption(
        p.preset,
        ['cyber', 'sunset', 'emerald', 'crimson', 'indigo'] as const,
        'cyber',
      );
      const contrast = clampNum(p.contrast, 1.25, 0.8, 2, 2);
      const crf = Math.round(clampNum(p.crf, 22, 14, 35, 0));
      const pairLabel = DUOTONE_PAIR_LABELS.get(preset) ?? 'Cyber Purple & Cyan';
      const tierKey = contrast >= 1.4 ? 'bold' : contrast <= 1.05 ? 'soft' : 'balanced';
      const tier = DUOTONE_CONTRAST_TIER_LABELS.get(tierKey) ?? 'Balanced Poster';
      return `Duotone: ${pairLabel} · ${contrast.toFixed(2)}× contrast (${tier}) · CRF ${crf}`;
    },
    buildArgs: (p, ext) => {
      const map: Record<string, string> = {
        cyber: 'rs=0.18:gs=-0.12:bs=0.35:rh=-0.15:gh=0.28:bh=0.35',
        sunset: 'rs=-0.15:gs=-0.05:bs=0.3:rh=0.38:gh=0.14:bh=-0.2',
        emerald: 'rs=-0.2:gs=0.22:bs=0.05:rh=0.32:gh=0.24:bh=-0.18',
        crimson: 'rs=0.35:gs=-0.18:bs=-0.12:rh=0.22:gh=0.16:bh=0.05',
        indigo: 'rs=0.1:gs=-0.1:bs=0.35:rh=0.35:gh=-0.05:bh=0.25',
      };
      const preset = sanitizeOption(p.preset, ['cyber', 'sunset', 'emerald', 'crimson', 'indigo'] as const, 'cyber');
      const contrast = clampNum(p.contrast, 1.25, 0.8, 2, 2);
      const vf = withEvenDimensions(`eq=saturation=0:contrast=${contrast},colorbalance=${map[preset]}`);
      return buildVideoFilterArgs(vf, p, ext, { prefix: 'duotone' });
    },
  },

  NightVisionTool: {
    id: 'night-vision',
    title: 'Night Vision',
    description: 'Green phosphor military night-vision camera look with sensor noise and vignette.',
    params: [
      { id: 'gain', label: 'Green Phosphor Gain', type: 'slider', defaultValue: 1.2, min: 0.6, max: 2, step: 0.05 },
      { id: 'noise', label: 'Sensor Grain', type: 'slider', defaultValue: 22, min: 5, max: 50, step: 2 },
      { id: 'vignette', label: 'Scope Vignette', type: 'slider', defaultValue: 0.65, min: 0, max: 1.3, step: 0.05 },
      QUALITY_CRF_PARAM,
      OUTPUT_FORMAT_PARAM,
    ],
    presets: freezeToolPresets([
      {
        label: 'Clean Recon',
        description:
          'Subtle unity green-phosphor gain with fine sensor noise and light optical scope vignette.',
        values: { gain: 1.0, noise: 10, vignette: 0.35 },
      },
      {
        label: 'Tactical Scope',
        description:
          'Balanced Gen-3 night-vision phosphor look with authentic grain and mid-strength scope falloff.',
        values: { gain: 1.2, noise: 22, vignette: 0.65 },
      },
      {
        label: 'Heavy Grain NVG',
        description:
          'High-ISO tactical NVG phosphor boost with coarse low-light sensor noise and deep binocular vignette.',
        values: { gain: 1.55, noise: 38, vignette: 0.95 },
      },
      {
        label: 'Full-Frame Bright',
        description:
          'Edge-to-edge bright green-phosphor intensification with zero vignette for full-frame security surveillance looks.',
        values: { gain: 1.75, noise: 14, vignette: 0 },
      },
    ]),
    getLiveStatus: (p) => {
      const gain = clampNum(p.gain, 1.2, 0.6, 2, 2);
      const noise = Math.round(clampNum(p.noise, 22, 5, 50, 0));
      const vig = clampNum(p.vignette, 0.65, 0, 1.3, 2);
      const vignetteLabel = vig > 0 ? `${vig.toFixed(2)} rad vignette` : 'No vignette';
      const tierKey =
        vig === 0 && gain >= 1.6
          ? 'bright'
          : noise >= 32
            ? 'heavy'
            : noise <= 14 && gain <= 1.1
              ? 'clean'
              : 'tactical';
      const tier = NIGHT_VISION_TIER_LABELS.get(tierKey) ?? 'Tactical Scope';
      return `Night Vision · ${gain.toFixed(2)}× gain · ${noise} grain · ${vignetteLabel} (${tier})`;
    },
    getPreviewStyle: () => ({ filter: 'sepia(1) hue-rotate(70deg) saturate(2.5) contrast(1.2)' }),
    buildArgs: (p, ext) => {
      const g = clampNum(p.gain, 1.2, 0.6, 2, 2);
      const noise = Math.round(clampNum(p.noise, 22, 5, 50, 0));
      const vig = clampNum(p.vignette, 0.65, 0, 1.3, 2);
      const parts = [
        `colorchannelmixer=rr=0:rg=0:rb=0:gr=0.3:gg=${g.toFixed(2)}:gb=0.3:br=0:bg=0:bb=0`,
        `noise=alls=${noise}:allf=t`,
      ];
      if (vig > 0) parts.push(`vignette=angle=${vig}`);
      return buildVideoFilterArgs(withEvenDimensions(parts.join(',')), p, ext, { prefix: 'night_vision' });
    },
  },

  HalftoneTool: {
    id: 'halftone',
    title: 'Halftone Print',
    description: 'High-contrast retro newspaper halftone print effect.',
    params: [
      { id: 'dotSize', label: 'Dot Coarseness', type: 'slider', defaultValue: 6, min: 2, max: 20, step: 1, unit: 'px' },
      { id: 'contrast', label: 'Ink Contrast', type: 'slider', defaultValue: 1.6, min: 1, max: 2.5, step: 0.1 },
      { id: 'monochrome', label: 'Black & White Newspaper', type: 'toggle', defaultValue: true },
      QUALITY_CRF_PARAM,
      OUTPUT_FORMAT_PARAM,
    ],
    presets: freezeToolPresets([
      {
        label: 'Fine Newspaper Print',
        description:
          'Crisp 4px black-and-white halftone dot screen with gentle newsprint ink contrast.',
        values: { dotSize: 4, contrast: 1.4, monochrome: true, crf: 20 },
      },
      {
        label: 'Classic Halftone',
        description:
          'Balanced 6px monochrome print screening modeled on vintage editorial broadsheets.',
        values: { dotSize: 6, contrast: 1.6, monochrome: true, crf: 20 },
      },
      {
        label: 'Bold Comic Screen',
        description:
          'Punchy 10px color CMYK comic-book dot screen with high 2.0× ink contrast.',
        values: { dotSize: 10, contrast: 2.0, monochrome: false, crf: 19 },
      },
      {
        label: 'Heavy Pop-Art Dots',
        description:
          'Chunky 14px gallery pop-art CMYK poster dots at 2.3× contrast for bold stylized graphics.',
        values: { dotSize: 14, contrast: 2.3, monochrome: false, crf: 18 },
      },
    ]),
    getLiveStatus: (p) => {
      const dotSize = Math.round(clampNum(p.dotSize, 6, 2, 20, 0));
      const contrast = clampNum(p.contrast, 1.6, 1, 2.5, 1);
      const crf = clampNum(p.crf, 20, 14, 35, 0);
      const tierKey = dotSize <= 4 ? 'fine' : dotSize >= 10 ? 'bold' : 'classic';
      const tierLabel = HALFTONE_TIER_LABELS.get(tierKey) ?? 'Classic Screen';
      const modeKey = p.monochrome ? 'mono' : 'color';
      const modeLabel = HALFTONE_MODE_LABELS.get(modeKey) ?? 'B&W Newspaper';
      return `Halftone Print · ${dotSize}px dots (${tierLabel}) · Contrast ${contrast.toFixed(1)}× · ${modeLabel} · Quality CRF ${crf}`;
    },
    buildArgs: (p, ext) => {
      const s = Math.round(clampNum(p.dotSize, 6, 2, 20, 0));
      const contrast = clampNum(p.contrast, 1.6, 1, 2.5, 2);
      const sat = p.monochrome ? 0 : 1.1;
      const vf = `eq=saturation=${sat}:contrast=${contrast},scale=max(2\\,trunc(iw/${s})):max(2\\,trunc(ih/${s})):flags=neighbor,scale=trunc(iw*${s}/2)*2:trunc(ih*${s}/2)*2:flags=neighbor,${buildPosterizeFilter(3)}`;
      return buildVideoFilterArgs(vf, p, ext, { prefix: 'halftone' });
    },
  },

  OilPaintTool: {
    id: 'oil-paint',
    title: 'Oil Paint',
    description: 'Painterly brushstroke smoothing with rich saturated pigment and crisp canvas edges.',
    params: [
      { id: 'radius', label: 'Brush Smoothness', type: 'slider', defaultValue: 4, min: 1, max: 12, step: 1 },
      { id: 'saturation', label: 'Pigment Richness', type: 'slider', defaultValue: 1.35, min: 0.8, max: 2.2, step: 0.05 },
      { id: 'edgeBoost', label: 'Brushstroke Detail', type: 'slider', defaultValue: 1.5, min: 0.5, max: 3, step: 0.1 },
      QUALITY_CRF_PARAM,
      OUTPUT_FORMAT_PARAM,
    ],
    presets: freezeToolPresets([
      {
        label: 'Subtle Canvas Wash',
        description:
          'Delicate radius-2 painterly wash with gentle 1.15× pigment richness and soft 1.1 brushstroke edges.',
        values: { radius: 2, saturation: 1.15, edgeBoost: 1.1 },
      },
      {
        label: 'Classic Oil Portrait',
        description:
          'Balanced gallery-style radius-4 oil smoothing with warm 1.35× pigment saturation and crisp 1.5 canvas detail.',
        values: { radius: 4, saturation: 1.35, edgeBoost: 1.5 },
      },
      {
        label: 'Impressionist Brush',
        description:
          'Expressive radius-7 impressionist strokes with vivid 1.65× color richness and bold 2.0 edge definition.',
        values: { radius: 7, saturation: 1.65, edgeBoost: 2.0 },
      },
      {
        label: 'Heavy Impasto Bold',
        description:
          'Thick radius-10 palette-knife impasto smoothing with dramatic 1.90× pigment saturation and sculpted 2.6 texture.',
        values: { radius: 10, saturation: 1.9, edgeBoost: 2.6 },
      },
    ]),
    getLiveStatus: (p) => {
      const r = Math.round(clampNum(p.radius, 4, 1, 12, 0));
      const sat = clampNum(p.saturation, 1.35, 0.8, 2.2, 2);
      const edge = clampNum(p.edgeBoost, 1.5, 0.5, 3, 1);
      const styleKey = r >= 9 ? 'impasto' : r >= 6 ? 'impressionist' : r <= 2 ? 'wash' : 'classic';
      const style = OIL_PAINT_STYLE_LABELS.get(styleKey) ?? 'Classic Oil';
      return `Oil Paint · ${style} (Radius ${r}) · Pigment ${sat.toFixed(2)}× · Brush Detail ${edge.toFixed(1)}`;
    },
    buildArgs: (p, ext) => {
      const r = Math.round(clampNum(p.radius, 4, 1, 12, 0));
      const sat = clampNum(p.saturation, 1.35, 0.8, 2.2, 2);
      const edge = clampNum(p.edgeBoost, 1.5, 0.5, 3, 2);
      const sigma = Math.min(6, r);
      const vf = withEvenDimensions(`hqdn3d=${r * 2.5}:${r * 2}:4:4,gblur=sigma=${sigma},unsharp=5:5:${edge}:5:5:0,eq=saturation=${sat}:contrast=1.08`);
      return buildVideoFilterArgs(vf, p, ext, { prefix: 'oil_paint' });
    },
  },

  PencilSketchTool: {
    id: 'pencil-sketch',
    title: 'Pencil Sketch',
    description: 'Transform video into a hand-drawn graphite pencil sketch on paper.',
    params: [
      { id: 'detail', label: 'Line Detail', type: 'slider', defaultValue: 0.08, min: 0.02, max: 0.25, step: 0.01 },
      { id: 'darkness', label: 'Pencil Darkness', type: 'slider', defaultValue: 1.3, min: 0.8, max: 2.2, step: 0.1 },
      QUALITY_CRF_PARAM,
      OUTPUT_FORMAT_PARAM,
    ],
    presets: freezeToolPresets([
      {
        label: 'Fine Graphite',
        description:
          'High-precision 0.04 edge sensitivity with crisp 1.20× graphite shading for fine-line illustration detail.',
        values: { detail: 0.04, darkness: 1.2 },
      },
      {
        label: 'Classic Sketch',
        description:
          'Balanced 0.08 hand-drawn contour detection with natural 1.30× pencil shading on clean white paper.',
        values: { detail: 0.08, darkness: 1.3 },
      },
      {
        label: 'Bold Charcoal',
        description:
          'Dramatic 0.12 contour simplification with deep 1.90× charcoal contrast for expressive graphic-novel frames.',
        values: { detail: 0.12, darkness: 1.9 },
      },
      {
        label: 'Light Architectural',
        description:
          'Delicate 0.05 technical drafting lines with airy 0.90× light graphite contrast for clean architectural studies.',
        values: { detail: 0.05, darkness: 0.9 },
      },
    ]),
    getLiveStatus: (p) => {
      const low = clampNum(p.detail, 0.08, 0.02, 0.25, 2);
      const darkness = clampNum(p.darkness, 1.3, 0.8, 2.2, 2);
      const tierKey = darkness >= 1.7 ? 'charcoal' : darkness <= 1.05 ? 'light' : 'balanced';
      const tier = PENCIL_SKETCH_TIER_LABELS.get(tierKey) ?? 'Balanced Sketch';
      return `Pencil Sketch · ${low.toFixed(2)} line detail · ${darkness.toFixed(2)}× darkness (${tier})`;
    },
    buildArgs: (p, ext) => {
      const low = clampNum(p.detail, 0.08, 0.02, 0.25, 2);
      const high = Math.min(0.95, Number((low * 3).toFixed(2)));
      const darkness = clampNum(p.darkness, 1.3, 0.8, 2.2, 2);
      const vf = withEvenDimensions(`edgedetect=low=${low.toFixed(2)}:high=${high.toFixed(2)},negate,eq=saturation=0:contrast=${darkness}`);
      return buildVideoFilterArgs(vf, p, ext, { prefix: 'sketch' });
    },
  },

  TiltShiftTool: {
    id: 'tilt-shift',
    title: 'Tilt Shift Miniature',
    description: 'Create a miniature diorama effect by keeping a sharp horizontal band and smoothly blurring top & bottom.',
    params: [
      { id: 'focusPos', label: 'Focus Band Center', type: 'slider', defaultValue: 50, min: 20, max: 80, step: 5, unit: '%' },
      { id: 'bandHeight', label: 'Sharp Band Height', type: 'slider', defaultValue: 30, min: 15, max: 60, step: 5, unit: '%' },
      { id: 'blur', label: 'Blur Radius', type: 'slider', defaultValue: 10, min: 3, max: 25, step: 1, unit: 'px' },
      { id: 'saturation', label: 'Toy Saturation Boost', type: 'slider', defaultValue: 1.35, min: 1, max: 2, step: 0.05 },
      QUALITY_CRF_PARAM,
      OUTPUT_FORMAT_PARAM,
    ],
    presets: freezeToolPresets([
      {
        label: 'City Diorama',
        description:
          'Balanced 30% center focus band with 10px Gaussian falloff and 1.35× toy saturation for aerial skylines and street timelapses.',
        values: { focusPos: 50, bandHeight: 30, blur: 10, saturation: 1.35 },
      },
      {
        label: 'Toy Town Strong',
        description:
          'Tight 20% miniature focus slice with heavy 18px blur and 1.6× vivid saturation for dramatic model-railway scale illusion.',
        values: { focusPos: 55, bandHeight: 20, blur: 18, saturation: 1.6 },
      },
      {
        label: 'Subtle Shallow DOF',
        description:
          'Wide 45% tack-sharp band with gentle 6px optical edge softening and natural 1.1× color for documentary interviews and b-roll.',
        values: { focusPos: 50, bandHeight: 45, blur: 6, saturation: 1.1 },
      },
      {
        label: 'Horizon Focus',
        description:
          'Upper-third 35% focus plane with 12px foreground blur and crisp 1.3× boost crafted for landscapes, bridges, and drone reveals.',
        values: { focusPos: 35, bandHeight: 25, blur: 12, saturation: 1.3 },
      },
    ]),
    getLiveStatus: (p) => {
      const center = clampNum(p.focusPos, 50, 20, 80, 0);
      const band = clampNum(p.bandHeight, 30, 15, 60, 0);
      const r = clampNum(p.blur, 10, 3, 25, 0);
      const sat = clampNum(p.saturation, 1.35, 1, 2, 2);
      const crf = Math.round(clampNum(p.crf, 22, 14, 36, 0));
      const tierKey =
        r >= 16 ? 'toytown' : band >= 40 ? 'shallow' : center <= 40 ? 'horizon' : 'diorama';
      const tierLabel = TILT_SHIFT_TIER_LABELS.get(tierKey) ?? 'City Diorama';
      return `Tilt Shift · ${tierLabel} · Center ${center}% · Sharp Band ${band}% · Blur ${r}px · Saturation ${sat.toFixed(2)}× · Quality CRF ${crf}`;
    },
    buildArgs: (p, ext) => {
      const center = clampNum(p.focusPos, 50, 20, 80, 0) / 100;
      const half = (clampNum(p.bandHeight, 30, 15, 60, 0) / 100) / 2;
      const topH = Math.max(0.05, Math.min(0.85, center - half));
      const botStart = Math.max(topH + 0.1, Math.min(0.95, center + half));
      const botH = Math.max(0.05, 1 - botStart);
      const r = clampNum(p.blur, 10, 3, 25, 1);
      const sat = clampNum(p.saturation, 1.35, 1, 2, 2);
      // Uses gblur instead of boxblur so narrow top/bottom bands never crash FFmpeg
      const fc =
        `[0:v]${EVEN_SCALE_FILTER},eq=saturation=${sat}:contrast=1.06,split=3[base][t_in][b_in];` +
        `[t_in]crop=iw:max(2\\,trunc(ih*${topH.toFixed(2)})):0:0,gblur=sigma=${r}[topb];` +
        `[b_in]crop=iw:max(2\\,trunc(ih*${botH.toFixed(2)})):0:trunc(ih*${botStart.toFixed(2)}),gblur=sigma=${r}[botb];` +
        `[base][topb]overlay=0:0[mid];` +
        `[mid][botb]overlay=0:trunc(H*${botStart.toFixed(2)})`;
      return buildVideoFilterArgs(fc, p, ext, { filterComplex: true, prefix: 'tilt_shift' });
    },
  },

  MotionBlurTool: {
    id: 'motion-blur',
    title: 'Temporal Motion Blur',
    description: 'Blend consecutive frames for smooth cinematic motion trails.',
    params: [
      { id: 'frames', label: 'Trail Length (Frames)', type: 'slider', defaultValue: 4, min: 2, max: 12, step: 1, unit: 'frames' },
      { id: 'mode', label: 'Blend Style', type: 'select', defaultValue: 'tmix', options: [
        { label: 'Smooth Frame Average (tmix)', value: 'tmix' },
        { label: 'Lighten Trails (tblend)', value: 'lighten' },
        { label: 'Screen Glow (tblend)', value: 'screen' },
      ] },
      QUALITY_CRF_PARAM,
      OUTPUT_FORMAT_PARAM,
    ],
    presets: freezeToolPresets([
      {
        label: 'Cinematic Shutter',
        description:
          'Natural 4-frame tmix temporal average mimicking a 180-degree cinema shutter to smooth choppy high-shutter action and drone pans.',
        values: { frames: 4, mode: 'tmix' },
      },
      {
        label: 'Silky Long Trail',
        description:
          'Extended 8-frame tmix exposure blend creating silky waterfalls, flowing crowd streaks, and expressive slow-shutter timelapses.',
        values: { frames: 8, mode: 'tmix' },
      },
      {
        label: 'Neon Light Trails',
        description:
          'Additive-style tblend lighten pass preserving bright headlights, sparklers, and neon signage streaks across night-city scenes.',
        values: { frames: 6, mode: 'lighten' },
      },
      {
        label: 'Dreamy Screen Glow',
        description:
          'Luminous tblend screen composite lifting highlights into ethereal music-video motion trails without crushing shadow detail.',
        values: { frames: 6, mode: 'screen' },
      },
    ]),
    getLiveStatus: (p) => {
      const mode = sanitizeOption(p.mode, ['tmix', 'lighten', 'screen'] as const, 'tmix');
      const frames = Math.round(clampNum(p.frames, 4, 2, 12, 0));
      const crf = Math.round(clampNum(p.crf, 22, 14, 36, 0));
      const tierKey =
        mode === 'lighten'
          ? 'neon'
          : mode === 'screen'
            ? 'dreamy'
            : frames >= 7
              ? 'long'
              : 'shutter';
      const modeLabel = MOTION_BLUR_MODE_LABELS.get(mode) ?? 'Frame Average (tmix)';
      const tierLabel = MOTION_BLUR_TIER_LABELS.get(tierKey) ?? 'Cinematic Shutter';
      return mode === 'tmix'
        ? `Motion Blur · ${tierLabel} · ${modeLabel} · ${frames}-frame trail · Quality CRF ${crf}`
        : `Motion Blur · ${tierLabel} · ${modeLabel} · consecutive frame blend · Quality CRF ${crf}`;
    },
    buildArgs: (p, ext) => {
      const mode = sanitizeOption(p.mode, ['tmix', 'lighten', 'screen'] as const, 'tmix');
      const frames = Math.round(clampNum(p.frames, 4, 2, 12, 0));
      const vf = mode === 'tmix' ? `tmix=frames=${frames}` : `tblend=all_mode=${mode}`;
      return buildVideoFilterArgs(withEvenDimensions(vf), p, ext, { prefix: 'motion_blur' });
    },
  },

  AutoLevelsTool: {
    id: 'auto-levels',
    title: 'Auto Levels',
    description: 'Automatically balance shadows and highlights using histogram equalization.',
    params: [
      { id: 'strength', label: 'Equalization Strength', type: 'slider', defaultValue: 0.3, min: 0.05, max: 1, step: 0.05 },
      { id: 'intensity', label: 'Blend Intensity', type: 'slider', defaultValue: 0.25, min: 0.05, max: 1, step: 0.05 },
      QUALITY_CRF_PARAM,
      OUTPUT_FORMAT_PARAM,
    ],
    presets: freezeToolPresets([
      {
        label: 'Subtle Balance (20%)',
        description:
          'Gentle 20% histogram equalization with soft 20% blend that lifts flat indoor shadows and tames harsh highlights without shifting natural skin tones.',
        values: { strength: 0.2, intensity: 0.2 },
      },
      {
        label: 'Natural Pop (35%)',
        description:
          'Balanced 35% adaptive contrast expansion with 30% blend designed for hazy outdoor daylight, travel vlogs, and overcast documentary footage.',
        values: { strength: 0.35, intensity: 0.3 },
      },
      {
        label: 'Punchy Contrast (60%)',
        description:
          'Energetic 60% dynamic-range stretch with 45% blend delivering crisp blacks and sparkling highlights for social reels, product demos, and sports clips.',
        values: { strength: 0.6, intensity: 0.45 },
      },
      {
        label: 'High-Contrast Rescue (85%)',
        description:
          'Aggressive 85% histogram recovery with 65% blend built to salvage severely washed-out dashcam, security, or heavily backlit archive recordings.',
        values: { strength: 0.85, intensity: 0.65 },
      },
    ]),
    getLiveStatus: (p) => {
      const strength = clampNum(p.strength, 0.3, 0.05, 1, 2);
      const intensity = clampNum(p.intensity, 0.25, 0.05, 1, 2);
      const crf = Math.round(clampNum(p.crf, 22, 14, 35, 0));
      const tierKey =
        strength <= 0.25
          ? 'subtle'
          : strength <= 0.45
            ? 'natural'
            : strength <= 0.72
              ? 'punchy'
              : 'rescue';
      const tier = AUTO_LEVELS_TIER_LABELS.get(tierKey) ?? 'Natural Pop';
      return `Auto Levels · ${Math.round(strength * 100)}% equalization · ${Math.round(intensity * 100)}% blend (${tier}) · CRF ${crf}`;
    },
    buildArgs: (p, ext) => {
      const strength = clampNum(p.strength, 0.3, 0.05, 1, 2);
      const intensity = clampNum(p.intensity, 0.25, 0.05, 1, 2);
      return buildVideoFilterArgs(withEvenDimensions(`histeq=strength=${strength}:intensity=${intensity}`), p, ext, { prefix: 'auto_levels' });
    },
  },

  ChromaKeyTool: {
    id: 'chroma-key',
    title: 'Chroma Key (Green Screen)',
    description: 'Key out green/blue screen with YUV chromakey or RGB colorkey, edge spill suppression (despill), and custom background replacement.',
    params: [
      { id: 'keyMode', label: 'Keying Engine', type: 'select', defaultValue: 'chromakey', options: [
        { label: 'YUV Chroma Key (Video Standard)', value: 'chromakey' },
        { label: 'RGB Color Key (Graphics / Flat BG)', value: 'colorkey' },
      ] },
      { id: 'keyColor', label: 'Key Color to Remove', type: 'color', defaultValue: '#00ff00' },
      { id: 'similarity', label: 'Color Similarity', type: 'slider', defaultValue: 0.22, min: 0.02, max: 0.6, step: 0.02 },
      { id: 'blend', label: 'Edge Softness (Blend)', type: 'slider', defaultValue: 0.08, min: 0, max: 0.4, step: 0.02 },
      { id: 'despill', label: 'Color Spill Suppression', type: 'select', defaultValue: 'green', options: [
        { label: 'Suppress Green Spill', value: 'green' },
        { label: 'Suppress Blue Spill', value: 'blue' },
        { label: 'Off', value: 'off' },
      ] },
      { id: 'bgColor', label: 'Replacement Background', type: 'color', defaultValue: '#111827' },
      QUALITY_CRF_PARAM,
      OUTPUT_FORMAT_PARAM,
    ],
    presets: freezeToolPresets([
      {
        label: 'Green Screen → Dark',
        description:
          'Broadcast YUV green-screen key (0.22 similarity, 0.08 feather) with green spill suppression over a sleek #111827 studio charcoal backdrop.',
        values: { keyMode: 'chromakey', keyColor: '#00ff00', similarity: 0.22, blend: 0.08, despill: 'green', bgColor: '#111827' },
      },
      {
        label: 'Blue Screen → White',
        description:
          'Clean YUV blue-screen key with blue edge despill and bright #FFFFFF cyclorama replacement tailored for green-wardrobe presenters and product shoots.',
        values: { keyMode: 'chromakey', keyColor: '#0000ff', similarity: 0.22, blend: 0.08, despill: 'blue', bgColor: '#ffffff' },
      },
      {
        label: 'Studio Soft Key',
        description:
          'Forgiving 0.28 similarity and silky 0.14 edge blend with green despill for unevenly lit home-office backdrops, fine hair detail, and talking-head streams.',
        values: { keyMode: 'chromakey', keyColor: '#00ff00', similarity: 0.28, blend: 0.14, despill: 'green', bgColor: '#0f172a' },
      },
      {
        label: 'Flat Graphic RGB Key',
        description:
          'Tight 0.18 RGB colorkey pass with crisp 0.05 edge cutoff and zero despill built for motion-graphics overlays, screen captures, and flat UI animations.',
        values: { keyMode: 'colorkey', keyColor: '#00ff00', similarity: 0.18, blend: 0.05, despill: 'off', bgColor: '#000000' },
      },
    ]),
    getLiveStatus: (p) => {
      const keyMode = sanitizeOption(p.keyMode, ['chromakey', 'colorkey'] as const, 'chromakey');
      const despill = sanitizeOption(p.despill, ['green', 'blue', 'off'] as const, 'off');
      const sim = clampNum(p.similarity, 0.22, 0.02, 0.6, 2);
      const blend = clampNum(p.blend, 0.08, 0, 0.4, 2);
      const crf = Math.round(clampNum(p.crf, 20, 14, 35, 0));
      const keyHex = `#${sanitizeColor(String(p.keyColor), '0x00ff00').slice(2).toUpperCase()}`;
      const bgHex = `#${sanitizeColor(String(p.bgColor), '0x111827').slice(2).toUpperCase()}`;
      const engineLabel = CHROMA_KEY_ENGINE_LABELS.get(keyMode) ?? 'YUV Chroma Key';
      const despillLabel = CHROMA_KEY_DESPILL_LABELS.get(despill) ?? 'Despill Off';
      const edgeTierKey = blend <= 0.06 ? 'crisp' : blend >= 0.12 ? 'soft' : 'balanced';
      const edgeTierLabel = CHROMA_KEY_EDGE_TIER_LABELS.get(edgeTierKey) ?? 'Balanced Feather';
      return `${engineLabel} · Key ${keyHex} → BG ${bgHex} · Similarity ${sim.toFixed(2)} · Blend ${blend.toFixed(2)} (${edgeTierLabel}) · ${despillLabel} · CRF ${crf}`;
    },
    buildArgs: (p, ext, ctx) => {
      const keyMode = sanitizeOption(p.keyMode, ['chromakey', 'colorkey'] as const, 'chromakey');
      const despill = sanitizeOption(p.despill, ['green', 'blue', 'off'] as const, 'off');
      const key = sanitizeColor(String(p.keyColor), '0x00ff00');
      const bg = sanitizeColor(String(p.bgColor), '0x111827');
      const sim = clampNum(p.similarity, 0.22, 0.02, 0.6, 3);
      const blend = clampNum(p.blend, 0.08, 0, 0.4, 3);
      const w = ensureEven(ctx?.width || 1280, 64);
      const h = ensureEven(ctx?.height || 720, 64);
      const despillPart = despill !== 'off' ? `,despill=type=${despill}` : '';
      const fc = `color=c=${bg}:s=${w}x${h}[bg];[0:v]scale=${w}:${h},${keyMode}=${key}:${sim}:${blend}${despillPart}[fg];[bg][fg]overlay=shortest=1`;
      return buildVideoFilterArgs(fc, p, ext, { filterComplex: true, prefix: 'chroma_key' });
    },
  },
};
