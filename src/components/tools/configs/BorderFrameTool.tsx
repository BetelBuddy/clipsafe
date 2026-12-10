import GenericFilterTool from '../GenericFilterTool';
import type { FilterToolConfig } from '../GenericFilterTool';
import { sanitizeColor, sanitizeNumber } from '@/lib/ffmpegSanitize';

const config: FilterToolConfig = {
  title: 'Border / Frame',
  description: 'Add a colored border around the video.',
  params: [
    { id: 'size', label: 'Border Size (px)', type: 'slider', defaultValue: 20, min: 2, max: 100, step: 2 },
    { id: 'color', label: 'Color', type: 'text', defaultValue: 'white', placeholder: 'white, black, red...' },
  ],
  buildArgs: (p, ext) => {
    const size = Math.round(sanitizeNumber(p.size, 20, 1, 500));
    const color = sanitizeColor(p.color, 'white');
    return {
      args: ['-i', 'input', '-vf', `pad=iw+${size * 2}:ih+${size * 2}:${size}:${size}:color=${color}`, '-c:a', 'copy', `output.${ext}`],
      outputFileName: `output.${ext}`,
    };
  },
};

export default function BorderFrameTool() { return <GenericFilterTool config={config} />; }
