import type { FilterToolConfig } from '../GenericFilterTool';

const configs: Record<string, FilterToolConfig> = {
  'blur': {
    title: 'Blur',
    description: 'Apply Gaussian or box blur to your video.',
    params: [
      { id: 'type', label: 'Blur Type', type: 'select', defaultValue: 'gaussian', options: [
        { label: 'Gaussian', value: 'gaussian' },
        { label: 'Box', value: 'box' },
      ]},
      { id: 'intensity', label: 'Intensity', type: 'slider', defaultValue: 5, min: 1, max: 20, step: 1 },
    ],
    buildArgs: (p, ext) => {
      const filter = p.type === 'box' ? `boxblur=${p.intensity}:${p.intensity}` : `gblur=sigma=${p.intensity}`;
      return { args: ['-i', 'input', '-vf', filter, '-c:a', 'copy', `output.${ext}`], outputFileName: `output.${ext}` };
    },
  },
  'sharpen': {
    title: 'Sharpen',
    description: 'Sharpen your video using unsharp mask.',
    params: [
      { id: 'intensity', label: 'Intensity', type: 'slider', defaultValue: 3, min: 1, max: 10, step: 0.5 },
    ],
    buildArgs: (p, ext) => ({
      args: ['-i', 'input', '-vf', `unsharp=5:5:${p.intensity}:5:5:0`, '-c:a', 'copy', `output.${ext}`],
      outputFileName: `output.${ext}`,
    }),
  },
  'denoise': {
    title: 'Denoise',
    description: 'Reduce video noise using hqdn3d filter.',
    params: [
      { id: 'strength', label: 'Strength', type: 'select', defaultValue: 'medium', options: [
        { label: 'Light', value: 'light' },
        { label: 'Medium', value: 'medium' },
        { label: 'Heavy', value: 'heavy' },
      ]},
    ],
    buildArgs: (p, ext) => {
      const map: Record<string, string> = { light: 'hqdn3d=2:2:4:4', medium: 'hqdn3d=4:3:6:4.5', heavy: 'hqdn3d=8:6:12:9' };
      return { args: ['-i', 'input', '-vf', map[p.strength as string] || map.medium, '-c:a', 'copy', `output.${ext}`], outputFileName: `output.${ext}` };
    },
  },
  'vignette': {
    title: 'Vignette',
    description: 'Add a dark vignette around edges.',
    params: [
      { id: 'angle', label: 'Intensity', type: 'slider', defaultValue: 0.5, min: 0.1, max: 1.5, step: 0.1 },
    ],
    buildArgs: (p, ext) => ({
      args: ['-i', 'input', '-vf', `vignette=angle=${p.angle}`, '-c:a', 'copy', `output.${ext}`],
      outputFileName: `output.${ext}`,
    }),
  },
  'fade': {
    title: 'Fade',
    description: 'Add a fade in/out transition to your video.',
    params: [
      { id: 'type', label: 'Fade Type', type: 'select', defaultValue: 'both', options: [
        { label: 'Fade In', value: 'in' },
        { label: 'Fade Out', value: 'out' },
        { label: 'Both', value: 'both' },
      ]},
      { id: 'duration', label: 'Duration (seconds)', type: 'slider', defaultValue: 1, min: 0.5, max: 5, step: 0.5 },
    ],
    buildArgs: (p, ext) => {
      const d = p.duration as number;
      let vf = '';
      if (p.type === 'in') vf = `fade=t=in:st=0:d=${d}`;
      else if (p.type === 'out') vf = `fade=t=out:st=0:d=${d}`;
      else vf = `fade=t=in:st=0:d=${d},fade=t=out:st=0:d=${d}`;
      return { args: ['-i', 'input', '-vf', vf, '-c:a', 'copy', `output.${ext}`], outputFileName: `output.${ext}` };
    },
  },
  'vintage': {
    title: 'Vintage',
    description: 'Apply a warm vintage/retro film look.',
    params: [
      { id: 'intensity', label: 'Intensity', type: 'slider', defaultValue: 0.6, min: 0.1, max: 1.0, step: 0.1 },
    ],
    buildArgs: (p, ext) => {
      const sat = 1 - (p.intensity as number) * 0.5;
      return {
        args: ['-i', 'input', '-vf', `eq=saturation=${sat.toFixed(2)}:gamma=1.1,colorbalance=rs=0.1:gs=-0.05:bs=-0.1,vignette=angle=0.4`, '-c:a', 'copy', `output.${ext}`],
        outputFileName: `output.${ext}`,
      };
    },
  },
  'bw': {
    title: 'Black & White',
    description: 'Convert video to grayscale.',
    params: [
      { id: 'contrast', label: 'Contrast Boost', type: 'slider', defaultValue: 1.0, min: 0.5, max: 2.0, step: 0.1 },
    ],
    buildArgs: (p, ext) => ({
      args: ['-i', 'input', '-vf', `eq=saturation=0:contrast=${p.contrast}`, '-c:a', 'copy', `output.${ext}`],
      outputFileName: `output.${ext}`,
    }),
  },
  'mirror': {
    title: 'Mirror',
    description: 'Create a mirror reflection effect.',
    params: [
      { id: 'direction', label: 'Direction', type: 'select', defaultValue: 'horizontal', options: [
        { label: 'Horizontal (left-right)', value: 'horizontal' },
        { label: 'Vertical (top-bottom)', value: 'vertical' },
      ]},
    ],
    buildArgs: (p, ext) => {
      const filter = p.direction === 'horizontal'
        ? 'crop=iw/2:ih:0:0,split[l][r];[r]hflip[rf];[l][rf]hstack'
        : 'crop=iw:ih/2:0:0,split[t][b];[b]vflip[bf];[t][bf]vstack';
      return { args: ['-i', 'input', '-filter_complex', filter, '-c:a', 'copy', `output.${ext}`], outputFileName: `output.${ext}` };
    },
  },
  'edge-detect': {
    title: 'Edge Detect',
    description: 'Apply artistic edge detection filter.',
    params: [
      { id: 'mode', label: 'Mode', type: 'select', defaultValue: 'default', options: [
        { label: 'Standard', value: 'default' },
        { label: 'Colormix', value: 'colormix' },
      ]},
    ],
    buildArgs: (p, ext) => {
      const filter = p.mode === 'colormix' ? 'edgedetect=mode=colormix:high=0.1' : 'edgedetect=high=0.1';
      return { args: ['-i', 'input', '-vf', filter, '-c:a', 'copy', `output.${ext}`], outputFileName: `output.${ext}` };
    },
  },
  'posterize': {
    title: 'Posterize',
    description: 'Reduce color palette for a poster art effect.',
    params: [
      { id: 'levels', label: 'Color Levels', type: 'slider', defaultValue: 4, min: 2, max: 16, step: 1 },
    ],
    buildArgs: (p, ext) => ({
      args: ['-i', 'input', '-vf', `format=rgb24,posterize=${p.levels}`, '-c:a', 'copy', `output.${ext}`],
      outputFileName: `output.${ext}`,
    }),
  },
  'pixelate': {
    title: 'Pixelate',
    description: 'Apply a pixelation/mosaic effect.',
    params: [
      { id: 'size', label: 'Pixel Size', type: 'slider', defaultValue: 10, min: 2, max: 50, step: 1 },
    ],
    buildArgs: (p, ext) => {
      const s = p.size as number;
      return {
        args: ['-i', 'input', '-vf', `scale=iw/${s}:ih/${s}:flags=neighbor,scale=iw*${s}:ih*${s}:flags=neighbor`, '-c:a', 'copy', `output.${ext}`],
        outputFileName: `output.${ext}`,
      };
    },
  },
  'glitch': {
    title: 'Glitch',
    description: 'RGB channel offset for a glitch art effect.',
    params: [
      { id: 'offset', label: 'RGB Offset', type: 'slider', defaultValue: 5, min: 1, max: 30, step: 1 },
    ],
    buildArgs: (p, ext) => {
      const o = p.offset as number;
      return {
        args: ['-i', 'input', '-vf', `rgbashift=rh=${o}:bh=-${o}:rv=${Math.round(o/2)}:bv=-${Math.round(o/2)}`, '-c:a', 'copy', `output.${ext}`],
        outputFileName: `output.${ext}`,
      };
    },
  },
  'sepia': {
    title: 'Sepia',
    description: 'Apply a warm sepia tone.',
    params: [
      { id: 'intensity', label: 'Intensity', type: 'slider', defaultValue: 1, min: 0.1, max: 1, step: 0.1 },
    ],
    buildArgs: (p, ext) => ({
      args: ['-i', 'input', '-vf', `colorchannelmixer=.393:.769:.189:0:.349:.686:.168:0:.272:.534:.131:0`, '-c:a', 'copy', `output.${ext}`],
      outputFileName: `output.${ext}`,
    }),
  },
  'invert': {
    title: 'Invert / Negative',
    description: 'Invert all colors for a negative effect.',
    params: [],
    buildArgs: (_p, ext) => ({
      args: ['-i', 'input', '-vf', 'negate', '-c:a', 'copy', `output.${ext}`],
      outputFileName: `output.${ext}`,
    }),
  },
  'color-balance': {
    title: 'Color Balance',
    description: 'Adjust shadow, midtone, and highlight RGB balance.',
    params: [
      { id: 'rs', label: 'Shadows Red', type: 'slider', defaultValue: 0, min: -1, max: 1, step: 0.1 },
      { id: 'gs', label: 'Shadows Green', type: 'slider', defaultValue: 0, min: -1, max: 1, step: 0.1 },
      { id: 'bs', label: 'Shadows Blue', type: 'slider', defaultValue: 0, min: -1, max: 1, step: 0.1 },
      { id: 'rm', label: 'Midtones Red', type: 'slider', defaultValue: 0, min: -1, max: 1, step: 0.1 },
      { id: 'gm', label: 'Midtones Green', type: 'slider', defaultValue: 0, min: -1, max: 1, step: 0.1 },
      { id: 'bm', label: 'Midtones Blue', type: 'slider', defaultValue: 0, min: -1, max: 1, step: 0.1 },
    ],
    buildArgs: (p, ext) => ({
      args: ['-i', 'input', '-vf', `colorbalance=rs=${p.rs}:gs=${p.gs}:bs=${p.bs}:rm=${p.rm}:gm=${p.gm}:bm=${p.bm}`, '-c:a', 'copy', `output.${ext}`],
      outputFileName: `output.${ext}`,
    }),
  },
  'hue-shift': {
    title: 'Hue Shift',
    description: 'Rotate the hue angle of the video.',
    params: [
      { id: 'angle', label: 'Hue Angle (degrees)', type: 'slider', defaultValue: 0, min: 0, max: 360, step: 5 },
    ],
    buildArgs: (p, ext) => ({
      args: ['-i', 'input', '-vf', `hue=h=${p.angle}`, '-c:a', 'copy', `output.${ext}`],
      outputFileName: `output.${ext}`,
    }),
  },
  'curves': {
    title: 'Curves',
    description: 'Apply a tone curve preset.',
    params: [
      { id: 'preset', label: 'Preset', type: 'select', defaultValue: 'increase_contrast', options: [
        { label: 'Increase Contrast', value: 'increase_contrast' },
        { label: 'Brighter', value: 'lighter' },
        { label: 'Darker', value: 'darker' },
        { label: 'Vintage', value: 'vintage' },
        { label: 'Cross Process', value: 'cross_process' },
      ]},
    ],
    buildArgs: (p, ext) => ({
      args: ['-i', 'input', '-vf', `curves=preset=${p.preset}`, '-c:a', 'copy', `output.${ext}`],
      outputFileName: `output.${ext}`,
    }),
  },
  'chromatic-aberration': {
    title: 'Chromatic Aberration',
    description: 'RGB channel split for a strong chromatic aberration effect.',
    params: [
      { id: 'rh', label: 'Red Horizontal Offset', type: 'slider', defaultValue: 5, min: -20, max: 20, step: 1 },
      { id: 'bh', label: 'Blue Horizontal Offset', type: 'slider', defaultValue: -5, min: -20, max: 20, step: 1 },
    ],
    buildArgs: (p, ext) => ({
      args: ['-i', 'input', '-vf', `rgbashift=rh=${p.rh}:bh=${p.bh}`, '-c:a', 'copy', `output.${ext}`],
      outputFileName: `output.${ext}`,
    }),
  },
  'film-grain': {
    title: 'Film Grain',
    description: 'Add noise overlay for a cinematic film grain look.',
    params: [
      { id: 'strength', label: 'Grain Strength', type: 'slider', defaultValue: 20, min: 5, max: 80, step: 5 },
    ],
    buildArgs: (p, ext) => ({
      args: ['-i', 'input', '-vf', `noise=alls=${p.strength}:allf=t`, '-c:a', 'copy', `output.${ext}`],
      outputFileName: `output.${ext}`,
    }),
  },
  'emboss': {
    title: 'Emboss',
    description: 'Apply a convolution-based emboss effect.',
    params: [],
    buildArgs: (_p, ext) => ({
      args: ['-i', 'input', '-vf', 'convolution=-2 -1 0 -1 1 1 0 1 2:-2 -1 0 -1 1 1 0 1 2:-2 -1 0 -1 1 1 0 1 2:-2 -1 0 -1 1 1 0 1 2', '-c:a', 'copy', `output.${ext}`],
      outputFileName: `output.${ext}`,
    }),
  },
  'thermal': {
    title: 'Thermal / Heat Map',
    description: 'Apply a pseudocolor thermal heat map effect.',
    params: [
      { id: 'preset', label: 'Color Map', type: 'select', defaultValue: 'magma', options: [
        { label: 'Magma', value: 'magma' },
        { label: 'Inferno', value: 'inferno' },
        { label: 'Plasma', value: 'plasma' },
        { label: 'Viridis', value: 'viridis' },
      ]},
    ],
    buildArgs: (p, ext) => ({
      args: ['-i', 'input', '-vf', `pseudocolor=preset=${p.preset}`, '-c:a', 'copy', `output.${ext}`],
      outputFileName: `output.${ext}`,
    }),
  },
  'solarize': {
    title: 'Solarize',
    description: 'Invert pixels above a brightness threshold.',
    params: [
      { id: 'threshold', label: 'Threshold', type: 'slider', defaultValue: 128, min: 0, max: 255, step: 1 },
    ],
    buildArgs: (p, ext) => ({
      args: ['-i', 'input', '-vf', `lutrgb=r=if(gt(val\\,${p.threshold})\\,255-val\\,val):g=if(gt(val\\,${p.threshold})\\,255-val\\,val):b=if(gt(val\\,${p.threshold})\\,255-val\\,val)`, '-c:a', 'copy', `output.${ext}`],
      outputFileName: `output.${ext}`,
    }),
  },
  'cartoon': {
    title: 'Cartoon / Cel Shade',
    description: 'Edge detect + posterize for a cartoon look.',
    params: [
      { id: 'colors', label: 'Color Levels', type: 'slider', defaultValue: 8, min: 2, max: 16, step: 1 },
    ],
    buildArgs: (p, ext) => ({
      args: ['-i', 'input', '-vf', `edgedetect=mode=colormix:high=0.1,eq=contrast=10,posterize=${p.colors}`, '-c:a', 'copy', `output.${ext}`],
      outputFileName: `output.${ext}`,
    }),
  },
  'dither': {
    title: 'Dither',
    description: 'Apply an ordered dither effect for a retro look.',
    params: [
      { id: 'colors', label: 'Color Levels', type: 'slider', defaultValue: 4, min: 2, max: 16, step: 1 },
    ],
    buildArgs: (p, ext) => ({
      args: ['-i', 'input', '-vf', `posterize=${p.colors}`, '-c:a', 'copy', `output.${ext}`],
      outputFileName: `output.${ext}`,
    }),
  },
  'duotone': {
    title: 'Duotone',
    description: 'Map shadows and highlights to two colors for a striking duotone effect.',
    params: [
      { id: 'shadow', label: 'Shadow Color', type: 'select', defaultValue: 'blue', options: [
        { label: 'Blue', value: 'blue' }, { label: 'Purple', value: 'purple' },
        { label: 'Teal', value: 'teal' }, { label: 'Red', value: 'red' },
      ]},
      { id: 'highlight', label: 'Highlight Color', type: 'select', defaultValue: 'orange', options: [
        { label: 'Orange', value: 'orange' }, { label: 'Yellow', value: 'yellow' },
        { label: 'Pink', value: 'pink' }, { label: 'Cyan', value: 'cyan' },
      ]},
    ],
    buildArgs: (p, ext) => {
      const colorMap: Record<string, string> = {
        blue: '0:0:1', purple: '0.5:0:1', teal: '0:0.5:0.5', red: '1:0:0',
        orange: '1:0.5:0', yellow: '1:1:0', pink: '1:0.4:0.7', cyan: '0:1:1',
      };
      const s = colorMap[p.shadow as string] || '0:0:1';
      const h = colorMap[p.highlight as string] || '1:0.5:0';
      const [sr, sg, sb] = s.split(':');
      const [hr, hg, hb] = h.split(':');
      return {
        args: ['-i', 'input', '-vf', `format=gray,colorbalance=rs=${sr}:gs=${sg}:bs=${sb}:rh=${hr}:gh=${hg}:bh=${hb}`, '-c:a', 'copy', `output.${ext}`],
        outputFileName: `output.${ext}`,
      };
    },
  },
  'night-vision': {
    title: 'Night Vision',
    description: 'Green-tinted night vision camera effect with noise.',
    params: [
      { id: 'intensity', label: 'Intensity', type: 'slider', defaultValue: 80, min: 20, max: 100, step: 5 },
    ],
    buildArgs: (p, ext) => {
      const noise = Math.round((p.intensity as number) / 5);
      return {
        args: ['-i', 'input', '-vf', `colorchannelmixer=rr=0:rg=0:rb=0:gr=0.3:gg=1:gb=0.3:br=0:bg=0:bb=0,noise=alls=${noise}:allf=t`, '-c:a', 'copy', `output.${ext}`],
        outputFileName: `output.${ext}`,
      };
    },
  },
  'halftone': {
    title: 'Halftone',
    description: 'Retro newspaper-style halftone dot effect.',
    params: [
      { id: 'dotSize', label: 'Dot Size', type: 'slider', defaultValue: 8, min: 2, max: 20, step: 1 },
    ],
    buildArgs: (p, ext) => {
      const s = p.dotSize as number;
      return {
        args: ['-i', 'input', '-vf', `format=gray,scale=iw/${s}:ih/${s}:flags=neighbor,scale=iw*${s}:ih*${s}:flags=neighbor`, '-c:a', 'copy', `output.${ext}`],
        outputFileName: `output.${ext}`,
      };
    },
  },
  'oil-paint': {
    title: 'Oil Paint',
    description: 'Smooth oil painting effect using heavy blur and edge enhancement.',
    params: [
      { id: 'radius', label: 'Radius', type: 'slider', defaultValue: 5, min: 1, max: 15, step: 1 },
    ],
    buildArgs: (p, ext) => {
      const r = p.radius as number;
      return {
        args: ['-i', 'input', '-vf', `boxblur=luma_radius=${r}:chroma_radius=${r},unsharp=5:5:1.5`, '-c:a', 'copy', `output.${ext}`],
        outputFileName: `output.${ext}`,
      };
    },
  },
  'pencil-sketch': {
    title: 'Pencil Sketch',
    description: 'Convert video to pencil sketch line drawing look.',
    params: [
      { id: 'detail', label: 'Detail', type: 'select', defaultValue: 'medium', options: [
        { label: 'Low', value: 'low' }, { label: 'Medium', value: 'medium' }, { label: 'High', value: 'high' },
      ]},
    ],
    buildArgs: (p, ext) => {
      const thresholds: Record<string, string> = { low: '0.3', medium: '0.1', high: '0.05' };
      const t = thresholds[p.detail as string] || '0.1';
      return {
        args: ['-i', 'input', '-vf', `edgedetect=low=${t}:high=${parseFloat(t) * 3},negate,format=gray`, '-c:a', 'copy', `output.${ext}`],
        outputFileName: `output.${ext}`,
      };
    },
  },
  'tilt-shift': {
    title: 'Tilt Shift',
    description: 'Miniature/diorama look with selective focus blur.',
    params: [
      { id: 'focusY', label: 'Focus Position (%)', type: 'slider', defaultValue: 50, min: 10, max: 90, step: 5 },
      { id: 'blur', label: 'Blur Amount', type: 'slider', defaultValue: 10, min: 2, max: 30, step: 1 },
    ],
    buildArgs: (p, ext) => {
      const blur = p.blur as number;
      const fy = (p.focusY as number) / 100;
      const band = 0.15;
      const top = Math.max(0, fy - band);
      const bottom = Math.min(1, fy + band);
      return {
        args: ['-i', 'input', '-vf', `split[a][b];[b]boxblur=${blur}[blurred];[a][blurred]overlay=0:0:enable='between(y/h,0,${top.toFixed(2)})+between(y/h,${bottom.toFixed(2)},1)'`, '-c:a', 'copy', `output.${ext}`],
        outputFileName: `output.${ext}`,
      };
    },
  },
  'motion-blur': {
    title: 'Motion Blur',
    description: 'Temporal frame blending for a cinematic motion blur effect.',
    params: [
      { id: 'mode', label: 'Blend Mode', type: 'select', defaultValue: 'average', options: [
        { label: 'Average', value: 'average' },
        { label: 'Darken', value: 'darken' },
        { label: 'Lighten', value: 'lighten' },
      ]},
    ],
    buildArgs: (p, ext) => ({
      args: ['-i', 'input', '-vf', `tblend=all_mode=${p.mode}`, '-c:a', 'copy', `output.${ext}`],
      outputFileName: `output.${ext}`,
    }),
  },
  'auto-levels': {
    title: 'Auto Levels',
    description: 'Automatically adjust contrast and brightness using histogram equalization.',
    params: [
      { id: 'strength', label: 'Strength', type: 'slider', defaultValue: 0.5, min: 0.1, max: 1, step: 0.05 },
    ],
    buildArgs: (p, ext) => ({
      args: ['-i', 'input', '-vf', `histeq=strength=${p.strength}`, '-c:a', 'copy', `output.${ext}`],
      outputFileName: `output.${ext}`,
    }),
  },
  'chroma-key': {
    title: 'Chroma Key',
    description: 'Remove green/blue screen background from video.',
    params: [
      { id: 'color', label: 'Key Color', type: 'select', defaultValue: '0x00FF00', options: [
        { label: 'Green', value: '0x00FF00' }, { label: 'Blue', value: '0x0000FF' },
        { label: 'Red', value: 'red' }, { label: 'White', value: 'white' },
      ]},
      { id: 'similarity', label: 'Similarity', type: 'slider', defaultValue: 0.3, min: 0.01, max: 1, step: 0.01 },
      { id: 'blend', label: 'Blend', type: 'slider', defaultValue: 0.1, min: 0, max: 1, step: 0.01 },
    ],
    buildArgs: (p, ext) => ({
      args: ['-i', 'input', '-vf', `chromakey=color=${p.color}:similarity=${p.similarity}:blend=${p.blend}`, '-c:a', 'copy', `output.${ext}`],
      outputFileName: `output.${ext}`,
    }),
  },
};

export default configs;
