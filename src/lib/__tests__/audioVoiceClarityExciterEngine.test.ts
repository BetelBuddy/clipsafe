/**
 * Unit tests for Pro-NLE Phase 77 — Pure Zero-Dep Audio Voice Clarity,
 * Broadcast Exciter & Dynamic Presence EQ Engine.
 */
import { describe, expect, it } from 'vitest';
import {
  AUDIO_VOICE_CLARITY_EXCITER_PRESETS,
  AUDIO_VOICE_CLARITY_EXCITER_PRESET_MAP,
  DEFAULT_VOICE_CLARITY_CURVE_FREQUENCIES,
  applyAudioVoiceClarityExciterToMono,
  buildAudioVoiceClarityExciterFiltergraph,
  computeVoiceClarityEqCurve,
  createBypassAudioVoiceClarityExciterConfig,
  deriveWebAudioVoiceClarityChain,
  estimateVoiceClarityTelemetry,
  getAudioVoiceClarityExciterPresetById,
  normalizeAudioVoiceClarityExciterConfig,
  summarizeAudioVoiceClarityExciterConfig,
  type AudioVoiceClarityExciterMode,
} from '@/lib/audioVoiceClarityExciterEngine';

function rms(samples: Float32Array): number {
  if (samples.length === 0) return 0;
  let sumSq = 0;
  for (let i = 0; i < samples.length; i += 1) {
    sumSq += samples[i] * samples[i];
  }
  return Math.sqrt(sumSq / samples.length);
}

describe('audioVoiceClarityExciterEngine', () => {
  it('exports 4 deeply frozen presets backed by ReadonlyMap with prototype-safe lookup', () => {
    expect(AUDIO_VOICE_CLARITY_EXCITER_PRESETS).toHaveLength(4);
    expect(Object.isFrozen(AUDIO_VOICE_CLARITY_EXCITER_PRESETS)).toBe(true);
    expect(AUDIO_VOICE_CLARITY_EXCITER_PRESET_MAP.size).toBe(4);

    for (const preset of AUDIO_VOICE_CLARITY_EXCITER_PRESETS) {
      expect(Object.isFrozen(preset)).toBe(true);
      expect(Object.isFrozen(preset.config)).toBe(true);
      expect(AUDIO_VOICE_CLARITY_EXCITER_PRESET_MAP.get(preset.id)).toBe(preset);
      expect(getAudioVoiceClarityExciterPresetById(preset.id)).toBe(preset);
    }

    // Prototype-safe fallback for hostile or unknown keys
    expect(getAudioVoiceClarityExciterPresetById('__proto__')).toBe(
      AUDIO_VOICE_CLARITY_EXCITER_PRESETS[0],
    );
    expect(getAudioVoiceClarityExciterPresetById('constructor')).toBe(
      AUDIO_VOICE_CLARITY_EXCITER_PRESETS[0],
    );
    expect(getAudioVoiceClarityExciterPresetById('toString')).toBe(
      AUDIO_VOICE_CLARITY_EXCITER_PRESETS[0],
    );
    expect(getAudioVoiceClarityExciterPresetById(null)).toBe(
      AUDIO_VOICE_CLARITY_EXCITER_PRESETS[0],
    );
  });

  it('clamps hostile/non-finite numeric values and deeply freezes normalized configs', () => {
    const bypass = createBypassAudioVoiceClarityExciterConfig();
    expect(Object.isFrozen(bypass)).toBe(true);
    expect(bypass.enabled).toBe(false);
    expect(bypass.mix).toBe(0);

    const lowClamped = normalizeAudioVoiceClarityExciterConfig({
      enabled: true,
      mode: 'evil-mode' as unknown as AudioVoiceClarityExciterMode,
      highPassHz: -50,
      mudFreqHz: 10,
      mudCutDb: -99,
      presenceFreqHz: Number.NaN,
      presenceGainDb: -25,
      airFreqHz: 500,
      airExciterPct: -10,
      sibilanceGuardPct: Number.POSITIVE_INFINITY,
      mix: -4,
    });

    expect(Object.isFrozen(lowClamped)).toBe(true);
    expect(lowClamped.mode).toBe('podcast-broadcast-presence');
    expect(lowClamped.highPassHz).toBe(40);
    expect(lowClamped.mudFreqHz).toBe(250);
    expect(lowClamped.mudCutDb).toBe(-12);
    expect(lowClamped.presenceFreqHz).toBe(3600);
    expect(lowClamped.presenceGainDb).toBe(-3);
    expect(lowClamped.airFreqHz).toBe(8000);
    expect(lowClamped.airExciterPct).toBe(0);
    expect(lowClamped.sibilanceGuardPct).toBe(45);
    expect(lowClamped.mix).toBe(0);

    const highClamped = normalizeAudioVoiceClarityExciterConfig({
      enabled: true,
      mode: 'interview-room-de-mud',
      highPassHz: 999,
      mudFreqHz: 999,
      mudCutDb: 12,
      presenceFreqHz: 20000,
      presenceGainDb: 30,
      airFreqHz: 30000,
      airExciterPct: 500,
      sibilanceGuardPct: 250,
      mix: 4,
    });
    expect(highClamped.mode).toBe('interview-room-de-mud');
    expect(highClamped.highPassHz).toBe(180);
    expect(highClamped.mudFreqHz).toBe(400);
    expect(highClamped.mudCutDb).toBe(0);
    expect(highClamped.presenceFreqHz).toBe(5000);
    expect(highClamped.presenceGainDb).toBe(9);
    expect(highClamped.airFreqHz).toBe(12000);
    expect(highClamped.airExciterPct).toBe(100);
    expect(highClamped.sibilanceGuardPct).toBe(100);
    expect(highClamped.mix).toBe(1);
  });

  it('computes multi-band voice clarity EQ curve (HPF roll-off, mud cut, presence lift, sibilance guard, air shelf)', () => {
    const bypassCurve = computeVoiceClarityEqCurve(createBypassAudioVoiceClarityExciterConfig());
    expect(bypassCurve).toHaveLength(DEFAULT_VOICE_CLARITY_CURVE_FREQUENCIES.length);
    expect(Object.isFrozen(bypassCurve)).toBe(true);
    for (const pt of bypassCurve) {
      expect(pt.gainDb).toBe(0);
    }

    const podcast = getAudioVoiceClarityExciterPresetById('podcast-broadcast-presence').config;
    const curve = computeVoiceClarityEqCurve(podcast, [40, 310, 3600, 6800, 12000]);
    const at40 = curve[0].gainDb;
    const at310 = curve[1].gainDb;
    const at3600 = curve[2].gainDb;
    const at6800 = curve[3].gainDb;
    const at12000 = curve[4].gainDb;

    // 40 Hz rolled off by 85 Hz HPF
    expect(at40).toBeLessThan(-10);
    // 310 Hz cut by mud filter
    expect(at310).toBeLessThan(-2.5);
    // 3.6 kHz boosted by presence bell
    expect(at3600).toBeGreaterThan(2.5);
    // 6.8 kHz attenuated relative to presence peak by sibilance guard
    expect(at6800).toBeLessThan(at3600);
    // 12 kHz lifted by harmonic air exciter shelf
    expect(at12000).toBeGreaterThan(0.5);
  });

  it('estimates harmonic drive, presence lift, mud reduction, and intelligibility score', () => {
    const bypassTel = estimateVoiceClarityTelemetry(createBypassAudioVoiceClarityExciterConfig());
    expect(Object.isFrozen(bypassTel)).toBe(true);
    expect(bypassTel.active).toBe(false);
    expect(bypassTel.harmonicDrivePct).toBe(0);
    expect(bypassTel.intelligibilityScore).toBe(50);

    const liveTel = estimateVoiceClarityTelemetry(
      getAudioVoiceClarityExciterPresetById('live-stream-vocal-cut-through').config,
    );
    expect(liveTel.active).toBe(true);
    expect(liveTel.harmonicDrivePct).toBe(38);
    expect(liveTel.presenceLiftDb).toBe(4.5);
    expect(liveTel.mudReductionDb).toBe(4);
    expect(liveTel.sibilanceGuardDb).toBeGreaterThan(2);
    expect(liveTel.intelligibilityScore).toBeGreaterThan(80);
    expect(liveTel.intelligibilityScore).toBeLessThanOrEqual(100);
  });

  it('guarantees bit-identical bypass copy, non-mutation, rumble/mud attenuation, presence lift, and soft ceiling <= 0.99', () => {
    const input = new Float32Array([0.1, -0.25, 0.5, -0.75, 0.33]);
    const inputCopy = new Float32Array(input);
    const bypass = createBypassAudioVoiceClarityExciterConfig();

    const bypassOut = applyAudioVoiceClarityExciterToMono(input, 48000, bypass);
    expect(bypassOut).not.toBe(input);
    expect(Array.from(bypassOut)).toEqual(Array.from(input));
    expect(Array.from(input)).toEqual(Array.from(inputCopy));
    expect(applyAudioVoiceClarityExciterToMono(new Float32Array(0), 48000, bypass)).toHaveLength(0);

    // Rumble (50 Hz) should be attenuated while 3.5 kHz presence tone is boosted
    const sr = 48000;
    const len = 4800;
    const rumble = new Float32Array(len);
    const presence = new Float32Array(len);
    for (let i = 0; i < len; i += 1) {
      rumble[i] = 0.3 * Math.sin((2 * Math.PI * 50 * i) / sr);
      presence[i] = 0.25 * Math.sin((2 * Math.PI * 3600 * i) / sr);
    }

    const podcast = getAudioVoiceClarityExciterPresetById('podcast-broadcast-presence').config;
    const rumbleOut = applyAudioVoiceClarityExciterToMono(rumble, sr, podcast);
    const presenceOut = applyAudioVoiceClarityExciterToMono(presence, sr, podcast);

    expect(rms(rumbleOut)).toBeLessThan(rms(rumble) * 0.85);
    expect(rms(presenceOut)).toBeGreaterThan(rms(presence) * 1.15);

    // Extreme hot signal stays finite and <= 0.99
    const hot = new Float32Array(512).fill(2.4);
    const hotOut = applyAudioVoiceClarityExciterToMono(hot, sr, podcast);
    for (let i = 0; i < hotOut.length; i += 1) {
      expect(Number.isFinite(hotOut[i])).toBe(true);
      expect(Math.abs(hotOut[i])).toBeLessThanOrEqual(0.99);
    }
  });

  it('builds deterministic FFmpeg filtergraphs, Web Audio filter chains, and concise summaries', () => {
    const bypass = createBypassAudioVoiceClarityExciterConfig();
    expect(buildAudioVoiceClarityExciterFiltergraph(bypass)).toBe('');
    expect(summarizeAudioVoiceClarityExciterConfig(bypass)).toBe(
      'Bypass (no voice clarity exciter)',
    );

    const bypassWebAudio = deriveWebAudioVoiceClarityChain(bypass);
    expect(Object.isFrozen(bypassWebAudio)).toBe(true);
    expect(bypassWebAudio.bypassed).toBe(true);
    expect(bypassWebAudio.dryGain).toBe(1);
    expect(bypassWebAudio.wetGain).toBe(0);

    const podcast = getAudioVoiceClarityExciterPresetById('podcast-broadcast-presence').config;
    const fg = buildAudioVoiceClarityExciterFiltergraph(podcast);
    expect(fg).toContain('highpass=f=85:p=2');
    expect(fg).toContain('equalizer=f=310:t=q:w=1.4:g=-3.5');
    expect(fg).toContain('equalizer=f=3600:t=q:w=1.1:g=3.5');
    expect(fg).toContain('equalizer=f=6800:t=q:w=2.6:g=');
    expect(fg).toContain('aexciter=amount=0.32');
    expect(fg).toContain('treble=g=');
    expect(fg).toContain('alimiter=limit=0.95');

    const webAudio = deriveWebAudioVoiceClarityChain(podcast);
    expect(webAudio.bypassed).toBe(false);
    expect(webAudio.highPass.type).toBe('highpass');
    expect(webAudio.highPass.frequency).toBe(85);
    expect(webAudio.mudCut.gain).toBe(-3.5);
    expect(webAudio.presenceBell.gain).toBe(3.5);
    expect(webAudio.sibilanceGuard.frequency).toBe(6800);
    expect(webAudio.airShelf.type).toBe('highshelf');
    expect(webAudio.exciterDrive).toBeGreaterThan(1);
    expect(webAudio.wetGain).toBe(1);
    expect(webAudio.dryGain).toBe(0);

    const summary = summarizeAudioVoiceClarityExciterConfig(podcast);
    expect(summary).toContain('Podcast Broadcast Presence');
    expect(summary).toContain('Pres +3.5 dB');
    expect(summary).toContain('Mud -3.5 dB');
    expect(summary).toContain('Air 32%');
    expect(summary).toContain('Clarity ');
    expect(summary).toContain('100% mix');
  });
});
