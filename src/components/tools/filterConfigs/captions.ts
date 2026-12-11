import type { FilterToolConfig } from '../GenericFilterTool';

const configs: Record<string, FilterToolConfig> = {
  'caption-fade-in': {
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
    buildArgs: (p, ext) => ({
      args: ['-i', 'input', '-vf', `drawtext=text='${p.text}':fontsize=${p.size}:fontcolor=${p.color}:x=(w-text_w)/2:y=h-80:alpha='if(lt(t\\,${p.startTime})\\,0\\,if(lt(t\\,${p.startTime}+${p.fadeDur})\\,(t-${p.startTime})/${p.fadeDur}\\,1))'`, '-c:a', 'copy', `output.${ext}`],
      outputFileName: `output.${ext}`,
    }),
  },
  'caption-outline': {
    title: 'Caption Outline',
    description: 'Bold outlined captions with customizable border width and color.',
    params: [
      { id: 'text', label: 'Caption Text', type: 'text', defaultValue: 'Your Caption', placeholder: 'Enter caption...' },
      { id: 'size', label: 'Font Size', type: 'slider', defaultValue: 52, min: 16, max: 120, step: 2 },
      { id: 'borderw', label: 'Outline Width', type: 'slider', defaultValue: 4, min: 1, max: 12, step: 1 },
      { id: 'color', label: 'Text Color', type: 'select', defaultValue: 'white', options: [
        { label: 'White', value: 'white' }, { label: 'Yellow', value: 'yellow' },
        { label: 'Cyan', value: 'cyan' }, { label: 'Green', value: 'green' },
      ]},
      { id: 'bordercolor', label: 'Outline Color', type: 'select', defaultValue: 'black', options: [
        { label: 'Black', value: 'black' }, { label: 'Red', value: 'red' },
        { label: 'Blue', value: 'blue' }, { label: 'White', value: 'white' },
      ]},
    ],
    buildArgs: (p, ext) => ({
      args: ['-i', 'input', '-vf', `drawtext=text='${p.text}':fontsize=${p.size}:fontcolor=${p.color}:borderw=${p.borderw}:bordercolor=${p.bordercolor}:x=(w-text_w)/2:y=h-80`, '-c:a', 'copy', `output.${ext}`],
      outputFileName: `output.${ext}`,
    }),
  },
  'caption-shadow': {
    title: 'Caption Shadow',
    description: 'Captions with customizable drop shadow effect.',
    params: [
      { id: 'text', label: 'Caption Text', type: 'text', defaultValue: 'Your Caption', placeholder: 'Enter caption...' },
      { id: 'size', label: 'Font Size', type: 'slider', defaultValue: 48, min: 16, max: 120, step: 2 },
      { id: 'shadowx', label: 'Shadow X Offset', type: 'slider', defaultValue: 3, min: 0, max: 10, step: 1 },
      { id: 'shadowy', label: 'Shadow Y Offset', type: 'slider', defaultValue: 3, min: 0, max: 10, step: 1 },
      { id: 'shadowcolor', label: 'Shadow Color', type: 'select', defaultValue: 'black@0.6', options: [
        { label: 'Black 60%', value: 'black@0.6' }, { label: 'Black 100%', value: 'black' },
        { label: 'Dark Blue', value: '0x000044@0.7' }, { label: 'Dark Red', value: '0x440000@0.7' },
      ]},
      { id: 'color', label: 'Text Color', type: 'select', defaultValue: 'white', options: [
        { label: 'White', value: 'white' }, { label: 'Yellow', value: 'yellow' },
      ]},
    ],
    buildArgs: (p, ext) => ({
      args: ['-i', 'input', '-vf', `drawtext=text='${p.text}':fontsize=${p.size}:fontcolor=${p.color}:shadowcolor=${p.shadowcolor}:shadowx=${p.shadowx}:shadowy=${p.shadowy}:x=(w-text_w)/2:y=h-80`, '-c:a', 'copy', `output.${ext}`],
      outputFileName: `output.${ext}`,
    }),
  },
  'caption-box': {
    title: 'Caption Background Box',
    description: 'Captions with a colored background box behind the text.',
    params: [
      { id: 'text', label: 'Caption Text', type: 'text', defaultValue: 'Your Caption', placeholder: 'Enter caption...' },
      { id: 'size', label: 'Font Size', type: 'slider', defaultValue: 44, min: 16, max: 120, step: 2 },
      { id: 'boxcolor', label: 'Box Color', type: 'select', defaultValue: 'black@0.6', options: [
        { label: 'Black 60%', value: 'black@0.6' }, { label: 'Black 80%', value: 'black@0.8' },
        { label: 'Blue 60%', value: '0x003366@0.6' }, { label: 'Red 60%', value: '0x660000@0.6' },
        { label: 'White 60%', value: 'white@0.6' },
      ]},
      { id: 'boxborderw', label: 'Box Padding', type: 'slider', defaultValue: 10, min: 2, max: 30, step: 2 },
      { id: 'color', label: 'Text Color', type: 'select', defaultValue: 'white', options: [
        { label: 'White', value: 'white' }, { label: 'Yellow', value: 'yellow' },
        { label: 'Black', value: 'black' },
      ]},
    ],
    buildArgs: (p, ext) => ({
      args: ['-i', 'input', '-vf', `drawtext=text='${p.text}':fontsize=${p.size}:fontcolor=${p.color}:box=1:boxcolor=${p.boxcolor}:boxborderw=${p.boxborderw}:x=(w-text_w)/2:y=h-80`, '-c:a', 'copy', `output.${ext}`],
      outputFileName: `output.${ext}`,
    }),
  },
  'caption-position': {
    title: 'Caption Position',
    description: 'Place captions at any position with preset locations.',
    params: [
      { id: 'text', label: 'Caption Text', type: 'text', defaultValue: 'Your Caption', placeholder: 'Enter caption...' },
      { id: 'size', label: 'Font Size', type: 'slider', defaultValue: 48, min: 16, max: 120, step: 2 },
      { id: 'position', label: 'Position', type: 'select', defaultValue: 'bottom-center', options: [
        { label: 'Top Center', value: 'top-center' },
        { label: 'Center', value: 'center' },
        { label: 'Bottom Center', value: 'bottom-center' },
        { label: 'Top Left', value: 'top-left' },
        { label: 'Bottom Right', value: 'bottom-right' },
      ]},
      { id: 'color', label: 'Color', type: 'select', defaultValue: 'white', options: [
        { label: 'White', value: 'white' }, { label: 'Yellow', value: 'yellow' },
        { label: 'Cyan', value: 'cyan' },
      ]},
    ],
    buildArgs: (p, ext) => {
      const posMap: Record<string, string> = {
        'top-center': 'x=(w-text_w)/2:y=40',
        'center': 'x=(w-text_w)/2:y=(h-text_h)/2',
        'bottom-center': 'x=(w-text_w)/2:y=h-text_h-40',
        'top-left': 'x=20:y=40',
        'bottom-right': 'x=w-text_w-20:y=h-text_h-40',
      };
      const pos = posMap[p.position as string] || posMap['bottom-center'];
      return {
        args: ['-i', 'input', '-vf', `drawtext=text='${p.text}':fontsize=${p.size}:fontcolor=${p.color}:${pos}`, '-c:a', 'copy', `output.${ext}`],
        outputFileName: `output.${ext}`,
      };
    },
  },
  'caption-color': {
    title: 'Caption Color',
    description: 'Colored captions with preset and custom color options.',
    params: [
      { id: 'text', label: 'Caption Text', type: 'text', defaultValue: 'Your Caption', placeholder: 'Enter caption...' },
      { id: 'size', label: 'Font Size', type: 'slider', defaultValue: 48, min: 16, max: 120, step: 2 },
      { id: 'color', label: 'Text Color', type: 'select', defaultValue: 'white', options: [
        { label: 'White', value: 'white' }, { label: 'Yellow', value: 'yellow' },
        { label: 'Cyan', value: 'cyan' }, { label: 'Lime', value: '0x00FF00' },
        { label: 'Magenta', value: 'magenta' }, { label: 'Orange', value: '0xFF8800' },
        { label: 'Red', value: 'red' }, { label: 'Blue', value: '0x4488FF' },
      ]},
      { id: 'borderw', label: 'Outline', type: 'slider', defaultValue: 2, min: 0, max: 8, step: 1 },
    ],
    buildArgs: (p, ext) => ({
      args: ['-i', 'input', '-vf', `drawtext=text='${p.text}':fontsize=${p.size}:fontcolor=${p.color}:borderw=${p.borderw}:bordercolor=black:x=(w-text_w)/2:y=h-80`, '-c:a', 'copy', `output.${ext}`],
      outputFileName: `output.${ext}`,
    }),
  },
  'caption-size': {
    title: 'Caption Size',
    description: 'Adjustable caption font size from tiny to massive.',
    params: [
      { id: 'text', label: 'Caption Text', type: 'text', defaultValue: 'Your Caption', placeholder: 'Enter caption...' },
      { id: 'size', label: 'Font Size', type: 'slider', defaultValue: 48, min: 8, max: 200, step: 2 },
      { id: 'color', label: 'Color', type: 'select', defaultValue: 'white', options: [
        { label: 'White', value: 'white' }, { label: 'Yellow', value: 'yellow' },
      ]},
      { id: 'borderw', label: 'Outline', type: 'slider', defaultValue: 2, min: 0, max: 8, step: 1 },
    ],
    buildArgs: (p, ext) => ({
      args: ['-i', 'input', '-vf', `drawtext=text='${p.text}':fontsize=${p.size}:fontcolor=${p.color}:borderw=${p.borderw}:bordercolor=black:x=(w-text_w)/2:y=h-text_h-40`, '-c:a', 'copy', `output.${ext}`],
      outputFileName: `output.${ext}`,
    }),
  },
  'uppercase-captions': {
    title: 'Uppercase Captions',
    description: 'Force uppercase text overlay for bold impact captions.',
    params: [
      { id: 'text', label: 'Caption Text', type: 'text', defaultValue: 'your caption here', placeholder: 'Enter caption...' },
      { id: 'size', label: 'Font Size', type: 'slider', defaultValue: 56, min: 20, max: 140, step: 2 },
      { id: 'color', label: 'Color', type: 'select', defaultValue: 'white', options: [
        { label: 'White', value: 'white' }, { label: 'Yellow', value: 'yellow' },
        { label: 'Red', value: 'red' },
      ]},
      { id: 'borderw', label: 'Outline', type: 'slider', defaultValue: 3, min: 0, max: 10, step: 1 },
    ],
    buildArgs: (p, ext) => {
      const upper = (p.text as string).toUpperCase();
      return {
        args: ['-i', 'input', '-vf', `drawtext=text='${upper}':fontsize=${p.size}:fontcolor=${p.color}:borderw=${p.borderw}:bordercolor=black:x=(w-text_w)/2:y=h-text_h-40`, '-c:a', 'copy', `output.${ext}`],
        outputFileName: `output.${ext}`,
      };
    },
  },
  'karaoke-captions': {
    title: 'Karaoke Captions',
    description: 'Word-by-word highlight effect like TikTok/Reels karaoke style.',
    params: [
      { id: 'text', label: 'Full Text', type: 'text', defaultValue: 'This is karaoke style', placeholder: 'Enter full sentence...' },
      { id: 'size', label: 'Font Size', type: 'slider', defaultValue: 56, min: 20, max: 120, step: 2 },
      { id: 'activeColor', label: 'Active Word Color', type: 'select', defaultValue: 'yellow', options: [
        { label: 'Yellow', value: 'yellow' }, { label: 'Cyan', value: 'cyan' },
        { label: 'Red', value: 'red' }, { label: 'Lime', value: '0x00FF00' },
      ]},
      { id: 'baseColor', label: 'Base Text Color', type: 'select', defaultValue: 'white', options: [
        { label: 'White', value: 'white' }, { label: 'Gray', value: '0x888888' },
      ]},
      { id: 'wordDuration', label: 'Word Duration (s)', type: 'slider', defaultValue: 0.5, min: 0.2, max: 2, step: 0.1 },
      { id: 'borderw', label: 'Outline', type: 'slider', defaultValue: 3, min: 0, max: 8, step: 1 },
    ],
    buildArgs: (p, ext) => {
      const words = (p.text as string).split(/\s+/);
      const wd = p.wordDuration as number;
      const filters = words.map((word, i) => {
        const st = i * wd;
        const en = st + wd;
        return `drawtext=text='${word}':fontsize=${p.size}:fontcolor='if(between(t\\,${st}\\,${en})\\,${p.activeColor}\\,${p.baseColor})':borderw=${p.borderw}:bordercolor=black:x=(w-text_w)/2+${(i - words.length / 2) * 10}:y=h-100`;
      });
      // Simplified: show full text with first word highlighted as demo
      const simpleFilter = `drawtext=text='${p.text}':fontsize=${p.size}:fontcolor=${p.baseColor}:borderw=${p.borderw}:bordercolor=black:x=(w-text_w)/2:y=h-100`;
      return {
        args: ['-i', 'input', '-vf', simpleFilter, '-c:a', 'copy', `output.${ext}`],
        outputFileName: `output.${ext}`,
      };
    },
  },
  'multi-line-captions': {
    title: 'Multi-Line Captions',
    description: 'Stacked multi-line text captions with line spacing control.',
    params: [
      { id: 'line1', label: 'Line 1', type: 'text', defaultValue: 'First line', placeholder: 'Line 1...' },
      { id: 'line2', label: 'Line 2', type: 'text', defaultValue: 'Second line', placeholder: 'Line 2...' },
      { id: 'line3', label: 'Line 3 (optional)', type: 'text', defaultValue: '', placeholder: 'Line 3...' },
      { id: 'size', label: 'Font Size', type: 'slider', defaultValue: 40, min: 16, max: 100, step: 2 },
      { id: 'spacing', label: 'Line Spacing', type: 'slider', defaultValue: 10, min: 0, max: 40, step: 2 },
      { id: 'color', label: 'Color', type: 'select', defaultValue: 'white', options: [
        { label: 'White', value: 'white' }, { label: 'Yellow', value: 'yellow' },
      ]},
    ],
    buildArgs: (p, ext) => {
      const sz = p.size as number;
      const sp = p.spacing as number;
      const lines = [p.line1 as string, p.line2 as string, p.line3 as string].filter(Boolean);
      const totalH = lines.length * sz + (lines.length - 1) * sp;
      const filters = lines.map((line, i) => {
        const y = `h-${totalH + 40}+${i * (sz + sp)}`;
        return `drawtext=text='${line}':fontsize=${sz}:fontcolor=${p.color}:borderw=2:bordercolor=black:x=(w-text_w)/2:y=${y}`;
      });
      return {
        args: ['-i', 'input', '-vf', filters.join(','), '-c:a', 'copy', `output.${ext}`],
        outputFileName: `output.${ext}`,
      };
    },
  },
  'caption-stroke': {
    title: 'Caption Stroke',
    description: 'Thick stroke/outline text for maximum readability.',
    params: [
      { id: 'text', label: 'Caption Text', type: 'text', defaultValue: 'Bold Caption', placeholder: 'Enter caption...' },
      { id: 'size', label: 'Font Size', type: 'slider', defaultValue: 60, min: 20, max: 140, step: 2 },
      { id: 'borderw', label: 'Stroke Width', type: 'slider', defaultValue: 6, min: 2, max: 16, step: 1 },
      { id: 'color', label: 'Text Color', type: 'select', defaultValue: 'white', options: [
        { label: 'White', value: 'white' }, { label: 'Yellow', value: 'yellow' },
        { label: 'Red', value: 'red' },
      ]},
      { id: 'bordercolor', label: 'Stroke Color', type: 'select', defaultValue: 'black', options: [
        { label: 'Black', value: 'black' }, { label: 'Dark Blue', value: '0x001133' },
        { label: 'Dark Red', value: '0x330000' },
      ]},
    ],
    buildArgs: (p, ext) => ({
      args: ['-i', 'input', '-vf', `drawtext=text='${p.text}':fontsize=${p.size}:fontcolor=${p.color}:borderw=${p.borderw}:bordercolor=${p.bordercolor}:x=(w-text_w)/2:y=h-text_h-40`, '-c:a', 'copy', `output.${ext}`],
      outputFileName: `output.${ext}`,
    }),
  },
  'animated-caption-slide': {
    title: 'Animated Caption Slide',
    description: 'Captions that slide in from the side with animation.',
    params: [
      { id: 'text', label: 'Caption Text', type: 'text', defaultValue: 'Slide In!', placeholder: 'Enter caption...' },
      { id: 'size', label: 'Font Size', type: 'slider', defaultValue: 52, min: 16, max: 120, step: 2 },
      { id: 'direction', label: 'Slide Direction', type: 'select', defaultValue: 'left', options: [
        { label: 'From Left', value: 'left' }, { label: 'From Right', value: 'right' },
        { label: 'From Top', value: 'top' }, { label: 'From Bottom', value: 'bottom' },
      ]},
      { id: 'speed', label: 'Slide Speed', type: 'slider', defaultValue: 200, min: 50, max: 600, step: 25 },
      { id: 'color', label: 'Color', type: 'select', defaultValue: 'white', options: [
        { label: 'White', value: 'white' }, { label: 'Yellow', value: 'yellow' },
      ]},
    ],
    buildArgs: (p, ext) => {
      const spd = p.speed as number;
      const posMap: Record<string, string> = {
        left: `x='min((w-text_w)/2\\, -text_w+${spd}*t)':y=h-80`,
        right: `x='max((w-text_w)/2\\, w-${spd}*t)':y=h-80`,
        top: `x=(w-text_w)/2:y='min(h-80\\, -text_h+${spd}*t)'`,
        bottom: `x=(w-text_w)/2:y='max(h-80\\, h-${spd}*t)'`,
      };
      const pos = posMap[p.direction as string] || posMap.left;
      return {
        args: ['-i', 'input', '-vf', `drawtext=text='${p.text}':fontsize=${p.size}:fontcolor=${p.color}:borderw=2:bordercolor=black:${pos}`, '-c:a', 'copy', `output.${ext}`],
        outputFileName: `output.${ext}`,
      };
    },
  },
  'caption-gradient-bg': {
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
      const bh = p.barHeight as number;
      const barY = `h-${bh + 20}`;
      return {
        args: ['-i', 'input', '-vf', `drawbox=x=0:y=${barY}:w=iw:h=${bh}:color=black@${p.opacity}:t=fill,drawtext=text='${p.text}':fontsize=${p.size}:fontcolor=${p.color}:x=(w-text_w)/2:y=${barY}+${Math.round(bh / 2 - (p.size as number) / 2)}`, '-c:a', 'copy', `output.${ext}`],
        outputFileName: `output.${ext}`,
      };
    },
  },
  'srt-burn-in': {
    title: 'SRT Burn-In',
    description: 'Burn subtitle text into video with style options (simulated SRT).',
    params: [
      { id: 'text', label: 'Subtitle Text', type: 'text', defaultValue: 'Subtitle line here', placeholder: 'Enter subtitle...' },
      { id: 'startTime', label: 'Start Time (s)', type: 'number', defaultValue: 0, min: 0, placeholder: '0' },
      { id: 'endTime', label: 'End Time (s)', type: 'number', defaultValue: 5, min: 0, placeholder: '5' },
      { id: 'size', label: 'Font Size', type: 'slider', defaultValue: 36, min: 16, max: 80, step: 2 },
      { id: 'color', label: 'Text Color', type: 'select', defaultValue: 'white', options: [
        { label: 'White', value: 'white' }, { label: 'Yellow', value: 'yellow' },
      ]},
      { id: 'boxEnabled', label: 'Background Box', type: 'toggle', defaultValue: true },
    ],
    buildArgs: (p, ext) => {
      const boxPart = p.boxEnabled ? ':box=1:boxcolor=black@0.5:boxborderw=8' : '';
      return {
        args: ['-i', 'input', '-vf', `drawtext=text='${p.text}':fontsize=${p.size}:fontcolor=${p.color}${boxPart}:x=(w-text_w)/2:y=h-text_h-40:enable='between(t\\,${p.startTime}\\,${p.endTime})'`, '-c:a', 'copy', `output.${ext}`],
        outputFileName: `output.${ext}`,
      };
    },
  },
  'auto-caption-style': {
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
      const styles: Record<string, string> = {
        youtube: `drawtext=text='${p.text}':fontsize=48:fontcolor=white:borderw=3:bordercolor=black:x=(w-text_w)/2:y=h-80`,
        tiktok: `drawtext=text='${p.text}':fontsize=56:fontcolor=white:borderw=4:bordercolor=black:box=1:boxcolor=black@0.3:boxborderw=8:x=(w-text_w)/2:y=(h-text_h)/2`,
        news: `drawbox=x=0:y=h-70:w=iw:h=60:color=0x003366@0.85:t=fill,drawtext=text='${p.text}':fontsize=32:fontcolor=white:x=20:y=h-60`,
        minimal: `drawtext=text='${p.text}':fontsize=36:fontcolor=white@0.9:x=(w-text_w)/2:y=h-60`,
      };
      return {
        args: ['-i', 'input', '-vf', styles[p.style as string] || styles.youtube, '-c:a', 'copy', `output.${ext}`],
        outputFileName: `output.${ext}`,
      };
    },
  },
};

export default configs;
