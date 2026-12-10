import GenericFilterTool from '../GenericFilterTool';
import type { FilterToolConfig } from '../GenericFilterTool';
import { escapeDrawtext, sanitizeColor, sanitizeNumber } from '@/lib/ffmpegSanitize';

const config: FilterToolConfig = {
  title: 'Caption Fade In',
  description: 'Captions that fade in word by word with alpha animation.',
  params: [
    { id: 'text', label: 'Caption Text', type: 'text', defaultValue: 'Hello World', placeholder: 'Enter caption...' },
    { id: 'size', label: 'Font Size', type: 'slider', defaultValue: 48, min: 16, max: 120, step: 2 },
    { id: 'fadeDur', label: 'Fade Duration (s)', type: 'slider', defaultValue: 1, min: 0.2, max: 5, step: 0.1 },
    { id: 'startTime', label: 'Start Time (s)', type: 'number', defaultValue: 0, min: 0, placeholder: '0' },
    { id: 'color', label: 'Color', type: 'select', defaultValue: 'white', options: [
      { label: 'White', value: 'white' }, { label: 'Yellow', value: 'yellow' },
      { label: 'Cyan', value: 'cyan' }, { label: 'Red', value: 'red' },
    ]},
  ],
  buildArgs: (p, ext) => {
    const text = escapeDrawtext(p.text);
    const size = sanitizeNumber(p.size, 48, 8, 200);
    const color = sanitizeColor(p.color, 'white');
    const startTime = sanitizeNumber(p.startTime, 0, 0, 86400);
    const fadeDur = sanitizeNumber(p.fadeDur, 1, 0.1, 30);
    return {
      args: ['-i', 'input', '-vf', `drawtext=text=${text}:fontsize=${size}:fontcolor=${color}:x=(w-text_w)/2:y=h-80:alpha='if(lt(t\\,${startTime})\\,0\\,if(lt(t\\,${startTime}+${fadeDur})\\,(t-${startTime})/${fadeDur}\\,1))'`, '-c:a', 'copy', `output.${ext}`],
      outputFileName: `output.${ext}`,
    };
  },
};

export default function CaptionFadeInTool() { return <GenericFilterTool config={config} />; }
