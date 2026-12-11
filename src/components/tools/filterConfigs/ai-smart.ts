import type { FilterToolConfig } from '../GenericFilterTool';
import { buildAspectRatioCropArgs } from './builders';

const configs: Record<string, FilterToolConfig> = {
  'auto-enhance': {
    title: 'Auto Enhance',
    description: 'Automatically improve contrast, brightness, and color.',
    params: [{ id: 'strength', label: 'Strength', type: 'slider', defaultValue: 0.5, min: 0.1, max: 1, step: 0.05 }],
    buildArgs: (p, ext) => ({ args: ['-i', 'input', '-vf', `eq=contrast=${1 + Number(p.strength) * 0.2}:brightness=${Number(p.strength) * 0.03}:saturation=${1 + Number(p.strength) * 0.2}`, '-c:a', 'copy', `output.${ext}`], outputFileName: `output.${ext}` }),
  },
  'smart-crop-ai': {
    title: 'Smart Crop AI',
    description: 'Smart-style center crop for primary subject framing.',
    params: [{ id: 'ratio', label: 'Ratio', type: 'select', defaultValue: '1:1', options: [{ label: '1:1', value: '1:1' }, { label: '9:16', value: '9:16' }, { label: '16:9', value: '16:9' }] }],
    buildArgs: buildAspectRatioCropArgs,
  },
  'auto-color-correct-ai': {
    title: 'Auto Color Correct AI',
    description: 'Auto color correction and balancing.',
    params: [{ id: 'strength', label: 'Strength', type: 'slider', defaultValue: 0.6, min: 0.1, max: 1, step: 0.05 }],
    buildArgs: (p, ext) => ({ args: ['-i', 'input', '-vf', `histeq=strength=${p.strength}`, '-c:a', 'copy', `output.${ext}`], outputFileName: `output.${ext}` }),
  },
  'object-blur': {
    title: 'Object Blur',
    description: 'Apply object-area blur approximation.',
    params: [{ id: 'amount', label: 'Blur Amount', type: 'slider', defaultValue: 10, min: 1, max: 40, step: 1 }],
    buildArgs: (p, ext) => ({ args: ['-i', 'input', '-vf', `boxblur=${p.amount}:1`, '-c:a', 'copy', `output.${ext}`], outputFileName: `output.${ext}` }),
  },
  'face-track-zoom': {
    title: 'Face Track Zoom',
    description: 'Dynamic zoom effect to simulate face tracking.',
    params: [{ id: 'zoom', label: 'Zoom', type: 'slider', defaultValue: 1.2, min: 1.05, max: 2, step: 0.05 }],
    buildArgs: (p, ext) => ({ args: ['-i', 'input', '-vf', `scale=iw*${p.zoom}:ih*${p.zoom},crop=iw/${p.zoom}:ih/${p.zoom}`, '-c:a', 'copy', `output.${ext}`], outputFileName: `output.${ext}` }),
  },
  'auto-reframe': {
    title: 'Auto Reframe',
    description: 'Automatically reframe for vertical and square outputs.',
    params: [{ id: 'ratio', label: 'Target Ratio', type: 'select', defaultValue: '9:16', options: [{ label: '9:16', value: '9:16' }, { label: '1:1', value: '1:1' }] }],
    buildArgs: buildAspectRatioCropArgs,
  },
  'background-remove': {
    title: 'Background Remove',
    description: 'Chroma-key style background removal.',
    params: [{ id: 'color', label: 'Key Color', type: 'text', defaultValue: '0x00ff00', placeholder: '0x00ff00' }],
    buildArgs: (p, ext) => ({ args: ['-i', 'input', '-vf', `chromakey=${p.color}:0.18:0.08`, '-c:a', 'copy', `output.${ext}`], outputFileName: `output.${ext}` }),
  },
  'upscale-ai': {
    title: 'Upscale AI',
    description: 'Upscale footage with sharpened detail enhancement.',
    params: [{ id: 'scale', label: 'Scale', type: 'select', defaultValue: '2', options: [{ label: '2x', value: '2' }, { label: '3x', value: '3' }] }],
    buildArgs: (p, ext) => ({ args: ['-i', 'input', '-vf', `scale=iw*${p.scale}:ih*${p.scale}:flags=lanczos,unsharp=5:5:1.0`, '-c:a', 'copy', `output.${ext}`], outputFileName: `output.${ext}` }),
  },
};

export default configs;
