import type { FilterToolConfig } from '../GenericFilterTool';

const configs: Record<string, FilterToolConfig> = {
  'text-overlay': {
    title: 'Text Overlay',
    description: 'Burn text onto your video with customizable style.',
    params: [
      { id: 'text', label: 'Text', type: 'text', defaultValue: 'Your Text Here', placeholder: 'Enter text...' },
      { id: 'size', label: 'Font Size', type: 'slider', defaultValue: 48, min: 12, max: 120, step: 2 },
      { id: 'x', label: 'X Position', type: 'number', defaultValue: 50, min: 0, placeholder: '50' },
      { id: 'y', label: 'Y Position', type: 'number', defaultValue: 50, min: 0, placeholder: '50' },
      { id: 'color', label: 'Color', type: 'select', defaultValue: 'white', options: [
        { label: 'White', value: 'white' },
        { label: 'Black', value: 'black' },
        { label: 'Yellow', value: 'yellow' },
        { label: 'Red', value: 'red' },
      ]},
    ],
    buildArgs: (p, ext) => ({
      args: ['-i', 'input', '-vf', `drawtext=text='${p.text}':fontsize=${p.size}:fontcolor=${p.color}:x=${p.x}:y=${p.y}`, '-c:a', 'copy', `output.${ext}`],
      outputFileName: `output.${ext}`,
    }),
  },
  'timestamp': {
    title: 'Timestamp Overlay',
    description: 'Burn a running timecode onto the video.',
    params: [
      { id: 'size', label: 'Font Size', type: 'slider', defaultValue: 36, min: 12, max: 80, step: 2 },
      { id: 'position', label: 'Position', type: 'select', defaultValue: 'top-right', options: [
        { label: 'Top Left', value: 'top-left' },
        { label: 'Top Right', value: 'top-right' },
        { label: 'Bottom Left', value: 'bottom-left' },
        { label: 'Bottom Right', value: 'bottom-right' },
      ]},
    ],
    buildArgs: (p, ext) => {
      const posMap: Record<string, string> = {
        'top-left': 'x=10:y=10',
        'top-right': 'x=w-tw-10:y=10',
        'bottom-left': 'x=10:y=h-th-10',
        'bottom-right': 'x=w-tw-10:y=h-th-10',
      };
      const pos = posMap[p.position as string] || posMap['top-right'];
      return {
        args: ['-i', 'input', '-vf', `drawtext=text='%{pts\\:hms}':fontsize=${p.size}:fontcolor=white:${pos}:box=1:boxcolor=black@0.5:boxborderw=4`, '-c:a', 'copy', `output.${ext}`],
        outputFileName: `output.${ext}`,
      };
    },
  },
  'image-overlay': {
    title: 'Image Overlay',
    description: 'Overlay an image (watermark/logo) at a specified position on your video.',
    params: [
      { id: 'x', label: 'X Position', type: 'number', defaultValue: 10, min: 0, max: 3840, placeholder: '10' },
      { id: 'y', label: 'Y Position', type: 'number', defaultValue: 10, min: 0, max: 2160, placeholder: '10' },
      { id: 'opacity', label: 'Opacity', type: 'slider', defaultValue: 1, min: 0.1, max: 1, step: 0.05 },
      { id: 'scale', label: 'Scale', type: 'slider', defaultValue: 1, min: 0.1, max: 3, step: 0.1 },
    ],
    buildArgs: (p, ext) => {
      const x = p.x as number;
      const y = p.y as number;
      const opacity = p.opacity as number;
      const scale = p.scale as number;
      // Note: requires second input file - this generates the overlay command
      return {
        args: ['-i', 'input.' + ext, '-filter_complex', `[1:v]scale=iw*${scale}:ih*${scale},format=rgba,colorchannelmixer=aa=${opacity}[ovrl];[0:v][ovrl]overlay=${x}:${y}`, '-y', 'output.' + ext],
        outputFileName: 'with_overlay.' + ext,
      };
    },
  },
  'countdown-timer': {
    title: 'Countdown Timer',
    description: 'Burn a countdown timecode overlay on video.',
    params: [
      { id: 'start', label: 'Start From (seconds)', type: 'number', defaultValue: 10, min: 1, step: 1, placeholder: '10' },
      { id: 'fontSize', label: 'Font Size', type: 'slider', defaultValue: 48, min: 16, max: 120, step: 2 },
      { id: 'color', label: 'Color', type: 'text', defaultValue: 'white', placeholder: 'white' },
    ],
    buildArgs: (p, ext) => ({
      args: ['-i', 'input', '-vf', `drawtext=text='%{eif\\:${p.start}-t\\:d}':fontsize=${p.fontSize}:fontcolor=${p.color}:x=(w-text_w)/2:y=(h-text_h)/2`, '-c:a', 'copy', `output.${ext}`],
      outputFileName: `output.${ext}`,
    }),
  },
  'scrolling-text': {
    title: 'Scrolling Text',
    description: 'Scrolling marquee text overlay (credits-style).',
    params: [
      { id: 'text', label: 'Text', type: 'text', defaultValue: 'Your text here', placeholder: 'Enter text...' },
      { id: 'speed', label: 'Scroll Speed', type: 'slider', defaultValue: 50, min: 10, max: 200, step: 5 },
      { id: 'fontSize', label: 'Font Size', type: 'slider', defaultValue: 32, min: 12, max: 80, step: 2 },
      { id: 'color', label: 'Color', type: 'text', defaultValue: 'white', placeholder: 'white' },
    ],
    buildArgs: (p, ext) => ({
      args: ['-i', 'input', '-vf', `drawtext=text='${p.text}':fontsize=${p.fontSize}:fontcolor=${p.color}:x=(w-text_w)/2:y=h-${p.speed}*t`, '-c:a', 'copy', `output.${ext}`],
      outputFileName: `output.${ext}`,
    }),
  },
  'border-frame': {
    title: 'Border / Frame',
    description: 'Add a colored border around the video.',
    params: [
      { id: 'size', label: 'Border Size (px)', type: 'slider', defaultValue: 20, min: 2, max: 100, step: 2 },
      { id: 'color', label: 'Color', type: 'text', defaultValue: 'white', placeholder: 'white, black, red...' },
    ],
    buildArgs: (p, ext) => ({
      args: ['-i', 'input', '-vf', `pad=iw+${Number(p.size)*2}:ih+${Number(p.size)*2}:${p.size}:${p.size}:color=${p.color}`, '-c:a', 'copy', `output.${ext}`],
      outputFileName: `output.${ext}`,
    }),
  },
  'blur-background': {
    title: 'Blur Background',
    description: 'Add blurred padded background for vertical-to-landscape conversion.',
    params: [
      { id: 'width', label: 'Output Width', type: 'number', defaultValue: 1920, min: 100, step: 1, placeholder: '1920' },
      { id: 'height', label: 'Output Height', type: 'number', defaultValue: 1080, min: 100, step: 1, placeholder: '1080' },
      { id: 'blur', label: 'Background Blur', type: 'slider', defaultValue: 40, min: 5, max: 100, step: 5 },
    ],
    buildArgs: (p, ext) => ({
      args: ['-i', 'input', '-filter_complex', `[0:v]scale=${p.width}:${p.height},boxblur=${p.blur}[bg];[0:v]scale=${p.width}:${p.height}:force_original_aspect_ratio=decrease[fg];[bg][fg]overlay=(W-w)/2:(H-h)/2`, '-c:a', 'copy', `output.${ext}`],
      outputFileName: `output.${ext}`,
    }),
  },
  'lower-third': {
    title: 'Lower Third',
    description: 'Professional name/title banner overlay at the bottom.',
    params: [
      { id: 'name', label: 'Name', type: 'text', defaultValue: 'John Doe', placeholder: 'Name' },
      { id: 'title', label: 'Title', type: 'text', defaultValue: 'CEO & Founder', placeholder: 'Title/Role' },
      { id: 'bgColor', label: 'Background', type: 'select', defaultValue: 'black@0.7', options: [
        { label: 'Dark', value: 'black@0.7' }, { label: 'Blue', value: '0x1a73e8@0.85' },
        { label: 'Red', value: '0xcc0000@0.85' }, { label: 'White', value: 'white@0.85' },
      ]},
    ],
    buildArgs: (p, ext) => {
      const name = String(p.name).replace(/'/g, "\\'");
      const title = String(p.title).replace(/'/g, "\\'");
      const bg = p.bgColor as string;
      return {
        args: ['-i', 'input', '-vf', `drawbox=x=0:y=ih*0.78:w=iw*0.5:h=ih*0.12:color=${bg}:t=fill,drawtext=text='${name}':fontsize=28:fontcolor=white:x=20:y=h*0.80,drawtext=text='${title}':fontsize=20:fontcolor=white@0.8:x=20:y=h*0.80+32`, '-c:a', 'copy', `output.${ext}`],
        outputFileName: `output.${ext}`,
      };
    },
  },
  'progress-bar': {
    title: 'Progress Bar',
    description: 'Animated progress bar that fills as the video plays.',
    params: [
      { id: 'color', label: 'Bar Color', type: 'select', defaultValue: 'red', options: [
        { label: 'Red', value: 'red' }, { label: 'Blue', value: 'blue' },
        { label: 'Green', value: 'green' }, { label: 'White', value: 'white' },
      ]},
      { id: 'height', label: 'Bar Height (px)', type: 'slider', defaultValue: 6, min: 2, max: 20, step: 1 },
      { id: 'position', label: 'Position', type: 'select', defaultValue: 'bottom', options: [
        { label: 'Bottom', value: 'bottom' }, { label: 'Top', value: 'top' },
      ]},
    ],
    buildArgs: (p, ext) => {
      const h = p.height as number;
      const y = (p.position as string) === 'top' ? '0' : `ih-${h}`;
      return {
        args: ['-i', 'input', '-vf', `drawbox=x=0:y=${y}:w=iw*(t/duration):h=${h}:color=${p.color}:t=fill`, '-c:a', 'copy', `output.${ext}`],
        outputFileName: `output.${ext}`,
      };
    },
  },
};

export default configs;
