import GenericFilterTool from '../GenericFilterTool';
import type { FilterToolConfig } from '../GenericFilterTool';
import { sanitizeColor, sanitizeNumber } from '@/lib/ffmpegSanitize';

const config: FilterToolConfig = {
  title: 'Countdown Timer',
  description: 'Burn a countdown timecode overlay on video.',
  params: [
    { id: 'start', label: 'Start From (seconds)', type: 'number', defaultValue: 10, min: 1, step: 1, placeholder: '10' },
    { id: 'fontSize', label: 'Font Size', type: 'slider', defaultValue: 48, min: 16, max: 120, step: 2 },
    { id: 'color', label: 'Color', type: 'text', defaultValue: 'white', placeholder: 'white' },
  ],
  buildArgs: (p, ext) => {
    const start = Math.round(sanitizeNumber(p.start, 10, 1, 86400));
    const fontSize = sanitizeNumber(p.fontSize, 48, 8, 200);
    const color = sanitizeColor(p.color, 'white');
    return {
      args: ['-i', 'input', '-vf', `drawtext=text='%{eif\\:${start}-t\\:d}':fontsize=${fontSize}:fontcolor=${color}:x=(w-text_w)/2:y=(h-text_h)/2`, '-c:a', 'copy', `output.${ext}`],
      outputFileName: `output.${ext}`,
    };
  },
};

export default function CountdownTimerTool() { return <GenericFilterTool config={config} />; }
