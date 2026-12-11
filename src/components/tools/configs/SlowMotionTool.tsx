import GenericFilterTool from '../GenericFilterTool';
import type { FilterToolConfig } from '../GenericFilterTool';
import { buildAtempoFilter } from '@/lib/ffmpegHelpers';

const config: FilterToolConfig = {
  title: 'Slow Motion',
  description: 'Slow your video down to 0.25x - 0.75x speed.',
  params: [
    { id: 'speed', label: 'Speed', type: 'slider', defaultValue: 0.5, min: 0.25, max: 0.75, step: 0.05 },
  ],
  buildArgs: (p, ext) => {
    const speed = p.speed as number;
    const pts = 1 / speed;
    return {
      args: ['-i', 'input', '-vf', `setpts=${pts.toFixed(4)}*PTS`, '-af', buildAtempoFilter(speed), `output.${ext}`],
      outputFileName: `output.${ext}`,
    };
  },
};

export default function SlowMotionTool() { return <GenericFilterTool config={config} />; }
