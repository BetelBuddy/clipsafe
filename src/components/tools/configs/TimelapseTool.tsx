import GenericFilterTool from '../GenericFilterTool';
import type { FilterToolConfig } from '../GenericFilterTool';
import { buildAtempoFilter } from '@/lib/ffmpegHelpers';

const config: FilterToolConfig = {
  title: 'Timelapse',
  description: 'Speed up your video 2x to 32x for a timelapse effect.',
  params: [
    { id: 'speed', label: 'Speed Multiplier', type: 'slider', defaultValue: 4, min: 2, max: 32, step: 1 },
  ],
  buildArgs: (p, ext) => {
    const speed = p.speed as number;
    const pts = 1 / speed;
    return {
      args: ['-i', 'input', '-vf', `setpts=${pts.toFixed(6)}*PTS`, '-af', buildAtempoFilter(speed), `output.${ext}`],
      outputFileName: `output.${ext}`,
    };
  },
};

export default function TimelapseTool() { return <GenericFilterTool config={config} />; }
