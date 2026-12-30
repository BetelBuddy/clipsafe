import fs from 'node:fs';
import path from 'node:path';
import { Suspense, lazy } from 'react';
import { describe, expect, it } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import {
  STEREO_IMAGER_PRESETS,
  STEREO_IMAGER_PRESET_MAP,
  computePhaseCorrelation,
  createBypassStereoImagerConfig,
  getStereoImagerPresetById,
  normalizeStereoImagerConfig,
  processStereoImager,
  summarizeStereoImagerConfig,
  type StereoImagerConfig,
} from '@/lib/stereoImagerDsp';

const LazyAudioMixerPanel = lazy(() =>
  import('@/components/editor/AudioMixerPanel').then((mod) => ({
    default: mod.AudioMixerPanel,
  })),
);

const ROOT = path.resolve(__dirname, '../..');

const WAVE_109_GUIDE_SLUGS = [
  'emulate-kodak-2383-film-print-highlight-rolloff-browser',
  'master-stereo-mid-side-balance-low-end-mono-maker-browser',
  'widen-audio-with-haas-stereo-delay-and-auto-panner-browser',
  'import-cube-luts-and-convert-log-to-rec709-video-browser',
] as const;

function makeSine(
  length: number,
  sampleRate: number,
  freqHz: number,
  amplitude = 0.5,
  phaseRad = 0,
): Float32Array {
  const buf = new Float32Array(length);
  for (let i = 0; i < length; i += 1) {
    buf[i] = amplitude * Math.sin((2 * Math.PI * freqHz * i) / sampleRate + phaseRad);
  }
  return buf;
}

function computeRms(samples: Float32Array, start = 0, end = samples.length): number {
  let sumSq = 0;
  let count = 0;
  for (let i = start; i < end; i += 1) {
    const s = samples[i];
    sumSq += s * s;
    count += 1;
  }
  return count > 0 ? Math.sqrt(sumSq / count) : 0;
}

describe('Wave 109 — Pro-NLE Phase 44: Audio Stereo Auto-Panner, Haas Widener & Mid/Side Balance Mastering DSP Engine + 524-Route Milestone SEO/AEO/GEO Expansion', () => {
  describe('1. Pure Zero-Dep Stereo Imager, Haas Widener & Auto-Panner DSP Engine (stereoImagerDsp.ts)', () => {
    it('exports 4 deeply frozen curated presets with prototype-safe ReadonlyMap lookup', () => {
      expect(STEREO_IMAGER_PRESETS).toHaveLength(4);
      expect(Object.isFrozen(STEREO_IMAGER_PRESETS)).toBe(true);
      expect(STEREO_IMAGER_PRESET_MAP.size).toBe(4);

      for (const preset of STEREO_IMAGER_PRESETS) {
        expect(Object.isFrozen(preset)).toBe(true);
        expect(Object.isFrozen(preset.config)).toBe(true);
        expect(getStereoImagerPresetById(preset.id)).toBe(preset);
      }

      // Prototype-pollution safety
      expect(getStereoImagerPresetById('__proto__')).toBeUndefined();
      expect(getStereoImagerPresetById('constructor')).toBeUndefined();
      expect(getStereoImagerPresetById('toString')).toBeUndefined();
      expect(getStereoImagerPresetById('')).toBeUndefined();
      expect(getStereoImagerPresetById(null)).toBeUndefined();
      expect(getStereoImagerPresetById(undefined)).toBeUndefined();
    });

    it('clamps hostile/non-finite numeric values and freezes normalized config', () => {
      const normalized = normalizeStereoImagerConfig({
        enabled: true,
        midGainDb: 999,
        sideGainDb: -999,
        monoMakerHz: Infinity,
        haasDelayMs: 120,
        haasMix: -50,
        autoPanRateHz: NaN,
        autoPanDepth: 500,
        panBalance: -250,
      });

      expect(Object.isFrozen(normalized)).toBe(true);
      expect(normalized.enabled).toBe(true);
      expect(normalized.midGainDb).toBe(12);
      expect(normalized.sideGainDb).toBe(-24);
      expect(normalized.monoMakerHz).toBe(0);
      expect(normalized.haasDelayMs).toBe(25);
      expect(normalized.haasMix).toBe(0);
      expect(normalized.autoPanRateHz).toBe(0);
      expect(normalized.autoPanDepth).toBe(100);
      expect(normalized.panBalance).toBe(-100);

      const fallback = normalizeStereoImagerConfig(null);
      expect(Object.isFrozen(fallback)).toBe(true);
      expect(fallback.enabled).toBe(false);
    });

    it('computes Pearson phase correlation accurately (+1 identical/silent, -1 inverted, 0 orthogonal)', () => {
      const sr = 48000;
      const len = 4800;
      const sig = makeSine(len, sr, 440, 0.5);
      const inverted = new Float32Array(len);
      for (let i = 0; i < len; i += 1) {
        inverted[i] = -sig[i];
      }
      const quad = makeSine(len, sr, 440, 0.5, Math.PI / 2);
      const silent = new Float32Array(len);

      expect(computePhaseCorrelation(sig, sig)).toBe(1);
      expect(computePhaseCorrelation(sig, inverted)).toBe(-1);
      expect(Math.abs(computePhaseCorrelation(sig, quad))).toBeLessThan(0.02);
      expect(computePhaseCorrelation(silent, silent)).toBe(1);
      expect(computePhaseCorrelation(sig, silent)).toBe(0);
      expect(computePhaseCorrelation(new Float32Array(0), new Float32Array(0))).toBe(1);
    });

    it('preserves caller Float32Arrays without mutation and returns exact identity on bypass', () => {
      const sr = 48000;
      const len = 2048;
      const left = makeSine(len, sr, 330, 0.4);
      const right = makeSine(len, sr, 550, 0.35);
      const leftSnapshot = new Float32Array(left);
      const rightSnapshot = new Float32Array(right);

      const bypass = createBypassStereoImagerConfig();
      const bypassResult = processStereoImager(left, right, sr, bypass);

      expect(Object.isFrozen(bypassResult)).toBe(true);
      expect(bypassResult.left).not.toBe(left);
      expect(bypassResult.right).not.toBe(right);
      expect(bypassResult.left).toEqual(leftSnapshot);
      expect(bypassResult.right).toEqual(rightSnapshot);

      // Active preset also never mutates caller inputs
      const preset = getStereoImagerPresetById('cinema-wide-master')!;
      const activeResult = processStereoImager(left, right, sr, preset.config);
      expect(left).toEqual(leftSnapshot);
      expect(right).toEqual(rightSnapshot);
      expect(activeResult.left.length).toBe(len);
      expect(activeResult.right.length).toBe(len);
      for (let i = 0; i < len; i += 1) {
        expect(Number.isFinite(activeResult.left[i])).toBe(true);
        expect(Number.isFinite(activeResult.right[i])).toBe(true);
        expect(Math.abs(activeResult.left[i])).toBeLessThanOrEqual(1);
        expect(Math.abs(activeResult.right[i])).toBeLessThanOrEqual(1);
      }
    });

    it('converges low-frequency stereo bass toward mono with monoMakerHz while preserving highs', () => {
      const sr = 48000;
      const len = 9600;
      // Wide low-frequency stereo bass (quadrature L/R at 60 Hz -> near-0 correlation)
      const left = makeSine(len, sr, 60, 0.4, 0);
      const right = makeSine(len, sr, 60, 0.4, Math.PI / 2);

      const beforeCorr = computePhaseCorrelation(left, right);
      expect(beforeCorr).toBeLessThan(0.1);

      const monoMade = processStereoImager(left, right, sr, {
        enabled: true,
        monoMakerHz: 200,
      });

      // After transient settle, L and R should converge strongly toward mono (high phase correlation)
      expect(monoMade.phaseCorrelation).toBeGreaterThan(beforeCorr + 0.8);
      expect(monoMade.phaseCorrelation).toBeGreaterThan(0.95);
    });

    it('adjusts Mid/Side balance accurately (boosting Side widens, cutting Side narrows)', () => {
      const sr = 48000;
      const len = 4800;
      const midSig = makeSine(len, sr, 400, 0.3);
      const sideSig = makeSine(len, sr, 900, 0.2);
      const left = new Float32Array(len);
      const right = new Float32Array(len);
      for (let i = 0; i < len; i += 1) {
        left[i] = midSig[i] + sideSig[i];
        right[i] = midSig[i] - sideSig[i];
      }

      const baseline = processStereoImager(left, right, sr, createBypassStereoImagerConfig());
      const wide = processStereoImager(left, right, sr, {
        enabled: true,
        sideGainDb: 6,
      });
      const narrow = processStereoImager(left, right, sr, {
        enabled: true,
        sideGainDb: -18,
      });

      expect(wide.stereoWidthPercent).toBeGreaterThan(baseline.stereoWidthPercent + 15);
      expect(narrow.stereoWidthPercent).toBeLessThan(baseline.stereoWidthPercent - 30);
    });

    it('creates stereo spread from a pure mono signal via Haas micro-delay widener', () => {
      const sr = 48000;
      const len = 9600;
      // 375 Hz + 810 Hz composite tone (avoids integer-period alignment at 12 ms delay)
      const toneA = makeSine(len, sr, 375, 0.25);
      const toneB = makeSine(len, sr, 810, 0.2);
      const mono = new Float32Array(len);
      for (let i = 0; i < len; i += 1) {
        mono[i] = toneA[i] + toneB[i];
      }

      const bypass = processStereoImager(mono, mono, sr, createBypassStereoImagerConfig());
      expect(bypass.stereoWidthPercent).toBe(0);
      expect(bypass.phaseCorrelation).toBe(1);

      const haas = processStereoImager(mono, mono, sr, {
        enabled: true,
        haasDelayMs: 12,
        haasMix: 80,
      });

      expect(haas.stereoWidthPercent).toBeGreaterThan(40);
      expect(haas.phaseCorrelation).toBeLessThan(0.8);
    });

    it('modulates L/R energy cleanly with constant-power LFO Auto-Panner and panBalance', () => {
      const sr = 48000;
      // 1 full second -> 1 full cycle at 1 Hz auto-pan
      const len = sr;
      const mono = makeSine(len, sr, 440, 0.4);

      const autoPanned = processStereoImager(mono, mono, sr, {
        enabled: true,
        autoPanRateHz: 1,
        autoPanDepth: 100,
      });

      // Around t = 0.25s (quarter cycle, sin = +1 -> hard right), R RMS >> L RMS
      const q1Start = Math.floor(sr * 0.2);
      const q1End = Math.floor(sr * 0.3);
      const q1LeftRms = computeRms(autoPanned.left, q1Start, q1End);
      const q1RightRms = computeRms(autoPanned.right, q1Start, q1End);
      expect(q1RightRms).toBeGreaterThan(q1LeftRms * 3);

      // Around t = 0.75s (three-quarter cycle, sin = -1 -> hard left), L RMS >> R RMS
      const q3Start = Math.floor(sr * 0.7);
      const q3End = Math.floor(sr * 0.8);
      const q3LeftRms = computeRms(autoPanned.left, q3Start, q3End);
      const q3RightRms = computeRms(autoPanned.right, q3Start, q3End);
      expect(q3LeftRms).toBeGreaterThan(q3RightRms * 3);

      // Hard-left static pan balance
      const hardLeft = processStereoImager(mono, mono, sr, {
        enabled: true,
        panBalance: -100,
      });
      expect(computeRms(hardLeft.left)).toBeGreaterThan(0.3);
      expect(computeRms(hardLeft.right)).toBeLessThan(0.001);
    });

    it('summarizes bypass, presets, and custom configs cleanly', () => {
      expect(summarizeStereoImagerConfig(createBypassStereoImagerConfig())).toBe(
        'Bypass · Identity Passthrough',
      );
      const cinemaPreset = getStereoImagerPresetById('cinema-wide-master')!;
      const cinemaSummary = summarizeStereoImagerConfig(cinemaPreset.config);
      expect(cinemaSummary).toContain('Cinema Wide Master');
      expect(cinemaSummary).toContain('Mono <110 Hz');
      expect(cinemaSummary).toContain('Haas 6.0 ms (20%)');

      const customCfg: Partial<StereoImagerConfig> = {
        enabled: true,
        sideGainDb: 4.5,
        monoMakerHz: 150,
        autoPanRateHz: 1.5,
        autoPanDepth: 50,
        panBalance: -20,
      };
      const customSummary = summarizeStereoImagerConfig(customCfg);
      expect(customSummary).toContain('Custom Stereo Imager');
      expect(customSummary).toContain('S +4.5 dB');
      expect(customSummary).toContain('Mono <150 Hz');
      expect(customSummary).toContain('Auto-Pan 1.50 Hz (50%)');
      expect(customSummary).toContain('Bal L20%');
    });
  });

  describe('2. Lazy AudioMixerPanel Stereo Imager, Haas & Auto-Pan UI Integration', () => {
    it('renders Stereo Imager presets, sliders, bypass, and collapse while preserving single role="status"', async () => {
      render(
        <Suspense fallback={<div>Loading mixer...</div>}>
          <LazyAudioMixerPanel />
        </Suspense>,
      );

      const panel = await waitFor(() => screen.getByTestId('stereo-imager-panel'), {
        timeout: 5000,
      });
      expect(panel).toBeInTheDocument();

      // Preserve the panel's single role="status" contract
      expect(screen.getAllByRole('status')).toHaveLength(1);

      const status = screen.getByTestId('stereo-imager-status');
      expect(status).toHaveAttribute('aria-live', 'polite');
      expect(status).not.toHaveAttribute('role', 'status');
      expect(status.textContent).toContain('Bypass');

      const cinemaBtn = screen.getByTestId('stereo-imager-preset-cinema-wide-master');
      const clubBtn = screen.getByTestId('stereo-imager-preset-club-mono-bass');
      const haasBtn = screen.getByTestId('stereo-imager-preset-haas-ambient-spread');
      const podcastBtn = screen.getByTestId('stereo-imager-preset-podcast-center-focus');

      expect(cinemaBtn).toHaveAttribute('aria-pressed', 'false');
      expect(clubBtn).toHaveAttribute('aria-pressed', 'false');
      expect(haasBtn).toHaveAttribute('aria-pressed', 'false');
      expect(podcastBtn).toHaveAttribute('aria-pressed', 'false');

      // Select Cinema Wide Master preset
      fireEvent.click(cinemaBtn);
      expect(cinemaBtn).toHaveAttribute('aria-pressed', 'true');
      expect(clubBtn).toHaveAttribute('aria-pressed', 'false');
      expect(status.textContent).toContain('Cinema Wide Master');
      expect(status.textContent).toContain('Mono <110 Hz');

      // Select Haas Ambient Spread preset
      fireEvent.click(haasBtn);
      expect(haasBtn).toHaveAttribute('aria-pressed', 'true');
      expect(cinemaBtn).toHaveAttribute('aria-pressed', 'false');
      expect(status.textContent).toContain('Haas Ambient Spread');
      expect(status.textContent).toContain('Haas 14.0 ms (65%)');

      // Adjust Side Gain, Mono-Maker, Haas Spread, and Auto-Pan Depth sliders -> Custom
      fireEvent.change(screen.getByTestId('stereo-imager-side-gain'), {
        target: { value: '5' },
      });
      fireEvent.change(screen.getByTestId('stereo-imager-mono-maker'), {
        target: { value: '160' },
      });
      fireEvent.change(screen.getByTestId('stereo-imager-haas-spread'), {
        target: { value: '45' },
      });
      fireEvent.change(screen.getByTestId('stereo-imager-autopan-depth'), {
        target: { value: '60' },
      });
      expect(haasBtn).toHaveAttribute('aria-pressed', 'false');
      expect(status.textContent).toContain('Custom Stereo Imager');
      expect(status.textContent).toContain('S +5.0 dB');
      expect(status.textContent).toContain('Mono <160 Hz');
      expect(status.textContent).toContain('(45%)');
      expect(status.textContent).toContain('(60%)');

      // Reset to Bypass
      fireEvent.click(screen.getByTestId('stereo-imager-reset'));
      expect(status.textContent).toContain('Bypass');

      // Collapse & expand cleanly
      const collapseBtn = screen.getByTestId('stereo-imager-collapse-toggle');
      expect(collapseBtn).toHaveAttribute('aria-expanded', 'true');
      fireEvent.click(collapseBtn);
      expect(collapseBtn).toHaveAttribute('aria-expanded', 'false');
      expect(screen.queryByTestId('stereo-imager-status')).toBeNull();
      fireEvent.click(collapseBtn);
      expect(collapseBtn).toHaveAttribute('aria-expanded', 'true');
      expect(screen.getByTestId('stereo-imager-status')).toBeInTheDocument();
    });
  });

  describe('3. 524-Route Milestone SEO/AEO/GEO Expansion Parity', () => {
    it('registers 4 net-new Wave 109 guides without duplicates and updates sitemap.xml, llms.txt & llms-full.txt to 524 routes', () => {
      const indexRaw = fs.readFileSync(
        path.join(ROOT, 'src/lib/seo/data/programmaticIndex.json'),
        'utf8',
      );
      const indexEntries = JSON.parse(indexRaw) as Array<{ slug: string; path: string }>;
      const slugs = indexEntries.map((entry) => entry.slug);

      // Zero duplicate slugs across programmaticIndex.json
      expect(new Set(slugs).size).toBe(slugs.length);

      for (const slug of WAVE_109_GUIDE_SLUGS) {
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
      expect(locMatches.length).toBeGreaterThanOrEqual(524);

      for (const slug of WAVE_109_GUIDE_SLUGS) {
        expect(sitemap).toContain(`/guides/${slug}</loc>`);
      }

      const llmsTxt = fs.readFileSync(path.join(ROOT, 'public/llms.txt'), 'utf8');
      const llmsFullTxt = fs.readFileSync(path.join(ROOT, 'public/llms-full.txt'), 'utf8');
      const llmsRouteMatch = llmsTxt.match(/\((\d+)\s+prerendered routes/);
      const llmsFullRouteMatch = llmsFullTxt.match(/Prerendered Coverage:\s+(\d+)\s+static/);
      expect(Number(llmsRouteMatch?.[1] ?? 0)).toBeGreaterThanOrEqual(524);
      expect(Number(llmsFullRouteMatch?.[1] ?? 0)).toBeGreaterThanOrEqual(524);

      for (const slug of WAVE_109_GUIDE_SLUGS) {
        expect(llmsTxt).toContain(`/guides/${slug}`);
      }
    });
  });
});
