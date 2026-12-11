import type { FilterToolConfig } from '../GenericFilterTool';

const configs: Record<string, FilterToolConfig> = {
  'volume-normalize': {
    title: 'Volume Normalize',
    description: 'Normalize audio levels using loudnorm filter.',
    params: [
      { id: 'target', label: 'Target Loudness (LUFS)', type: 'slider', defaultValue: -14, min: -24, max: -5, step: 1 },
    ],
    buildArgs: (p, ext) => ({
      args: ['-i', 'input', '-af', `loudnorm=I=${p.target}:TP=-1.5:LRA=11`, '-c:v', 'copy', `output.${ext}`],
      outputFileName: `output.${ext}`,
    }),
  },
  'audio-fade': {
    title: 'Audio Fade',
    description: 'Fade audio in and/or out smoothly.',
    params: [
      { id: 'type', label: 'Fade Type', type: 'select', defaultValue: 'both', options: [
        { label: 'Fade In', value: 'in' },
        { label: 'Fade Out', value: 'out' },
        { label: 'Both', value: 'both' },
      ]},
      { id: 'duration', label: 'Duration (seconds)', type: 'slider', defaultValue: 2, min: 0.5, max: 10, step: 0.5 },
    ],
    buildArgs: (p, ext) => {
      const d = p.duration as number;
      let af = '';
      if (p.type === 'in') af = `afade=t=in:st=0:d=${d}`;
      else if (p.type === 'out') af = `afade=t=out:st=0:d=${d}`;
      else af = `afade=t=in:st=0:d=${d},afade=t=out:st=0:d=${d}`;
      return { args: ['-i', 'input', '-af', af, '-c:v', 'copy', `output.${ext}`], outputFileName: `output.${ext}` };
    },
  },
  'bass-boost': {
    title: 'Bass Boost',
    description: 'Boost bass frequencies for deeper sound.',
    params: [
      { id: 'gain', label: 'Gain (dB)', type: 'slider', defaultValue: 10, min: 1, max: 20, step: 1 },
      { id: 'freq', label: 'Frequency (Hz)', type: 'slider', defaultValue: 100, min: 40, max: 300, step: 10 },
    ],
    buildArgs: (p, ext) => ({
      args: ['-i', 'input', '-af', `bass=g=${p.gain}:f=${p.freq}`, '-c:v', 'copy', `output.${ext}`],
      outputFileName: `output.${ext}`,
    }),
  },
  'echo': {
    title: 'Echo',
    description: 'Add echo/reverb effect to audio.',
    params: [
      { id: 'delay', label: 'Delay (ms)', type: 'slider', defaultValue: 500, min: 50, max: 2000, step: 50 },
      { id: 'decay', label: 'Decay', type: 'slider', defaultValue: 0.5, min: 0.1, max: 0.9, step: 0.1 },
    ],
    buildArgs: (p, ext) => ({
      args: ['-i', 'input', '-af', `aecho=0.8:0.9:${p.delay}:${p.decay}`, '-c:v', 'copy', `output.${ext}`],
      outputFileName: `output.${ext}`,
    }),
  },
  'audio-visualizer': {
    title: 'Audio Visualizer',
    description: 'Generate a visual waveform or frequency spectrum from audio in your video.',
    params: [
      { id: 'mode', label: 'Visualization Mode', type: 'select', defaultValue: 'line', options: [
        { label: 'Waveform (Line)', value: 'line' },
        { label: 'Waveform (Filled)', value: 'p2p' },
        { label: 'Frequency Bars', value: 'bars' },
      ]},
      { id: 'width', label: 'Width (px)', type: 'number', defaultValue: 1280, min: 320, max: 3840, placeholder: '1280' },
      { id: 'height', label: 'Height (px)', type: 'number', defaultValue: 720, min: 180, max: 2160, placeholder: '720' },
      { id: 'color', label: 'Color', type: 'select', defaultValue: '0xff3b3b', options: [
        { label: 'Red', value: '0xff3b3b' },
        { label: 'Cyan', value: '0x00ffff' },
        { label: 'Green', value: '0x00ff00' },
        { label: 'White', value: '0xffffff' },
        { label: 'Orange', value: '0xff8800' },
      ]},
    ],
    buildArgs: (p, ext) => {
      const mode = p.mode as string;
      const w = p.width as number;
      const h = p.height as number;
      const color = p.color as string;
  
      if (mode === 'bars') {
        return {
          args: ['-i', 'input.' + ext, '-filter_complex', `showfreqs=s=${w}x${h}:mode=bar:fscale=log:colors=${color}`, '-y', 'output.mp4'],
          outputFileName: 'audio_visualizer.mp4',
        };
      }
  
      return {
        args: ['-i', 'input.' + ext, '-filter_complex', `showwaves=s=${w}x${h}:mode=${mode}:colors=${color}`, '-y', 'output.mp4'],
        outputFileName: 'audio_visualizer.mp4',
      };
    },
  },
  'treble-boost': {
    title: 'Treble Boost',
    description: 'Boost high frequencies.',
    params: [
      { id: 'gain', label: 'Gain (dB)', type: 'slider', defaultValue: 5, min: 1, max: 20, step: 1 },
    ],
    buildArgs: (p, ext) => ({
      args: ['-i', 'input', '-af', `treble=g=${p.gain}`, '-c:v', 'copy', `output.${ext}`],
      outputFileName: `output.${ext}`,
    }),
  },
  'audio-speed': {
    title: 'Audio Speed',
    description: 'Change audio tempo without affecting pitch.',
    params: [
      { id: 'tempo', label: 'Tempo Multiplier', type: 'slider', defaultValue: 1, min: 0.5, max: 2, step: 0.1 },
    ],
    buildArgs: (p, ext) => ({
      args: ['-i', 'input', '-af', `atempo=${p.tempo}`, '-c:v', 'copy', `output.${ext}`],
      outputFileName: `output.${ext}`,
    }),
  },
  'pitch-shift': {
    title: 'Pitch Shift',
    description: 'Change pitch up or down via sample rate manipulation.',
    params: [
      { id: 'semitones', label: 'Semitones', type: 'slider', defaultValue: 0, min: -12, max: 12, step: 1 },
    ],
    buildArgs: (p, ext) => {
      const factor = Math.pow(2, Number(p.semitones) / 12);
      const rate = Math.round(44100 * factor);
      const tempoFix = 1 / factor;
      return {
        args: ['-i', 'input', '-af', `asetrate=${rate},atempo=${tempoFix.toFixed(4)},aresample=44100`, '-c:v', 'copy', `output.${ext}`],
        outputFileName: `output.${ext}`,
      };
    },
  },
  'stereo-widen': {
    title: 'Stereo Widen',
    description: 'Widen the stereo field.',
    params: [
      { id: 'level', label: 'Widen Level', type: 'slider', defaultValue: 1, min: 0.5, max: 4, step: 0.1 },
    ],
    buildArgs: (p, ext) => ({
      args: ['-i', 'input', '-af', `stereotools=mlev=${p.level}`, '-c:v', 'copy', `output.${ext}`],
      outputFileName: `output.${ext}`,
    }),
  },
  'audio-reverse': {
    title: 'Audio Reverse',
    description: 'Reverse only the audio track.',
    params: [],
    buildArgs: (_p, ext) => ({
      args: ['-i', 'input', '-af', 'areverse', '-c:v', 'copy', `output.${ext}`],
      outputFileName: `output.${ext}`,
    }),
  },
  'noise-gate': {
    title: 'Noise Gate',
    description: 'Gate audio below a volume threshold.',
    params: [
      { id: 'threshold', label: 'Threshold (dB)', type: 'slider', defaultValue: -40, min: -80, max: 0, step: 1 },
      { id: 'attack', label: 'Attack (ms)', type: 'slider', defaultValue: 20, min: 1, max: 200, step: 1 },
      { id: 'release', label: 'Release (ms)', type: 'slider', defaultValue: 200, min: 10, max: 2000, step: 10 },
    ],
    buildArgs: (p, ext) => ({
      args: ['-i', 'input', '-af', `agate=threshold=${p.threshold}dB:attack=${p.attack}:release=${p.release}`, '-c:v', 'copy', `output.${ext}`],
      outputFileName: `output.${ext}`,
    }),
  },
  'compressor': {
    title: 'Audio Compressor',
    description: 'Dynamic range compression for more consistent audio levels.',
    params: [
      { id: 'threshold', label: 'Threshold (dB)', type: 'slider', defaultValue: -20, min: -60, max: 0, step: 1 },
      { id: 'ratio', label: 'Ratio', type: 'slider', defaultValue: 4, min: 1, max: 20, step: 1 },
      { id: 'attack', label: 'Attack (ms)', type: 'slider', defaultValue: 20, min: 1, max: 200, step: 1 },
      { id: 'release', label: 'Release (ms)', type: 'slider', defaultValue: 250, min: 10, max: 2000, step: 10 },
    ],
    buildArgs: (p, ext) => ({
      args: ['-i', 'input', '-af', `acompressor=threshold=${(p.threshold as number) / 100}:ratio=${p.ratio}:attack=${p.attack}:release=${p.release}`, `output.${ext}`],
      outputFileName: `output.${ext}`,
    }),
  },
  'equalizer': {
    title: 'Equalizer',
    description: '5-band audio equalizer to shape your sound.',
    params: [
      { id: 'b60', label: '60 Hz (Bass)', type: 'slider', defaultValue: 0, min: -20, max: 20, step: 1 },
      { id: 'b230', label: '230 Hz (Low Mid)', type: 'slider', defaultValue: 0, min: -20, max: 20, step: 1 },
      { id: 'b1k', label: '1 kHz (Mid)', type: 'slider', defaultValue: 0, min: -20, max: 20, step: 1 },
      { id: 'b3k', label: '3.5 kHz (High Mid)', type: 'slider', defaultValue: 0, min: -20, max: 20, step: 1 },
      { id: 'b12k', label: '12 kHz (Treble)', type: 'slider', defaultValue: 0, min: -20, max: 20, step: 1 },
    ],
    buildArgs: (p, ext) => {
      const bands = [
        `equalizer=f=60:t=o:w=2:g=${p.b60}`,
        `equalizer=f=230:t=o:w=2:g=${p.b230}`,
        `equalizer=f=1000:t=o:w=2:g=${p.b1k}`,
        `equalizer=f=3500:t=o:w=2:g=${p.b3k}`,
        `equalizer=f=12000:t=o:w=2:g=${p.b12k}`,
      ];
      return {
        args: ['-i', 'input', '-af', bands.join(','), `output.${ext}`],
        outputFileName: `output.${ext}`,
      };
    },
  },
  'de-esser': {
    title: 'De-Esser',
    description: 'Reduce harsh sibilance (s, sh, ch sounds) in speech.',
    params: [
      { id: 'threshold', label: 'Threshold', type: 'slider', defaultValue: 0.5, min: 0.1, max: 1, step: 0.05 },
    ],
    buildArgs: (p, ext) => ({
      args: ['-i', 'input', '-af', `highpass=f=4000,acompressor=threshold=${p.threshold}:ratio=10:attack=0.3:release=50,lowpass=f=16000`, `output.${ext}`],
      outputFileName: `output.${ext}`,
    }),
  },
  'loudnorm': {
    title: 'Loudness Normalize (LUFS)',
    description: 'Normalize audio to broadcast-standard LUFS levels.',
    params: [
      { id: 'target', label: 'Target LUFS', type: 'select', defaultValue: '-14', options: [
        { label: '-14 LUFS (Streaming)', value: '-14' },
        { label: '-16 LUFS (Podcast)', value: '-16' },
        { label: '-23 LUFS (Broadcast)', value: '-23' },
        { label: '-11 LUFS (Loud)', value: '-11' },
      ]},
    ],
    buildArgs: (p, ext) => ({
      args: ['-i', 'input', '-af', `loudnorm=I=${p.target}:TP=-1.5:LRA=11`, `output.${ext}`],
      outputFileName: `output.${ext}`,
    }),
  },
  'audio-delay': {
    title: 'Audio Sync / Delay',
    description: 'Shift audio forward or backward to fix sync issues.',
    params: [
      { id: 'delay', label: 'Delay (ms)', type: 'number', defaultValue: 200, min: -5000, max: 5000, step: 10, placeholder: 'e.g. 200 or -100' },
    ],
    buildArgs: (p, ext) => {
      const d = p.delay as number;
      if (d >= 0) {
        return {
          args: ['-i', 'input', '-af', `adelay=${d}|${d}`, `output.${ext}`],
          outputFileName: `output.${ext}`,
        };
      }
      // Negative delay: trim audio start
      const sec = Math.abs(d) / 1000;
      return {
        args: ['-i', 'input', '-af', `atrim=start=${sec.toFixed(3)},asetpts=PTS-STARTPTS`, `output.${ext}`],
        outputFileName: `output.${ext}`,
      };
    },
  },
};

export default configs;
