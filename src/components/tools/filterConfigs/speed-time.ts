import type { FilterToolConfig } from '../GenericFilterTool';

const configs: Record<string, FilterToolConfig> = {
  'speed-change': {
    title: 'Speed Change',
    description: 'Change video playback speed from 0.25x to 4x with optional pitch preservation.',
    params: [
      { id: 'speed', label: 'Speed Multiplier', type: 'slider', defaultValue: 1, min: 0.25, max: 4, step: 0.25 },
      { id: 'preservePitch', label: 'Preserve Audio Pitch', type: 'toggle', defaultValue: true },
    ],
    buildArgs: (p, ext) => {
      const speed = p.speed as number;
      const preservePitch = p.preservePitch as boolean;
      const vf = `setpts=${(1 / speed).toFixed(4)}*PTS`;
      const af = preservePitch ? `atempo=${speed <= 0.5 ? `${speed * 2},atempo=0.5` : speed >= 2 ? `${speed / 2},atempo=2` : speed}` : `asetrate=44100*${speed},aresample=44100`;
      return { args: ['-i', 'input.' + ext, '-filter:v', vf, '-filter:a', af, '-y', 'output.' + ext], outputFileName: 'speed_changed.' + ext };
    },
  },
  'slow-motion': {
    title: 'Slow Motion',
    description: 'Slow your video down to 0.25x - 0.75x speed.',
    params: [
      { id: 'speed', label: 'Speed', type: 'slider', defaultValue: 0.5, min: 0.25, max: 0.75, step: 0.05 },
    ],
    buildArgs: (p, ext) => {
      const pts = 1 / (p.speed as number);
      return {
        args: ['-i', 'input', '-vf', `setpts=${pts.toFixed(4)}*PTS`, '-af', `atempo=${p.speed}`, `output.${ext}`],
        outputFileName: `output.${ext}`,
      };
    },
  },
  'timelapse': {
    title: 'Timelapse',
    description: 'Speed up your video 2x to 32x for a timelapse effect.',
    params: [
      { id: 'speed', label: 'Speed Multiplier', type: 'slider', defaultValue: 4, min: 2, max: 32, step: 1 },
    ],
    buildArgs: (p, ext) => {
      const pts = 1 / (p.speed as number);
      const atempo: string[] = [];
      let remaining = p.speed as number;
      while (remaining > 2) { atempo.push('atempo=2.0'); remaining /= 2; }
      atempo.push(`atempo=${remaining.toFixed(4)}`);
      return {
        args: ['-i', 'input', '-vf', `setpts=${pts.toFixed(6)}*PTS`, '-af', atempo.join(','), `output.${ext}`],
        outputFileName: `output.${ext}`,
      };
    },
  },
  'boomerang': {
    title: 'Boomerang',
    description: 'Play forward then in reverse for a boomerang loop.',
    params: [
      { id: 'loops', label: 'Loops', type: 'slider', defaultValue: 1, min: 1, max: 5, step: 1 },
    ],
    buildArgs: (_p, ext) => ({
      args: ['-i', 'input', '-filter_complex', '[0:v]reverse[rv];[0:v][rv]concat=n=2:v=1:a=0[v]', '-map', '[v]', '-an', `output.${ext}`],
      outputFileName: `output.${ext}`,
    }),
  },
  'freeze-frame': {
    title: 'Freeze Frame',
    description: 'Extract a single frame and hold it for N seconds.',
    params: [
      { id: 'time', label: 'Frame Time (seconds)', type: 'number', defaultValue: 0, min: 0, step: 0.1, placeholder: '0' },
      { id: 'duration', label: 'Hold Duration (seconds)', type: 'slider', defaultValue: 3, min: 1, max: 30, step: 1 },
    ],
    buildArgs: (p, ext) => ({
      args: ['-ss', String(p.time), '-i', 'input', '-vframes', '1', '-vf', `loop=${Number(p.duration) * 25}:1:0`, '-c:a', 'copy', `output.${ext}`],
      outputFileName: `output.${ext}`,
    }),
  },
  'step-print': {
    title: 'Step Printing',
    description: 'Drop frames for a stuttery stop-motion effect.',
    params: [
      { id: 'step', label: 'Frame Step (keep every Nth)', type: 'slider', defaultValue: 4, min: 2, max: 30, step: 1 },
    ],
    buildArgs: (p, ext) => ({
      args: ['-i', 'input', '-vf', `framestep=${p.step},setpts=N/FRAME_RATE/TB`, '-c:a', 'copy', `output.${ext}`],
      outputFileName: `output.${ext}`,
    }),
  },
  'ken-burns': {
    title: 'Ken Burns',
    description: 'Slow zoom and pan effect, classic for photo slideshows.',
    params: [
      { id: 'direction', label: 'Direction', type: 'select', defaultValue: 'zoom-in', options: [
        { label: 'Zoom In', value: 'zoom-in' },
        { label: 'Zoom Out', value: 'zoom-out' },
        { label: 'Pan Left', value: 'pan-left' },
        { label: 'Pan Right', value: 'pan-right' },
      ]},
      { id: 'speed', label: 'Speed', type: 'slider', defaultValue: 3, min: 1, max: 10, step: 1 },
    ],
    buildArgs: (p, ext) => {
      const spd = (p.speed as number) / 1000;
      const dir = p.direction as string;
      let zpFilter = '';
      if (dir === 'zoom-in') zpFilter = `zoompan=z='min(zoom+${spd},1.5)':d=1:s=1920x1080:fps=30`;
      else if (dir === 'zoom-out') zpFilter = `zoompan=z='if(eq(on,1),1.5,max(zoom-${spd},1))':d=1:s=1920x1080:fps=30`;
      else if (dir === 'pan-left') zpFilter = `zoompan=z=1.2:x='iw/2-(iw/zoom/2)+on*${spd * 5}':d=1:s=1920x1080:fps=30`;
      else zpFilter = `zoompan=z=1.2:x='iw/2-(iw/zoom/2)-on*${spd * 5}':d=1:s=1920x1080:fps=30`;
      return {
        args: ['-i', 'input', '-vf', zpFilter, '-c:a', 'copy', `output.${ext}`],
        outputFileName: `output.${ext}`,
      };
    },
  },
};

export default configs;
