import type { FilterToolConfig } from '../GenericFilterTool';

const configs: Record<string, FilterToolConfig> = {
  'pip': {
    title: 'Picture in Picture',
    description: 'Overlay a smaller video on a main video (uses same file as demo).',
    params: [
      { id: 'position', label: 'Position', type: 'select', defaultValue: 'bottom-right', options: [
        { label: 'Top Left', value: 'top-left' },
        { label: 'Top Right', value: 'top-right' },
        { label: 'Bottom Left', value: 'bottom-left' },
        { label: 'Bottom Right', value: 'bottom-right' },
      ]},
      { id: 'scale', label: 'PiP Scale (%)', type: 'slider', defaultValue: 25, min: 10, max: 50, step: 5 },
    ],
    buildArgs: (p, ext) => {
      const s = (p.scale as number) / 100;
      const posMap: Record<string, string> = {
        'top-left': '10:10',
        'top-right': 'W-w-10:10',
        'bottom-left': '10:H-h-10',
        'bottom-right': 'W-w-10:H-h-10',
      };
      const pos = posMap[p.position as string] || posMap['bottom-right'];
      return {
        args: ['-i', 'input', '-i', 'input', '-filter_complex', `[1:v]scale=iw*${s}:ih*${s}[pip];[0:v][pip]overlay=${pos}`, '-c:a', 'copy', `output.${ext}`],
        outputFileName: `output.${ext}`,
      };
    },
  },
  'side-by-side': {
    title: 'Side by Side',
    description: 'Stack the same video side by side (horizontal compare).',
    params: [
      { id: 'direction', label: 'Direction', type: 'select', defaultValue: 'horizontal', options: [
        { label: 'Horizontal', value: 'horizontal' },
        { label: 'Vertical', value: 'vertical' },
      ]},
    ],
    buildArgs: (p, ext) => {
      const stack = p.direction === 'horizontal' ? 'hstack' : 'vstack';
      return {
        args: ['-i', 'input', '-i', 'input', '-filter_complex', `[0:v][1:v]${stack}=inputs=2`, '-c:a', 'copy', `output.${ext}`],
        outputFileName: `output.${ext}`,
      };
    },
  },
  'stack-vertical': {
    title: 'Stack Vertical',
    description: 'Stack two videos vertically (top and bottom).',
    params: [
      { id: 'width', label: 'Output Width (px)', type: 'number', defaultValue: 1280, min: 320, max: 3840, placeholder: '1280' },
    ],
    buildArgs: (p, ext) => {
      const width = p.width as number;
      return {
        args: ['-i', 'input.' + ext, '-filter_complex', `[0:v]scale=${width}:-2[top];[0:v]scale=${width}:-2[bottom];[top][bottom]vstack=inputs=2`, '-y', 'output.' + ext],
        outputFileName: 'stacked_vertical.' + ext,
      };
    },
  },
  'grid-2x2': {
    title: 'Grid 2×2',
    description: 'Arrange video in a 2×2 grid layout. Uses the same video in all 4 quadrants by default.',
    params: [
      { id: 'cellWidth', label: 'Cell Width (px)', type: 'number', defaultValue: 640, min: 160, max: 1920, placeholder: '640' },
      { id: 'cellHeight', label: 'Cell Height (px)', type: 'number', defaultValue: 360, min: 90, max: 1080, placeholder: '360' },
    ],
    buildArgs: (p, ext) => {
      const w = p.cellWidth as number;
      const h = p.cellHeight as number;
      return {
        args: ['-i', 'input.' + ext, '-filter_complex',
          `[0:v]scale=${w}:${h}[a];[0:v]scale=${w}:${h}[b];[0:v]scale=${w}:${h}[c];[0:v]scale=${w}:${h}[d];[a][b]hstack=inputs=2[top];[c][d]hstack=inputs=2[bot];[top][bot]vstack=inputs=2`,
          '-y', 'output.' + ext],
        outputFileName: 'grid_2x2.' + ext,
      };
    },
  },
  'grid-3x3': {
    title: 'Grid 3×3',
    description: '3×3 grid layout of the same video.',
    params: [
      { id: 'size', label: 'Cell Size', type: 'number', defaultValue: 320, min: 100, step: 10, placeholder: '320' },
    ],
    buildArgs: (p, ext) => {
      const s = Number(p.size);
      return {
        args: ['-i', 'input', '-filter_complex',
          `[0:v]scale=${s}:${s}[c];[c][c]hstack[r1];[c][r1]hstack[row1];[row1][row1]vstack[g1];[c][c]hstack[rr];[c][rr]hstack[row3];[g1][row3]vstack`,
          '-c:a', 'copy', `output.${ext}`],
        outputFileName: `output.${ext}`,
      };
    },
  },
  'split-screen': {
    title: 'Split Screen',
    description: 'Split screen with different filters on left/right.',
    params: [
      { id: 'filter', label: 'Right Side Filter', type: 'select', defaultValue: 'hue=s=0', options: [
        { label: 'Grayscale', value: 'hue=s=0' },
        { label: 'Negative', value: 'negate' },
        { label: 'Blur', value: 'boxblur=10' },
        { label: 'Edge Detect', value: 'edgedetect' },
      ]},
    ],
    buildArgs: (p, ext) => ({
      args: ['-i', 'input', '-filter_complex', `[0:v]split[left][right];[right]${p.filter}[rf];[left][rf]hstack`, '-c:a', 'copy', `output.${ext}`],
      outputFileName: `output.${ext}`,
    }),
  },
  'overlay-blend': {
    title: 'Overlay Blend',
    description: 'Blend the video with itself using a blend mode.',
    params: [
      { id: 'mode', label: 'Blend Mode', type: 'select', defaultValue: 'addition', options: [
        { label: 'Addition', value: 'addition' },
        { label: 'Multiply', value: 'multiply' },
        { label: 'Screen', value: 'screen' },
        { label: 'Difference', value: 'difference' },
      ]},
      { id: 'opacity', label: 'Opacity', type: 'slider', defaultValue: 0.5, min: 0, max: 1, step: 0.05 },
    ],
    buildArgs: (p, ext) => ({
      args: ['-i', 'input', '-filter_complex', `[0:v]split[a][b];[a][b]blend=all_mode=${p.mode}:all_opacity=${p.opacity}`, '-c:a', 'copy', `output.${ext}`],
      outputFileName: `output.${ext}`,
    }),
  },
  'cross-dissolve': {
    title: 'Cross Dissolve',
    description: 'Add a dissolve transition at the midpoint of the video.',
    params: [
      { id: 'duration', label: 'Transition Duration (s)', type: 'slider', defaultValue: 1, min: 0.5, max: 5, step: 0.5 },
    ],
    buildArgs: (p, ext) => ({
      args: ['-i', 'input', '-filter_complex', `[0:v]split[a][b];[a]fade=t=out:st=0:d=${p.duration}[va];[b]fade=t=in:st=0:d=${p.duration}[vb];[va][vb]overlay`, '-c:a', 'copy', `output.${ext}`],
      outputFileName: `output.${ext}`,
    }),
  },
};

export default configs;
