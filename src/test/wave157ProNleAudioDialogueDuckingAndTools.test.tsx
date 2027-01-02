/**
 * Combined Wave 157 — Pro-NLE Phase 75 Audio Dialogue Ducking, Sidechain Auto-Leveler & Broadcast Mix Glue Engine
 * + Lazy AudioMixerPanel 100% Astryx UI & single role="status" invariant
 * + 2 Upgraded Standalone Audio Tools (VolumeNormalizeTool & AudioFadeTool)
 */
import { describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import { ThemeProvider } from '@/components/theme-provider';
import { AudioMixerPanel } from '@/components/editor/AudioMixerPanel';
import {
  AUDIO_DIALOGUE_DUCKING_PRESETS,
  AUDIO_DIALOGUE_DUCKING_PRESET_MAP,
  applyAudioDialogueDuckingToMono,
  applyAudioDialogueDuckingToSidechainMix,
  buildAudioDialogueDuckingFiltergraph,
  createBypassAudioDialogueDuckingConfig,
  getAudioDialogueDuckingPresetById,
  normalizeAudioDialogueDuckingConfig,
  summarizeAudioDialogueDuckingConfig,
  type AudioDialogueDuckingMode,
} from '@/lib/audioDialogueDuckingEngine';
import { AUDIO_CONFIGS } from '@/lib/toolConfigs/audio';

function rms(samples: Float32Array, start = 0, end = samples.length): number {
  let sumSq = 0;
  const count = Math.max(1, end - start);
  for (let i = start; i < end; i += 1) {
    sumSq += samples[i] * samples[i];
  }
  return Math.sqrt(sumSq / count);
}

describe('Wave 157 — Audio Dialogue Ducking, Sidechain Auto-Leveler & Broadcast Mix Glue Engine', () => {
  it('exports 4 deeply frozen studio presets backed by ReadonlyMap with prototype-safe lookup', () => {
    expect(AUDIO_DIALOGUE_DUCKING_PRESETS).toHaveLength(4);
    expect(Object.isFrozen(AUDIO_DIALOGUE_DUCKING_PRESETS)).toBe(true);
    expect(AUDIO_DIALOGUE_DUCKING_PRESET_MAP.size).toBe(4);

    for (const preset of AUDIO_DIALOGUE_DUCKING_PRESETS) {
      expect(Object.isFrozen(preset)).toBe(true);
      expect(Object.isFrozen(preset.config)).toBe(true);
      expect(AUDIO_DIALOGUE_DUCKING_PRESET_MAP.get(preset.id)).toBe(preset);
      expect(getAudioDialogueDuckingPresetById(preset.id)).toBe(preset);
    }

    // Prototype-safe fallback to first preset for hostile/unknown keys
    expect(getAudioDialogueDuckingPresetById('__proto__')).toBe(
      AUDIO_DIALOGUE_DUCKING_PRESETS[0],
    );
    expect(getAudioDialogueDuckingPresetById('constructor')).toBe(
      AUDIO_DIALOGUE_DUCKING_PRESETS[0],
    );
    expect(getAudioDialogueDuckingPresetById('toString')).toBe(
      AUDIO_DIALOGUE_DUCKING_PRESETS[0],
    );
    expect(getAudioDialogueDuckingPresetById('unknown-preset')).toBe(
      AUDIO_DIALOGUE_DUCKING_PRESETS[0],
    );
    expect(getAudioDialogueDuckingPresetById(null)).toBe(AUDIO_DIALOGUE_DUCKING_PRESETS[0]);
  });

  it('clamps hostile/non-finite numeric values and deeply freezes normalized configs', () => {
    const bypass = createBypassAudioDialogueDuckingConfig();
    expect(Object.isFrozen(bypass)).toBe(true);
    expect(bypass.enabled).toBe(false);
    expect(bypass.duckDepthDb).toBe(0);
    expect(bypass.mix).toBe(0);

    const normalized = normalizeAudioDialogueDuckingConfig({
      enabled: true,
      mode: 'evil-mode' as unknown as AudioDialogueDuckingMode,
      duckDepthDb: -999,
      thresholdDb: Number.NaN,
      attackMs: Number.POSITIVE_INFINITY,
      releaseMs: -50,
      holdMs: 99999,
      voicePresenceDb: 42,
      mix: 5.5,
    });

    expect(Object.isFrozen(normalized)).toBe(true);
    expect(normalized.mode).toBe('podcast-voiceover-duck');
    expect(normalized.duckDepthDb).toBe(-24);
    expect(normalized.thresholdDb).toBe(-28);
    expect(normalized.attackMs).toBe(15);
    expect(normalized.releaseMs).toBe(50);
    expect(normalized.holdMs).toBe(500);
    expect(normalized.voicePresenceDb).toBe(6);
    expect(normalized.mix).toBe(1);

    const clampedHigh = normalizeAudioDialogueDuckingConfig({
      enabled: true,
      mode: 'cinema-score-bed',
      duckDepthDb: 12,
      thresholdDb: 0,
      attackMs: 1000,
      releaseMs: 10000,
      holdMs: -10,
      voicePresenceDb: -20,
      mix: -2,
    });
    expect(clampedHigh.mode).toBe('cinema-score-bed');
    expect(clampedHigh.duckDepthDb).toBe(0);
    expect(clampedHigh.thresholdDb).toBe(-6);
    expect(clampedHigh.attackMs).toBe(200);
    expect(clampedHigh.releaseMs).toBe(1500);
    expect(clampedHigh.holdMs).toBe(0);
    expect(clampedHigh.voicePresenceDb).toBe(-3);
    expect(clampedHigh.mix).toBe(0);
  });

  it('guarantees exact bit-identical bypass copy, non-mutation, and safe handling of empty/mismatched buffers', () => {
    const music = new Float32Array([0.1, -0.25, 0.5, -0.75, 0.33]);
    const dialogue = new Float32Array([0.05, 0.1, -0.2]);
    const musicCopy = new Float32Array(music);
    const dialogueCopy = new Float32Array(dialogue);
    const bypass = createBypassAudioDialogueDuckingConfig();

    // Empty dialogue -> exact copy of musicBed
    const bypassMusicOnly = applyAudioDialogueDuckingToSidechainMix(
      music,
      new Float32Array(0),
      48000,
      bypass,
    );
    expect(bypassMusicOnly).not.toBe(music);
    expect(Array.from(bypassMusicOnly)).toEqual(Array.from(music));

    // Mismatched lengths -> un-ducked sum without mutating inputs
    const bypassMismatched = applyAudioDialogueDuckingToSidechainMix(
      music,
      dialogue,
      48000,
      bypass,
    );
    expect(bypassMismatched).toHaveLength(5);
    expect(bypassMismatched[0]).toBeCloseTo(0.15, 6);
    expect(bypassMismatched[4]).toBeCloseTo(0.33, 6);

    // Empty both
    expect(
      applyAudioDialogueDuckingToSidechainMix(
        new Float32Array(0),
        new Float32Array(0),
        48000,
        AUDIO_DIALOGUE_DUCKING_PRESETS[0].config,
      ),
    ).toHaveLength(0);

    // Mono exact bit-identical bypass
    const monoBypass = applyAudioDialogueDuckingToMono(music, 48000, bypass);
    expect(monoBypass).not.toBe(music);
    expect(Array.from(monoBypass)).toEqual(Array.from(music));

    // Non-mutation verified
    expect(Array.from(music)).toEqual(Array.from(musicCopy));
    expect(Array.from(dialogue)).toEqual(Array.from(dialogueCopy));
  });

  it('ducks music bed when dialogue is active vs. un-ducked silence and enforces soft ceiling <= 0.99', () => {
    const sr = 16000;
    const totalSamples = sr; // 1 second
    const musicBed = new Float32Array(totalSamples);
    const dialogueActive = new Float32Array(totalSamples);
    const dialogueSilent = new Float32Array(totalSamples);

    for (let i = 0; i < totalSamples; i += 1) {
      musicBed[i] = 0.4 * Math.sin((2 * Math.PI * 220 * i) / sr);
      // Active dialogue in second half
      if (i >= sr / 2) {
        dialogueActive[i] = 0.35 * Math.sin((2 * Math.PI * 1000 * i) / sr);
      }
    }

    const preset = getAudioDialogueDuckingPresetById('podcast-voiceover-duck').config;
    const duckedWithVoice = applyAudioDialogueDuckingToSidechainMix(
      musicBed,
      dialogueActive,
      sr,
      preset,
    );
    const unduckedSilent = applyAudioDialogueDuckingToSidechainMix(
      musicBed,
      dialogueSilent,
      sr,
      preset,
    );

    // Subtracting dialogue (with presence) or checking bed attenuation via zero-presence config
    const pureDuckConfig = { ...preset, voicePresenceDb: 0 };
    const pureDucked = applyAudioDialogueDuckingToSidechainMix(
      musicBed,
      dialogueActive,
      sr,
      pureDuckConfig,
    );

    // Estimate residual bed energy during active dialogue by removing dialogueActive
    const residualBed = new Float32Array(sr / 4);
    const offset = Math.floor(sr * 0.7);
    for (let i = 0; i < residualBed.length; i += 1) {
      residualBed[i] = pureDucked[offset + i] - dialogueActive[offset + i];
    }
    const origBedRms = rms(musicBed, offset, offset + residualBed.length);
    const duckedBedRms = rms(residualBed);
    expect(duckedBedRms).toBeLessThan(origBedRms * 0.5);

    // When dialogue is silent, music bed remains essentially un-ducked
    const silentBedRms = rms(unduckedSilent, offset, offset + residualBed.length);
    expect(silentBedRms).toBeCloseTo(origBedRms, 2);

    // Soft ceiling <= 0.99 even under extreme hot signals
    const hotBed = new Float32Array(1024).fill(1.8);
    const hotDlg = new Float32Array(1024).fill(1.8);
    const hotOut = applyAudioDialogueDuckingToSidechainMix(hotBed, hotDlg, sr, preset);
    for (let i = 0; i < hotOut.length; i += 1) {
      expect(Number.isFinite(hotOut[i])).toBe(true);
      expect(Math.abs(hotOut[i])).toBeLessThanOrEqual(0.99);
    }

    // Mono self-sidechain auto-leveler also stays finite and <= 0.99
    const monoSignal = new Float32Array(totalSamples);
    for (let i = 0; i < totalSamples; i += 1) {
      monoSignal[i] =
        0.7 * Math.sin((2 * Math.PI * 100 * i) / sr) +
        0.7 * Math.sin((2 * Math.PI * 1500 * i) / sr);
    }
    const monoOut = applyAudioDialogueDuckingToMono(monoSignal, sr, preset);
    expect(monoOut).toHaveLength(totalSamples);
    for (let i = 0; i < monoOut.length; i += 1) {
      expect(Number.isFinite(monoOut[i])).toBe(true);
      expect(Math.abs(monoOut[i])).toBeLessThanOrEqual(0.99);
    }
    expect(duckedWithVoice).toHaveLength(totalSamples);
  });

  it('builds deterministic FFmpeg sidechaincompress filtergraphs and concise status summaries', () => {
    const bypass = createBypassAudioDialogueDuckingConfig();
    expect(buildAudioDialogueDuckingFiltergraph(bypass)).toBe('');
    expect(summarizeAudioDialogueDuckingConfig(bypass)).toBe('Bypass (no ducking)');

    const podcast = getAudioDialogueDuckingPresetById('podcast-voiceover-duck').config;
    const fg = buildAudioDialogueDuckingFiltergraph(podcast);
    expect(fg).toContain('sidechaincompress=');
    expect(fg).toContain('attack=15');
    expect(fg).toContain('release=280');
    expect(fg).toContain('mix=1');
    expect(fg).toContain('equalizer=f=2800');

    expect(summarizeAudioDialogueDuckingConfig(podcast)).toBe(
      'Podcast Voiceover Duck · -12.0 dB · Thr -28 dB · 15/280 ms · 100% mix',
    );

    const broadcast = getAudioDialogueDuckingPresetById('broadcast-mix-glue').config;
    expect(summarizeAudioDialogueDuckingConfig(broadcast)).toBe(
      'Broadcast Mix Glue · -6.0 dB · Thr -24 dB · 25/350 ms · 85% mix',
    );
  });
});

describe('Wave 157 — Lazy AudioMixerPanel 100% Astryx Dialogue Ducking UI & Single role="status" Invariant', () => {
  it('renders collapsible Astryx panel, toggles presets/sliders/bypass, and preserves single role="status" contract', () => {
    const onChange = vi.fn();

    render(
      <ThemeProvider defaultTheme="dark">
        <AudioMixerPanel onAudioDialogueDuckingChange={onChange} />
      </ThemeProvider>,
    );

    const panel = screen.getByTestId('audio-dialogue-ducking-panel');
    expect(panel).toBeInTheDocument();

    // Strictly preserve AudioMixerPanel's single role="status" contract
    const statusRegions = screen.getAllByRole('status');
    expect(statusRegions).toHaveLength(1);
    expect(statusRegions[0]).toHaveAttribute('data-testid', 'audio-mixer-status');

    const statusLine = screen.getByTestId('audio-dialogue-ducking-status');
    expect(statusLine).toHaveAttribute('aria-live', 'polite');
    expect(statusLine).toHaveTextContent('Bypass (no ducking)');

    // Select Podcast Voiceover Duck preset
    const podcastBtn = screen.getByTestId(
      'audio-dialogue-ducking-preset-podcast-voiceover-duck',
    );
    fireEvent.click(podcastBtn);
    expect(podcastBtn).toHaveAttribute('aria-pressed', 'true');
    expect(statusLine).toHaveTextContent(
      'Podcast Voiceover Duck · -12.0 dB · Thr -28 dB · 15/280 ms · 100% mix',
    );
    expect(onChange).toHaveBeenCalled();

    // Select Broadcast Mix Glue preset
    const glueBtn = screen.getByTestId('audio-dialogue-ducking-preset-broadcast-mix-glue');
    fireEvent.click(glueBtn);
    expect(glueBtn).toHaveAttribute('aria-pressed', 'true');
    expect(podcastBtn).toHaveAttribute('aria-pressed', 'false');
    expect(statusLine).toHaveTextContent(
      'Broadcast Mix Glue · -6.0 dB · Thr -24 dB · 25/350 ms · 85% mix',
    );

    // Adjust sliders (clears preset highlight)
    fireEvent.change(screen.getByTestId('audio-dialogue-ducking-depth-slider'), {
      target: { value: '-15.5' },
    });
    expect(glueBtn).toHaveAttribute('aria-pressed', 'false');
    expect(statusLine).toHaveTextContent(/-15\.5 dB/);

    fireEvent.change(screen.getByTestId('audio-dialogue-ducking-threshold-slider'), {
      target: { value: '-32' },
    });
    expect(statusLine).toHaveTextContent(/Thr -32 dB/);

    fireEvent.change(screen.getByTestId('audio-dialogue-ducking-release-slider'), {
      target: { value: '420' },
    });
    expect(statusLine).toHaveTextContent(/\/420 ms/);

    fireEvent.change(screen.getByTestId('audio-dialogue-ducking-mix-slider'), {
      target: { value: '75' },
    });
    expect(statusLine).toHaveTextContent(/75% mix/);

    // Bypass reset
    fireEvent.click(screen.getByTestId('audio-dialogue-ducking-reset'));
    expect(statusLine).toHaveTextContent('Bypass (no ducking)');

    // Collapse & expand
    const toggleBtn = screen.getByTestId('audio-dialogue-ducking-toggle');
    expect(toggleBtn).toHaveAttribute('aria-expanded', 'true');
    fireEvent.click(toggleBtn);
    expect(toggleBtn).toHaveAttribute('aria-expanded', 'false');
    expect(
      screen.queryByTestId('audio-dialogue-ducking-depth-slider'),
    ).not.toBeInTheDocument();
    fireEvent.click(toggleBtn);
    expect(toggleBtn).toHaveAttribute('aria-expanded', 'true');
  });
});

describe('Wave 157 — 2 Upgraded Standalone Audio Tools (VolumeNormalizeTool & AudioFadeTool)', () => {
  it('freezes 4 studio presets and exposes ReadonlyMap-backed getLiveStatus on VolumeNormalizeTool & AudioFadeTool', () => {
    const volNorm = AUDIO_CONFIGS.VolumeNormalizeTool;
    const audioFade = AUDIO_CONFIGS.AudioFadeTool;

    for (const tool of [volNorm, audioFade]) {
      expect(tool.presets).toBeDefined();
      expect(tool.presets).toHaveLength(4);
      expect(Object.isFrozen(tool.presets)).toBe(true);
      for (const preset of tool.presets ?? []) {
        expect(Object.isFrozen(preset)).toBe(true);
        expect(Object.isFrozen(preset.values)).toBe(true);
      }
      expect(typeof tool.getLiveStatus).toBe('function');
    }

    const dummyCtx = {
      duration: 42.5,
      width: 1920,
      height: 1080,
      extraVideoCount: 0,
      extraVideoNames: [],
      hasExtraFile: false,
      hasAudio: true,
    };

    expect(
      volNorm.getLiveStatus?.({ target: -14, truePeak: -1.5, bitrate: '192k' }, dummyCtx),
    ).toBe(
      'Target: -14 LUFS (YouTube / Streaming) · True Peak: -1.5 dBTP · Audio: 192k (High Quality, video stream copied)',
    );
    expect(
      volNorm.getLiveStatus?.({ target: -23, truePeak: -2, bitrate: '320k' }, dummyCtx),
    ).toBe(
      'Target: -23 LUFS (Broadcast EBU R128) · True Peak: -2 dBTP · Audio: 320k (Studio Master, video stream copied)',
    );

    expect(
      audioFade.getLiveStatus?.({ type: 'both', duration: 1.5, curve: 'exp', bitrate: '192k' }, dummyCtx),
    ).toBe('Fade In & Out · 1.5s (Exponential curve) · Clip: 42.5s · Audio: 192k (High Quality)');
    expect(
      audioFade.getLiveStatus?.({ type: 'out', duration: 2, curve: 'log', bitrate: '320k' }, dummyCtx),
    ).toBe('Fade Out Only · 2s (Logarithmic curve) · Clip: 42.5s · Audio: 320k (Studio Master)');
  });
});
