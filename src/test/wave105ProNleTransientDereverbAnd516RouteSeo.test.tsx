import fs from 'node:fs';
import path from 'node:path';
import { Suspense } from 'react';
import { afterEach, describe, expect, it } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import {
  DEFAULT_TRANSIENT_DEREVERB_PRESET_ID,
  TRANSIENT_DEREVERB_PRESETS,
  TRANSIENT_DEREVERB_PRESET_MAP,
  createBypassTransientDereverbConfig,
  getTransientDereverbPreset,
  normalizeTransientDereverbConfig,
  processTransientDereverbBuffer,
  summarizeTransientDereverbConfig,
  type TransientDereverbPresetId,
} from '@/lib/transientDereverbDsp';
import { LazyAudioMixerPanel } from '@/components/editor/lazyPanels';

const ROOT = process.cwd();

const WAVE_105_GUIDE_SLUGS = [
  'remove-room-echo-dereverb-and-shape-audio-transients-browser',
  'add-35mm-film-gate-weave-flicker-and-anamorphic-matte-browser',
  'apply-halation-film-bloom-and-promist-diffusion-browser-editor',
  'add-harmonic-exciter-sub-bass-and-tape-warmth-audio-browser',
] as const;

function computeRms(samples: Float32Array, start: number, end: number): number {
  let sumSq = 0;
  const clampedStart = Math.max(0, start);
  const clampedEnd = Math.min(samples.length, end);
  const count = Math.max(1, clampedEnd - clampedStart);
  for (let i = clampedStart; i < clampedEnd; i += 1) {
    const v = samples[i];
    sumSq += v * v;
  }
  return Math.sqrt(sumSq / count);
}

describe('Wave 105 — Pro-NLE Phase 40: Audio Transient Shaper, Dynamic Punch & Acoustic De-Reverb DSP Engine + 516-Route Milestone SEO/AEO/GEO Expansion', () => {
  afterEach(() => {
    cleanup();
  });

  describe('1. Pure Zero-Dep Audio Transient Shaper & Acoustic De-Reverb DSP Engine (src/lib/transientDereverbDsp.ts)', () => {
    it('exports 4 deeply frozen presets, ReadonlyMap lookup, and prototype-pollution-safe fallback', () => {
      expect(TRANSIENT_DEREVERB_PRESETS).toHaveLength(4);
      expect(Object.isFrozen(TRANSIENT_DEREVERB_PRESETS)).toBe(true);
      expect(TRANSIENT_DEREVERB_PRESET_MAP.size).toBe(4);

      const expectedIds: readonly TransientDereverbPresetId[] = [
        'vocal-room-dry',
        'percussive-punch',
        'dialogue-crisp-close',
        'bypass-clean',
      ];

      for (const id of expectedIds) {
        const preset = TRANSIENT_DEREVERB_PRESET_MAP.get(id);
        expect(preset).toBeDefined();
        expect(Object.isFrozen(preset)).toBe(true);
        expect(Object.isFrozen(preset!.config)).toBe(true);
        expect(getTransientDereverbPreset(id)).toBe(preset);
      }

      expect(getTransientDereverbPreset('unknown').id).toBe(DEFAULT_TRANSIENT_DEREVERB_PRESET_ID);
      expect(getTransientDereverbPreset('').id).toBe(DEFAULT_TRANSIENT_DEREVERB_PRESET_ID);
      expect(getTransientDereverbPreset(null).id).toBe(DEFAULT_TRANSIENT_DEREVERB_PRESET_ID);
      expect(getTransientDereverbPreset(undefined).id).toBe(DEFAULT_TRANSIENT_DEREVERB_PRESET_ID);
      expect(getTransientDereverbPreset('__proto__').id).toBe(DEFAULT_TRANSIENT_DEREVERB_PRESET_ID);
      expect(getTransientDereverbPreset('constructor').id).toBe(DEFAULT_TRANSIENT_DEREVERB_PRESET_ID);
      expect(getTransientDereverbPreset('toString').id).toBe(DEFAULT_TRANSIENT_DEREVERB_PRESET_ID);
    });

    it('normalizes, clamps, and deeply freezes configs safely against NaN, Infinity, and out-of-range inputs', () => {
      const clampedHigh = normalizeTransientDereverbConfig({
        enabled: true,
        attackGainDb: 48,
        sustainGainDb: 36,
        deReverbStrength: 4.5,
        roomTailMs: 1200,
        outputTrimDb: 18,
      });

      expect(Object.isFrozen(clampedHigh)).toBe(true);
      expect(clampedHigh.enabled).toBe(true);
      expect(clampedHigh.attackGainDb).toBe(12);
      expect(clampedHigh.sustainGainDb).toBe(12);
      expect(clampedHigh.deReverbStrength).toBe(1);
      expect(clampedHigh.roomTailMs).toBe(400);
      expect(clampedHigh.outputTrimDb).toBe(6);

      const clampedLow = normalizeTransientDereverbConfig({
        enabled: false,
        attackGainDb: -30,
        sustainGainDb: -25,
        deReverbStrength: -2,
        roomTailMs: 5,
        outputTrimDb: -40,
      });

      expect(clampedLow.enabled).toBe(false);
      expect(clampedLow.attackGainDb).toBe(-12);
      expect(clampedLow.sustainGainDb).toBe(-12);
      expect(clampedLow.deReverbStrength).toBe(0);
      expect(clampedLow.roomTailMs).toBe(40);
      expect(clampedLow.outputTrimDb).toBe(-12);

      const hostile = normalizeTransientDereverbConfig({
        enabled: true,
        attackGainDb: Number.NaN,
        sustainGainDb: Number.POSITIVE_INFINITY,
        deReverbStrength: Number.NEGATIVE_INFINITY,
        roomTailMs: Number.NaN,
        outputTrimDb: Number.POSITIVE_INFINITY,
      });

      expect(hostile.attackGainDb).toBe(0);
      expect(hostile.sustainGainDb).toBe(0);
      expect(hostile.deReverbStrength).toBe(0);
      expect(hostile.roomTailMs).toBe(140);
      expect(hostile.outputTrimDb).toBe(0);

      expect(normalizeTransientDereverbConfig(null).enabled).toBe(false);
      expect(normalizeTransientDereverbConfig(undefined).enabled).toBe(false);
    });

    it('is non-mutating, preserves identity on bypass/neutral, boosts transient attack, attenuates reverb tail, and guarantees finite [-1, 1] bounds', () => {
      const sampleRate = 48000;
      const totalSamples = 14400; // 300 ms
      const input = new Float32Array(totalSamples);

      // Construct a synthetic transient burst (0–25ms at 0.65) followed by a decaying room tail (25–300ms)
      const burstEnd = 1200; // 25 ms
      for (let i = 0; i < totalSamples; i += 1) {
        const carrier = Math.sin((2 * Math.PI * 440 * i) / sampleRate);
        if (i < burstEnd) {
          input[i] = 0.65 * carrier;
        } else {
          const decay = Math.exp(-(i - burstEnd) / (0.14 * sampleRate));
          input[i] = 0.16 * decay * carrier;
        }
      }
      const snapshot = new Float32Array(input);

      // 1. Exact identity copy on bypass without mutating input
      const bypassed = processTransientDereverbBuffer(
        input,
        sampleRate,
        createBypassTransientDereverbConfig(),
      );
      expect(bypassed).not.toBe(input);
      expect(bypassed).toEqual(input);
      expect(input).toEqual(snapshot);

      // 2. Neutral enabled config returns exact identity copy
      const neutralEnabled = processTransientDereverbBuffer(input, sampleRate, {
        enabled: true,
        attackGainDb: 0,
        sustainGainDb: 0,
        deReverbStrength: 0,
        outputTrimDb: 0,
      });
      expect(neutralEnabled).toEqual(input);

      // 3. Transient attack boost raises initial onset energy compared to dry input
      const attackBoosted = processTransientDereverbBuffer(input, sampleRate, {
        enabled: true,
        attackGainDb: 8,
        sustainGainDb: 0,
        deReverbStrength: 0,
        roomTailMs: 140,
        outputTrimDb: 0,
      });
      const dryAttackRms = computeRms(input, 48, 480);
      const wetAttackRms = computeRms(attackBoosted, 48, 480);
      expect(wetAttackRms).toBeGreaterThan(dryAttackRms * 1.15);

      // 4. Acoustic de-reverb + sustain reduction attenuates the decaying room tail while preserving direct onset
      const deReverbed = processTransientDereverbBuffer(input, sampleRate, {
        enabled: true,
        attackGainDb: 0,
        sustainGainDb: -4,
        deReverbStrength: 0.85,
        roomTailMs: 220,
        outputTrimDb: 0,
      });
      const dryTailRms = computeRms(input, 2400, 9600);
      const wetTailRms = computeRms(deReverbed, 2400, 9600);
      expect(wetTailRms).toBeLessThan(dryTailRms * 0.55);

      // 5. All active presets keep every sample finite and strictly within [-1, 1]
      for (const presetId of [
        'vocal-room-dry',
        'percussive-punch',
        'dialogue-crisp-close',
      ] as const) {
        const out = processTransientDereverbBuffer(
          input,
          sampleRate,
          getTransientDereverbPreset(presetId).config,
        );
        expect(out.length).toBe(totalSamples);
        for (let i = 0; i < totalSamples; i += 1) {
          expect(Number.isFinite(out[i])).toBe(true);
          expect(out[i]).toBeGreaterThanOrEqual(-1);
          expect(out[i]).toBeLessThanOrEqual(1);
        }
      }

      // 6. Empty buffer, invalid sampleRate, and hostile NaN/Infinity/extreme sample safety
      expect(
        processTransientDereverbBuffer(
          new Float32Array(0),
          sampleRate,
          getTransientDereverbPreset('vocal-room-dry').config,
        ).length,
      ).toBe(0);

      const hostileSamples = new Float32Array([
        Number.NaN,
        Number.POSITIVE_INFINITY,
        Number.NEGATIVE_INFINITY,
        4.5,
        -4.5,
      ]);

      const invalidSrOut = processTransientDereverbBuffer(
        hostileSamples,
        Number.NaN,
        getTransientDereverbPreset('percussive-punch').config,
      );
      expect(invalidSrOut.length).toBe(5);
      for (let i = 0; i < invalidSrOut.length; i += 1) {
        expect(Number.isFinite(invalidSrOut[i])).toBe(true);
        expect(invalidSrOut[i]).toBeGreaterThanOrEqual(-1);
        expect(invalidSrOut[i]).toBeLessThanOrEqual(1);
      }

      const extremeOut = processTransientDereverbBuffer(hostileSamples, sampleRate, {
        enabled: true,
        attackGainDb: 12,
        sustainGainDb: 12,
        deReverbStrength: 0,
        outputTrimDb: 6,
      });
      for (let i = 0; i < extremeOut.length; i += 1) {
        expect(Number.isFinite(extremeOut[i])).toBe(true);
        expect(extremeOut[i]).toBeGreaterThanOrEqual(-1);
        expect(extremeOut[i]).toBeLessThanOrEqual(1);
      }
    });

    it('produces deeply frozen summaries for bypass, curated presets, and custom configs', () => {
      const bypassSummary = summarizeTransientDereverbConfig(createBypassTransientDereverbConfig());
      expect(Object.isFrozen(bypassSummary)).toBe(true);
      expect(bypassSummary.active).toBe(false);
      expect(bypassSummary.transientCharacter).toBe('Bypass');
      expect(bypassSummary.deReverbPercent).toBe(0);
      expect(bypassSummary.summaryLabel).toContain('Bypass');

      const vocalSummary = summarizeTransientDereverbConfig(
        getTransientDereverbPreset('vocal-room-dry').config,
      );
      expect(Object.isFrozen(vocalSummary)).toBe(true);
      expect(vocalSummary.active).toBe(true);
      expect(vocalSummary.transientCharacter).toBe('Dry Room Focus');
      expect(vocalSummary.deReverbPercent).toBe(65);
      expect(vocalSummary.summaryLabel).toContain('Vocal Room Dry');
      expect(vocalSummary.summaryLabel).toContain('De-Reverb 65%');

      const punchSummary = summarizeTransientDereverbConfig(
        getTransientDereverbPreset('percussive-punch').config,
      );
      expect(punchSummary.active).toBe(true);
      expect(punchSummary.transientCharacter).toBe('Punchy Attack');
      expect(punchSummary.deReverbPercent).toBe(25);

      const customSummary = summarizeTransientDereverbConfig({
        enabled: true,
        attackGainDb: 4.5,
        sustainGainDb: -2.5,
        deReverbStrength: 0.4,
        roomTailMs: 160,
        outputTrimDb: -0.5,
      });
      expect(customSummary.active).toBe(true);
      expect(customSummary.deReverbPercent).toBe(40);
      expect(customSummary.summaryLabel).toContain('Custom Shaper');
      expect(customSummary.summaryLabel).toContain('Attack +4.5 dB');
      expect(customSummary.summaryLabel).toContain('Sustain -2.5 dB');
    });
  });

  describe('2. Lazy AudioMixerPanel Transient Shaper & Acoustic De-Reverb UI', () => {
    it('renders 4 aria-pressed presets, Attack/Sustain/De-Reverb sliders, Reset, collapse toggle, polite status, and preserves single role="status"', async () => {
      render(
        <Suspense fallback={<div>Loading mixer...</div>}>
          <LazyAudioMixerPanel />
        </Suspense>,
      );

      const panel = await waitFor(() => screen.getByTestId('transient-dereverb-panel'), {
        timeout: 15000,
      });
      expect(panel).toBeInTheDocument();

      // Single role="status" contract in AudioMixerPanel stays intact
      expect(screen.getAllByRole('status')).toHaveLength(1);

      const vocalBtn = screen.getByTestId('transient-dereverb-preset-vocal-room-dry');
      const punchBtn = screen.getByTestId('transient-dereverb-preset-percussive-punch');
      const dialogueBtn = screen.getByTestId('transient-dereverb-preset-dialogue-crisp-close');
      const bypassBtn = screen.getByTestId('transient-dereverb-preset-bypass-clean');

      expect(vocalBtn.textContent).toBe('Vocal Room Dry');
      expect(punchBtn.textContent).toBe('Percussive Punch');
      expect(dialogueBtn.textContent).toBe('Dialogue Crisp');
      expect(bypassBtn.textContent).toBe('Bypass');

      expect(bypassBtn).toHaveAttribute('aria-pressed', 'true');
      expect(vocalBtn).toHaveAttribute('aria-pressed', 'false');
      expect(punchBtn).toHaveAttribute('aria-pressed', 'false');
      expect(dialogueBtn).toHaveAttribute('aria-pressed', 'false');

      const status = screen.getByTestId('transient-dereverb-status');
      expect(status).toHaveAttribute('aria-live', 'polite');
      expect(status).not.toHaveAttribute('role', 'status');
      expect(status.textContent).toContain('Bypass');

      // Select Vocal Room Dry preset
      fireEvent.click(vocalBtn);
      expect(vocalBtn).toHaveAttribute('aria-pressed', 'true');
      expect(bypassBtn).toHaveAttribute('aria-pressed', 'false');
      expect(status.textContent).toContain('Vocal Room Dry');
      expect(status.textContent).toContain('De-Reverb 65%');

      // Select Percussive Punch preset
      fireEvent.click(punchBtn);
      expect(punchBtn).toHaveAttribute('aria-pressed', 'true');
      expect(vocalBtn).toHaveAttribute('aria-pressed', 'false');
      expect(status.textContent).toContain('Percussive Punch');

      // Adjust Attack Punch, Sustain, and De-Reverb sliders -> Custom Shaper
      fireEvent.change(screen.getByTestId('transient-dereverb-attack'), { target: { value: '5' } });
      fireEvent.change(screen.getByTestId('transient-dereverb-sustain'), {
        target: { value: '-4' },
      });
      fireEvent.change(screen.getByTestId('transient-dereverb-strength'), {
        target: { value: '72' },
      });
      expect(status.textContent).toContain('Custom Shaper');
      expect(status.textContent).toContain('Attack +5.0 dB');
      expect(status.textContent).toContain('Sustain -4.0 dB');
      expect(status.textContent).toContain('De-Reverb 72%');

      // Reset back to Bypass
      fireEvent.click(screen.getByTestId('transient-dereverb-reset'));
      expect(bypassBtn).toHaveAttribute('aria-pressed', 'true');
      expect(status.textContent).toContain('Bypass');

      // Collapse & expand cleanly
      const collapseBtn = screen.getByTestId('transient-dereverb-collapse-toggle');
      expect(collapseBtn).toHaveAttribute('aria-expanded', 'true');
      fireEvent.click(collapseBtn);
      expect(collapseBtn).toHaveAttribute('aria-expanded', 'false');
      expect(screen.queryByTestId('transient-dereverb-status')).toBeNull();
      fireEvent.click(collapseBtn);
      expect(collapseBtn).toHaveAttribute('aria-expanded', 'true');
      expect(screen.getByTestId('transient-dereverb-status')).toBeInTheDocument();
    });
  });

  describe('3. 516-Route Milestone SEO/AEO/GEO Expansion Parity', () => {
    it('registers 4 net-new Wave 105 guides without duplicates and updates sitemap.xml, llms.txt & llms-full.txt to 516 routes', () => {
      const indexRaw = fs.readFileSync(
        path.join(ROOT, 'src/lib/seo/data/programmaticIndex.json'),
        'utf8',
      );
      const indexEntries = JSON.parse(indexRaw) as Array<{ slug: string; path: string }>;
      const slugs = indexEntries.map((entry) => entry.slug);

      // Zero duplicate slugs across programmaticIndex.json
      expect(new Set(slugs).size).toBe(slugs.length);

      for (const slug of WAVE_105_GUIDE_SLUGS) {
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
      expect(locMatches.length).toBeGreaterThanOrEqual(516);

      for (const slug of WAVE_105_GUIDE_SLUGS) {
        expect(sitemap).toContain(`/guides/${slug}</loc>`);
      }

      const llmsTxt = fs.readFileSync(path.join(ROOT, 'public/llms.txt'), 'utf8');
      const llmsFullTxt = fs.readFileSync(path.join(ROOT, 'public/llms-full.txt'), 'utf8');
      const llmsRouteMatch = llmsTxt.match(/\((\d+)\s+prerendered routes/);
      const llmsFullRouteMatch = llmsFullTxt.match(/Prerendered Coverage:\s+(\d+)\s+static/);
      expect(Number(llmsRouteMatch?.[1] ?? 0)).toBeGreaterThanOrEqual(516);
      expect(Number(llmsFullRouteMatch?.[1] ?? 0)).toBeGreaterThanOrEqual(516);

      for (const slug of WAVE_105_GUIDE_SLUGS) {
        expect(llmsTxt).toContain(`/guides/${slug}`);
      }
    });
  });
});
