import GenericFilterTool from '../GenericFilterTool';
import type { FilterToolConfig } from '../GenericFilterTool';
import { buildAtempoFilter } from '@/lib/ffmpegHelpers';

const config: FilterToolConfig = {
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
    const af = preservePitch ? buildAtempoFilter(speed) : `asetrate=44100*${speed},aresample=44100`;
    return { args: ['-i', 'input', '-filter:v', vf, '-filter:a', af, '-y', 'speed_changed.' + ext], outputFileName: 'speed_changed.' + ext };
  },
};

export default function SpeedChangeTool() {
  return <GenericFilterTool config={config} />;
}
