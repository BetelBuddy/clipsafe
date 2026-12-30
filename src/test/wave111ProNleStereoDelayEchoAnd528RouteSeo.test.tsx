import fs from 'node:fs';
import path from 'node:path';
import { Suspense, lazy } from 'react';
import { describe, expect, it } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import {
  STEREO_DELAY_PRESETS,
  STEREO_DELAY_PRESET_MAP,
  createBypassStereoDelayConfig,
  getStereoDelayPresetById,
  normalizeStereoDelayConfig,
  processStereoDelayEcho,
  resolveDelayTimeMs,
  summarizeStereoDelayConfig,
  type StereoDelayConfig,
} from '@/lib/stereoDelayEchoDsp';

const LazyAudioMixerPanel = lazy(() =>
  import('@/components/editor/AudioMixerPanel').then((mod) => ({
    default: mod.AudioMixerPanel,
  })),
);

const ROOT = path.resolve(__dirname, '../..');

const WAVE_111_GUIDE_SLUGS = [
  'add-16mm-film-scratches-dust-and-crt-scanlines-browser-video',
  'apply-bpm-synced-ping-pong-delay-and-tape-echo-audio-browser',
  'create-vintage-vhs-phosphor-grille-and-chromatic-aberration-browser',
  'fix-audio-hum-buzz-and-dialogue-clarity-in-browser-privately',
] as const;

function computePeak(samples: Float32Array, start: number, end: number): number {
  let maxVal = 0;
  const clampedStart = Math.max(0, start);
  const clampedEnd = Math.min(samples.length, end);
  for (let i = clampedStart; i < clampedEnd; i += 1) {
    const abs = Math.abs(samples[i]);
    if (abs > maxVal) maxVal = abs;
  }
  return maxVal;
}

function computeRms(samples: Float32Array, start = 0, end = samples.length): number {
  let sumSq = 0;
  let count = 0;
  const clampedStart = Math.max(0, start);
  const clampedEnd = Math.min(samples.length, end);
  for (let i = clampedStart; i < clampedEnd; i += 1) {
    const s = samples[i];
    sumSq += s * s;
    count += 1;
  }
  return count > 0 ? Math.sqrt(sumSq / count) : 0;
}

describe('Wave 111 — Pro-NLE Phase 46: Audio Stereo Delay, Tape Echo & Ping-Pong Rhythmic Sync DSP Engine + 528-Route Milestone SEO/AEO/GEO Expansion', () => {
  describe('1. Pure Zero-Dep Stereo Delay, Tape Echo & Ping-Pong DSP Engine (stereoDelayEchoDsp.ts)', () => {
    it('exports 4 deeply frozen presets with prototype-safe ReadonlyMap lookup', () => {
      expect(STEREO_DELAY_PRESETS).toHaveLength(4);
      expect(Object.isFrozen(STEREO_DELAY_PRESETS)).toBe(true);
      expect(STEREO_DELAY_PRESET_MAP.size).toBe(4);

      for (const preset of STEREO_DELAY_PRESETS) {
        expect(Object.isFrozen(preset)).toBe(true);
        expect(Object.isFrozen(preset.config)).toBe(true);
        expect(getStereoDelayPresetById(preset.id)).toBe(preset);
      }

      // Prototype-pollution safety
      expect(getStereoDelayPresetById('__proto__')).toBeUndefined();
      expect(getStereoDelayPresetById('constructor')).toBeUndefined();
      expect(getStereoDelayPresetById('toString')).toBeUndefined();
      expect(getStereoDelayPresetById('')).toBeUndefined();
      expect(getStereoDelayPresetById('non-existent-preset')).toBeUndefined();
    });

    it('clamps hostile NaN/Infinity/out-of-range inputs and validates enums via normalizeStereoDelayConfig', () => {
      const normalized = normalizeStereoDelayConfig({
        enabled: true,
        mode: 'invalid-mode' as StereoDelayConfig['mode'],
        syncDivision: '1/32' as StereoDelayConfig['syncDivision'],
        bpm: 999,
        delayTimeMs: -50,
        feedback: 1.5,
        wetMix: Infinity,
        dampingHz: NaN,
        highPassHz: 5000,
        tapeWowDepth: -3,
      });

      expect(Object.isFrozen(normalized)).toBe(true);
      expect(normalized.enabled).toBe(true);
      expect(normalized.mode).toBe('stereo');
      expect(normalized.syncDivision).toBe('free');
      expect(normalized.bpm).toBe(240);
      expect(normalized.delayTimeMs).toBe(10);
      expect(normalized.feedback).toBe(0.85);
      expect(normalized.wetMix).toBe(0);
      expect(normalized.dampingHz).toBe(8000);
      expect(normalized.highPassHz).toBe(1000);
      expect(normalized.tapeWowDepth).toBe(0);

      const fallback = normalizeStereoDelayConfig(null);
      expect(Object.isFrozen(fallback)).toBe(true);
      expect(fallback.enabled).toBe(false);
      expect(fallback.bpm).toBe(120);
      expect(fallback.feedback).toBe(0);
      expect(fallback.wetMix).toBe(0);
    });

    it('resolves exact beat-synced delay times across 1/4, 1/8, 1/8d, 1/16, and free', () => {
      const base = createBypassStereoDelayConfig();
      expect(Object.isFrozen(base)).toBe(true);

      // At 120 BPM: quarter = 500 ms, eighth = 250 ms, dotted eighth = 375 ms, sixteenth = 125 ms
      expect(resolveDelayTimeMs({ ...base, bpm: 120, syncDivision: '1/4' })).toBe(500);
      expect(resolveDelayTimeMs({ ...base, bpm: 120, syncDivision: '1/8' })).toBe(250);
      expect(resolveDelayTimeMs({ ...base, bpm: 120, syncDivision: '1/8d' })).toBe(375);
      expect(resolveDelayTimeMs({ ...base, bpm: 120, syncDivision: '1/16' })).toBe(125);
      expect(resolveDelayTimeMs({ ...base, bpm: 120, syncDivision: 'free', delayTimeMs: 412 })).toBe(
        412,
      );

      // Clamping to [10, 1500]
      expect(resolveDelayTimeMs({ ...base, bpm: 40, syncDivision: '1/4' })).toBe(1500);
      expect(resolveDelayTimeMs({ ...base, bpm: 240, syncDivision: 'free', delayTimeMs: 2 })).toBe(
        10,
      );
      expect(resolveDelayTimeMs({ ...base, bpm: 240, syncDivision: 'free', delayTimeMs: 9000 })).toBe(
        1500,
      );
    });

    it('returns non-mutating identity copies on bypass and handles empty, mismatched, and invalid sampleRate safely', () => {
      const sr = 48000;
      const len = 1024;
      const left = new Float32Array(len);
      const right = new Float32Array(len);
      for (let i = 0; i < len; i += 1) {
        left[i] = 0.4 * Math.sin((2 * Math.PI * 440 * i) / sr);
        right[i] = 0.3 * Math.cos((2 * Math.PI * 660 * i) / sr);
      }
      const leftSnapshot = new Float32Array(left);
      const rightSnapshot = new Float32Array(right);

      const bypass = createBypassStereoDelayConfig();
      const bypassResult = processStereoDelayEcho(left, right, sr, bypass);
      expect(Object.isFrozen(bypassResult)).toBe(true);
      expect(bypassResult.left).not.toBe(left);
      expect(bypassResult.right).not.toBe(right);
      expect(bypassResult.left).toEqual(leftSnapshot);
      expect(bypassResult.right).toEqual(rightSnapshot);
      expect(bypassResult.tailSamples).toBe(0);

      // Empty buffers
      const emptyResult = processStereoDelayEcho(
        new Float32Array(0),
        new Float32Array(0),
        sr,
        getStereoDelayPresetById('dotted-eighth-ping-pong')!.config,
      );
      expect(emptyResult.left.length).toBe(0);
      expect(emptyResult.right.length).toBe(0);
      expect(emptyResult.tailSamples).toBe(0);

      // Mismatched lengths
      const mismatched = processStereoDelayEcho(
        new Float32Array(256),
        new Float32Array(128),
        sr,
        getStereoDelayPresetById('wide-studio-delay')!.config,
      );
      expect(mismatched.left.length).toBe(128);
      expect(mismatched.right.length).toBe(128);

      // Invalid sampleRate
      const invalidSr = processStereoDelayEcho(
        left,
        right,
        0,
        getStereoDelayPresetById('dub-vintage-echo')!.config,
      );
      expect(invalidSr.left).toEqual(leftSnapshot);
      expect(invalidSr.right).toEqual(rightSnapshot);
      expect(invalidSr.tailSamples).toBe(0);

      // Active processing never mutates caller arrays
      processStereoDelayEcho(
        left,
        right,
        sr,
        getStereoDelayPresetById('dotted-eighth-ping-pong')!.config,
      );
      expect(left).toEqual(leftSnapshot);
      expect(right).toEqual(rightSnapshot);
    });

    it('bounces impulse echoes alternately L -> R -> L in ping-pong mode', () => {
      const sr = 10000; // 10 samples per ms for exact integer delay
      const delayMs = 50; // 500 samples
      const delaySamples = 500;
      const len = delaySamples * 4;
      const left = new Float32Array(len);
      const right = new Float32Array(len);
      left[0] = 0.8;
      right[0] = 0.8;

      const result = processStereoDelayEcho(left, right, sr, {
        enabled: true,
        mode: 'ping-pong',
        syncDivision: 'free',
        bpm: 120,
        delayTimeMs: delayMs,
        feedback: 0.6,
        wetMix: 1.0,
        dampingHz: 18000,
        highPassHz: 20,
        tapeWowDepth: 0,
      });

      expect(result.resolvedDelayMs).toBe(50);
      expect(result.tailSamples).toBeGreaterThan(delaySamples * 5);

      // Echo 1 at 1*D: strong on Left, silent on Right
      const echo1L = computePeak(result.left, delaySamples - 2, delaySamples + 10);
      const echo1R = computePeak(result.right, delaySamples - 2, delaySamples + 10);
      expect(echo1L).toBeGreaterThan(0.5);
      expect(echo1R).toBeLessThan(0.01);

      // Echo 2 at 2*D: strong on Right, silent on Left
      const echo2L = computePeak(result.left, delaySamples * 2 - 2, delaySamples * 2 + 10);
      const echo2R = computePeak(result.right, delaySamples * 2 - 2, delaySamples * 2 + 10);
      expect(echo2R).toBeGreaterThan(0.2);
      expect(echo2L).toBeLessThan(0.01);

      // Echo 3 at 3*D: bounces back to Left, silent on Right
      const echo3L = computePeak(result.left, delaySamples * 3 - 2, delaySamples * 3 + 10);
      const echo3R = computePeak(result.right, delaySamples * 3 - 2, delaySamples * 3 + 10);
      expect(echo3L).toBeGreaterThan(0.08);
      expect(echo3R).toBeLessThan(0.01);
    });

    it('attenuates high-frequency echo repeats in tape-echo mode via dampingHz LPF and stays finite in [-1, 1] under high feedback', () => {
      const sr = 48000;
      const delayMs = 40; // 1920 samples
      const delaySamples = Math.round((delayMs / 1000) * sr);
      const burstLen = 1200;
      const len = delaySamples * 5;
      const highFreqBurst = new Float32Array(len);
      for (let i = 0; i < burstLen; i += 1) {
        highFreqBurst[i] = 0.7 * Math.sin((2 * Math.PI * 6000 * i) / sr);
      }

      const brightTape = processStereoDelayEcho(highFreqBurst, highFreqBurst, sr, {
        enabled: true,
        mode: 'tape-echo',
        syncDivision: 'free',
        bpm: 120,
        delayTimeMs: delayMs,
        feedback: 0.75,
        wetMix: 1.0,
        dampingHz: 16000,
        highPassHz: 60,
        tapeWowDepth: 0.25,
      });

      const darkTape = processStereoDelayEcho(highFreqBurst, highFreqBurst, sr, {
        enabled: true,
        mode: 'tape-echo',
        syncDivision: 'free',
        bpm: 120,
        delayTimeMs: delayMs,
        feedback: 0.75,
        wetMix: 1.0,
        dampingHz: 1000,
        highPassHz: 60,
        tapeWowDepth: 0.25,
      });

      // Compare RMS energy of the 2nd+3rd echo tails
      const tailStart = delaySamples * 2;
      const tailEnd = delaySamples * 4;
      const brightRms = computeRms(brightTape.left, tailStart, tailEnd);
      const darkRms = computeRms(darkTape.left, tailStart, tailEnd);
      expect(brightRms).toBeGreaterThan(darkRms * 2.5);

      // Stress test with hot continuous signal + max feedback (0.85): all samples finite and in [-1, 1]
      const hotSignal = new Float32Array(sr);
      for (let i = 0; i < hotSignal.length; i += 1) {
        hotSignal[i] = 0.95 * Math.sin((2 * Math.PI * 300 * i) / sr);
      }
      const stress = processStereoDelayEcho(hotSignal, hotSignal, sr, {
        enabled: true,
        mode: 'tape-echo',
        syncDivision: '1/16',
        bpm: 180,
        delayTimeMs: 100,
        feedback: 0.85,
        wetMix: 0.9,
        dampingHz: 4500,
        highPassHz: 120,
        tapeWowDepth: 0.8,
      });
      let maxAbs = 0;
      let allFinite = true;
      for (let i = 0; i < stress.left.length; i += 1) {
        const l = stress.left[i];
        const r = stress.right[i];
        if (!Number.isFinite(l) || !Number.isFinite(r)) {
          allFinite = false;
          break;
        }
        const aL = Math.abs(l);
        const aR = Math.abs(r);
        if (aL > maxAbs) maxAbs = aL;
        if (aR > maxAbs) maxAbs = aR;
      }
      expect(allFinite).toBe(true);
      expect(maxAbs).toBeLessThanOrEqual(1);
      expect(maxAbs).toBeGreaterThan(0.5);
    });

    it('summarizes bypass and active delay configs concisely', () => {
      expect(summarizeStereoDelayConfig(createBypassStereoDelayConfig())).toBe(
        'Bypass (dry stereo)',
      );
      const pingPongPreset = getStereoDelayPresetById('dotted-eighth-ping-pong')!;
      expect(summarizeStereoDelayConfig(pingPongPreset.config)).toBe(
        'Ping-Pong · 1/8D (375 ms @ 120 BPM) · FB 45% · Mix 30%',
      );
      const slapbackPreset = getStereoDelayPresetById('analog-tape-slapback')!;
      expect(summarizeStereoDelayConfig(slapbackPreset.config)).toBe(
        'Tape Echo · 115 ms · FB 18% · Mix 28%',
      );
    });
  });

  describe('2. Lazy AudioMixerPanel Stereo Delay, Tape Echo & Ping-Pong UI Integration', () => {
    it('renders presets, sliders, bypass, and collapse toggle while preserving single role="status"', async () => {
      render(
        <Suspense fallback={<div>Loading mixer...</div>}>
          <LazyAudioMixerPanel />
        </Suspense>,
      );

      const panel = await waitFor(() => screen.getByTestId('stereo-delay-echo-panel'), {
        timeout: 5000,
      });
      expect(panel).toBeInTheDocument();

      // Preserve the panel's single role="status" invariant
      expect(screen.getAllByRole('status')).toHaveLength(1);

      const status = screen.getByTestId('stereo-delay-echo-status');
      expect(status).toHaveAttribute('aria-live', 'polite');
      expect(status).not.toHaveAttribute('role', 'status');
      expect(status.textContent).toBe('Bypass (dry stereo)');

      const pingPongBtn = screen.getByTestId('stereo-delay-echo-preset-dotted-eighth-ping-pong');
      const slapbackBtn = screen.getByTestId('stereo-delay-echo-preset-analog-tape-slapback');
      const dubBtn = screen.getByTestId('stereo-delay-echo-preset-dub-vintage-echo');
      const wideBtn = screen.getByTestId('stereo-delay-echo-preset-wide-studio-delay');

      expect(pingPongBtn).toHaveAttribute('aria-pressed', 'false');
      expect(slapbackBtn).toHaveAttribute('aria-pressed', 'false');
      expect(dubBtn).toHaveAttribute('aria-pressed', 'false');
      expect(wideBtn).toHaveAttribute('aria-pressed', 'false');

      // Select Dotted 1/8 Ping-Pong preset
      fireEvent.click(pingPongBtn);
      expect(pingPongBtn).toHaveAttribute('aria-pressed', 'true');
      expect(slapbackBtn).toHaveAttribute('aria-pressed', 'false');
      expect(status.textContent).toBe('Ping-Pong · 1/8D (375 ms @ 120 BPM) · FB 45% · Mix 30%');

      // Select Dub Vintage Echo preset
      fireEvent.click(dubBtn);
      expect(dubBtn).toHaveAttribute('aria-pressed', 'true');
      expect(pingPongBtn).toHaveAttribute('aria-pressed', 'false');
      expect(status.textContent).toContain('Tape Echo');
      expect(status.textContent).toContain('110 BPM');

      // Adjust BPM, Feedback, Wet Mix, and Tape Damping sliders
      fireEvent.change(screen.getByTestId('stereo-delay-echo-bpm'), {
        target: { value: '140' },
      });
      fireEvent.change(screen.getByTestId('stereo-delay-echo-feedback'), {
        target: { value: '55' },
      });
      fireEvent.change(screen.getByTestId('stereo-delay-echo-wet-mix'), {
        target: { value: '40' },
      });
      fireEvent.change(screen.getByTestId('stereo-delay-echo-damping'), {
        target: { value: '3200' },
      });
      expect(dubBtn).toHaveAttribute('aria-pressed', 'false');
      expect(status.textContent).toContain('140 BPM');
      expect(status.textContent).toContain('FB 55%');
      expect(status.textContent).toContain('Mix 40%');

      // Reset to Bypass
      fireEvent.click(screen.getByTestId('stereo-delay-echo-reset'));
      expect(status.textContent).toBe('Bypass (dry stereo)');

      // Collapse & expand cleanly
      const collapseBtn = screen.getByTestId('stereo-delay-echo-collapse-toggle');
      expect(collapseBtn).toHaveAttribute('aria-expanded', 'true');
      fireEvent.click(collapseBtn);
      expect(collapseBtn).toHaveAttribute('aria-expanded', 'false');
      expect(screen.queryByTestId('stereo-delay-echo-status')).toBeNull();
      fireEvent.click(collapseBtn);
      expect(collapseBtn).toHaveAttribute('aria-expanded', 'true');
      expect(screen.getByTestId('stereo-delay-echo-status')).toBeInTheDocument();
    });
  });

  describe('3. 528-Route Milestone SEO/AEO/GEO Expansion Parity', () => {
    it('registers 4 net-new Wave 111 guides without duplicates and updates sitemap.xml, llms.txt & llms-full.txt to 528 routes', () => {
      const indexRaw = fs.readFileSync(
        path.join(ROOT, 'src/lib/seo/data/programmaticIndex.json'),
        'utf8',
      );
      const indexEntries = JSON.parse(indexRaw) as Array<{ slug: string; path: string }>;
      const slugs = indexEntries.map((entry) => entry.slug);

      // Zero duplicate slugs across programmaticIndex.json
      expect(new Set(slugs).size).toBe(slugs.length);

      for (const slug of WAVE_111_GUIDE_SLUGS) {
        expect(slugs).toContain(slug);
        const guideFile = path.join(ROOT, 'src/lib/seo/data/programmatic', `${slug}.json`);
        expect(fs.existsSync(guideFile)).toBe(true);
        const parsed = JSON.parse(fs.readFileSync(guideFile, 'utf8')) as {
          slug: string;
          directAnswer: string;
          howTo: unknown[];
          faqs: unknown[];
          relatedPaths: string[];
        };
        expect(parsed.slug).toBe(slug);
        expect(parsed.directAnswer.length).toBeGreaterThan(80);
        expect(parsed.howTo.length).toBeGreaterThanOrEqual(3);
        expect(parsed.faqs.length).toBeGreaterThanOrEqual(3);
        expect(parsed.relatedPaths).toContain('/editor');
      }

      const sitemap = fs.readFileSync(path.join(ROOT, 'public/sitemap.xml'), 'utf8');
      const locMatches = sitemap.match(/<loc>[^<]+<\/loc>/g) ?? [];
      expect(locMatches.length).toBeGreaterThanOrEqual(528);

      for (const slug of WAVE_111_GUIDE_SLUGS) {
        expect(sitemap).toContain(`/guides/${slug}</loc>`);
      }

      const llmsTxt = fs.readFileSync(path.join(ROOT, 'public/llms.txt'), 'utf8');
      const llmsFullTxt = fs.readFileSync(path.join(ROOT, 'public/llms-full.txt'), 'utf8');
      const llmsRouteMatch = llmsTxt.match(/\((\d+)\s+prerendered routes/);
      const llmsFullRouteMatch = llmsFullTxt.match(/Prerendered Coverage:\s+(\d+)\s+static/);
      expect(Number(llmsRouteMatch?.[1] ?? 0)).toBeGreaterThanOrEqual(528);
      expect(Number(llmsFullRouteMatch?.[1] ?? 0)).toBeGreaterThanOrEqual(528);

      for (const slug of WAVE_111_GUIDE_SLUGS) {
        expect(llmsTxt).toContain(`/guides/${slug}`);
      }
    });
  });
});
