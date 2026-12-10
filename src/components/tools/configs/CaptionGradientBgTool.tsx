import GenericFilterTool from '../GenericFilterTool';
import type { FilterToolConfig } from '../GenericFilterTool';
import { escapeDrawtext, sanitizeColor, sanitizeNumber } from '@/lib/ffmpegSanitize';

const config: FilterToolConfig = {
  title: 'Caption Gradient BG',
  description: 'Captions with a gradient background bar behind the text.',
  params: [
    { id: 'text', label: 'Caption Text', type: 'text', defaultValue: 'Your Caption', placeholder: 'Enter caption...' },
    { id: 'size', label: 'Font Size', type: 'slider', defaultValue: 44, min: 16, max: 100, step: 2 },
    { id: 'barHeight', label: 'Bar Height', type: 'slider', defaultValue: 60, min: 30, max: 120, step: 5 },
    { id: 'opacity', label: 'Bar Opacity', type: 'slider', defaultValue: 0.7, min: 0.1, max: 1, step: 0.05 },
    { id: 'color', label: 'Text Color', type: 'select', defaultValue: 'white', options: [
      { label: 'White', value: 'white' }, { label: 'Yellow', value: 'yellow' },
    ]},
  ],
  buildArgs: (p, ext) => {
    const text = escapeDrawtext(p.text);
    const size = sanitizeNumber(p.size, 44, 8, 200);
    const bh = sanitizeNumber(p.barHeight, 60, 10, 400);
    const opacity = sanitizeNumber(p.opacity, 0.7, 0, 1);
    const color = sanitizeColor(p.color, 'white');
    const barY = `h-${bh + 20}`;
    return {
      args: ['-i', 'input', '-vf', `drawbox=x=0:y=${barY}:w=iw:h=${bh}:color=black@${opacity}:t=fill,drawtext=text=${text}:fontsize=${size}:fontcolor=${color}:x=(w-text_w)/2:y=${barY}+${Math.round(bh / 2 - size / 2)}`, '-c:a', 'copy', `output.${ext}`],
      outputFileName: `output.${ext}`,
    };
  },
};

export default function CaptionGradientBgTool() { return <GenericFilterTool config={config} />; }
