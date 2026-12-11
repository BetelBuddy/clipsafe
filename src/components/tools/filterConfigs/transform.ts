import type { FilterToolConfig } from '../GenericFilterTool';

const configs: Record<string, FilterToolConfig> = {
  'crop': {
    title: 'Crop',
    description: 'Crop video to a specific region. Set position and dimensions.',
    params: [
      { id: 'x', label: 'X Offset', type: 'number', defaultValue: 0, min: 0, placeholder: '0' },
      { id: 'y', label: 'Y Offset', type: 'number', defaultValue: 0, min: 0, placeholder: '0' },
      { id: 'w', label: 'Width', type: 'number', defaultValue: 640, min: 1, placeholder: '640' },
      { id: 'h', label: 'Height', type: 'number', defaultValue: 480, min: 1, placeholder: '480' },
    ],
    buildArgs: (p, ext) => ({
      args: ['-i', 'input', '-vf', `crop=${p.w}:${p.h}:${p.x}:${p.y}`, '-c:a', 'copy', `output.${ext}`],
      outputFileName: `output.${ext}`,
    }),
  },
  'rotate': {
    title: 'Rotate',
    description: 'Rotate video by 90°, 180°, or 270°.',
    params: [
      { id: 'angle', label: 'Rotation', type: 'select', defaultValue: '1', options: [
        { label: '90° Clockwise', value: '1' },
        { label: '90° Counter-clockwise', value: '2' },
        { label: '180°', value: '3' },
      ]},
    ],
    buildArgs: (p, ext) => {
      const transpose = p.angle === '3' ? 'transpose=1,transpose=1' : `transpose=${p.angle}`;
      return { args: ['-i', 'input', '-vf', transpose, '-c:a', 'copy', `output.${ext}`], outputFileName: `output.${ext}` };
    },
  },
  'flip': {
    title: 'Flip',
    description: 'Flip video horizontally or vertically.',
    params: [
      { id: 'direction', label: 'Direction', type: 'select', defaultValue: 'hflip', options: [
        { label: 'Horizontal', value: 'hflip' },
        { label: 'Vertical', value: 'vflip' },
        { label: 'Both', value: 'hflip,vflip' },
      ]},
    ],
    buildArgs: (p, ext) => ({
      args: ['-i', 'input', '-vf', p.direction as string, '-c:a', 'copy', `output.${ext}`],
      outputFileName: `output.${ext}`,
    }),
  },
  'pad': {
    title: 'Pad',
    description: 'Add letterbox or pillarbox padding around your video.',
    params: [
      { id: 'w', label: 'Output Width', type: 'number', defaultValue: 1920, min: 1, placeholder: '1920' },
      { id: 'h', label: 'Output Height', type: 'number', defaultValue: 1080, min: 1, placeholder: '1080' },
      { id: 'color', label: 'Pad Color', type: 'select', defaultValue: 'black', options: [
        { label: 'Black', value: 'black' },
        { label: 'White', value: 'white' },
        { label: 'Gray', value: 'gray' },
      ]},
    ],
    buildArgs: (p, ext) => ({
      args: ['-i', 'input', '-vf', `pad=${p.w}:${p.h}:(ow-iw)/2:(oh-ih)/2:${p.color}`, '-c:a', 'copy', `output.${ext}`],
      outputFileName: `output.${ext}`,
    }),
  },
  'aspect-ratio': {
    title: 'Aspect Ratio',
    description: 'Force a specific aspect ratio with padding.',
    params: [
      { id: 'ratio', label: 'Aspect Ratio', type: 'select', defaultValue: '16:9', options: [
        { label: '16:9 (Widescreen)', value: '16:9' },
        { label: '4:3 (Standard)', value: '4:3' },
        { label: '1:1 (Square)', value: '1:1' },
        { label: '9:16 (Vertical)', value: '9:16' },
      ]},
    ],
    buildArgs: (p, ext) => {
      const ratio = p.ratio as string;
      const [rw, rh] = ratio.split(':').map(Number);
      return {
        args: ['-i', 'input', '-vf', `scale=iw:ih,setsar=1,pad=ih*${rw}/${rh}:ih:(ow-iw)/2:0:black`, '-c:a', 'copy', `output.${ext}`],
        outputFileName: `output.${ext}`,
      };
    },
  },
  'scale-2x': {
    title: 'Scale 2x',
    description: 'Double the resolution with high-quality lanczos upscale.',
    params: [],
    buildArgs: (_p, ext) => ({
      args: ['-i', 'input', '-vf', 'scale=iw*2:ih*2:flags=lanczos', '-c:a', 'copy', `output.${ext}`],
      outputFileName: `output.${ext}`,
    }),
  },
  'fit-canvas': {
    title: 'Fit to Canvas',
    description: 'Scale and pad to exact dimensions, preserving aspect ratio.',
    params: [
      { id: 'width', label: 'Canvas Width', type: 'number', defaultValue: 1920, min: 100, step: 1, placeholder: '1920' },
      { id: 'height', label: 'Canvas Height', type: 'number', defaultValue: 1080, min: 100, step: 1, placeholder: '1080' },
      { id: 'color', label: 'Pad Color', type: 'text', defaultValue: 'black', placeholder: 'black' },
    ],
    buildArgs: (p, ext) => ({
      args: ['-i', 'input', '-vf', `scale=${p.width}:${p.height}:force_original_aspect_ratio=decrease,pad=${p.width}:${p.height}:(ow-iw)/2:(oh-ih)/2:color=${p.color}`, '-c:a', 'copy', `output.${ext}`],
      outputFileName: `output.${ext}`,
    }),
  },
  'lens-correction': {
    title: 'Lens Correction',
    description: 'Fix barrel or pincushion distortion from wide-angle lenses.',
    params: [
      { id: 'k1', label: 'K1 (Barrel)', type: 'slider', defaultValue: 0, min: -1, max: 1, step: 0.05 },
      { id: 'k2', label: 'K2 (Pincushion)', type: 'slider', defaultValue: 0, min: -1, max: 1, step: 0.05 },
    ],
    buildArgs: (p, ext) => ({
      args: ['-i', 'input', '-vf', `lenscorrection=k1=${p.k1}:k2=${p.k2}`, '-c:a', 'copy', `output.${ext}`],
      outputFileName: `output.${ext}`,
    }),
  },
};

export default configs;
