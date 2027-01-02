import type { FilterToolConfig, ParamRecord, ToolPreset } from '@/components/tools/GenericFilterTool';
import { buildAtempoChain, ensureEven, sanitizeColor } from '@/lib/ffmpegHelpers';
import { sanitizeNumber } from '@/lib/ffmpegSanitize';
import { buildAudioFilterArgs, buildVideoFilterArgs, QUALITY_CRF_PARAM } from './shared';

const ALLOWED_BITRATES = new Set(['128k', '192k', '320k']);
const ALLOWED_FADE_TYPES = new Set(['in', 'out', 'both']);
const ALLOWED_FADE_CURVES = new Set(['tri', 'exp', 'log']);

const AUDIO_BITRATE_QUALITY_MAP: ReadonlyMap<string, string> = new Map([
  ['128k', 'Standard'],
  ['192k', 'High Quality'],
  ['320k', 'Studio Master'],
]);

const LOUDNORM_STANDARD_LABELS: ReadonlyMap<string, string> = new Map([
  ['broadcast', 'Broadcast EBU R128'],
  ['podcast', 'Podcast & Spoken Word'],
  ['streaming', 'YouTube / Spotify Streaming'],
  ['social', 'Loud Social Master'],
]);

const COMPRESSOR_PROFILE_LABELS: ReadonlyMap<string, string> = new Map([
  ['gentle', 'Gentle Master'],
  ['vocal', 'Vocal Leveler'],
  ['podcast', 'Podcast Broadcast'],
  ['limiter', 'Punchy Limiter'],
]);

const EQUALIZER_PROFILE_LABELS: ReadonlyMap<string, string> = new Map([
  ['flat', 'Flat Neutral'],
  ['voice-clarity', 'Voice Clarity'],
  ['v-shape', 'V-Shape Boost'],
  ['warm-radio', 'Warm Radio'],
  ['custom', 'Custom 5-Band EQ'],
]);

const TREBLE_BOOST_PROFILE_LABELS: ReadonlyMap<string, string> = new Map([
  ['tame-harshness', 'Tame Harshness'],
  ['flat', 'Flat Treble'],
  ['sparkle-air', 'Sparkle & Air'],
  ['vocal-presence', 'Vocal Presence'],
  ['podcast-clarity', 'Podcast Clarity'],
]);

const NOISE_GATE_PROFILE_LABELS: ReadonlyMap<string, string> = new Map([
  ['light-room', 'Light Room Hum'],
  ['podcast-voice', 'Podcast Voice'],
  ['heavy-noise', 'Heavy Background Noise'],
  ['aggressive-clean', 'Aggressive Clean'],
]);

const DEESSER_PROFILE_LABELS: ReadonlyMap<string, string> = new Map([
  ['subtle-broadcast', 'Subtle Broadcast'],
  ['male-voice', 'Male Voice'],
  ['female-voice', 'Female Voice'],
  ['heavy-sibilance', 'Heavy Sibilance'],
]);

const VOLUME_NORMALIZE_PROFILE_LABELS: ReadonlyMap<string, string> = new Map([
  ['broadcast', 'Broadcast EBU R128'],
  ['podcast', 'Podcast & Spoken Word'],
  ['streaming', 'YouTube / Streaming'],
  ['social', 'Loud Social Feed'],
]);

const AUDIO_FADE_MODE_LABELS: ReadonlyMap<string, string> = new Map([
  ['in', 'Fade In Only'],
  ['out', 'Fade Out Only'],
  ['both', 'Fade In & Out'],
]);

const AUDIO_FADE_CURVE_LABELS: ReadonlyMap<string, string> = new Map([
  ['tri', 'Linear'],
  ['exp', 'Exponential'],
  ['log', 'Logarithmic'],
]);

const BASS_BOOST_PROFILE_LABELS: ReadonlyMap<string, string> = new Map([
  ['low-cut', 'Low-End Cut'],
  ['warm-podcast', 'Warm Podcast'],
  ['club-punch', 'Club Punch'],
  ['sub-bass', 'Heavy Sub Bass'],
]);

const STEREO_WIDEN_PROFILE_LABELS: ReadonlyMap<string, string> = new Map([
  ['focused-narrow', 'Focused Narrow'],
  ['subtle-room', 'Subtle Room'],
  ['wide-cinema', 'Wide Cinema'],
  ['ultra-wide', 'Ultra Wide'],
]);

const ECHO_PROFILE_LABELS: ReadonlyMap<string, string> = new Map([
  ['slapback', 'Slapback Studio'],
  ['medium-room', 'Medium Room'],
  ['large-hall', 'Large Hall'],
  ['canyon', 'Canyon Repeat'],
]);

const PITCH_SHIFT_PROFILE_LABELS: ReadonlyMap<string, string> = new Map([
  ['original', 'Original Pitch'],
  ['deep-voice', 'Deep Voice'],
  ['warm-baritone', 'Warm Baritone'],
  ['subtle-bright', 'Subtle Bright'],
  ['chipmunk', 'Chipmunk / High'],
]);

const AUDIO_SPEED_PROFILE_LABELS: ReadonlyMap<string, string> = new Map([
  ['original', 'Original Tempo'],
  ['slow', 'Half Speed / Slow'],
  ['podcast-fast', 'Podcast Fast'],
  ['study-lecture', 'Study / Lecture'],
  ['double-fast', 'Double / Fast'],
]);

const AUDIO_DELAY_DIRECTION_LABELS: ReadonlyMap<string, string> = new Map([
  ['none', 'No Offset'],
  ['advance', 'Advance Audio'],
  ['delay', 'Delay Audio'],
]);

const AUDIO_DELAY_PROFILE_LABELS: ReadonlyMap<string, string> = new Map([
  ['original', 'Original Sync'],
  ['fine', 'Fine Lip-Sync'],
  ['bluetooth', 'Bluetooth / Wireless Sync'],
  ['heavy', 'Heavy Drift Correction'],
]);

const AUDIO_VISUALIZER_STYLE_LABELS: ReadonlyMap<string, string> = new Map([
  ['showwaves', 'Animated Waveform (MP4)'],
  ['showfreqs', 'Frequency Spectrum (MP4)'],
  ['showwavespic', 'Static Waveform (PNG)'],
]);

const AUDIO_VISUALIZER_ASPECT_LABELS: ReadonlyMap<string, string> = new Map([
  ['square', 'Square 1:1'],
  ['widescreen', 'Widescreen Bar'],
  ['banner', 'Ultra-Wide Banner'],
]);

const AUDIO_REVERSE_OUTPUT_LABELS: ReadonlyMap<string, string> = new Map([
  ['audio-only', 'Audio Only (MP3)'],
  ['video-audio', 'Video + Reversed Audio'],
]);

function freezeToolPresets(presets: ReadonlyArray<ToolPreset>): ToolPreset[] {
  return Object.freeze(
    presets.map((preset) =>
      Object.freeze({
        ...preset,
        values: Object.freeze({ ...preset.values }),
      }),
    ),
  ) as unknown as ToolPreset[];
}

function safeBitrate(val: unknown): string {
  const s = String(val ?? '192k');
  return ALLOWED_BITRATES.has(s) ? s : '192k';
}

function safeAudioArgs(af: string, p: ParamRecord, ext: string, prefix: string) {
  return buildAudioFilterArgs(af, { ...p, bitrate: safeBitrate(p.bitrate) }, ext, prefix);
}

const AUDIO_BITRATE_PARAM = {
  id: 'bitrate',
  label: 'Audio Bitrate (higher = cleaner sound, 192 kbps recommended)',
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
      { id: 'target', label: 'Target Loudness (LUFS — -14 for YouTube/TikTok)', type: 'slider', defaultValue: -14, min: -24, max: -8, step: 1, unit: 'LUFS' },
      { id: 'truePeak', label: 'True Peak Ceiling (dBTP — prevents clipping)', type: 'slider', defaultValue: -1.5, min: -3, max: -0.5, step: 0.5, unit: 'dBTP' },
      AUDIO_BITRATE_PARAM,
    ],
    presets: freezeToolPresets([
      {
        label: 'YouTube (-14 LUFS)',
        description:
          'Balanced -14 LUFS streaming loudness target with -1.5 dBTP true-peak headroom tuned for YouTube, TikTok, and Spotify.',
        values: { target: -14, truePeak: -1.5 },
      },
      {
        label: 'Podcast (-16 LUFS)',
        description:
          'Spoken-word -16 LUFS master loudness with -1.5 dBTP peak protection for Apple Podcasts, narration, and long-form interviews.',
        values: { target: -16, truePeak: -1.5 },
      },
      {
        label: 'Broadcast (-23 LUFS)',
        description:
          'Strict EBU R128 broadcast television target at -23 LUFS integrated loudness with conservative -2.0 dBTP true-peak ceiling.',
        values: { target: -23, truePeak: -2 },
      },
      {
        label: 'Loud Social (-11 LUFS)',
        description:
          'High-impact -11 LUFS mobile feed loudness with -1.0 dBTP ceiling so short-form Reels and Shorts cut through noisy environments.',
        values: { target: -11, truePeak: -1 },
      },
    ]),
    getLiveStatus: (p) => {
      const target = sanitizeNumber(p.target, -14, -24, -8);
      const truePeak = sanitizeNumber(p.truePeak, -1.5, -3, -0.5);
      const bitrate = safeBitrate(p.bitrate);
      const profileKey =
        target <= -22
          ? 'broadcast'
          : target <= -16
            ? 'podcast'
            : target <= -13
              ? 'streaming'
              : 'social';
      const profile = VOLUME_NORMALIZE_PROFILE_LABELS.get(profileKey) ?? 'YouTube / Streaming';
      const qualityLabel = AUDIO_BITRATE_QUALITY_MAP.get(bitrate) ?? 'High Quality';
      return `Target: ${target} LUFS (${profile}) · True Peak: ${truePeak} dBTP · Audio: ${bitrate} (${qualityLabel}, video stream copied)`;
    },
    buildArgs: (p, ext) => {
      const target = sanitizeNumber(p.target, -14, -24, -8);
      const truePeak = sanitizeNumber(p.truePeak, -1.5, -3, -0.5);
      return safeAudioArgs(`loudnorm=I=${target}:TP=${truePeak}:LRA=11`, p, ext, 'normalized');
    },
  },

  LoudnormTool: {
    id: 'loudnorm',
    title: 'Loudness Normalize (EBU R128)',
    description: 'Broadcast-compliant EBU R128 loudness normalization with configurable LUFS, True Peak, and LRA.',
    params: [
      { id: 'target', label: 'Integrated Loudness (LUFS — -16 Podcast, -23 Broadcast)', type: 'slider', defaultValue: -16, min: -28, max: -9, step: 1, unit: 'LUFS' },
      { id: 'tp', label: 'Max True Peak (dBTP — prevents clipping)', type: 'slider', defaultValue: -1.5, min: -4, max: -0.5, step: 0.5, unit: 'dB' },
      { id: 'lra', label: 'Loudness Range (LRA)', type: 'slider', defaultValue: 11, min: 4, max: 20, step: 1, unit: 'LU' },
      AUDIO_BITRATE_PARAM,
    ],
    presets: freezeToolPresets([
      {
        label: 'YouTube / Spotify (-14 LUFS)',
        description:
          'Balanced -14 LUFS streaming target with -1.0 dBTP true-peak ceiling and 9 LU loudness range for YouTube and Spotify.',
        values: { target: -14, tp: -1, lra: 9 },
      },
      {
        label: 'Podcast (-16 LUFS)',
        description:
          'Broadcast-clean -16 LUFS spoken-word loudness with -1.5 dBTP headroom and natural 11 LU dynamic range for Apple Podcasts.',
        values: { target: -16, tp: -1.5, lra: 11 },
      },
      {
        label: 'Broadcast EBU R128 (-23 LUFS)',
        description:
          'Strict EBU R128 / ITU-R BS.1770 television standard at -23 LUFS integrated loudness, -1.0 dBTP ceiling, and 11 LU range.',
        values: { target: -23, tp: -1, lra: 11 },
      },
      {
        label: 'Loud Social (-11 LUFS · -1 dBTP)',
        description:
          'High-impact -11 LUFS social feed master with tight 8 LU dynamic range and -1.0 dBTP true-peak limiting for Reels and Shorts.',
        values: { target: -11, tp: -1, lra: 8 },
      },
    ]),
    getLiveStatus: (p) => {
      const target = sanitizeNumber(p.target, -16, -28, -9);
      const tp = sanitizeNumber(p.tp, -1.5, -4, -0.5);
      const lra = sanitizeNumber(p.lra, 11, 4, 20);
      const bitrate = safeBitrate(p.bitrate);
      const standardKey =
        target <= -22
          ? 'broadcast'
          : target <= -16
            ? 'podcast'
            : target <= -13
              ? 'streaming'
              : 'social';
      const standardLabel = LOUDNORM_STANDARD_LABELS.get(standardKey) ?? 'Broadcast EBU R128';
      const qualityLabel = AUDIO_BITRATE_QUALITY_MAP.get(bitrate) ?? 'High Quality';
      const tpGuard = tp <= -1 ? 'True-Peak Safe' : 'Hot Ceiling';
      return `EBU R128 Target: ${target} LUFS (${standardLabel}) · True Peak: ${tp} dBTP (${tpGuard}) · LRA: ${lra} LU · Audio: ${bitrate} (${qualityLabel})`;
    },
    buildArgs: (p, ext) => {
      const target = sanitizeNumber(p.target, -16, -28, -9);
      const tp = sanitizeNumber(p.tp, -1.5, -4, -0.5);
      const lra = sanitizeNumber(p.lra, 11, 4, 20);
      return safeAudioArgs(`loudnorm=I=${target}:TP=${tp}:LRA=${lra}`, p, ext, 'loudnorm');
    },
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
      { id: 'duration', label: 'Fade Duration', type: 'slider', defaultValue: 2, min: 0.2, max: 10, step: 0.1, unit: 's' },
      { id: 'curve', label: 'Fade Curve', type: 'select', defaultValue: 'tri', options: [
        { label: 'Linear (Smooth)', value: 'tri' },
        { label: 'Exponential (Natural)', value: 'exp' },
        { label: 'Logarithmic (Fast)', value: 'log' },
      ] },
      AUDIO_BITRATE_PARAM,
    ],
    presets: freezeToolPresets([
      {
        label: 'Quick 0.5s',
        description:
          'Crisp 0.5-second linear fade-in and fade-out ramp that eliminates hard edit clicks without delaying dialogue starts.',
        values: { type: 'both', duration: 0.5, curve: 'tri' },
      },
      {
        label: 'Smooth 1.5s',
        description:
          'Natural 1.5-second exponential fade-in and fade-out curve ideal for podcast intros, tutorials, and YouTube B-roll beds.',
        values: { type: 'both', duration: 1.5, curve: 'exp' },
      },
      {
        label: 'Cinematic 3s',
        description:
          'Gradual 3.0-second exponential swell and tail fade tailored for film trailers, documentary scenes, and ambient soundscapes.',
        values: { type: 'both', duration: 3, curve: 'exp' },
      },
      {
        label: 'Fade Out Only',
        description:
          'Clean 2.0-second logarithmic outro fade leaving the opening transient untouched while smoothly resolving the ending.',
        values: { type: 'out', duration: 2, curve: 'log' },
      },
    ]),
    getLiveStatus: (p, ctx) => {
      const d = sanitizeNumber(p.duration, 2, 0.2, 10);
      const fadeType = ALLOWED_FADE_TYPES.has(String(p.type)) ? String(p.type) : 'both';
      const curve = ALLOWED_FADE_CURVES.has(String(p.curve)) ? String(p.curve) : 'tri';
      const modeLabel = AUDIO_FADE_MODE_LABELS.get(fadeType) ?? 'Fade In & Out';
      const curveLabel = AUDIO_FADE_CURVE_LABELS.get(curve) ?? 'Linear';
      const bitrate = safeBitrate(p.bitrate);
      const qualityLabel = AUDIO_BITRATE_QUALITY_MAP.get(bitrate) ?? 'High Quality';
      const durationNote = ctx?.duration && ctx.duration > 0 ? ` · Clip: ${ctx.duration.toFixed(1)}s` : '';
      return `${modeLabel} · ${d}s (${curveLabel} curve)${durationNote} · Audio: ${bitrate} (${qualityLabel})`;
    },
    buildArgs: (p, ext, ctx) => {
      const d = sanitizeNumber(p.duration, 2, 0.2, 10);
      const fadeType = ALLOWED_FADE_TYPES.has(String(p.type)) ? String(p.type) : 'both';
      const curve = ALLOWED_FADE_CURVES.has(String(p.curve)) ? String(p.curve) : 'tri';
      const total = ctx?.duration && ctx.duration > 0 ? ctx.duration : Math.max(d * 2, 10);
      const outSt = Math.max(0, Number((total - d).toFixed(2)));
      const parts: string[] = [];
      if (fadeType === 'in' || fadeType === 'both') parts.push(`afade=t=in:st=0:d=${d}:curve=${curve}`);
      if (fadeType === 'out' || fadeType === 'both') parts.push(`afade=t=out:st=${outSt}:d=${d}:curve=${curve}`);
      return safeAudioArgs(parts.join(','), p, ext, 'audio_faded');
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
    presets: freezeToolPresets([
      {
        label: 'Warm Podcast (+4 dB)',
        description:
          'Subtle +4 dB low-shelf warmth centered at 110 Hz that enriches thin spoken-word microphones without muddying dialogue.',
        values: { gain: 4, freq: 110 },
      },
      {
        label: 'Punchy Music (+8 dB)',
        description:
          'Balanced +8 dB bass shelf at 100 Hz adding tight kick-drum weight and musical low-end body for vlogs and music videos.',
        values: { gain: 8, freq: 100 },
      },
      {
        label: 'Club Punch (+10 dB)',
        description:
          'Energetic +10 dB dancefloor low-end lift at 90 Hz designed for EDM edits, sports highlights, and high-impact reels.',
        values: { gain: 10, freq: 90 },
      },
      {
        label: 'Sub Bass (+14 dB)',
        description:
          'Deep +14 dB sub-octave rumble focused at 65 Hz delivering cinema-trailer and subwoofer chest thump while copying video.',
        values: { gain: 14, freq: 65 },
      },
    ]),
    getLiveStatus: (p) => {
      const gain = sanitizeNumber(p.gain, 8, -12, 20);
      const freq = sanitizeNumber(p.freq, 100, 40, 250);
      const bitrate = safeBitrate(p.bitrate);
      const sign = gain > 0 ? `+${gain}` : `${gain}`;
      const profileKey =
        gain <= 0
          ? 'low-cut'
          : gain <= 5
            ? 'warm-podcast'
            : gain <= 11
              ? 'club-punch'
              : 'sub-bass';
      const profile = BASS_BOOST_PROFILE_LABELS.get(profileKey) ?? 'Club Punch';
      const qualityLabel = AUDIO_BITRATE_QUALITY_MAP.get(bitrate) ?? 'High Quality';
      return `Bass: ${sign} dB at ${freq} Hz (${profile}) · Audio: ${bitrate} (${qualityLabel}, video stream copied)`;
    },
    buildArgs: (p, ext) => {
      const gain = sanitizeNumber(p.gain, 8, -12, 20);
      const freq = sanitizeNumber(p.freq, 100, 40, 250);
      return safeAudioArgs(`bass=g=${gain}:f=${freq}:w=0.6`, p, ext, 'bass_boost');
    },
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
    presets: freezeToolPresets([
      {
        label: 'Vocal Presence (+5 dB)',
        description:
          'Focused +5 dB presence shelf at 3.5 kHz that brings muffled consonants and speaking voices forward over background beds.',
        values: { gain: 5, freq: 3500 },
      },
      {
        label: 'Podcast Clarity (+4 dB)',
        description:
          'Clean +4 dB upper-midrange lift at 4.5 kHz restoring studio condenser crispness to lapel mics and remote interviews.',
        values: { gain: 4, freq: 4500 },
      },
      {
        label: 'Sparkle & Air (+8 dB)',
        description:
          'Silky +8 dB high-frequency air shelf at 6 kHz adding acoustic shimmer, cymbal sheen, and hi-fi sheen to music mixes.',
        values: { gain: 8, freq: 6000 },
      },
      {
        label: 'Tame Harshness (-5 dB)',
        description:
          'Gentle -5 dB high-shelf attenuation at 5 kHz smoothing piercing sibilance, brittle room reflections, and tinny phone mics.',
        values: { gain: -5, freq: 5000 },
      },
    ]),
    getLiveStatus: (p) => {
      const gain = sanitizeNumber(p.gain, 6, -12, 18);
      const freq = sanitizeNumber(p.freq, 4000, 2000, 10000);
      const bitrate = safeBitrate(p.bitrate);
      const sign = gain > 0 ? `+${gain}` : `${gain}`;
      const profileKey =
        gain < 0
          ? 'tame-harshness'
          : gain === 0
            ? 'flat'
            : freq >= 5500
              ? 'sparkle-air'
              : freq <= 3750
                ? 'vocal-presence'
                : 'podcast-clarity';
      const profile = TREBLE_BOOST_PROFILE_LABELS.get(profileKey) ?? 'Podcast Clarity';
      const qualityLabel = AUDIO_BITRATE_QUALITY_MAP.get(bitrate) ?? 'High Quality';
      return `Treble: ${sign} dB at ${(freq / 1000).toFixed(2).replace(/\.00$/, '')} kHz (${profile}) · Audio: ${bitrate} (${qualityLabel}, video stream copied)`;
    },
    buildArgs: (p, ext) => {
      const gain = sanitizeNumber(p.gain, 6, -12, 18);
      const freq = sanitizeNumber(p.freq, 4000, 2000, 10000);
      return safeAudioArgs(`treble=g=${gain}:f=${freq}:w=0.6`, p, ext, 'treble_boost');
    },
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
    presets: freezeToolPresets([
      {
        label: 'Slapback Studio',
        description:
          'Tight 120 ms vintage rockabilly and vocal-booth slapback delay with controlled 35% decay and 85% output blend.',
        values: { delay: 120, decay: 0.35, outGain: 0.85 },
      },
      {
        label: 'Medium Room',
        description:
          'Natural 250 ms studio live-room reflection with 45% echo tail decay for dialogue depth and acoustic guitar ambience.',
        values: { delay: 250, decay: 0.45, outGain: 0.85 },
      },
      {
        label: 'Large Hall',
        description:
          'Expansive 450 ms concert-hall spatial echo with lush 55% decay tail tailored for cinematic trailers and choirs.',
        values: { delay: 450, decay: 0.55, outGain: 0.85 },
      },
      {
        label: 'Canyon Repeat',
        description:
          'Dramatic 900 ms wide canyon repeat echo with long 70% feedback decay and 90% wet projection for atmospheric sound design.',
        values: { delay: 900, decay: 0.7, outGain: 0.9 },
      },
    ]),
    getLiveStatus: (p) => {
      const delay = Math.round(sanitizeNumber(p.delay, 350, 50, 1500));
      const decay = sanitizeNumber(p.decay, 0.45, 0.1, 0.9);
      const outGain = sanitizeNumber(p.outGain, 0.85, 0.3, 1);
      const bitrate = safeBitrate(p.bitrate);
      const profileKey =
        delay <= 175
          ? 'slapback'
          : delay <= 325
            ? 'medium-room'
            : delay <= 650
              ? 'large-hall'
              : 'canyon';
      const profile = ECHO_PROFILE_LABELS.get(profileKey) ?? 'Large Hall';
      const qualityLabel = AUDIO_BITRATE_QUALITY_MAP.get(bitrate) ?? 'High Quality';
      return `Echo: ${delay} ms (${profile}) · Decay: ${Math.round(decay * 100)}% · Output Mix: ${Math.round(outGain * 100)}% · Audio: ${bitrate} (${qualityLabel})`;
    },
    buildArgs: (p, ext) => {
      const delay = Math.round(sanitizeNumber(p.delay, 350, 50, 1500));
      const decay = sanitizeNumber(p.decay, 0.45, 0.1, 0.9);
      const outGain = sanitizeNumber(p.outGain, 0.85, 0.3, 1);
      return safeAudioArgs(`aecho=0.8:${outGain}:${delay}:${decay}`, p, ext, 'echo');
    },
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
    presets: freezeToolPresets([
      {
        label: 'Podcast Waveform (16:9)',
        description:
          'Widescreen 1280×400 animated cobalt waveform bar tailored for YouTube podcasts, voiceovers, and audiogram video embeds.',
        values: { mode: 'showwaves', width: 1280, height: 400, color: '#3b82f6' },
      },
      {
        label: 'Music Spectrum (1080p)',
        description:
          'Full-HD 1920×600 logarithmic frequency-spectrum analyzer in vivid magenta built for electronic tracks, beats, and DJ sets.',
        values: { mode: 'showfreqs', width: 1920, height: 600, color: '#ec4899' },
      },
      {
        label: 'Square Social Wave',
        description:
          'Square 1080×1080 emerald animated waveform formatted for Instagram, LinkedIn, and TikTok audiogram teasers with audio.',
        values: { mode: 'showwaves', width: 1080, height: 1080, color: '#10b981' },
      },
      {
        label: 'Static Waveform PNG',
        description:
          'High-resolution 1600×320 amber waveform banner exported as a single transparent-ready PNG for thumbnails and show notes.',
        values: { mode: 'showwavespic', width: 1600, height: 320, color: '#f59e0b' },
      },
    ]),
    getLiveStatus: (p) => {
      const mode = p.mode === 'showfreqs' || p.mode === 'showwavespic' ? p.mode : 'showwaves';
      const w = ensureEven(sanitizeNumber(p.width, 1280, 320, 1920), 320);
      const h = ensureEven(sanitizeNumber(p.height, 400, 120, 1080), 120);
      const rawColor = String(p.color ?? '#3b82f6').trim();
      const colorLabel = /^#[0-9a-fA-F]{6}$/.test(rawColor) ? rawColor.toLowerCase() : '#3b82f6';
      const styleLabel =
        AUDIO_VISUALIZER_STYLE_LABELS.get(mode) ?? 'Animated Waveform (MP4)';
      const aspectRatio = w / Math.max(1, h);
      const aspectKey =
        Math.abs(aspectRatio - 1) <= 0.15
          ? 'square'
          : aspectRatio >= 3.5
            ? 'banner'
            : 'widescreen';
      const aspectLabel = AUDIO_VISUALIZER_ASPECT_LABELS.get(aspectKey) ?? 'Widescreen Bar';
      return `Style: ${styleLabel} · ${w}×${h}px (${aspectLabel}) · Color: ${colorLabel}`;
    },
    buildArgs: (p, ext) => {
      const w = ensureEven(sanitizeNumber(p.width, 1280, 320, 1920), 320);
      const h = ensureEven(sanitizeNumber(p.height, 400, 120, 1080), 120);
      const col = sanitizeColor(String(p.color), '0x3b82f6');
      if (p.mode === 'showwavespic') {
        return {
          args: ['-i', 'input', '-filter_complex', `[0:a]showwavespic=s=${w}x${h}:colors=${col}`, '-frames:v', '1', '-y', 'waveform.png'],
          outputFileName: 'waveform.png',
        };
      }
      const filter = p.mode === 'showfreqs'
        ? `[0:a]showfreqs=s=${w}x${h}:mode=bar:fscale=log:colors=${col},format=yuv420p,setsar=1[v]`
        : `[0:a]showwaves=s=${w}x${h}:mode=cline:colors=${col},format=yuv420p,setsar=1[v]`;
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
    presets: freezeToolPresets([
      {
        label: '0.5× Half Speed',
        description:
          'Smooth 0.5× slow-motion audio playback with chained atempo pitch preservation for music transcription and language study.',
        values: { tempo: 0.5 },
      },
      {
        label: '1.25× Podcast Fast',
        description:
          'Natural 1.25× brisk spoken-word tempo that trims 20% off long podcasts and interviews without chipmunk vocal distortion.',
        values: { tempo: 1.25 },
      },
      {
        label: '1.5× Study / Lecture',
        description:
          'Focused 1.5× lecture and audiobook speedup preserving crisp consonant intelligibility while copying video streams untouched.',
        values: { tempo: 1.5 },
      },
      {
        label: '2× Double',
        description:
          'Rapid 2.0× double-time review tempo for skimming long webinars, meetings, and voice memos with original vocal pitch intact.',
        values: { tempo: 2 },
      },
    ]),
    getLiveStatus: (p, ctx) => {
      const tempo = sanitizeNumber(p.tempo, 1.25, 0.25, 4);
      const bitrate = safeBitrate(p.bitrate);
      const tempoLabel = `${Number(tempo.toFixed(2))}×`;
      const profileKey =
        Math.abs(tempo - 1) < 0.01
          ? 'original'
          : tempo < 1
            ? 'slow'
            : tempo <= 1.35
              ? 'podcast-fast'
              : tempo <= 1.75
                ? 'study-lecture'
                : 'double-fast';
      const profile = AUDIO_SPEED_PROFILE_LABELS.get(profileKey) ?? 'Podcast Fast';
      const qualityLabel = AUDIO_BITRATE_QUALITY_MAP.get(bitrate) ?? 'High Quality';
      const durationNote =
        ctx?.duration && ctx.duration > 0
          ? ` · Output: ~${(ctx.duration / tempo).toFixed(1)}s (from ${ctx.duration.toFixed(1)}s)`
          : '';
      return `Tempo: ${tempoLabel} (${profile}) · Pitch Preserved${durationNote} · Audio: ${bitrate} (${qualityLabel}, video stream copied)`;
    },
    buildArgs: (p, ext) => {
      const tempo = sanitizeNumber(p.tempo, 1.25, 0.25, 4);
      return safeAudioArgs(buildAtempoChain(tempo), p, ext, 'audio_speed');
    },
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
    presets: freezeToolPresets([
      {
        label: 'Deep Voice (-5 st)',
        description:
          'Drops dialogue five semitones for dramatic narration, anonymous voice disguise, or trailer voiceovers while preserving exact clip duration.',
        values: { semitones: -5 },
      },
      {
        label: 'Warm Baritone (-2 st)',
        description:
          'Subtle two-semitone downward shift that adds chest resonance and broadcast warmth to thin lavalier or smartphone vocal recordings.',
        values: { semitones: -2 },
      },
      {
        label: 'Subtle Bright (+2 st)',
        description:
          'Gentle two-semitone upward lift for upbeat social hooks, backing vocal harmonies, and brighter instrument key matching.',
        values: { semitones: 2 },
      },
      {
        label: 'Chipmunk (+7 st)',
        description:
          'High-energy seven-semitone upward pitch shift for comedic skits, animated characters, and stylized sound-design accents.',
        values: { semitones: 7 },
      },
    ]),
    getLiveStatus: (p) => {
      const semi = Math.round(sanitizeNumber(p.semitones, 3, -12, 12));
      const sr = String(p.sampleRate) === '48000' ? 48000 : 44100;
      const bitrate = safeBitrate(p.bitrate);
      const sign = semi > 0 ? '+' : '';
      const srLabel = sr === 48000 ? '48 kHz' : '44.1 kHz';
      const profileKey =
        semi === 0
          ? 'original'
          : semi <= -4
            ? 'deep-voice'
            : semi < 0
              ? 'warm-baritone'
              : semi <= 3
                ? 'subtle-bright'
                : 'chipmunk';
      const profile = PITCH_SHIFT_PROFILE_LABELS.get(profileKey) ?? 'Subtle Bright';
      const qualityLabel = AUDIO_BITRATE_QUALITY_MAP.get(bitrate) ?? 'High Quality';
      return `Pitch: ${sign}${semi} semitones (${profile}) · Sample Rate: ${srLabel} · Audio: ${bitrate} (${qualityLabel}, duration preserved)`;
    },
    buildArgs: (p, ext) => {
      const semi = sanitizeNumber(p.semitones, 3, -12, 12);
      const sr = String(p.sampleRate) === '48000' ? 48000 : 44100;
      const factor = Math.pow(2, semi / 12);
      const newRate = Math.round(sr * factor);
      const tempoFix = buildAtempoChain(1 / factor);
      const af = `asetrate=${newRate},${tempoFix},aresample=${sr}`;
      return safeAudioArgs(af, p, ext, 'pitch_shifted');
    },
  },

  StereoWidenTool: {
    id: 'stereo-widen',
    title: 'Stereo Widener',
    description: 'Expand or narrow the stereo soundstage using mid/side stereo processing and left/right balance.',
    params: [
      { id: 'width', label: 'Stereo Width', type: 'slider', defaultValue: 1.6, min: 0.2, max: 3, step: 0.1, unit: '×' },
      { id: 'balance', label: 'Left/Right Balance', type: 'slider', defaultValue: 0, min: -0.5, max: 0.5, step: 0.05 },
      AUDIO_BITRATE_PARAM,
    ],
    presets: freezeToolPresets([
      {
        label: 'Subtle Room (1.3×)',
        description:
          'Natural 1.3× stereo expansion that opens acoustic room ambience and podcast intro beds while keeping center dialogue mono-safe.',
        values: { width: 1.3, balance: 0 },
      },
      {
        label: 'Wide Cinema (1.8×)',
        description:
          'Balanced 1.8× theatrical soundstage widening ideal for travel vlogs, film scores, and widescreen YouTube storytelling.',
        values: { width: 1.8, balance: 0 },
      },
      {
        label: 'Ultra Wide (2.4×)',
        description:
          'Expansive 2.4× side-channel lift pushing synths, crowd ambience, and electronic music beds wide to the outer headphone field.',
        values: { width: 2.4, balance: 0 },
      },
      {
        label: 'Focused Narrow (0.5×)',
        description:
          'Tightens overly wide or phase-heavy stereo stems down to 0.5× width for centered vocal clarity and broadcast mono compatibility.',
        values: { width: 0.5, balance: 0 },
      },
    ]),
    getLiveStatus: (p) => {
      const width = sanitizeNumber(p.width, 1.6, 0.2, 3);
      const balance = sanitizeNumber(p.balance, 0, -0.5, 0.5);
      const bitrate = safeBitrate(p.bitrate);
      const profileKey =
        width <= 0.7
          ? 'focused-narrow'
          : width <= 1.45
            ? 'subtle-room'
            : width <= 2.1
              ? 'wide-cinema'
              : 'ultra-wide';
      const profile = STEREO_WIDEN_PROFILE_LABELS.get(profileKey) ?? 'Wide Cinema';
      const qualityLabel = AUDIO_BITRATE_QUALITY_MAP.get(bitrate) ?? 'High Quality';
      const balanceLabel =
        Math.abs(balance) < 0.01
          ? 'Center'
          : balance < 0
            ? `Left ${Math.round(Math.abs(balance) * 100)}%`
            : `Right ${Math.round(balance * 100)}%`;
      return `Stereo Width: ${width.toFixed(1)}× (${profile}) · Balance: ${balanceLabel} · Audio: ${bitrate} (${qualityLabel}, video stream copied)`;
    },
    buildArgs: (p, ext) => {
      const width = sanitizeNumber(p.width, 1.6, 0.2, 3);
      const balance = sanitizeNumber(p.balance, 0, -0.5, 0.5);
      const filters = [`extrastereo=m=${width}`];
      if (Math.abs(balance) >= 0.01) {
        const leftGain = Math.min(1, 1 - balance).toFixed(2);
        const rightGain = Math.min(1, 1 + balance).toFixed(2);
        filters.push(`pan=stereo|c0=${leftGain}*c0|c1=${rightGain}*c1`);
      }
      return safeAudioArgs(filters.join(','), p, ext, 'stereo_wide');
    },
  },

  AudioReverseTool: {
    id: 'audio-reverse',
    title: 'Audio Reverse',
    description: 'Reverse the audio track backwards while keeping video untouched or exporting reversed MP3.',
    params: [
      { id: 'exportAudioOnly', label: 'Export Audio Only (MP3)', type: 'toggle', defaultValue: false },
      AUDIO_BITRATE_PARAM,
    ],
    presets: freezeToolPresets([
      {
        label: 'Video + Reversed (192k)',
        description:
          'Reverses the full audio track at 192k AAC while stream-copying video untouched for creative transitions, horror stingers, and reverse sound design.',
        values: { exportAudioOnly: false, bitrate: '192k' },
      },
      {
        label: 'Video + Studio (320k)',
        description:
          'Exports reversed 320k studio-grade audio muxed onto the original video stream with zero video re-encoding for broadcast and film post-production.',
        values: { exportAudioOnly: false, bitrate: '320k' },
      },
      {
        label: 'Reversed MP3 (128k)',
        description:
          'Extracts a lightweight 128k reversed MP3 audio file ideal for quick voice-memo playback, social sound effects, and compact messaging shares.',
        values: { exportAudioOnly: true, bitrate: '128k' },
      },
      {
        label: 'Reversed MP3 (320k)',
        description:
          'Renders a maximum-fidelity 320k reversed MP3 stem tailored for music producers, DJ risers, cymbal swells, and sample-pack sound design.',
        values: { exportAudioOnly: true, bitrate: '320k' },
      },
    ]),
    getLiveStatus: (p) => {
      const audioOnly = Boolean(p.exportAudioOnly);
      const bitrate = safeBitrate(p.bitrate);
      const modeKey = audioOnly ? 'audio-only' : 'video-audio';
      const modeLabel = AUDIO_REVERSE_OUTPUT_LABELS.get(modeKey) ?? 'Video + Reversed Audio';
      const qualityLabel = AUDIO_BITRATE_QUALITY_MAP.get(bitrate) ?? 'High Quality';
      return `Output: ${modeLabel} · Filter: areverse · Audio: ${bitrate} (${qualityLabel})`;
    },
    buildArgs: (p, ext) => {
      if (p.exportAudioOnly) {
        return {
          args: ['-i', 'input', '-vn', '-af', 'areverse', '-c:a', 'libmp3lame', '-b:a', safeBitrate(p.bitrate), '-y', 'reversed_audio.mp3'],
          outputFileName: 'reversed_audio.mp3',
        };
      }
      return safeAudioArgs('areverse', p, ext, 'audio_reversed');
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
    presets: freezeToolPresets([
      {
        label: 'Light Room Hum',
        description:
          'Gentle -45 dB gate with smooth 15 ms attack and 250 ms release that mutes quiet HVAC hum and mic preamp hiss without clipping soft breaths.',
        values: { threshold: -45, attack: 15, release: 250 },
      },
      {
        label: 'Podcast Voice',
        description:
          'Balanced -35 dB spoken-word gate with 10 ms attack and 150 ms release tailored for studio podcasts, narration, and multi-host interviews.',
        values: { threshold: -35, attack: 10, release: 150 },
      },
      {
        label: 'Heavy Background Noise',
        description:
          'Firm -26 dB threshold with crisp 6 ms attack and 110 ms release built to clamp keyboard clatter, PC fans, and café chatter between sentences.',
        values: { threshold: -26, attack: 6, release: 110 },
      },
      {
        label: 'Aggressive Clean',
        description:
          'Tight -18 dB broadcast gate with ultra-fast 4 ms attack and 80 ms release for noisy field recordings, trade-show booths, and loud live streams.',
        values: { threshold: -18, attack: 4, release: 80 },
      },
    ]),
    getLiveStatus: (p) => {
      const threshDb = sanitizeNumber(p.threshold, -35, -60, -10);
      const attack = sanitizeNumber(p.attack, 10, 1, 100);
      const release = sanitizeNumber(p.release, 150, 20, 1000);
      const bitrate = safeBitrate(p.bitrate);
      const profileKey =
        threshDb <= -42
          ? 'light-room'
          : threshDb <= -32
            ? 'podcast-voice'
            : threshDb <= -22
              ? 'heavy-noise'
              : 'aggressive-clean';
      const profile = NOISE_GATE_PROFILE_LABELS.get(profileKey) ?? 'Podcast Voice';
      const qualityLabel = AUDIO_BITRATE_QUALITY_MAP.get(bitrate) ?? 'High Quality';
      return `Gate Threshold: ${threshDb} dB (${profile}) · Attack: ${attack} ms · Release: ${release} ms · Audio: ${bitrate} (${qualityLabel})`;
    },
    buildArgs: (p, ext) => {
      const threshDb = sanitizeNumber(p.threshold, -35, -60, -10);
      const attack = sanitizeNumber(p.attack, 10, 1, 100);
      const release = sanitizeNumber(p.release, 150, 20, 1000);
      const linearThresh = Math.max(0.0005, Math.min(0.9, Math.pow(10, threshDb / 20)));
      return safeAudioArgs(`agate=threshold=${linearThresh.toFixed(5)}:attack=${attack}:release=${release}`, p, ext, 'noise_gated');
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
    presets: freezeToolPresets([
      {
        label: 'Vocal Leveler',
        description:
          'Balanced 3.5:1 compression at -18 dB threshold with 10 ms attack and 2× makeup gain to smooth everyday narration and talking-head dialogue.',
        values: { threshold: -18, ratio: 3.5, attack: 10, release: 150, makeup: 2 },
      },
      {
        label: 'Podcast Broadcast',
        description:
          'Tighter 5:1 broadcast voice leveling at -22 dB threshold with 8 ms attack and 2.5× makeup for consistent multi-speaker podcast episodes.',
        values: { threshold: -22, ratio: 5, attack: 8, release: 200, makeup: 2.5 },
      },
      {
        label: 'Gentle Master',
        description:
          'Transparent 2:1 mix-bus glue at -12 dB threshold with slow 25 ms attack and 300 ms release that preserves natural musical transients.',
        values: { threshold: -12, ratio: 2, attack: 25, release: 300, makeup: 1.5 },
      },
      {
        label: 'Punchy Limiter',
        description:
          'Aggressive 8:1 peak control at -24 dB threshold with fast 5 ms attack and 3× makeup gain to tame loud spikes in gaming or action clips.',
        values: { threshold: -24, ratio: 8, attack: 5, release: 120, makeup: 3 },
      },
    ]),
    getLiveStatus: (p) => {
      const threshDb = sanitizeNumber(p.threshold, -18, -40, -2);
      const ratio = sanitizeNumber(p.ratio, 4, 1.5, 16);
      const attack = sanitizeNumber(p.attack, 15, 1, 100);
      const release = sanitizeNumber(p.release, 200, 30, 1000);
      const makeup = sanitizeNumber(p.makeup, 2, 1, 8);
      const bitrate = safeBitrate(p.bitrate);
      const profileKey =
        ratio <= 2.5
          ? 'gentle'
          : ratio <= 4
            ? 'vocal'
            : ratio <= 6.5
              ? 'podcast'
              : 'limiter';
      const profile = COMPRESSOR_PROFILE_LABELS.get(profileKey) ?? 'Vocal Leveler';
      const qualityLabel = AUDIO_BITRATE_QUALITY_MAP.get(bitrate) ?? 'High Quality';
      return `Threshold: ${threshDb} dB · Ratio: ${ratio}:1 (${profile}) · Attack: ${attack} ms · Release: ${release} ms · Makeup: ${makeup}× · Audio: ${bitrate} (${qualityLabel})`;
    },
    buildArgs: (p, ext) => {
      const threshDb = sanitizeNumber(p.threshold, -18, -40, -2);
      const ratio = sanitizeNumber(p.ratio, 4, 1.5, 16);
      const attack = sanitizeNumber(p.attack, 15, 1, 100);
      const release = sanitizeNumber(p.release, 200, 30, 1000);
      const makeup = sanitizeNumber(p.makeup, 2, 1, 8);
      const thresh = Math.max(0.001, Math.min(1, Math.pow(10, threshDb / 20)));
      const af = `acompressor=threshold=${thresh.toFixed(4)}:ratio=${ratio}:attack=${attack}:release=${release}:makeup=${makeup}`;
      return safeAudioArgs(af, p, ext, 'compressed_audio');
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
    presets: freezeToolPresets([
      {
        label: 'Voice Clarity',
        description:
          'Cuts muddy 60 Hz rumble and 230 Hz boxiness while boosting 1 kHz–3.5 kHz vocal presence for crisp, intelligible speech and interviews.',
        values: { b60: -4, b230: -2, b1k: 2, b3k: 4, b12k: 2 },
      },
      {
        label: 'Bass & Sparkle (V-Shape)',
        description:
          'Classic energetic V-curve adding deep +6 dB sub-bass weight and +5 dB 12 kHz air with a gentle -2 dB midrange scoop for music and trailers.',
        values: { b60: 6, b230: 2, b1k: -2, b3k: 3, b12k: 5 },
      },
      {
        label: 'Warm Radio',
        description:
          'Rich broadcast announcer tone boosting 60 Hz–230 Hz chest warmth while softly rolling off 3.5 kHz–12 kHz sibilance for intimate voiceovers.',
        values: { b60: 3, b230: 4, b1k: 1, b3k: -1, b12k: -2 },
      },
      {
        label: 'Flat Neutral',
        description:
          'Zeroed 0 dB reference curve across all five frequency bands for clean A/B comparison or starting a custom mastering EQ curve from scratch.',
        values: { b60: 0, b230: 0, b1k: 0, b3k: 0, b12k: 0 },
      },
    ]),
    getLiveStatus: (p) => {
      const b60 = sanitizeNumber(p.b60, 0, -12, 12);
      const b230 = sanitizeNumber(p.b230, 0, -12, 12);
      const b1k = sanitizeNumber(p.b1k, 0, -12, 12);
      const b3k = sanitizeNumber(p.b3k, 0, -12, 12);
      const b12k = sanitizeNumber(p.b12k, 0, -12, 12);
      const bitrate = safeBitrate(p.bitrate);
      const fmt = (v: number) => `${v > 0 ? '+' : ''}${v}`;
      const isFlat = b60 === 0 && b230 === 0 && b1k === 0 && b3k === 0 && b12k === 0;
      const profileKey = isFlat
        ? 'flat'
        : b60 < 0 && b3k >= 3
          ? 'voice-clarity'
          : b60 >= 4 && b12k >= 4 && b1k < 0
            ? 'v-shape'
            : b230 >= 3 && b12k <= 0
              ? 'warm-radio'
              : 'custom';
      const profile = EQUALIZER_PROFILE_LABELS.get(profileKey) ?? 'Custom 5-Band EQ';
      const qualityLabel = AUDIO_BITRATE_QUALITY_MAP.get(bitrate) ?? 'High Quality';
      return `5-Band EQ (${profile}) · 60Hz ${fmt(b60)} · 230Hz ${fmt(b230)} · 1kHz ${fmt(b1k)} · 3.5kHz ${fmt(b3k)} · 12kHz ${fmt(b12k)} dB · Audio: ${bitrate} (${qualityLabel})`;
    },
    buildArgs: (p, ext) => {
      const b60 = sanitizeNumber(p.b60, 0, -12, 12);
      const b230 = sanitizeNumber(p.b230, 0, -12, 12);
      const b1k = sanitizeNumber(p.b1k, 0, -12, 12);
      const b3k = sanitizeNumber(p.b3k, 0, -12, 12);
      const b12k = sanitizeNumber(p.b12k, 0, -12, 12);
      const bands = [
        `equalizer=f=60:t=q:w=1.2:g=${b60}`,
        `equalizer=f=230:t=q:w=1.2:g=${b230}`,
        `equalizer=f=1000:t=q:w=1.2:g=${b1k}`,
        `equalizer=f=3500:t=q:w=1.2:g=${b3k}`,
        `equalizer=f=12000:t=q:w=1.2:g=${b12k}`,
      ];
      return safeAudioArgs(bands.join(','), p, ext, 'eq_audio');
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
    presets: freezeToolPresets([
      {
        label: 'Subtle Broadcast (6.4 kHz)',
        description:
          'Gentle -4 dB narrow-Q attenuation centered at 6.4 kHz that polishes harsh consonant sibilance on podcast and news dialogue while keeping vocal air intact.',
        values: { freq: 6400, reduction: -4, qWidth: 2.4 },
      },
      {
        label: 'Male Voice (5.8 kHz)',
        description:
          'Targeted -6 dB bell cut at 5.8 kHz tailored to lower-pitched baritone and tenor sibilance peaks from close-miked condenser or lavalier microphones.',
        values: { freq: 5800, reduction: -6, qWidth: 2.0 },
      },
      {
        label: 'Female Voice (7.2 kHz)',
        description:
          'Focused -6 dB high-band notch at 7.2 kHz calibrated for soprano and alto "S" and "Sh" transients without dulling natural vocal presence.',
        values: { freq: 7200, reduction: -6, qWidth: 2.2 },
      },
      {
        label: 'Heavy Sibilance (6.5 kHz)',
        description:
          'Deep -11 dB wider-Q attenuation at 6.5 kHz built to rescue piercing smartphone, lapel, or overly bright vocal recordings with severe sibilant hiss.',
        values: { freq: 6500, reduction: -11, qWidth: 1.6 },
      },
    ]),
    getLiveStatus: (p) => {
      const freq = Math.round(sanitizeNumber(p.freq, 6800, 4500, 9500));
      const reduction = sanitizeNumber(p.reduction, -6, -15, -1);
      const qWidth = sanitizeNumber(p.qWidth, 2.0, 0.8, 5);
      const bitrate = safeBitrate(p.bitrate);
      const profileKey =
        reduction >= -4
          ? 'subtle-broadcast'
          : reduction <= -10
            ? 'heavy-sibilance'
            : freq <= 6200
              ? 'male-voice'
              : 'female-voice';
      const profile = DEESSER_PROFILE_LABELS.get(profileKey) ?? 'Female Voice';
      const qualityLabel = AUDIO_BITRATE_QUALITY_MAP.get(bitrate) ?? 'High Quality';
      return `De-Esser: ${reduction} dB at ${(freq / 1000).toFixed(1)} kHz (Q ${qWidth.toFixed(1)} · ${profile}) · Audio: ${bitrate} (${qualityLabel}, video stream copied)`;
    },
    buildArgs: (p, ext) => {
      const freq = Math.round(sanitizeNumber(p.freq, 6800, 4500, 9500));
      const reduction = sanitizeNumber(p.reduction, -6, -15, -1);
      const qWidth = sanitizeNumber(p.qWidth, 2.0, 0.8, 5);
      const af = `equalizer=f=${freq}:t=q:w=${qWidth}:g=${reduction}`;
      return safeAudioArgs(af, p, ext, 'deessed');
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
    presets: freezeToolPresets([
      {
        label: 'Bluetooth Sync (-200 ms)',
        description:
          'Advances audio earlier by 200 ms to compensate for classic wireless Bluetooth earbud or headset latency in screen captures and vlogs.',
        values: { delayMs: -200 },
      },
      {
        label: 'Subtle Advance (-100 ms)',
        description:
          'Nudges audio track 100 ms earlier via precise FFmpeg atrim to tighten minor camera-mic lag or USB capture-card lip-sync offset.',
        values: { delayMs: -100 },
      },
      {
        label: 'Slight Delay (+100 ms)',
        description:
          'Delays audio playback by 100 ms across all channels using FFmpeg adelay when dialogue arrives slightly ahead of lip movement.',
        values: { delayMs: 100 },
      },
      {
        label: 'Heavy Drift (+300 ms)',
        description:
          'Applies a 300 ms positive audio delay to realign severely out-of-sync external recorder tracks, livestreams, and multi-camera exports.',
        values: { delayMs: 300 },
      },
    ]),
    getLiveStatus: (p) => {
      const d = Math.round(sanitizeNumber(p.delayMs, 250, -2000, 2000));
      const bitrate = safeBitrate(p.bitrate);
      const sign = d > 0 ? `+${d}` : `${d}`;
      const directionKey = d === 0 ? 'none' : d < 0 ? 'advance' : 'delay';
      const direction = AUDIO_DELAY_DIRECTION_LABELS.get(directionKey) ?? 'Delay Audio';
      const absMs = Math.abs(d);
      const profileKey =
        absMs === 0
          ? 'original'
          : absMs <= 125
            ? 'fine'
            : absMs <= 250
              ? 'bluetooth'
              : 'heavy';
      const profile = AUDIO_DELAY_PROFILE_LABELS.get(profileKey) ?? 'Bluetooth / Wireless Sync';
      const qualityLabel = AUDIO_BITRATE_QUALITY_MAP.get(bitrate) ?? 'High Quality';
      return `Audio Offset: ${sign} ms (${direction} · ${profile}) · Audio: ${bitrate} (${qualityLabel}, video stream copied)`;
    },
    buildArgs: (p, ext) => {
      const d = Math.round(sanitizeNumber(p.delayMs, 250, -2000, 2000));
      if (d >= 0) {
        return safeAudioArgs(`adelay=${d}:all=1`, p, ext, 'audio_synced');
      }
      const trimSec = (Math.abs(d) / 1000).toFixed(3);
      return safeAudioArgs(`atrim=start=${trimSec},asetpts=PTS-STARTPTS`, p, ext, 'audio_synced');
    },
  },
};
