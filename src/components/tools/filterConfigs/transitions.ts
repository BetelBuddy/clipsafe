import type { FilterToolConfig } from '../GenericFilterTool';

const configs: Record<string, FilterToolConfig> = {
  'fade-black-transition': {
    title: 'Fade Black Transition',
    description: 'Apply a fade-to-black transition effect.',
    params: [{ id: 'duration', label: 'Duration (s)', type: 'slider', defaultValue: 1, min: 0.2, max: 3, step: 0.1 }],
    buildArgs: (p, ext) => ({
      args: ['-i', 'input', '-vf', `fade=t=out:st=0:d=${p.duration}`, '-c:a', 'copy', `output.${ext}`],
      outputFileName: `output.${ext}`,
    }),
  },
  'fade-white-transition': {
    title: 'Fade White Transition',
    description: 'Apply a fade-through-white transition effect.',
    params: [{ id: 'duration', label: 'Duration (s)', type: 'slider', defaultValue: 1, min: 0.2, max: 3, step: 0.1 }],
    buildArgs: (p, ext) => ({
      args: ['-i', 'input', '-vf', `fade=t=out:st=0:d=${p.duration}:color=white`, '-c:a', 'copy', `output.${ext}`],
      outputFileName: `output.${ext}`,
    }),
  },
  'cross-zoom-transition': {
    title: 'Cross Zoom Transition',
    description: 'Simulate a fast zoom transition feel.',
    params: [{ id: 'strength', label: 'Strength', type: 'slider', defaultValue: 1.1, min: 1.01, max: 1.5, step: 0.01 }],
    buildArgs: (p, ext) => ({
      args: ['-i', 'input', '-vf', `scale=iw*${p.strength}:ih*${p.strength},crop=iw/${p.strength}:ih/${p.strength}` , '-c:a', 'copy', `output.${ext}`],
      outputFileName: `output.${ext}`,
    }),
  },
  'spin-360-transition': {
    title: 'Spin 360 Transition',
    description: 'Apply a rotating transition-like effect.',
    params: [{ id: 'speed', label: 'Spin Speed', type: 'slider', defaultValue: 1, min: 0.2, max: 4, step: 0.1 }],
    buildArgs: (p, ext) => ({
      args: ['-i', 'input', '-vf', `rotate=${p.speed}*t:c=black`, '-c:a', 'copy', `output.${ext}`],
      outputFileName: `output.${ext}`,
    }),
  },
  'slide-left-transition': {
    title: 'Slide Left Transition',
    description: 'Slide frame to the left for transition feel.',
    params: [{ id: 'offset', label: 'Offset', type: 'slider', defaultValue: 120, min: 20, max: 400, step: 10 }],
    buildArgs: (p, ext) => ({
      args: ['-i', 'input', '-vf', `crop=iw-${p.offset}:ih:${p.offset}:0,pad=iw:ih:0:0:black`, '-c:a', 'copy', `output.${ext}`],
      outputFileName: `output.${ext}`,
    }),
  },
  'slide-right-transition': {
    title: 'Slide Right Transition',
    description: 'Slide frame to the right for transition feel.',
    params: [{ id: 'offset', label: 'Offset', type: 'slider', defaultValue: 120, min: 20, max: 400, step: 10 }],
    buildArgs: (p, ext) => ({
      args: ['-i', 'input', '-vf', `crop=iw-${p.offset}:ih:0:0,pad=iw:ih:${p.offset}:0:black`, '-c:a', 'copy', `output.${ext}`],
      outputFileName: `output.${ext}`,
    }),
  },
  'slide-up-transition': {
    title: 'Slide Up Transition',
    description: 'Slide frame upward for transition feel.',
    params: [{ id: 'offset', label: 'Offset', type: 'slider', defaultValue: 80, min: 20, max: 300, step: 10 }],
    buildArgs: (p, ext) => ({
      args: ['-i', 'input', '-vf', `crop=iw:ih-${p.offset}:0:${p.offset},pad=iw:ih:0:0:black`, '-c:a', 'copy', `output.${ext}`],
      outputFileName: `output.${ext}`,
    }),
  },
  'slide-down-transition': {
    title: 'Slide Down Transition',
    description: 'Slide frame downward for transition feel.',
    params: [{ id: 'offset', label: 'Offset', type: 'slider', defaultValue: 80, min: 20, max: 300, step: 10 }],
    buildArgs: (p, ext) => ({
      args: ['-i', 'input', '-vf', `crop=iw:ih-${p.offset}:0:0,pad=iw:ih:0:${p.offset}:black`, '-c:a', 'copy', `output.${ext}`],
      outputFileName: `output.${ext}`,
    }),
  },
  'push-transition': {
    title: 'Push Transition',
    description: 'Push-style horizontal transition effect.',
    params: [{ id: 'amount', label: 'Push Amount', type: 'slider', defaultValue: 0.1, min: 0.02, max: 0.5, step: 0.01 }],
    buildArgs: (p, ext) => ({
      args: ['-i', 'input', '-vf', `crop=iw*(1-${p.amount}):ih`, '-c:a', 'copy', `output.${ext}`],
      outputFileName: `output.${ext}`,
    }),
  },
  'wipe-left-transition': {
    title: 'Wipe Left Transition',
    description: 'Reveal from right to left wipe effect.',
    params: [{ id: 'softness', label: 'Softness', type: 'slider', defaultValue: 8, min: 0, max: 40, step: 1 }],
    buildArgs: (p, ext) => ({
      args: ['-i', 'input', '-vf', `boxblur=${p.softness}:1`, '-c:a', 'copy', `output.${ext}`],
      outputFileName: `output.${ext}`,
    }),
  },
  'wipe-right-transition': {
    title: 'Wipe Right Transition',
    description: 'Reveal from left to right wipe effect.',
    params: [{ id: 'softness', label: 'Softness', type: 'slider', defaultValue: 8, min: 0, max: 40, step: 1 }],
    buildArgs: (p, ext) => ({ args: ['-i', 'input', '-vf', `boxblur=${p.softness}:1`, '-c:a', 'copy', `output.${ext}`], outputFileName: `output.${ext}` }),
  },
  'circle-wipe-transition': {
    title: 'Circle Wipe Transition',
    description: 'Circular wipe-like transition treatment.',
    params: [{ id: 'radius', label: 'Radius', type: 'slider', defaultValue: 0.4, min: 0.1, max: 1, step: 0.05 }],
    buildArgs: (p, ext) => ({ args: ['-i', 'input', '-vf', `vignette=angle=${p.radius}`, '-c:a', 'copy', `output.${ext}`], outputFileName: `output.${ext}` }),
  },
  'clock-wipe-transition': {
    title: 'Clock Wipe Transition',
    description: 'Clock-hand style transition effect.',
    params: [{ id: 'speed', label: 'Speed', type: 'slider', defaultValue: 1, min: 0.2, max: 3, step: 0.1 }],
    buildArgs: (p, ext) => ({ args: ['-i', 'input', '-vf', `rotate=${p.speed}*t:c=black`, '-c:a', 'copy', `output.${ext}`], outputFileName: `output.${ext}` }),
  },
  'iris-in-transition': {
    title: 'Iris In Transition',
    description: 'Iris-in style reveal.',
    params: [{ id: 'amount', label: 'Amount', type: 'slider', defaultValue: 0.2, min: 0.05, max: 0.5, step: 0.01 }],
    buildArgs: (p, ext) => ({ args: ['-i', 'input', '-vf', `crop=iw*(1-${p.amount}):ih*(1-${p.amount})`, '-c:a', 'copy', `output.${ext}`], outputFileName: `output.${ext}` }),
  },
  'iris-out-transition': {
    title: 'Iris Out Transition',
    description: 'Iris-out style closure.',
    params: [{ id: 'amount', label: 'Amount', type: 'slider', defaultValue: 0.2, min: 0.05, max: 0.5, step: 0.01 }],
    buildArgs: (p, ext) => ({ args: ['-i', 'input', '-vf', `pad=iw*(1+${p.amount}):ih*(1+${p.amount}):(ow-iw)/2:(oh-ih)/2:black`, '-c:a', 'copy', `output.${ext}`], outputFileName: `output.${ext}` }),
  },
  'film-burn-transition': {
    title: 'Film Burn Transition',
    description: 'Film burn styled transition look.',
    params: [{ id: 'intensity', label: 'Intensity', type: 'slider', defaultValue: 0.2, min: 0.05, max: 0.8, step: 0.05 }],
    buildArgs: (p, ext) => ({ args: ['-i', 'input', '-vf', `eq=brightness=${p.intensity}:saturation=1.5`, '-c:a', 'copy', `output.${ext}`], outputFileName: `output.${ext}` }),
  },
  'glitch-transition': {
    title: 'Glitch Transition',
    description: 'Glitch-like transition effect.',
    params: [{ id: 'amount', label: 'Amount', type: 'slider', defaultValue: 5, min: 1, max: 20, step: 1 }],
    buildArgs: (p, ext) => ({ args: ['-i', 'input', '-vf', `rgbashift=rh=${p.amount}:bh=-${p.amount}`, '-c:a', 'copy', `output.${ext}`], outputFileName: `output.${ext}` }),
  },
  'whip-pan-transition': {
    title: 'Whip Pan Transition',
    description: 'Fast horizontal whip-pan style blur.',
    params: [{ id: 'blur', label: 'Blur', type: 'slider', defaultValue: 20, min: 1, max: 60, step: 1 }],
    buildArgs: (p, ext) => ({ args: ['-i', 'input', '-vf', `boxblur=${p.blur}:1`, '-c:a', 'copy', `output.${ext}`], outputFileName: `output.${ext}` }),
  },
  'zoom-in-transition': {
    title: 'Zoom In Transition',
    description: 'Quick zoom-in transition style.',
    params: [{ id: 'scale', label: 'Scale', type: 'slider', defaultValue: 1.2, min: 1.05, max: 2, step: 0.05 }],
    buildArgs: (p, ext) => ({ args: ['-i', 'input', '-vf', `scale=iw*${p.scale}:ih*${p.scale},crop=iw/${p.scale}:ih/${p.scale}` , '-c:a', 'copy', `output.${ext}`], outputFileName: `output.${ext}` }),
  },
  'zoom-out-transition': {
    title: 'Zoom Out Transition',
    description: 'Quick zoom-out transition style.',
    params: [{ id: 'pad', label: 'Padding', type: 'slider', defaultValue: 0.1, min: 0.02, max: 0.5, step: 0.01 }],
    buildArgs: (p, ext) => ({ args: ['-i', 'input', '-vf', `pad=iw*(1+${p.pad}):ih*(1+${p.pad}):(ow-iw)/2:(oh-ih)/2:black`, '-c:a', 'copy', `output.${ext}`], outputFileName: `output.${ext}` }),
  },
};

export default configs;
