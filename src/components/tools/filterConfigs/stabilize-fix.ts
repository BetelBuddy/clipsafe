import type { FilterToolConfig } from '../GenericFilterTool';

const configs: Record<string, FilterToolConfig> = {
  'video-stabilize': {
    title: 'Video Stabilize',
    description: 'Stabilize shaky footage.',
    params: [{ id: 'smooth', label: 'Smoothing', type: 'slider', defaultValue: 10, min: 1, max: 30, step: 1 }],
    buildArgs: (p, ext) => ({ args: ['-i', 'input', '-vf', `deshake=rx=${p.smooth}:ry=${p.smooth}`, '-c:a', 'copy', `output.${ext}`], outputFileName: `output.${ext}` }),
  },
  'shake-reduce': {
    title: 'Shake Reduce',
    description: 'Reduce camera shake artifacts.',
    params: [{ id: 'strength', label: 'Strength', type: 'slider', defaultValue: 8, min: 1, max: 20, step: 1 }],
    buildArgs: (p, ext) => ({ args: ['-i', 'input', '-vf', `deshake=rx=${p.strength}:ry=${p.strength}`, '-c:a', 'copy', `output.${ext}`], outputFileName: `output.${ext}` }),
  },
  'rolling-shutter-fix': {
    title: 'Rolling Shutter Fix',
    description: 'Mitigate rolling shutter distortion.',
    params: [{ id: 'amount', label: 'Amount', type: 'slider', defaultValue: 0.2, min: 0, max: 1, step: 0.05 }],
    buildArgs: (p, ext) => ({ args: ['-i', 'input', '-vf', `lenscorrection=k1=-${p.amount}:k2=${Number(p.amount) / 2}`, '-c:a', 'copy', `output.${ext}`], outputFileName: `output.${ext}` }),
  },
  'horizon-level': {
    title: 'Horizon Level',
    description: 'Correct slight horizon tilt.',
    params: [{ id: 'angle', label: 'Angle', type: 'slider', defaultValue: 1, min: -10, max: 10, step: 0.1 }],
    buildArgs: (p, ext) => ({ args: ['-i', 'input', '-vf', `rotate=${Number(p.angle)}*PI/180:c=black`, '-c:a', 'copy', `output.${ext}`], outputFileName: `output.${ext}` }),
  },
  'auto-rotate-fix': {
    title: 'Auto Rotate Fix',
    description: 'Auto-fix orientation metadata issues.',
    params: [{ id: 'mode', label: 'Mode', type: 'select', defaultValue: 'clock', options: [{ label: 'Clockwise', value: 'clock' }, { label: 'Counter-clockwise', value: 'cclock' }] }],
    buildArgs: (p, ext) => ({ args: ['-i', 'input', '-vf', p.mode === 'clock' ? 'transpose=1' : 'transpose=2', '-c:a', 'copy', `output.${ext}`], outputFileName: `output.${ext}` }),
  },
  'flicker-remove': {
    title: 'Flicker Remove',
    description: 'Reduce lighting flicker in footage.',
    params: [{ id: 'size', label: 'Temporal Size', type: 'slider', defaultValue: 8, min: 2, max: 20, step: 1 }],
    buildArgs: (p, ext) => ({ args: ['-i', 'input', '-vf', `deflicker=s=${p.size}`, '-c:a', 'copy', `output.${ext}`], outputFileName: `output.${ext}` }),
  },
  'dead-pixel-fix': {
    title: 'Dead Pixel Fix',
    description: 'Reduce dead/hot pixel visibility.',
    params: [{ id: 'denoise', label: 'Denoise', type: 'slider', defaultValue: 4, min: 1, max: 20, step: 1 }],
    buildArgs: (p, ext) => ({ args: ['-i', 'input', '-vf', `hqdn3d=${p.denoise}`, '-c:a', 'copy', `output.${ext}`], outputFileName: `output.${ext}` }),
  },
  'audio-hum-remove': {
    title: 'Audio Hum Remove',
    description: 'Remove low-frequency electrical hum.',
    params: [{ id: 'freq', label: 'Hum Frequency', type: 'select', defaultValue: '50', options: [{ label: '50 Hz', value: '50' }, { label: '60 Hz', value: '60' }] }],
    buildArgs: (p, ext) => ({ args: ['-i', 'input', '-af', `highpass=f=${Number(p.freq) + 20}`, '-c:v', 'copy', `output.${ext}`], outputFileName: `output.${ext}` }),
  },
  'audio-click-remove': {
    title: 'Audio Click Remove',
    description: 'Reduce clicks and crackles in audio.',
    params: [{ id: 'mix', label: 'Mix', type: 'slider', defaultValue: 0.5, min: 0.1, max: 1, step: 0.1 }],
    buildArgs: (p, ext) => ({ args: ['-i', 'input', '-af', `adeclick=w=55:o=${p.mix}:a=1`, '-c:v', 'copy', `output.${ext}`], outputFileName: `output.${ext}` }),
  },
  'sync-audio-video': {
    title: 'Sync Audio Video',
    description: 'Shift audio to re-sync with video.',
    params: [{ id: 'delay', label: 'Delay (ms)', type: 'number', defaultValue: 120, min: -5000, max: 5000, step: 10 }],
    buildArgs: (p, ext) => {
      const d = Number(p.delay);
      return d >= 0
        ? { args: ['-i', 'input', '-af', `adelay=${d}|${d}`, '-c:v', 'copy', `output.${ext}`], outputFileName: `output.${ext}` }
        : { args: ['-i', 'input', '-af', `atrim=start=${Math.abs(d) / 1000},asetpts=PTS-STARTPTS`, '-c:v', 'copy', `output.${ext}`], outputFileName: `output.${ext}` };
    },
  },
};

export default configs;
