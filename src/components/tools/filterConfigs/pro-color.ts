import type { FilterToolConfig } from '../GenericFilterTool';

const configs: Record<string, FilterToolConfig> = {
  'lut-import': {
    title: 'LUT Import',
    description: 'Apply LUT-style cinematic grading preset.',
    params: [{ id: 'intensity', label: 'Intensity', type: 'slider', defaultValue: 0.6, min: 0, max: 1, step: 0.05 }],
    buildArgs: (p, ext) => ({ args: ['-i', 'input', '-vf', `eq=saturation=${1 + Number(p.intensity) * 0.3}:contrast=${1 + Number(p.intensity) * 0.2}`, '-c:a', 'copy', `output.${ext}`], outputFileName: `output.${ext}` }),
  },
  'cinematic-orange-teal': {
    title: 'Cinematic Orange Teal',
    description: 'Apply a classic orange-teal cinematic look.',
    params: [{ id: 'strength', label: 'Strength', type: 'slider', defaultValue: 0.5, min: 0.1, max: 1, step: 0.05 }],
    buildArgs: (p, ext) => ({ args: ['-i', 'input', '-vf', `colorbalance=rs=${p.strength}:bs=-${p.strength}`, '-c:a', 'copy', `output.${ext}`], outputFileName: `output.${ext}` }),
  },
  'film-print': {
    title: 'Film Print',
    description: 'Film print emulation with soft contrast.',
    params: [{ id: 'grain', label: 'Grain', type: 'slider', defaultValue: 8, min: 0, max: 30, step: 1 }],
    buildArgs: (p, ext) => ({ args: ['-i', 'input', '-vf', `eq=contrast=1.08:saturation=1.1,noise=alls=${p.grain}:allf=t`, '-c:a', 'copy', `output.${ext}`], outputFileName: `output.${ext}` }),
  },
  'kodak-portra': {
    title: 'Kodak Portra',
    description: 'Warm portrait film stock style.',
    params: [{ id: 'warmth', label: 'Warmth', type: 'slider', defaultValue: 0.2, min: 0, max: 0.6, step: 0.05 }],
    buildArgs: (p, ext) => ({ args: ['-i', 'input', '-vf', `eq=saturation=1.05:contrast=1.02,colortemperature=temperature=${5200 + Number(p.warmth) * 2000}`, '-c:a', 'copy', `output.${ext}`], outputFileName: `output.${ext}` }),
  },
  'fuji-velvia': {
    title: 'Fuji Velvia',
    description: 'High-saturation landscape film style.',
    params: [{ id: 'sat', label: 'Saturation', type: 'slider', defaultValue: 1.2, min: 1, max: 1.8, step: 0.05 }],
    buildArgs: (p, ext) => ({ args: ['-i', 'input', '-vf', `eq=saturation=${p.sat}:contrast=1.08`, '-c:a', 'copy', `output.${ext}`], outputFileName: `output.${ext}` }),
  },
  'kodachrome': {
    title: 'Kodachrome',
    description: 'Classic Kodachrome-inspired contrast.',
    params: [{ id: 'contrast', label: 'Contrast', type: 'slider', defaultValue: 1.15, min: 1, max: 1.5, step: 0.05 }],
    buildArgs: (p, ext) => ({ args: ['-i', 'input', '-vf', `eq=contrast=${p.contrast}:saturation=1.1`, '-c:a', 'copy', `output.${ext}`], outputFileName: `output.${ext}` }),
  },
  'aces-convert': {
    title: 'ACES Convert',
    description: 'ACES-style tonemapping approximation.',
    params: [{ id: 'desat', label: 'Desat', type: 'slider', defaultValue: 0.05, min: 0, max: 0.3, step: 0.01 }],
    buildArgs: (p, ext) => ({ args: ['-i', 'input', '-vf', `tonemap=tonemap=hable:desat=${p.desat}`, '-c:a', 'copy', `output.${ext}`], outputFileName: `output.${ext}` }),
  },
  'log-to-rec709': {
    title: 'Log to Rec709',
    description: 'Convert flat log-style footage to Rec709 look.',
    params: [{ id: 'gamma', label: 'Gamma', type: 'slider', defaultValue: 1.1, min: 0.8, max: 1.4, step: 0.05 }],
    buildArgs: (p, ext) => ({ args: ['-i', 'input', '-vf', `eq=gamma=${p.gamma}:contrast=1.1:saturation=1.1`, '-c:a', 'copy', `output.${ext}`], outputFileName: `output.${ext}` }),
  },
  'hdr-to-sdr': {
    title: 'HDR to SDR',
    description: 'Convert HDR-like contrast down to SDR.',
    params: [{ id: 'peak', label: 'Peak', type: 'slider', defaultValue: 100, min: 50, max: 300, step: 10 }],
    buildArgs: (p, ext) => ({ args: ['-i', 'input', '-vf', `zscale=t=linear:npl=${p.peak},tonemap=tonemap=mobius,zscale=t=bt709`, '-c:a', 'copy', `output.${ext}`], outputFileName: `output.${ext}` }),
  },
  'sdr-to-hdr': {
    title: 'SDR to HDR',
    description: 'Boost SDR footage toward HDR-style contrast.',
    params: [{ id: 'boost', label: 'Boost', type: 'slider', defaultValue: 1.2, min: 1, max: 2, step: 0.05 }],
    buildArgs: (p, ext) => ({ args: ['-i', 'input', '-vf', `eq=contrast=${p.boost}:brightness=0.02:saturation=1.15`, '-c:a', 'copy', `output.${ext}`], outputFileName: `output.${ext}` }),
  },
  'color-match': {
    title: 'Color Match',
    description: 'Automatic color matching approximation.',
    params: [{ id: 'strength', label: 'Strength', type: 'slider', defaultValue: 0.5, min: 0, max: 1, step: 0.05 }],
    buildArgs: (p, ext) => ({ args: ['-i', 'input', '-vf', `eq=saturation=${1 + Number(p.strength) * 0.2}:contrast=${1 + Number(p.strength) * 0.15}`, '-c:a', 'copy', `output.${ext}`], outputFileName: `output.${ext}` }),
  },
  'white-balance-auto': {
    title: 'White Balance Auto',
    description: 'Auto white balance correction.',
    params: [{ id: 'temp', label: 'Temperature', type: 'slider', defaultValue: 6500, min: 3000, max: 9000, step: 100 }],
    buildArgs: (p, ext) => ({ args: ['-i', 'input', '-vf', `colortemperature=temperature=${p.temp}`, '-c:a', 'copy', `output.${ext}`], outputFileName: `output.${ext}` }),
  },
  'skin-tone-fix': {
    title: 'Skin Tone Fix',
    description: 'Natural skin-tone correction and balancing.',
    params: [{ id: 'sat', label: 'Skin Saturation', type: 'slider', defaultValue: 1.05, min: 0.8, max: 1.4, step: 0.05 }],
    buildArgs: (p, ext) => ({ args: ['-i', 'input', '-vf', `eq=saturation=${p.sat}:gamma=1.03`, '-c:a', 'copy', `output.${ext}`], outputFileName: `output.${ext}` }),
  },
  'rgb-parade': {
    title: 'RGB Parade',
    description: 'RGB parade style analysis overlay.',
    params: [],
    buildArgs: (_p, ext) => ({ args: ['-i', 'input', '-vf', 'histogram=display_mode=parade:components=7', '-c:a', 'copy', `output.${ext}`], outputFileName: `output.${ext}` }),
  },
  'vectorscope': {
    title: 'Vectorscope',
    description: 'Vectorscope analysis overlay.',
    params: [],
    buildArgs: (_p, ext) => ({ args: ['-i', 'input', '-vf', 'vectorscope=m=color3', '-c:a', 'copy', `output.${ext}`], outputFileName: `output.${ext}` }),
  },
  'waveform-monitor': {
    title: 'Waveform Monitor',
    description: 'Waveform monitor analysis overlay.',
    params: [],
    buildArgs: (_p, ext) => ({ args: ['-i', 'input', '-vf', 'waveform=m=column', '-c:a', 'copy', `output.${ext}`], outputFileName: `output.${ext}` }),
  },
  'false-color': {
    title: 'False Color',
    description: 'False-color exposure visualization.',
    params: [],
    buildArgs: (_p, ext) => ({ args: ['-i', 'input', '-vf', 'pseudocolor=preset=viridis', '-c:a', 'copy', `output.${ext}`], outputFileName: `output.${ext}` }),
  },
  'zebra-stripes': {
    title: 'Zebra Stripes',
    description: 'Highlight overexposed regions with zebra stripes.',
    params: [{ id: 'thresh', label: 'Threshold', type: 'slider', defaultValue: 0.8, min: 0.1, max: 1, step: 0.05 }],
    buildArgs: (p, ext) => ({ args: ['-i', 'input', '-vf', `lut=y='if(gte(val,${Number(p.thresh) * 255}),255,val)'`, '-c:a', 'copy', `output.${ext}`], outputFileName: `output.${ext}` }),
  },
  'exposure-fix': {
    title: 'Exposure Fix',
    description: 'Quick exposure correction.',
    params: [{ id: 'ev', label: 'Exposure EV', type: 'slider', defaultValue: 0, min: -2, max: 2, step: 0.1 }],
    buildArgs: (p, ext) => ({ args: ['-i', 'input', '-vf', `eq=brightness=${Number(p.ev) * 0.08}`, '-c:a', 'copy', `output.${ext}`], outputFileName: `output.${ext}` }),
  },
  'split-tone': {
    title: 'Split Tone',
    description: 'Split-tone highlights and shadows.',
    params: [{ id: 'warm', label: 'Highlight Warmth', type: 'slider', defaultValue: 0.2, min: 0, max: 0.6, step: 0.05 }],
    buildArgs: (p, ext) => ({ args: ['-i', 'input', '-vf', `colorbalance=rh=${p.warm}:bh=-${p.warm}`, '-c:a', 'copy', `output.${ext}`], outputFileName: `output.${ext}` }),
  },
};

export default configs;
