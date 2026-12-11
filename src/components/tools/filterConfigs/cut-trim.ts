import type { FilterToolConfig } from '../GenericFilterTool';

const configs: Record<string, FilterToolConfig> = {
  'remove-silence': {
    title: 'Remove Silence',
    description: 'Automatically detect and remove silent segments from your video.',
    params: [
      { id: 'threshold', label: 'Silence Threshold (dB)', type: 'slider', defaultValue: -30, min: -60, max: -10, step: 1 },
      { id: 'minDuration', label: 'Min Silence Duration (s)', type: 'slider', defaultValue: 0.5, min: 0.1, max: 3, step: 0.1 },
    ],
    buildArgs: (p, ext) => {
      const threshold = p.threshold as number;
      const minDur = p.minDuration as number;
      return {
        args: ['-i', 'input.' + ext, '-af', `silenceremove=stop_periods=-1:stop_duration=${minDur}:stop_threshold=${threshold}dB`, '-y', 'output.' + ext],
        outputFileName: 'no_silence.' + ext,
      };
    },
  },
  'scene-detect': {
    title: 'Scene Detect & Split',
    description: 'Detect scene changes and split video at scene boundaries using threshold-based detection.',
    params: [
      { id: 'threshold', label: 'Scene Change Threshold', type: 'slider', defaultValue: 0.3, min: 0.1, max: 0.9, step: 0.05 },
    ],
    buildArgs: (p, ext) => {
      const threshold = p.threshold as number;
      return {
        args: ['-i', 'input.' + ext, '-filter:v', `select='gt(scene,${threshold})',setpts=N/FRAME_RATE/TB`, '-af', `aselect='gt(scene,${threshold})',asetpts=N/SR/TB`, '-y', 'output.' + ext],
        outputFileName: 'scene_split.' + ext,
      };
    },
  },
  'fade-to-black': {
    title: 'Fade to Black',
    description: 'Fade video to black at the end.',
    params: [
      { id: 'start', label: 'Fade Start (seconds)', type: 'number', defaultValue: 3, min: 0, step: 0.5, placeholder: 'Start time' },
      { id: 'duration', label: 'Fade Duration (seconds)', type: 'slider', defaultValue: 2, min: 0.5, max: 10, step: 0.5 },
    ],
    buildArgs: (p, ext) => ({
      args: ['-i', 'input', '-vf', `fade=t=out:st=${p.start}:d=${p.duration}:color=black`, '-c:a', 'copy', `output.${ext}`],
      outputFileName: `output.${ext}`,
    }),
  },
  'extract-segment': {
    title: 'Extract Segment',
    description: 'Extract a time range without re-encoding.',
    params: [
      { id: 'start', label: 'Start Time (seconds)', type: 'number', defaultValue: 0, min: 0, step: 0.1, placeholder: '0' },
      { id: 'end', label: 'End Time (seconds)', type: 'number', defaultValue: 10, min: 0, step: 0.1, placeholder: '10' },
    ],
    buildArgs: (p, ext) => ({
      args: ['-ss', String(p.start), '-i', 'input', '-to', String(Number(p.end) - Number(p.start)), '-c', 'copy', `output.${ext}`],
      outputFileName: `output.${ext}`,
    }),
  },
};

export default configs;
