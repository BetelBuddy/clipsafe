import type { FilterToolConfig } from '../GenericFilterTool';

const configs: Record<string, FilterToolConfig> = {
  'webp': {
    title: 'WebP Maker',
    description: 'Convert video clips to animated WebP format with custom quality and size.',
    params: [
      { id: 'fps', label: 'Frames Per Second', type: 'slider', defaultValue: 15, min: 5, max: 30, step: 1 },
      { id: 'width', label: 'Width (px)', type: 'number', defaultValue: 480, min: 100, max: 1920, placeholder: '480' },
      { id: 'quality', label: 'Quality', type: 'slider', defaultValue: 75, min: 10, max: 100, step: 5 },
      { id: 'loop', label: 'Loop', type: 'toggle', defaultValue: true },
    ],
    buildArgs: (p) => {
      const fps = p.fps as number;
      const width = p.width as number;
      const quality = p.quality as number;
      const loop = p.loop as boolean;
      return {
        args: ['-i', 'input.mp4', '-vf', `fps=${fps},scale=${width}:-1:flags=lanczos`, '-vcodec', 'libwebp', '-quality', `${quality}`, '-loop', loop ? '0' : '1', '-y', 'output.webp'],
        outputFileName: 'animated.webp',
      };
    },
  },
  'apng': {
    title: 'APNG Maker',
    description: 'Convert video to animated PNG.',
    params: [
      { id: 'fps', label: 'Frame Rate', type: 'slider', defaultValue: 15, min: 5, max: 30, step: 1 },
      { id: 'width', label: 'Width', type: 'number', defaultValue: 480, min: 100, step: 10, placeholder: '480' },
    ],
    buildArgs: (p) => ({
      args: ['-i', 'input', '-vf', `fps=${p.fps},scale=${p.width}:-1`, '-plays', '0', 'output.apng'],
      outputFileName: 'output.apng',
    }),
  },
  'extract-frames': {
    title: 'Extract Frames',
    description: 'Export frames as a sequence of images.',
    params: [
      { id: 'fps', label: 'Frames Per Second', type: 'slider', defaultValue: 1, min: 1, max: 30, step: 1 },
    ],
    buildArgs: (p) => ({
      args: ['-i', 'input', '-vf', `fps=${p.fps}`, 'frame_%04d.png'],
      outputFileName: 'frame_0001.png',
    }),
  },
  'av1-encode': {
    title: 'AV1 Encode',
    description: 'Re-encode as AV1 for maximum compression.',
    params: [
      { id: 'crf', label: 'Quality (CRF)', type: 'slider', defaultValue: 30, min: 15, max: 63, step: 1 },
      { id: 'speed', label: 'Encoding Speed', type: 'slider', defaultValue: 6, min: 0, max: 8, step: 1 },
    ],
    buildArgs: (p) => ({
      args: ['-i', 'input', '-c:v', 'libaom-av1', '-crf', String(p.crf), '-cpu-used', String(p.speed), '-c:a', 'copy', 'output.mp4'],
      outputFileName: 'output.mp4',
    }),
  },
  'prores-export': {
    title: 'ProRes Export',
    description: 'Export as ProRes for professional editing workflows.',
    params: [
      { id: 'profile', label: 'ProRes Profile', type: 'select', defaultValue: '2', options: [
        { label: 'Proxy', value: '0' },
        { label: 'LT', value: '1' },
        { label: 'Standard', value: '2' },
        { label: 'HQ', value: '3' },
      ]},
    ],
    buildArgs: (p) => ({
      args: ['-i', 'input', '-c:v', 'prores_ks', '-profile:v', String(p.profile), '-c:a', 'pcm_s16le', 'output.mov'],
      outputFileName: 'output.mov',
    }),
  },
  'audio-only-export': {
    title: 'Audio Only Export',
    description: 'Extract audio track to a standalone file.',
    params: [
      { id: 'format', label: 'Audio Format', type: 'select', defaultValue: 'mp3', options: [
        { label: 'MP3', value: 'mp3' },
        { label: 'AAC', value: 'aac' },
        { label: 'WAV', value: 'wav' },
        { label: 'FLAC', value: 'flac' },
      ]},
    ],
    buildArgs: (p) => ({
      args: ['-i', 'input', '-vn', '-acodec', p.format === 'mp3' ? 'libmp3lame' : p.format === 'aac' ? 'aac' : p.format === 'flac' ? 'flac' : 'pcm_s16le', `output.${p.format}`],
      outputFileName: `output.${p.format}`,
    }),
  },
  'deinterlace': {
    title: 'Deinterlace',
    description: 'Remove interlacing artifacts from broadcast/DVD footage.',
    params: [
      { id: 'mode', label: 'Mode', type: 'select', defaultValue: '0', options: [
        { label: 'Send Frame', value: '0' },
        { label: 'Send Field', value: '1' },
        { label: 'Send Frame (No Spatial)', value: '2' },
        { label: 'Send Field (No Spatial)', value: '3' },
      ]},
    ],
    buildArgs: (p, ext) => ({
      args: ['-i', 'input', '-vf', `yadif=mode=${p.mode}`, '-c:a', 'copy', `output.${ext}`],
      outputFileName: `output.${ext}`,
    }),
  },
};

export default configs;
