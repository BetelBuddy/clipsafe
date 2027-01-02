import type { FilterToolConfig, ToolPreset } from '@/components/tools/GenericFilterTool';
import { buildFitScaleFilter, ensureEven } from '@/lib/ffmpegHelpers';
import { sanitizeNumber } from '@/lib/ffmpegSanitize';
import {
  buildVideoFilterArgs,
  OUTPUT_FORMAT_PARAM,
  QUALITY_CRF_PARAM,
} from './shared';
import {
  BLUR_BG_STRENGTH_PARAM,
  buildBlurPadFilter,
  clampNum,
  FIT_MODE_WITH_BLUR_PARAM,
  sanitizeOption,
  withEvenDimensions,
} from './videoFilterHelpers';
import {
  AUDIO_EXTRACT_PRESETS,
  formatAudioExtractStatus,
} from '@/lib/audioExtractPresets';
import type { AudioExtractFormat } from '@/lib/standaloneToolBuilders';

const SOCIAL_FPS_OPTIONS = ['24', '30', '60'] as const;
const SOCIAL_FORMAT_OPTIONS = ['mp4', 'mov'] as const;
const SOCIAL_FIT_MODES = ['pad', 'blur-pad', 'crop', 'stretch'] as const;

const ALLOWED_SPEED_PRESETS = new Set(['fast', 'medium', 'slow']);
const ALLOWED_AUDIO_BITRATES = new Set(['96k', '128k', '192k', '256k', '320k']);
const ALLOWED_AUDIO_SAMPLE_RATES = new Set(['44100', '48000']);

const HIGH_EFFICIENCY_ENCODER_LABELS: ReadonlyMap<string, string> = new Map([
  ['h264-max', 'H.264 High-Compression (MP4)'],
  ['vp8', 'VP8 WebM (Open Web)'],
]);

const HIGH_EFFICIENCY_SPEED_LABELS: ReadonlyMap<string, string> = new Map([
  ['fast', 'Fast'],
  ['medium', 'Balanced'],
  ['slow', 'Smaller File'],
]);

const PRORES_PROFILE_LABELS: ReadonlyMap<string, string> = new Map([
  ['all-intra-hq', 'All-Intra HQ (CRF 15 MOV)'],
  ['all-intra-proxy', 'All-Intra Proxy (720p MOV)'],
  ['near-lossless', 'Near-Lossless Master (CRF 12 MOV)'],
]);

const PRORES_AUDIO_CODEC_LABELS: ReadonlyMap<string, string> = new Map([
  ['pcm', 'PCM 16-bit WAV'],
  ['aac', 'AAC 320 kbps'],
]);

const AUDIO_ONLY_FORMAT_LABELS: ReadonlyMap<string, string> = new Map([
  ['mp3', 'MP3'],
  ['wav', 'WAV (Lossless PCM)'],
  ['flac', 'FLAC (Lossless)'],
  ['aac', 'AAC / M4A'],
  ['ogg', 'OGG Vorbis'],
]);

const AUDIO_ONLY_BITRATE_LABELS: ReadonlyMap<string, string> = new Map([
  ['96k', '96 kbps'],
  ['128k', '128 kbps'],
  ['192k', '192 kbps'],
  ['256k', '256 kbps'],
  ['320k', '320 kbps'],
]);

const AUDIO_ONLY_SAMPLE_RATE_LABELS: ReadonlyMap<string, string> = new Map([
  ['44100', '44.1 kHz'],
  ['48000', '48 kHz'],
]);

const EXTRACT_FRAMES_FORMAT_LABELS: ReadonlyMap<string, string> = new Map([
  ['png', 'Lossless PNG'],
  ['jpg', 'JPEG'],
]);

const DEINTERLACE_MODE_LABELS: ReadonlyMap<string, string> = new Map([
  ['0', 'Send Frame (1× FPS)'],
  ['1', 'Send Field (2× Bob)'],
]);

const DEINTERLACE_PARITY_LABELS: ReadonlyMap<string, string> = new Map([
  ['-1', 'Auto Field Order'],
  ['0', 'Top Field First (TFF)'],
  ['1', 'Bottom Field First (BFF)'],
]);

const DEINTERLACE_FRAME_LABELS: ReadonlyMap<string, string> = new Map([
  ['all', 'All Frames'],
  ['interlaced', 'Interlaced Only'],
]);

const WEBP_LOOP_LABELS: ReadonlyMap<string, string> = new Map([
  ['infinite', 'Infinite loop'],
  ['once', 'Play once'],
]);

const WEBP_QUALITY_TIER_LABELS: ReadonlyMap<string, string> = new Map([
  ['high', 'High Fidelity'],
  ['balanced', 'Balanced Web'],
  ['compact', 'Compact Size'],
]);

const APNG_LOOP_LABELS: ReadonlyMap<string, string> = new Map([
  ['infinite', 'Infinite Loop'],
  ['once', 'Play Once'],
]);

const APNG_MOTION_TIER_LABELS: ReadonlyMap<string, string> = new Map([
  ['smooth', 'Smooth Motion'],
  ['standard', 'Standard Web'],
  ['compact', 'Compact Loop'],
]);

const THUMBNAIL_RESOLUTION_LABELS: ReadonlyMap<string, string> = new Map([
  ['1280x720', '1280×720 HD'],
  ['1920x1080', '1920×1080 Full HD'],
  ['1080x1080', '1080×1080 Square'],
  ['1080x1920', '1080×1920 Vertical'],
  ['original', 'Original Resolution'],
]);

const THUMBNAIL_FORMAT_LABELS: ReadonlyMap<string, string> = new Map([
  ['jpg', 'JPEG'],
  ['png', 'Lossless PNG'],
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

function makeSocialPreset(spec: {
  id: string;
  title: string;
  description: string;
  width: number;
  height: number;
  defaultFps: string;
  defaultCrf: number;
}): FilterToolConfig {
  return {
    id: spec.id,
    title: spec.title,
    description: spec.description,
    badge: `${spec.width}×${spec.height}`,
    params: [
      FIT_MODE_WITH_BLUR_PARAM,
      BLUR_BG_STRENGTH_PARAM,
      { id: 'bgColor', label: 'Letterbox / Pad Color (Pad Mode)', type: 'color', defaultValue: '#000000' },
      { id: 'fps', label: 'Frame Rate', type: 'select', defaultValue: spec.defaultFps, options: [
        { label: '24 fps (Cinematic)', value: '24' },
        { label: '30 fps (Standard Social)', value: '30' },
        { label: '60 fps (Ultra Smooth)', value: '60' },
      ] },
      { ...QUALITY_CRF_PARAM, defaultValue: spec.defaultCrf },
      { id: 'format', label: 'Container Format', type: 'select', defaultValue: 'mp4', options: [
        { label: 'MP4 (H.264 — Recommended)', value: 'mp4' },
        { label: 'MOV (QuickTime)', value: 'mov' },
      ] },
    ],
    presets: [
      { label: 'Blurred Background (Social)', values: { fitMode: 'blur-pad', blurStrength: 24, fps: spec.defaultFps } },
      { label: 'Fill & Crop (Full Bleed)', values: { fitMode: 'crop', fps: spec.defaultFps, crf: spec.defaultCrf } },
      { label: 'Fit with Black Bars', values: { fitMode: 'pad', bgColor: '#000000' } },
      { label: 'High Quality (CRF 18)', values: { crf: 18 } },
    ],
    buildArgs: (p, ext) => {
      const fitMode = sanitizeOption(p.fitMode, SOCIAL_FIT_MODES, 'pad');
      const fps = Number(sanitizeOption(p.fps, SOCIAL_FPS_OPTIONS, spec.defaultFps as '24' | '30' | '60'));
      const format = sanitizeOption(p.format, SOCIAL_FORMAT_OPTIONS, 'mp4');
      const crf = clampNum(p.crf, spec.defaultCrf, 14, 36, 0);
      const safeParams = { ...p, format, crf };

      if (fitMode === 'blur-pad') {
        const fc = buildBlurPadFilter(spec.width, spec.height, clampNum(p.blurStrength, 24, 6, 50, 0), fps);
        return buildVideoFilterArgs(fc, safeParams, ext, { filterComplex: true, prefix: spec.id });
      }
      const scale = buildFitScaleFilter(spec.width, spec.height, fitMode, String(p.bgColor));
      return buildVideoFilterArgs(`${scale},fps=${fps}`, safeParams, ext, { prefix: spec.id });
    },
  };
}

export const FORMAT_SOCIAL_CONFIGS: Record<string, FilterToolConfig> = {
  // ==================== FORMAT & EXPORT ====================
  WebpMakerTool: {
    id: 'webp',
    title: 'Animated WebP Maker',
    description: 'Convert video into a lightweight animated WebP image with FPS, width, quality, and loop controls.',
    params: [
      { id: 'fps', label: 'Frame Rate', type: 'slider', defaultValue: 12, min: 4, max: 30, step: 1, unit: 'fps' },
      { id: 'width', label: 'Output Width', type: 'slider', defaultValue: 480, min: 160, max: 1280, step: 32, unit: 'px' },
      { id: 'quality', label: 'WebP Quality', type: 'slider', defaultValue: 75, min: 20, max: 100, step: 5, unit: '%' },
      { id: 'loop', label: 'Loop Infinitely', type: 'toggle', defaultValue: true },
    ],
    presets: freezeToolPresets([
      { label: 'Tiny Sticker (320px, 12fps)', values: { width: 320, fps: 12, quality: 70, loop: true } },
      { label: 'Web Banner (640px, 15fps)', values: { width: 640, fps: 15, quality: 80, loop: true } },
      { label: 'Smooth Social (720px, 24fps)', values: { width: 720, fps: 24, quality: 85, loop: true } },
      { label: 'Single-Play Preview (480px, 10fps)', values: { width: 480, fps: 10, quality: 75, loop: false } },
    ]),
    getLiveStatus: (p) => {
      const fps = Math.round(sanitizeNumber(p.fps, 12, 4, 30));
      const w = ensureEven(sanitizeNumber(p.width, 480, 160, 1280), 160);
      const quality = Math.round(sanitizeNumber(p.quality, 75, 20, 100));
      const loopKey = p.loop ? 'infinite' : 'once';
      const loopLabel = WEBP_LOOP_LABELS.get(loopKey) ?? 'Infinite loop';
      const tierKey = quality >= 85 ? 'high' : quality >= 65 ? 'balanced' : 'compact';
      const tierLabel = WEBP_QUALITY_TIER_LABELS.get(tierKey) ?? 'Balanced Web';
      return `Animated WebP: ${w}px wide · ${fps} fps · ${quality}% quality (${tierLabel}) · ${loopLabel}`;
    },
    buildArgs: (p) => {
      const fps = Math.round(sanitizeNumber(p.fps, 12, 4, 30));
      const w = ensureEven(sanitizeNumber(p.width, 480, 160, 1280), 160);
      const quality = Math.round(sanitizeNumber(p.quality, 75, 20, 100));
      return {
        args: [
          '-i', 'input',
          '-vf', `fps=${fps},scale=${w}:-2:flags=lanczos`,
          '-vcodec', 'libwebp',
          '-lossless', '0',
          '-compression_level', '4',
          '-q:v', String(quality),
          '-loop', p.loop ? '0' : '1',
          '-an', '-y', 'output.webp',
        ],
        outputFileName: 'output.webp',
      };
    },
  },

  ApngMakerTool: {
    id: 'apng',
    title: 'Animated PNG (APNG) Maker',
    description: 'Create crisp lossless 24-bit animated PNGs with full color fidelity.',
    params: [
      { id: 'fps', label: 'Frame Rate', type: 'slider', defaultValue: 12, min: 4, max: 30, step: 1, unit: 'fps' },
      { id: 'width', label: 'Output Width', type: 'slider', defaultValue: 480, min: 160, max: 1080, step: 32, unit: 'px' },
      { id: 'loop', label: 'Loop Infinitely', type: 'toggle', defaultValue: true },
    ],
    presets: freezeToolPresets([
      { label: 'Sticker Loop (12 fps)', values: { fps: 12, width: 320, loop: true } },
      { label: 'Standard Web (12 fps)', values: { fps: 12, width: 480, loop: true } },
      { label: 'Smooth HD (24 fps)', values: { fps: 24, width: 720, loop: true } },
      { label: 'Play Once (15 fps)', values: { fps: 15, width: 480, loop: false } },
    ]),
    getLiveStatus: (p) => {
      const fps = Math.round(sanitizeNumber(p.fps, 12, 4, 30));
      const w = ensureEven(sanitizeNumber(p.width, 480, 160, 1080), 160);
      const loopKey = p.loop ? 'infinite' : 'once';
      const loopLabel = APNG_LOOP_LABELS.get(loopKey) ?? 'Infinite Loop';
      const motionKey = fps >= 20 ? 'smooth' : fps >= 12 ? 'standard' : 'compact';
      const motionLabel = APNG_MOTION_TIER_LABELS.get(motionKey) ?? 'Standard Web';
      return `APNG · ${fps} fps (${motionLabel}) · ${w}px wide · ${loopLabel} · Lossless 24-bit`;
    },
    buildArgs: (p) => {
      const fps = Math.round(sanitizeNumber(p.fps, 12, 4, 30));
      const w = ensureEven(sanitizeNumber(p.width, 480, 160, 1080), 160);
      return {
        args: [
          '-i', 'input',
          '-vf', `fps=${fps},scale=${w}:-2:flags=lanczos`,
          '-f', 'apng',
          '-plays', p.loop ? '0' : '1',
          '-an', '-y', 'output.apng',
        ],
        outputFileName: 'output.apng',
      };
    },
  },

  ExtractFramesTool: {
    id: 'extract-frames',
    title: 'Extract Frames (ZIP)',
    description: 'Export video frames at a chosen interval and package ALL extracted images into a downloadable ZIP archive.',
    badge: 'ZIP Export',
    actionLabel: 'Extract Frames to ZIP',
    params: [
      { id: 'fps', label: 'Extraction Rate', type: 'slider', defaultValue: 1, min: 0.2, max: 10, step: 0.2, unit: 'fps' },
      { id: 'format', label: 'Image Format', type: 'select', defaultValue: 'png', options: [
        { label: 'PNG (Lossless)', value: 'png' },
        { label: 'JPEG (Smaller Size)', value: 'jpg' },
      ] },
      { id: 'width', label: 'Max Width (0 = Original)', type: 'number', defaultValue: 0, min: 0, max: 3840, step: 2, unit: 'px' },
    ],
    presets: freezeToolPresets([
      { label: 'Storyboard (0.5 fps JPG)', values: { fps: 0.5, format: 'jpg', width: 1280 } },
      { label: '1 Frame / Sec (PNG)', values: { fps: 1, format: 'png', width: 0 } },
      { label: 'Action Burst (4 fps PNG)', values: { fps: 4, format: 'png', width: 1920 } },
      { label: 'Compact Web (2 fps JPG)', values: { fps: 2, format: 'jpg', width: 720 } },
    ]),
    getLiveStatus: (p) => {
      const fps = sanitizeNumber(p.fps, 1, 0.2, 10);
      const width = sanitizeNumber(p.width, 0, 0, 3840);
      const fmtKey = p.format === 'jpg' ? 'jpg' : 'png';
      const fmt = EXTRACT_FRAMES_FORMAT_LABELS.get(fmtKey) ?? 'Lossless PNG';
      const resLabel = width > 0 ? `${ensureEven(width, 64)}px max width` : 'Original resolution';
      return `Frame Export · ${fps.toFixed(1)} fps · ${fmt} · ${resLabel} · ZIP archive`;
    },
    buildArgs: (p) => {
      const fps = sanitizeNumber(p.fps, 1, 0.2, 10);
      const width = sanitizeNumber(p.width, 0, 0, 3840);
      const imgExt = p.format === 'jpg' ? 'jpg' : 'png';
      const scalePart = width > 0 ? `,scale=${ensureEven(width, 64)}:-2` : '';
      const args = ['-i', 'input', '-vf', `fps=${fps}${scalePart}`];
      if (imgExt === 'jpg') args.push('-q:v', '2');
      args.push(`frame_%04d.${imgExt}`);
      return {
        args,
        outputFileName: 'extracted_frames.zip',
        outputPattern: { prefix: 'frame_', ext: imgExt, maxPreviews: 12 },
      };
    },
  },

  Av1EncodeTool: {
    id: 'av1-encode',
    title: 'High-Efficiency Encode',
    description: 'Maximum-compression browser-supported encoding using VP8 WebM or H.264 High Profile (since libaom-av1 is unavailable in @ffmpeg/core wasm).',
    badge: 'High Efficiency',
    params: [
      { id: 'encoder', label: 'Browser-Supported Encoder', type: 'select', defaultValue: 'h264-max', options: [
        { label: 'H.264 High-Compression (MP4 — Fastest & Universal)', value: 'h264-max' },
        { label: 'VP8 WebM (Open Royalty-Free Web Codec)', value: 'vp8' },
      ] },
      { id: 'crf', label: 'Compression Level (CRF — lower is sharper, 18–28 recommended)', type: 'slider', defaultValue: 28, min: 18, max: 40, step: 1, unit: 'CRF' },
      { id: 'speed', label: 'Encoding Preset (slower = smaller file, same quality)', type: 'select', defaultValue: 'medium', options: [
        { label: 'Fast', value: 'fast' },
        { label: 'Balanced (Recommended)', value: 'medium' },
        { label: 'Smaller File (Slower)', value: 'slow' },
      ] },
    ],
    presets: freezeToolPresets([
      { label: 'Smallest MP4 (CRF 30)', values: { encoder: 'h264-max', crf: 30, speed: 'slow' } },
      { label: 'Balanced MP4 (CRF 25)', values: { encoder: 'h264-max', crf: 25, speed: 'medium' } },
      { label: 'High-Quality MP4 (CRF 21)', values: { encoder: 'h264-max', crf: 21, speed: 'slow' } },
      { label: 'WebM VP8 (CRF 28)', values: { encoder: 'vp8', crf: 28, speed: 'medium' } },
    ]),
    getLiveStatus: (p) => {
      const encoder = p.encoder === 'vp8' ? 'vp8' : 'h264-max';
      const crf = Math.round(sanitizeNumber(p.crf, 28, 18, 40));
      const speed = ALLOWED_SPEED_PRESETS.has(String(p.speed)) ? String(p.speed) : 'medium';
      const encoderLabel = HIGH_EFFICIENCY_ENCODER_LABELS.get(encoder) ?? 'H.264 High-Compression (MP4)';
      const speedLabel = HIGH_EFFICIENCY_SPEED_LABELS.get(speed) ?? 'Balanced';
      const containerLabel = encoder === 'vp8' ? 'WebM (Vorbis)' : 'MP4 (AAC 128k)';
      return `High-Efficiency Encode · ${encoderLabel} · CRF ${crf} · ${speedLabel} · ${containerLabel}`;
    },
    buildArgs: (p) => {
      const crf = Math.round(sanitizeNumber(p.crf, 28, 18, 40));
      const speed = ALLOWED_SPEED_PRESETS.has(String(p.speed)) ? String(p.speed) : 'medium';
      if (p.encoder === 'vp8') {
        return {
          args: ['-i', 'input', '-c:v', 'libvpx', '-b:v', `${Math.max(350, (46 - crf) * 70)}k`, '-crf', String(crf), '-c:a', 'libvorbis', '-y', 'encoded.webm'],
          outputFileName: 'encoded.webm',
        };
      }
      return {
        args: ['-i', 'input', '-vf', 'scale=trunc(iw/2)*2:trunc(ih/2)*2', '-c:v', 'libx264', '-crf', String(crf), '-preset', speed, '-pix_fmt', 'yuv420p', '-movflags', '+faststart', '-c:a', 'aac', '-b:a', '128k', '-y', 'encoded.mp4'],
        outputFileName: 'encoded.mp4',
      };
    },
  },

  ProResExportTool: {
    id: 'prores-export',
    title: 'Editing Master Export',
    description: 'Export high-bitrate All-Intra editing mezzanine MOV/MP4 with uncompressed PCM audio for NLEs (Premiere, Resolve, Final Cut).',
    badge: 'Mezzanine',
    params: [
      { id: 'profile', label: 'Editing Profile', type: 'select', defaultValue: 'all-intra-hq', options: [
        { label: 'All-Intra HQ (H.264 Intra + PCM WAV, MOV)', value: 'all-intra-hq' },
        { label: 'All-Intra Proxy (Fast Scrubbing, MOV)', value: 'all-intra-proxy' },
        { label: 'Near-Lossless Master (CRF 12, MOV)', value: 'near-lossless' },
      ] },
      { id: 'audioCodec', label: 'Audio Format', type: 'select', defaultValue: 'pcm', options: [
        { label: 'Uncompressed PCM 16-bit (NLE Standard)', value: 'pcm' },
        { label: 'AAC 320 kbps', value: 'aac' },
      ] },
    ],
    presets: freezeToolPresets([
      { label: 'All-Intra HQ + PCM', values: { profile: 'all-intra-hq', audioCodec: 'pcm' } },
      { label: 'Fast Proxy 720p + PCM', values: { profile: 'all-intra-proxy', audioCodec: 'pcm' } },
      { label: 'Near-Lossless CRF 12 + PCM', values: { profile: 'near-lossless', audioCodec: 'pcm' } },
      { label: 'Compact HQ + AAC 320k', values: { profile: 'all-intra-hq', audioCodec: 'aac' } },
    ]),
    getLiveStatus: (p) => {
      const profileLabel = PRORES_PROFILE_LABELS.get(String(p.profile)) ?? 'All-Intra HQ (CRF 15 MOV)';
      const audioLabel = PRORES_AUDIO_CODEC_LABELS.get(String(p.audioCodec)) ?? 'PCM 16-bit WAV';
      return `Editing Master Export: ${profileLabel} · ${audioLabel}`;
    },
    buildArgs: (p) => {
      const ac = p.audioCodec === 'pcm' ? ['-c:a', 'pcm_s16le'] : ['-c:a', 'aac', '-b:a', '320k'];
      if (p.profile === 'all-intra-proxy') {
        return {
          args: ['-i', 'input', '-vf', 'scale=1280:-2:flags=lanczos', '-c:v', 'libx264', '-intra', '-crf', '20', '-preset', 'ultrafast', '-pix_fmt', 'yuv420p', ...ac, '-y', 'editing_proxy.mov'],
          outputFileName: 'editing_proxy.mov',
        };
      }
      const crf = p.profile === 'near-lossless' ? '12' : '15';
      return {
        args: ['-i', 'input', '-vf', 'scale=trunc(iw/2)*2:trunc(ih/2)*2', '-c:v', 'libx264', '-intra', '-crf', crf, '-preset', 'fast', '-pix_fmt', 'yuv420p', ...ac, '-y', 'editing_master.mov'],
        outputFileName: 'editing_master.mov',
      };
    },
  },

  AudioOnlyExportTool: {
    id: 'audio-only-export',
    title: 'Audio Only Export',
    description: 'Extract audio from any video into MP3, AAC, WAV, FLAC, or OGG with bitrate & sample rate controls.',
    params: [
      { id: 'format', label: 'Audio Format', type: 'select', defaultValue: 'mp3', options: [
        { label: 'MP3 (Universal)', value: 'mp3' },
        { label: 'WAV (Uncompressed Lossless)', value: 'wav' },
        { label: 'FLAC (Compressed Lossless)', value: 'flac' },
        { label: 'AAC / M4A (Apple & Web)', value: 'aac' },
        { label: 'OGG Vorbis (Open Format)', value: 'ogg' },
      ] },
      { id: 'bitrate', label: 'Audio Bitrate (higher = cleaner sound, 192 kbps recommended)', type: 'select', defaultValue: '192k', options: [
        { label: '96 kbps (Voice Note)', value: '96k' },
        { label: '128 kbps (Podcast)', value: '128k' },
        { label: '192 kbps (Recommended)', value: '192k' },
        { label: '320 kbps (Maximum)', value: '320k' },
      ] },
      { id: 'sampleRate', label: 'Sample Rate', type: 'select', defaultValue: '44100', options: [
        { label: '44.1 kHz (Music)', value: '44100' },
        { label: '48 kHz (Video / Broadcast)', value: '48000' },
      ] },
    ],
    presets: freezeToolPresets(
      AUDIO_EXTRACT_PRESETS.map((preset) => ({
        id: preset.id,
        label: preset.label,
        description: preset.description,
        values: { format: preset.format, bitrate: preset.bitrate },
      })),
    ),
    getLiveStatus: (p, ctx) => {
      const rawFmt = String(p.format ?? 'mp3');
      const fmt = (AUDIO_ONLY_FORMAT_LABELS.has(rawFmt) ? rawFmt : 'mp3') as AudioExtractFormat;
      const formatLabel = AUDIO_ONLY_FORMAT_LABELS.get(fmt) ?? 'MP3';
      const br = ALLOWED_AUDIO_BITRATES.has(String(p.bitrate)) ? String(p.bitrate) : '192k';
      const bitrateLabel = AUDIO_ONLY_BITRATE_LABELS.get(br) ?? '192 kbps';
      const srKey = ALLOWED_AUDIO_SAMPLE_RATES.has(String(p.sampleRate)) ? String(p.sampleRate) : '44100';
      const srLabel = AUDIO_ONLY_SAMPLE_RATE_LABELS.get(srKey) ?? '44.1 kHz';
      const isLossless = fmt === 'wav' || fmt === 'flac';
      const sizeStatus = formatAudioExtractStatus(fmt, br, ctx.duration, Number(srKey));
      return `Audio Only Export · ${formatLabel} · ${isLossless ? 'Lossless' : bitrateLabel} · ${srLabel} (${sizeStatus})`;
    },
    buildArgs: (p) => {
      const fmt = String(p.format || 'mp3');
      const sr = ALLOWED_AUDIO_SAMPLE_RATES.has(String(p.sampleRate)) ? String(p.sampleRate) : '44100';
      const br = ALLOWED_AUDIO_BITRATES.has(String(p.bitrate)) ? String(p.bitrate) : '192k';
      if (fmt === 'wav') {
        return { args: ['-i', 'input', '-vn', '-c:a', 'pcm_s16le', '-ar', sr, '-y', 'audio.wav'], outputFileName: 'audio.wav' };
      }
      if (fmt === 'flac') {
        return { args: ['-i', 'input', '-vn', '-c:a', 'flac', '-ar', sr, '-y', 'audio.flac'], outputFileName: 'audio.flac' };
      }
      if (fmt === 'aac') {
        return { args: ['-i', 'input', '-vn', '-c:a', 'aac', '-b:a', br, '-ar', sr, '-y', 'audio.m4a'], outputFileName: 'audio.m4a' };
      }
      if (fmt === 'ogg') {
        return { args: ['-i', 'input', '-vn', '-c:a', 'libvorbis', '-b:a', br, '-ar', sr, '-y', 'audio.ogg'], outputFileName: 'audio.ogg' };
      }
      return { args: ['-i', 'input', '-vn', '-c:a', 'libmp3lame', '-b:a', br, '-ar', sr, '-y', 'audio.mp3'], outputFileName: 'audio.mp3' };
    },
  },

  DeinterlaceTool: {
    id: 'deinterlace',
    title: 'Deinterlace (YADIF)',
    description: 'Remove horizontal combing artifacts from broadcast, DVD, or camcorder interlaced footage.',
    params: [
      { id: 'mode', label: 'Deinterlace Mode', type: 'select', defaultValue: '0', options: [
        { label: 'Send Frame (Standard 1× FPS)', value: '0' },
        { label: 'Send Field (Smooth 2× FPS Bob)', value: '1' },
      ] },
      { id: 'parity', label: 'Field Order', type: 'select', defaultValue: '-1', options: [
        { label: 'Auto Detect', value: '-1' },
        { label: 'Top Field First (TFF)', value: '0' },
        { label: 'Bottom Field First (BFF)', value: '1' },
      ] },
      { id: 'deint', label: 'Frames to Deinterlace', type: 'select', defaultValue: 'all', options: [
        { label: 'All Frames (Force Deinterlace)', value: 'all' },
        { label: 'Interlaced Frames Only', value: 'interlaced' },
      ] },
      QUALITY_CRF_PARAM,
      OUTPUT_FORMAT_PARAM,
    ],
    presets: freezeToolPresets([
      { label: 'Standard 1× (Auto)', values: { mode: '0', parity: '-1', deint: 'all' } },
      { label: 'Smooth 2× Bob', values: { mode: '1', parity: '-1', deint: 'all' } },
      { label: 'Broadcast TFF (1×)', values: { mode: '0', parity: '0', deint: 'all' } },
      { label: 'DV Camcorder BFF (2×)', values: { mode: '1', parity: '1', deint: 'interlaced' } },
    ]),
    getLiveStatus: (p) => {
      const mode = sanitizeOption(p.mode, ['0', '1'] as const, '0');
      const parity = sanitizeOption(p.parity, ['-1', '0', '1'] as const, '-1');
      const deint = sanitizeOption(p.deint, ['all', 'interlaced'] as const, 'all');
      const modeName = DEINTERLACE_MODE_LABELS.get(mode) ?? 'Send Frame (1× FPS)';
      const parityName = DEINTERLACE_PARITY_LABELS.get(parity) ?? 'Auto Field Order';
      const deintName = DEINTERLACE_FRAME_LABELS.get(deint) ?? 'All Frames';
      return `YADIF · ${modeName} · ${parityName} · ${deintName}`;
    },
    buildArgs: (p, ext) => {
      const mode = sanitizeOption(p.mode, ['0', '1'] as const, '0');
      const parity = sanitizeOption(p.parity, ['-1', '0', '1'] as const, '-1');
      const deint = sanitizeOption(p.deint, ['all', 'interlaced'] as const, 'all');
      const vf = withEvenDimensions(`yadif=mode=${mode}:parity=${parity}:deint=${deint}`);
      return buildVideoFilterArgs(vf, p, ext, { prefix: 'deinterlaced' });
    },
  },

  // ==================== SOCIAL EXPORT ====================
  TikTok916Tool: makeSocialPreset({
    id: 'tiktok-916', title: 'TikTok 9:16 Export',
    description: 'Format video for TikTok vertical feed (1080×1920) with crop/pad choice, FPS, and quality control.',
    width: 1080, height: 1920, defaultFps: '30', defaultCrf: 21,
  }),
  InstagramReelsTool: makeSocialPreset({
    id: 'instagram-reels', title: 'Instagram Reels Export',
    description: 'Export crisp 1080×1920 vertical video optimized for Instagram Reels compression.',
    width: 1080, height: 1920, defaultFps: '30', defaultCrf: 20,
  }),
  YouTubeShortsTool: makeSocialPreset({
    id: 'youtube-shorts', title: 'YouTube Shorts Export',
    description: 'Export 1080×1920 vertical video tuned for YouTube Shorts playback.',
    width: 1080, height: 1920, defaultFps: '30', defaultCrf: 20,
  }),
  StoriesExportTool: makeSocialPreset({
    id: 'stories-export', title: 'Stories Export (IG / Snap / FB)',
    description: 'Export 9:16 vertical Stories video with clean padding or full-bleed cropping.',
    width: 1080, height: 1920, defaultFps: '30', defaultCrf: 22,
  }),
  TwitterXVideoTool: makeSocialPreset({
    id: 'twitter-x-video', title: 'X / Twitter Video Export',
    description: 'Export fast-loading 1280×720 H.264 video tailored for X / Twitter timelines.',
    width: 1280, height: 720, defaultFps: '30', defaultCrf: 22,
  }),
  LinkedInVideoTool: makeSocialPreset({
    id: 'linkedin-video', title: 'LinkedIn Video Export',
    description: 'Export crisp 1920×1080 widescreen video optimized for LinkedIn feed engagement.',
    width: 1920, height: 1080, defaultFps: '30', defaultCrf: 21,
  }),
  FacebookCoverTool: makeSocialPreset({
    id: 'facebook-cover', title: 'Facebook Cover Video',
    description: 'Format video to Facebook cover banner dimensions (820×312).',
    width: 820, height: 312, defaultFps: '30', defaultCrf: 22,
  }),
  PinterestPinTool: makeSocialPreset({
    id: 'pinterest-pin', title: 'Pinterest Video Pin (2:3)',
    description: 'Format video to ideal Pinterest 2:3 vertical pin aspect ratio (1000×1500).',
    width: 1000, height: 1500, defaultFps: '30', defaultCrf: 21,
  }),
  SquareExportTool: makeSocialPreset({
    id: 'square-export', title: 'Square 1:1 Social Export',
    description: 'Export 1080×1080 square video for Instagram, LinkedIn, and Facebook feeds.',
    width: 1080, height: 1080, defaultFps: '30', defaultCrf: 21,
  }),

  ThumbnailGeneratorTool: {
    id: 'thumbnail-generator',
    title: 'Social Thumbnail Generator',
    description: 'Capture a crisp high-resolution thumbnail at any timestamp with optional resolution and format.',
    params: [
      { id: 'time', label: 'Capture Timestamp', type: 'number', defaultValue: 1, min: 0, max: 3600, step: 0.1, unit: 's' },
      { id: 'resolution', label: 'Thumbnail Size', type: 'select', defaultValue: '1280x720', options: [
        { label: 'YouTube HD (1280×720)', value: '1280x720' },
        { label: 'Full HD (1920×1080)', value: '1920x1080' },
        { label: 'Square (1080×1080)', value: '1080x1080' },
        { label: 'Vertical 9:16 (1080×1920)', value: '1080x1920' },
        { label: 'Original Resolution', value: 'original' },
      ] },
      { id: 'format', label: 'Image Format', type: 'select', defaultValue: 'jpg', options: [
        { label: 'JPEG (Under 2MB, Fast)', value: 'jpg' },
        { label: 'PNG (Lossless)', value: 'png' },
      ] },
      { id: 'enhance', label: 'Boost Thumbnail Pop', type: 'toggle', defaultValue: true },
    ],
    presets: freezeToolPresets([
      {
        label: 'YouTube HD (16:9)',
        description:
          'Standard 1280×720 widescreen JPEG thumbnail under 2 MB with crisp contrast and saturation pop enhancement.',
        values: { resolution: '1280x720', format: 'jpg', enhance: true },
      },
      {
        label: 'Full HD 1080p PNG',
        description:
          'Lossless 1920×1080 Full HD PNG still frame with subtle sharpening for cover art, design comps, and press kits.',
        values: { resolution: '1920x1080', format: 'png', enhance: true },
      },
      {
        label: 'Reels / Shorts (9:16)',
        description:
          'Center-cropped 1080×1920 vertical JPEG cover frame with vibrant pop enhancement for Reels, Shorts, and TikTok.',
        values: { resolution: '1080x1920', format: 'jpg', enhance: true },
      },
      {
        label: 'Square Post (1:1)',
        description:
          'Clean 1080×1080 square JPEG frame with natural unboosted color for feeds, podcasts, and community posts.',
        values: { resolution: '1080x1080', format: 'jpg', enhance: false },
      },
    ]),
    getLiveStatus: (p) => {
      const res = sanitizeOption(
        p.resolution,
        ['1280x720', '1920x1080', '1080x1080', '1080x1920', 'original'] as const,
        '1280x720',
      );
      const ext = sanitizeOption(p.format, ['jpg', 'png'] as const, 'jpg');
      const t = clampNum(p.time, 1, 0, 3600, 1);
      const resLabel = THUMBNAIL_RESOLUTION_LABELS.get(res) ?? '1280×720 HD';
      const fmtLabel = THUMBNAIL_FORMAT_LABELS.get(ext) ?? 'JPEG';
      const popLabel = p.enhance ? 'Pop Enhance On' : 'Natural Frame';
      return `Social Thumbnail · ${resLabel} · ${fmtLabel} @ ${t.toFixed(1)}s · ${popLabel}`;
    },
    validate: (p) => (Number(p.time) < 0 ? 'Timestamp cannot be negative.' : null),
    buildArgs: (p) => {
      const ext = sanitizeOption(p.format, ['jpg', 'png'] as const, 'jpg');
      const res = sanitizeOption(p.resolution, ['1280x720', '1920x1080', '1080x1080', '1080x1920', 'original'] as const, '1280x720');
      const t = clampNum(p.time, 1, 0, 3600, 3);
      const vfParts: string[] = [];
      if (res !== 'original') {
        const [w, h] = res.split('x').map(Number);
        vfParts.push(buildFitScaleFilter(w, h, 'crop'));
      }
      if (p.enhance) vfParts.push('eq=contrast=1.08:saturation=1.15,unsharp=5:5:0.7:5:5:0');
      const args = ['-ss', String(t), '-i', 'input', '-vframes', '1'];
      if (vfParts.length > 0) args.push('-vf', vfParts.join(','));
      if (ext === 'jpg') args.push('-q:v', '2');
      args.push('-y', `thumbnail.${ext}`);
      return { args, outputFileName: `thumbnail.${ext}` };
    },
  },
};
