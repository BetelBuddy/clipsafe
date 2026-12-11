import type { FilterToolConfig } from '../GenericFilterTool';

const configs: Record<string, FilterToolConfig> = {
  'thumbnail-grid': {
    title: 'Thumbnail Grid',
    description: 'Generate a contact sheet with frames extracted at intervals.',
    params: [
      { id: 'cols', label: 'Columns', type: 'slider', defaultValue: 4, min: 2, max: 8, step: 1 },
      { id: 'rows', label: 'Rows', type: 'slider', defaultValue: 4, min: 2, max: 8, step: 1 },
      { id: 'width', label: 'Tile Width', type: 'number', defaultValue: 320, min: 100, placeholder: '320' },
    ],
    buildArgs: (p, _ext) => {
      const total = (p.cols as number) * (p.rows as number);
      return {
        args: ['-i', 'input', '-vf', `select='not(mod(n\\,floor(n/${total})))',scale=${p.width}:-1,tile=${p.cols}x${p.rows}`, '-frames:v', '1', '-q:v', '2', 'output.jpg'],
        outputFileName: 'output.jpg',
      };
    },
  },
  'frame-count': {
    title: 'Frame Count',
    description: 'Display total frame count and frame number overlay on video for analysis.',
    params: [
      { id: 'showOverlay', label: 'Burn frame numbers on video', type: 'toggle', defaultValue: true },
      { id: 'fontSize', label: 'Font Size', type: 'slider', defaultValue: 24, min: 12, max: 72, step: 2 },
    ],
    buildArgs: (p, ext) => {
      const showOverlay = p.showOverlay as boolean;
      const fontSize = p.fontSize as number;
      const filter = showOverlay
        ? `drawtext=text='Frame\\: %{frame_num}':start_number=0:x=10:y=10:fontsize=${fontSize}:fontcolor=white:box=1:boxcolor=black@0.6:boxborderw=4`
        : 'null';
      return {
        args: ['-i', 'input.' + ext, '-vf', filter, '-y', 'output.' + ext],
        outputFileName: 'frame_count.' + ext,
      };
    },
  },
  'first-frame': {
    title: 'First Frame',
    description: 'Extract the first frame as a PNG image.',
    params: [],
    buildArgs: () => ({
      args: ['-i', 'input', '-vframes', '1', '-f', 'image2', 'output.png'],
      outputFileName: 'output.png',
    }),
  },
  'last-frame': {
    title: 'Last Frame',
    description: 'Extract the last frame as a PNG image.',
    params: [],
    buildArgs: () => ({
      args: ['-sseof', '-0.1', '-i', 'input', '-vframes', '1', '-f', 'image2', 'output.png'],
      outputFileName: 'output.png',
    }),
  },
  'frame-at-time': {
    title: 'Frame at Time',
    description: 'Extract a frame at a specific timestamp.',
    params: [
      { id: 'time', label: 'Timestamp (seconds)', type: 'number', defaultValue: 1, min: 0, step: 0.1, placeholder: '1.0' },
    ],
    buildArgs: (p) => ({
      args: ['-ss', String(p.time), '-i', 'input', '-vframes', '1', '-f', 'image2', 'output.png'],
      outputFileName: 'output.png',
    }),
  },
  'every-nth-frame': {
    title: 'Every Nth Frame',
    description: 'Export every Nth frame as an image.',
    params: [
      { id: 'n', label: 'Every N Frames', type: 'slider', defaultValue: 30, min: 2, max: 300, step: 1 },
    ],
    buildArgs: (p) => ({
      args: ['-i', 'input', '-vf', `select=not(mod(n\\,${p.n}))`, '-vsync', 'vfr', 'frame_%04d.png'],
      outputFileName: 'frame_0001.png',
    }),
  },
  'duration-info': {
    title: 'Duration Info',
    description: 'Burn duration/codec info as text overlay on video.',
    params: [
      { id: 'fontSize', label: 'Font Size', type: 'slider', defaultValue: 24, min: 12, max: 72, step: 2 },
    ],
    buildArgs: (p, ext) => ({
      args: ['-i', 'input', '-vf', `drawtext=text='Duration\\: %{pts\\:hms}':fontsize=${p.fontSize}:fontcolor=white:x=10:y=10:box=1:boxcolor=black@0.6:boxborderw=5`, '-c:a', 'copy', `output.${ext}`],
      outputFileName: `output.${ext}`,
    }),
  },
  'bitrate-graph': {
    title: 'Bitrate Graph',
    description: 'Generate a bitrate analysis graph overlay.',
    params: [],
    buildArgs: (_p, ext) => ({
      args: ['-i', 'input', '-vf', `drawtext=text='Bitrate\\: %{pkt_size}':fontsize=20:fontcolor=lime:x=10:y=h-30:box=1:boxcolor=black@0.5:boxborderw=3`, '-c:a', 'copy', `output.${ext}`],
      outputFileName: `output.${ext}`,
    }),
  },
  'color-histogram': {
    title: 'Color Histogram',
    description: 'Generate a color histogram overlay on the video.',
    params: [
      { id: 'mode', label: 'Display Mode', type: 'select', defaultValue: 'levels', options: [
        { label: 'Levels', value: 'levels' },
        { label: 'Waveform', value: 'color' },
        { label: 'Parade', value: 'parade' },
      ]},
    ],
    buildArgs: (p, ext) => ({
      args: ['-i', 'input', '-vf', `split[main][hist];[hist]histogram=display_mode=${p.mode},scale=320:200[hv];[main][hv]overlay=W-w-10:H-h-10`, '-c:a', 'copy', `output.${ext}`],
      outputFileName: `output.${ext}`,
    }),
  },
  'silence-detect': {
    title: 'Silence Detect',
    description: 'Mark silent intervals with a visual indicator overlay.',
    params: [
      { id: 'threshold', label: 'Noise Threshold (dB)', type: 'slider', defaultValue: -30, min: -60, max: -10, step: 1 },
      { id: 'duration', label: 'Min Silence Duration (s)', type: 'slider', defaultValue: 0.5, min: 0.1, max: 5, step: 0.1 },
    ],
    buildArgs: (p, ext) => ({
      args: ['-i', 'input', '-af', `silencedetect=noise=${p.threshold}dB:d=${p.duration}`, '-c:v', 'copy', '-c:a', 'copy', `output.${ext}`],
      outputFileName: `output.${ext}`,
    }),
  },
};

export default configs;
