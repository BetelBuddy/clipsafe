import type { FilterToolConfig } from '@/components/tools/GenericFilterTool';
import { buildAtempoChain, ensureEven, sanitizeColor } from '@/lib/ffmpegHelpers';
import { buildAudioFilterArgs, buildVideoFilterArgs, OUTPUT_FORMAT_PARAM, QUALITY_CRF_PARAM } from './shared';

const AUDIO_BITRATE_PARAM = {
  id: 'bitrate',
  label: 'Audio Bitrate',
  type: 'select' as const,
  defaultValue: '192k',
  options: [
    { label: '128 kbps (Standard)', value: '128k' },
    { label: '192 kbps (High Quality)', value: '192k' },
    { label: '320 kbps (Studio)', value: '320k' },
  ],
};

export const AUDIO_CONFIGS: Record<string, FilterToolConfig> = {
  VolumeNormalizeTool: {
    id: 'volume-normalize',
    title: 'Volume Normalize',
    description: 'Normalize audio loudness to streaming or broadcast LUFS standards without re-encoding video.',
    params: [
      { id: 'target', label: 'Target Loudness', type: 'slider', defaultValue: -14, min: -24, max: -8, step: 1, unit: 'LUFS' },
      { id: 'truePeak', label: 'True Peak Ceiling', type: 'slider', defaultValue: -1.5, min: -3, max: -0.5, step: 0.5, unit: 'dBTP' },
      AUDIO_BITRATE_PARAM,
    ],
    presets: [
      { label: 'YouTube / Spotify (-14 LUFS)', values: { target: -14, truePeak: -1.5 } },
      { label: 'Podcast (-16 LUFS)', values: { target: -16, truePeak: -1.5 } },
      { label: 'Broadcast TV (-23 LUFS)', values: { target: -23, truePeak: -2 } },
    ],
    buildArgs: (p, ext) => buildAudioFilterArgs(`loudnorm=I=${p.target}:TP=${p.truePeak}:LRA=11`, p, ext, 'normalized'),
  },

  LoudnormTool: {
    id: 'loudnorm',
    title: 'Loudness Normalize (EBU R128)',
    description: 'Broadcast-compliant EBU R128 loudness normalization with configurable LUFS, True Peak, and LRA.',
    params: [
      { id: 'target', label: 'Integrated Loudness (I)', type: 'slider', defaultValue: -16, min: -28, max: -9, step: 1, unit: 'LUFS' },
      { id: 'tp', label: 'Max True Peak (TP)', type: 'slider', defaultValue: -1.5, min: -4, max: -0.5, step: 0.5, unit: 'dB' },
      { id: 'lra', label: 'Loudness Range (LRA)', type: 'slider', defaultValue: 11, min: 4, max: 20, step: 1, unit: 'LU' },
      AUDIO_BITRATE_PARAM,
    ],
    buildArgs: (p, ext) => buildAudioFilterArgs(`loudnorm=I=${p.target}:TP=${p.tp}:LRA=${p.lra}`, p, ext, 'loudnorm'),
  },

  AudioFadeTool: {
    id: 'audio-fade',
    title: 'Audio Fade In / Out',
    description: 'Apply smooth linear or logarithmic audio fades at the start and/or end of your video.',
    params: [
      { id: 'type', label: 'Fade Type', type: 'select', defaultValue: 'both', options: [
        { label: 'Fade In Only', value: 'in' },
        { label: 'Fade Out Only', value: 'out' },
        { label: 'Both Fade In & Fade Out', value: 'both' },
      ] },
      { id: 'duration', label: 'Fade Duration', type: 'slider', defaultValue: 2, min: 0.2, max: 10, step: 0.2, unit: 's' },
      { id: 'curve', label: 'Fade Curve', type: 'select', defaultValue: 'tri', options: [
        { label: 'Linear (Smooth)', value: 'tri' },
        { label: 'Exponential (Natural)', value: 'exp' },
        { label: 'Logarithmic (Fast)', value: 'log' },
      ] },
      AUDIO_BITRATE_PARAM,
    ],
    buildArgs: (p, ext, ctx) => {
      const d = Number(p.duration) || 2;
      const total = Math.max(d * 2, ctx?.duration || 10);
      const outSt = Math.max(0, Number((total - d).toFixed(2)));
      const parts: string[] = [];
      if (p.type === 'in' || p.type === 'both') parts.push(`afade=t=in:st=0:d=${d}:curve=${p.curve}`);
      if (p.type === 'out' || p.type === 'both') parts.push(`afade=t=out:st=${outSt}:d=${d}:curve=${p.curve}`);
      return buildAudioFilterArgs(parts.join(','), p, ext, 'audio_faded');
    },
  },

  BassBoostTool: {
    id: 'bass-boost',
    title: 'Bass Boost',
    description: 'Enhance low-end punch and sub-bass frequencies with adjustable gain and cutoff frequency.',
    params: [
      { id: 'gain', label: 'Bass Gain', type: 'slider', defaultValue: 8, min: -12, max: 20, step: 1, unit: 'dB' },
      { id: 'freq', label: 'Center Frequency', type: 'slider', defaultValue: 100, min: 40, max: 250, step: 10, unit: 'Hz' },
      AUDIO_BITRATE_PARAM,
    ],
    presets: [
      { label: 'Warm Podcast (+4 dB)', values: { gain: 4, freq: 110 } },
      { label: 'Club Punch (+10 dB)', values: { gain: 10, freq: 90 } },
      { label: 'Sub Bass (+14 dB)', values: { gain: 14, freq: 65 } },
    ],
    buildArgs: (p, ext) => buildAudioFilterArgs(`bass=g=${p.gain}:f=${p.freq}:w=0.6`, p, ext, 'bass_boost'),
  },

  TrebleBoostTool: {
    id: 'treble-boost',
    title: 'Treble Boost',
    description: 'Add crispness, air, and vocal clarity by boosting high frequencies.',
    params: [
      { id: 'gain', label: 'Treble Gain', type: 'slider', defaultValue: 6, min: -12, max: 18, step: 1, unit: 'dB' },
      { id: 'freq', label: 'Shelf Frequency', type: 'slider', defaultValue: 4000, min: 2000, max: 10000, step: 250, unit: 'Hz' },
      AUDIO_BITRATE_PARAM,
    ],
    presets: [
      { label: 'Vocal Presence', values: { gain: 5, freq: 3500 } },
      { label: 'Sparkle & Air', values: { gain: 8, freq: 6000 } },
      { label: 'Tame Harshness', values: { gain: -5, freq: 5000 } },
    ],
    buildArgs: (p, ext) => buildAudioFilterArgs(`treble=g=${p.gain}:f=${p.freq}:w=0.6`, p, ext, 'treble_boost'),
  },

  EchoTool: {
    id: 'echo',
    title: 'Echo & Reverb',
    description: 'Add spatial room echo, slapback delay, or stadium reverb to your audio track.',
    params: [
      { id: 'delay', label: 'Echo Delay', type: 'slider', defaultValue: 350, min: 50, max: 1500, step: 25, unit: 'ms' },
      { id: 'decay', label: 'Echo Decay', type: 'slider', defaultValue: 0.45, min: 0.1, max: 0.9, step: 0.05 },
      { id: 'outGain', label: 'Output Mix', type: 'slider', defaultValue: 0.85, min: 0.3, max: 1, step: 0.05 },
      AUDIO_BITRATE_PARAM,
    ],
    presets: [
      { label: 'Slapback Studio', values: { delay: 120, decay: 0.35, outGain: 0.85 } },
      { label: 'Large Hall', values: { delay: 450, decay: 0.55, outGain: 0.85 } },
      { label: 'Canyon Repeat', values: { delay: 900, decay: 0.7, outGain: 0.9 } },
    ],
    buildArgs: (p, ext) => buildAudioFilterArgs(`aecho=0.8:${p.outGain}:${p.delay}:${p.decay}`, p, ext, 'echo'),
  },

  AudioVisualizerTool: {
    id: 'audio-visualizer',
    title: 'Audio Visualizer',
    description: 'Generate an animated waveform, frequency spectrum, or static waveform PNG directly from audio.',
    params: [
      { id: 'mode', label: 'Visualizer Style', type: 'select', defaultValue: 'showwaves', options: [
        { label: 'Animated Waveform Video (MP4)', value: 'showwaves' },
        { label: 'Frequency Spectrum Video (MP4)', value: 'showfreqs' },
        { label: 'Static Waveform Image (PNG)', value: 'showwavespic' },
      ] },
      { id: 'width', label: 'Width', type: 'number', defaultValue: 1280, min: 320, max: 1920, step: 2, unit: 'px' },
      { id: 'height', label: 'Height', type: 'number', defaultValue: 400, min: 120, max: 1080, step: 2, unit: 'px' },
      { id: 'color', label: 'Wave Color', type: 'color', defaultValue: '#3b82f6' },
      QUALITY_CRF_PARAM,
    ],
    buildArgs: (p, ext) => {
      const w = ensureEven(Number(p.width), 320);
      const h = ensureEven(Number(p.height), 120);
      const col = sanitizeColor(String(p.color), '0x3b82f6');
      if (p.mode === 'showwavespic') {
        return {
          args: ['-i', 'input', '-filter_complex', `[0:a]showwavespic=s=${w}x${h}:colors=${col}`, '-frames:v', '1', '-y', 'waveform.png'],
          outputFileName: 'waveform.png',
        };
      }
      const filter = p.mode === 'showfreqs'
        ? `[0:a]showfreqs=s=${w}x${h}:mode=bar:fscale=log:colors=${col}[v]`
        : `[0:a]showwaves=s=${w}x${h}:mode=cline:colors=${col}[v]`;
      const res = buildVideoFilterArgs(filter, { ...p, format: 'mp4', keepAudio: true }, ext, {
        filterComplex: true,
        prefix: 'visualizer',
      });
      const idx = res.args.indexOf('-c:v');
      if (idx !== -1) res.args.splice(idx, 0, '-map', '[v]', '-map', '0:a?');
      return res;
    },
  },

  AudioSpeedTool: {
    id: 'audio-speed',
    title: 'Audio Speed / Tempo',
    description: 'Change audio playback tempo (0.25× to 4×) without shifting pitch using chained atempo filters.',
    params: [
      { id: 'tempo', label: 'Tempo Multiplier', type: 'slider', defaultValue: 1.25, min: 0.25, max: 4, step: 0.05, unit: '×' },
      AUDIO_BITRATE_PARAM,
    ],
    presets: [
      { label: '0.5× Half Speed', values: { tempo: 0.5 } },
      { label: '1.25× Podcast Fast', values: { tempo: 1.25 } },
      { label: '2× Double', values: { tempo: 2 } },
    ],
    buildArgs: (p, ext) => buildAudioFilterArgs(buildAtempoChain(Number(p.tempo) || 1), p, ext, 'audio_speed'),
  },

  PitchShiftTool: {
    id: 'pitch-shift',
    title: 'Pitch Shift',
    description: 'Shift vocal or music pitch up or down by semitones while preserving original playback duration.',
    params: [
      { id: 'semitones', label: 'Pitch Shift', type: 'slider', defaultValue: 3, min: -12, max: 12, step: 1, unit: 'semitones' },
      { id: 'sampleRate', label: 'Base Sample Rate', type: 'select', defaultValue: '44100', options: [
        { label: '44.1 kHz (Standard)', value: '44100' },
        { label: '48 kHz (Video/Broadcast)', value: '48000' },
      ] },
      AUDIO_BITRATE_PARAM,
    ],
    presets: [
      { label: 'Deep Voice (-5 st)', values: { semitones: -5 } },
      { label: 'Subtle Bright (+2 st)', values: { semitones: 2 } },
      { label: 'Chipmunk (+7 st)', values: { semitones: 7 } },
    ],
    buildArgs: (p, ext) => {
      const semi = Number(p.semitones) || 0;
      const sr = Number(p.sampleRate) || 44100;
      const factor = Math.pow(2, semi / 12);
      const newRate = Math.round(sr * factor);
      const tempoFix = buildAtempoChain(1 / factor);
      const af = `asetrate=${newRate},${tempoFix},aresample=${sr}`;
      return buildAudioFilterArgs(af, p, ext, 'pitch_shifted');
    },
  },

  StereoWidenTool: {
    id: 'stereo-widen',
    title: 'Stereo Widener',
    description: 'Expand or narrow the stereo soundstage using mid/side stereo processing.',
    params: [
      { id: 'width', label: 'Stereo Width', type: 'slider', defaultValue: 1.6, min: 0.2, max: 3, step: 0.1, unit: '×' },
      { id: 'balance', label: 'Left/Right Balance', type: 'slider', defaultValue: 0, min: -0.5, max: 0.5, step: 0.05 },
      AUDIO_BITRATE_PARAM,
    ],
    buildArgs: (p, ext) => buildAudioFilterArgs(`extrastereo=m=${p.width}`, p, ext, 'stereo_wide'),
  },

  AudioReverseTool: {
    id: 'audio-reverse',
    title: 'Audio Reverse',
    description: 'Reverse the audio track backwards while keeping video untouched or reversed together.',
    params: [
      { id: 'exportAudioOnly', label: 'Export Audio Only (MP3)', type: 'toggle', defaultValue: false },
      AUDIO_BITRATE_PARAM,
    ],
    buildArgs: (p, ext) => {
      if (p.exportAudioOnly) {
        return {
          args: ['-i', 'input', '-vn', '-af', 'areverse', '-c:a', 'libmp3lame', '-b:a', String(p.bitrate || '192k'), '-y', 'reversed_audio.mp3'],
          outputFileName: 'reversed_audio.mp3',
        };
      }
      return buildAudioFilterArgs('areverse', p, ext, 'audio_reversed');
    },
  },

  NoiseGateTool: {
    id: 'noise-gate',
    title: 'Noise Gate',
    description: 'Silence background hiss and room noise whenever audio drops below a configurable dB threshold.',
    params: [
      { id: 'threshold', label: 'Gate Threshold', type: 'slider', defaultValue: -35, min: -60, max: -10, step: 1, unit: 'dB' },
      { id: 'attack', label: 'Attack Time', type: 'slider', defaultValue: 10, min: 1, max: 100, step: 1, unit: 'ms' },
      { id: 'release', label: 'Release Time', type: 'slider', defaultValue: 150, min: 20, max: 1000, step: 10, unit: 'ms' },
      AUDIO_BITRATE_PARAM,
    ],
    buildArgs: (p, ext) => {
      const linearThresh = Math.max(0.0005, Math.min(0.9, Math.pow(10, Number(p.threshold) / 20)));
      return buildAudioFilterArgs(`agate=threshold=${linearThresh.toFixed(5)}:attack=${p.attack}:release=${p.release}`, p, ext, 'noise_gated');
    },
  },

  CompressorTool: {
    id: 'compressor',
    title: 'Audio Compressor',
    description: 'Even out loud peaks and quiet dialogue using studio dynamic range compression.',
    params: [
      { id: 'threshold', label: 'Threshold', type: 'slider', defaultValue: -18, min: -40, max: -2, step: 1, unit: 'dB' },
      { id: 'ratio', label: 'Compression Ratio', type: 'slider', defaultValue: 4, min: 1.5, max: 16, step: 0.5, unit: ':1' },
      { id: 'attack', label: 'Attack', type: 'slider', defaultValue: 15, min: 1, max: 100, step: 1, unit: 'ms' },
      { id: 'release', label: 'Release', type: 'slider', defaultValue: 200, min: 30, max: 1000, step: 10, unit: 'ms' },
      { id: 'makeup', label: 'Makeup Gain', type: 'slider', defaultValue: 2, min: 1, max: 8, step: 0.5, unit: '×' },
      AUDIO_BITRATE_PARAM,
    ],
    presets: [
      { label: 'Vocal Leveler', values: { threshold: -18, ratio: 3.5, attack: 10, release: 150, makeup: 2 } },
      { label: 'Podcast Broadcast', values: { threshold: -22, ratio: 5, attack: 8, release: 200, makeup: 2.5 } },
      { label: 'Gentle Master', values: { threshold: -12, ratio: 2, attack: 25, release: 300, makeup: 1.3 } },
    ],
    buildArgs: (p, ext) => {
      const thresh = Math.max(0.001, Math.min(1, Math.pow(10, Number(p.threshold) / 20)));
      const af = `acompressor=threshold=${thresh.toFixed(4)}:ratio=${p.ratio}:attack=${p.attack}:release=${p.release}:makeup=${p.makeup}`;
      return buildAudioFilterArgs(af, p, ext, 'compressed_audio');
    },
  },

  EqualizerTool: {
    id: 'equalizer',
    title: '5-Band Equalizer',
    description: 'Sculpt tone across 5 studio frequency bands (60Hz, 230Hz, 1kHz, 3.5kHz, 12kHz).',
    params: [
      { id: 'b60', label: 'Sub / Bass (60 Hz)', type: 'slider', defaultValue: 0, min: -12, max: 12, step: 1, unit: 'dB' },
      { id: 'b230', label: 'Warmth (230 Hz)', type: 'slider', defaultValue: 0, min: -12, max: 12, step: 1, unit: 'dB' },
      { id: 'b1k', label: 'Midrange (1 kHz)', type: 'slider', defaultValue: 0, min: -12, max: 12, step: 1, unit: 'dB' },
      { id: 'b3k', label: 'Presence (3.5 kHz)', type: 'slider', defaultValue: 0, min: -12, max: 12, step: 1, unit: 'dB' },
      { id: 'b12k', label: 'Brilliance (12 kHz)', type: 'slider', defaultValue: 0, min: -12, max: 12, step: 1, unit: 'dB' },
      AUDIO_BITRATE_PARAM,
    ],
    presets: [
      { label: 'Voice Clarity', values: { b60: -4, b230: -2, b1k: 2, b3k: 4, b12k: 2 } },
      { label: 'Bass & Sparkle (V-Shape)', values: { b60: 6, b230: 2, b1k: -2, b3k: 3, b12k: 5 } },
      { label: 'Warm Radio', values: { b60: 3, b230: 4, b1k: 1, b3k: -1, b12k: -2 } },
    ],
    buildArgs: (p, ext) => {
      const bands = [
        `equalizer=f=60:t=q:w=1.2:g=${p.b60}`,
        `equalizer=f=230:t=q:w=1.2:g=${p.b230}`,
        `equalizer=f=1000:t=q:w=1.2:g=${p.b1k}`,
        `equalizer=f=3500:t=q:w=1.2:g=${p.b3k}`,
        `equalizer=f=12000:t=q:w=1.2:g=${p.b12k}`,
      ];
      return buildAudioFilterArgs(bands.join(','), p, ext, 'eq_audio');
    },
  },

  DeEsserTool: {
    id: 'de-esser',
    title: 'Vocal De-Esser',
    description: 'Tame harsh "S" and "Sh" sibilance (5kHz–9kHz) using targeted bell EQ attenuation without losing voice body.',
    params: [
      { id: 'freq', label: 'Sibilance Frequency', type: 'slider', defaultValue: 6800, min: 4500, max: 9500, step: 200, unit: 'Hz' },
      { id: 'reduction', label: 'Sibilance Cut', type: 'slider', defaultValue: -6, min: -15, max: -1, step: 1, unit: 'dB' },
      { id: 'qWidth', label: 'Band Focus (Q)', type: 'slider', defaultValue: 2.0, min: 0.8, max: 5, step: 0.2 },
      AUDIO_BITRATE_PARAM,
    ],
    presets: [
      { label: 'Male Voice (5.8 kHz)', values: { freq: 5800, reduction: -6, qWidth: 2.0 } },
      { label: 'Female Voice (7.2 kHz)', values: { freq: 7200, reduction: -6, qWidth: 2.2 } },
      { label: 'Heavy Sibilance', values: { freq: 6500, reduction: -11, qWidth: 1.6 } },
    ],
    buildArgs: (p, ext) => {
      const af = `equalizer=f=${p.freq}:t=q:w=${p.qWidth}:g=${p.reduction}`;
      return buildAudioFilterArgs(af, p, ext, 'deessed');
    },
  },

  AudioDelayTool: {
    id: 'audio-delay',
    title: 'Audio Sync / Delay',
    description: 'Shift audio forward or backward in milliseconds to fix lip-sync drift.',
    params: [
      { id: 'delayMs', label: 'Audio Offset (+ delays, - advances)', type: 'slider', defaultValue: 250, min: -2000, max: 2000, step: 25, unit: 'ms' },
      AUDIO_BITRATE_PARAM,
    ],
    buildArgs: (p, ext) => {
      const d = Math.round(Number(p.delayMs) || 0);
      if (d >= 0) {
        return buildAudioFilterArgs(`adelay=${d}|${d}`, p, ext, 'audio_synced');
      }
      const trimSec = (Math.abs(d) / 1000).toFixed(3);
      return buildAudioFilterArgs(`atrim=start=${trimSec},asetpts=PTS-STARTPTS`, p, ext, 'audio_synced');
    },
  },
};
