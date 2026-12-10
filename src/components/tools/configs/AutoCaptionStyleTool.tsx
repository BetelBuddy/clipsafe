import GenericFilterTool from '../GenericFilterTool';
import type { FilterToolConfig } from '../GenericFilterTool';
import { escapeDrawtext } from '@/lib/ffmpegSanitize';

const config: FilterToolConfig = {
  title: 'Auto Caption Style',
  description: 'Pre-built caption style presets: YouTube, TikTok, News, Minimal.',
  params: [
    { id: 'text', label: 'Caption Text', type: 'text', defaultValue: 'Your Caption', placeholder: 'Enter caption...' },
    { id: 'style', label: 'Style Preset', type: 'select', defaultValue: 'youtube', options: [
      { label: 'YouTube', value: 'youtube' },
      { label: 'TikTok', value: 'tiktok' },
      { label: 'News', value: 'news' },
      { label: 'Minimal', value: 'minimal' },
    ]},
  ],
  buildArgs: (p, ext) => {
    const text = escapeDrawtext(p.text);
    const styles: Record<string, string> = {
      youtube: `drawtext=text=${text}:fontsize=48:fontcolor=white:borderw=3:bordercolor=black:x=(w-text_w)/2:y=h-80`,
      tiktok: `drawtext=text=${text}:fontsize=56:fontcolor=white:borderw=4:bordercolor=black:box=1:boxcolor=black@0.3:boxborderw=8:x=(w-text_w)/2:y=(h-text_h)/2`,
      news: `drawbox=x=0:y=h-70:w=iw:h=60:color=0x003366@0.85:t=fill,drawtext=text=${text}:fontsize=32:fontcolor=white:x=20:y=h-60`,
      minimal: `drawtext=text=${text}:fontsize=36:fontcolor=white@0.9:x=(w-text_w)/2:y=h-60`,
    };
    const styleKey = String(p.style);
    const vf = Object.prototype.hasOwnProperty.call(styles, styleKey) ? styles[styleKey] : styles.youtube;
    return {
      args: ['-i', 'input', '-vf', vf, '-c:a', 'copy', `output.${ext}`],
      outputFileName: `output.${ext}`,
    };
  },
};

export default function AutoCaptionStyleTool() { return <GenericFilterTool config={config} />; }
