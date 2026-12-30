import fs from 'node:fs';
import path from 'node:path';
import { describe, it, expect, beforeEach } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import { AudioMixerPanel } from '@/components/editor/AudioMixerPanel';
import { useEditorStore } from '@/stores/editorStore';
import {
  STEREO_MODULATION_PRESETS,
  STEREO_MODULATION_PRESET_MAP,
  createBypassStereoModulationConfig,
  getStereoModulationPresetById,
  normalizeStereoModulationConfig,
  processStereoModulation,
  summarizeStereoModulationConfig,
  type StereoModulationConfig,
} from '@/lib/stereoModulationDsp';

const ROOT = path.resolve(__dirname, '../..');

const WAVE_113_GUIDE_SLUGS = [
  'add-stereo-delay-tape-echo-and-ping-pong-audio-browser',
  'add-video-glitch-rgb-split-and-vhs-tracking-effect-browser',
  'add-audio-chorus-flanger-and-phaser-modulation-browser',
  'apply-vintage-crt-scanlines-film-scratches-and-dust-browser',
] as const;

function makeSineMonoPair(length: number, sampleRate: number, freqHz = 440, amp = 0.65) {
  const left = new Float32Array(length);
  const right = new Float32Array(length);
  for (let i = 0; i < length; i += 1) {
    const val = amp * Math.sin((2 * Math.PI * freqHz * i) / sampleRate);
    left[i] = val;
    right[i] = val;
  }
  return { left, right };
}

function measureChannelDivergence(left: Float32Array, right: Float32Array): number {
  let maxDiff = 0;
  const len = Math.min(left.length, right.length);
  for (let i = 0; i < len; i += 1) {
    const diff = Math.abs(left[i] - right[i]);
    if (diff > maxDiff) {
      maxDiff = diff;
    }
  }
  return maxDiff;
}

describe('Wave 113 — Pro-NLE Phase 48: Audio Chorus, Flanger & Phaser Stereo Modulation DSP Engine + 532-Route Milestone SEO/AEO/GEO Expansion', () => {
  describe('1. Pure Zero-Dep Stereo Modulation DSP Engine (stereoModulationDsp.ts)', () => {
    it('exports 4 deeply frozen studio presets and prototype-safe ReadonlyMap lookup with first-preset fallback', () => {
      expect(STEREO_MODULATION_PRESETS).toHaveLength(4);
      expect(Object.isFrozen(STEREO_MODULATION_PRESETS)).toBe(true);
      expect(STEREO_MODULATION_PRESET_MAP.size).toBe(4);

      const expectedIds = [
        'lush-stereo-chorus',
        'jet-tape-flanger',
        'analog-4stage-phaser',
        'subtle-vocal-doubler',
      ];
      expect(STEREO_MODULATION_PRESETS.map((p) => p.id)).toEqual(expectedIds);

      for (const preset of STEREO_MODULATION_PRESETS) {
        expect(Object.isFrozen(preset)).toBe(true);
        expect(Object.isFrozen(preset.config)).toBe(true);
        expect(STEREO_MODULATION_PRESET_MAP.get(preset.id)).toBe(preset);
        expect(getStereoModulationPresetById(preset.id)).toBe(preset);
        expect(preset.config.enabled).toBe(true);
        expect(preset.config.wetMix).toBeGreaterThan(0);
      }

      // Prototype-pollution safety & clean fallback to first preset
      const fallback = STEREO_MODULATION_PRESETS[0];
      expect(getStereoModulationPresetById('__proto__')).toBe(fallback);
      expect(getStereoModulationPresetById('constructor')).toBe(fallback);
      expect(getStereoModulationPresetById('toString')).toBe(fallback);
      expect(getStereoModulationPresetById('nonexistent-preset-id')).toBe(fallback);
      expect(getStereoModulationPresetById('')).toBe(fallback);
    });

    it('provides a deeply frozen bypass config and clamps hostile NaN/Infinity/out-of-range inputs safely', () => {
      const bypass = createBypassStereoModulationConfig();
      expect(Object.isFrozen(bypass)).toBe(true);
      expect(bypass.enabled).toBe(false);
      expect(bypass.wetMix).toBe(0);

      const hostile = normalizeStereoModulationConfig({
        enabled: true,
        presetId: '   ',
        mode: 'invalid-mode' as unknown as StereoModulationConfig['mode'],
        rateHz: Number.NaN,
        depth: Number.POSITIVE_INFINITY,
        feedback: -99,
        baseDelayMs: 9999,
        stereoPhaseDeg: -45,
        wetMix: 5,
        stages: 99,
      });

      expect(Object.isFrozen(hostile)).toBe(true);
      expect(hostile.enabled).toBe(true);
      expect(hostile.presetId).toBe('custom');
      expect(hostile.mode).toBe('chorus');
      expect(hostile.rateHz).toBe(0.65);
      expect(hostile.depth).toBe(0.5);
      expect(hostile.feedback).toBe(-0.85);
      expect(hostile.baseDelayMs).toBe(40);
      expect(hostile.stereoPhaseDeg).toBe(0);
      expect(hostile.wetMix).toBe(1);
      expect(hostile.stages).toBe(6);

      const lowBounds = normalizeStereoModulationConfig({
        enabled: true,
        mode: 'phaser',
        rateHz: -10,
        depth: -5,
        feedback: 99,
        baseDelayMs: -1,
        stereoPhaseDeg: 720,
        wetMix: -2,
        stages: 0,
      });
      expect(lowBounds.rateHz).toBe(0.05);
      expect(lowBounds.depth).toBe(0);
      expect(lowBounds.feedback).toBe(0.85);
      expect(lowBounds.baseDelayMs).toBe(0.5);
      expect(lowBounds.stereoPhaseDeg).toBe(180);
      expect(lowBounds.wetMix).toBe(0);
      expect(lowBounds.stages).toBe(2);
    });

    it('returns exact non-mutating copies when bypassed, wetMix <= 0, empty, or invalid sampleRate, and handles mismatched lengths', () => {
      const sampleRate = 48000;
      const { left, right } = makeSineMonoPair(1024, sampleRate);
      const leftSnapshot = new Float32Array(left);
      const rightSnapshot = new Float32Array(right);

      const bypassed = processStereoModulation(
        left,
        right,
        sampleRate,
        createBypassStereoModulationConfig(),
      );
      expect(Object.isFrozen(bypassed)).toBe(true);
      expect(bypassed.left).not.toBe(left);
      expect(bypassed.right).not.toBe(right);
      expect(Array.from(bypassed.left)).toEqual(Array.from(leftSnapshot));
      expect(Array.from(bypassed.right)).toEqual(Array.from(rightSnapshot));

      // Invalid sampleRate <= 0 returns exact copy
      const invalidSr = processStereoModulation(
        left,
        right,
        0,
        getStereoModulationPresetById('lush-stereo-chorus').config,
      );
      expect(Array.from(invalidSr.left)).toEqual(Array.from(leftSnapshot));
      expect(Array.from(invalidSr.right)).toEqual(Array.from(rightSnapshot));

      // Empty buffers
      const empty = processStereoModulation(
        new Float32Array(0),
        new Float32Array(0),
        sampleRate,
        getStereoModulationPresetById('jet-tape-flanger').config,
      );
      expect(empty.left.length).toBe(0);
      expect(empty.right.length).toBe(0);

      // Mismatched L/R lengths truncated safely to Math.min
      const shortRight = new Float32Array(256);
      shortRight.fill(0.25);
      const mismatched = processStereoModulation(
        left,
        shortRight,
        sampleRate,
        getStereoModulationPresetById('analog-4stage-phaser').config,
      );
      expect(mismatched.left.length).toBe(256);
      expect(mismatched.right.length).toBe(256);

      // Caller buffers untouched
      expect(Array.from(left)).toEqual(Array.from(leftSnapshot));
      expect(Array.from(right)).toEqual(Array.from(rightSnapshot));
    });

    it('produces quadrature stereo divergence across chorus, flanger, and phaser modes on mono-identical input', () => {
      const sampleRate = 48000;
      const { left, right } = makeSineMonoPair(8192, sampleRate, 330, 0.6);

      for (const preset of STEREO_MODULATION_PRESETS) {
        const result = processStereoModulation(left, right, sampleRate, preset.config);
        expect(result.left.length).toBe(8192);
        expect(result.right.length).toBe(8192);

        const divergence = measureChannelDivergence(result.left, result.right);
        expect(divergence).toBeGreaterThan(0.01);

        // Deterministic repeat call yields bit-identical output
        const repeat = processStereoModulation(left, right, sampleRate, preset.config);
        expect(Array.from(result.left)).toEqual(Array.from(repeat.left));
        expect(Array.from(result.right)).toEqual(Array.from(repeat.right));
      }
    });

    it('guarantees unconditional feedback stability and finite [-1, 1] output bounds under extreme positive/negative feedback', () => {
      const sampleRate = 48000;
      const { left, right } = makeSineMonoPair(4096, sampleRate, 440, 1.0);

      const extremeModes: Array<Partial<StereoModulationConfig>> = [
        { enabled: true, mode: 'chorus', rateHz: 4, depth: 1, feedback: 0.85, baseDelayMs: 12, wetMix: 1 },
        { enabled: true, mode: 'flanger', rateHz: 2, depth: 1, feedback: -0.85, baseDelayMs: 2, wetMix: 1 },
        { enabled: true, mode: 'phaser', rateHz: 3, depth: 1, feedback: 0.85, stages: 6, wetMix: 1 },
        { enabled: true, mode: 'phaser', rateHz: 3, depth: 1, feedback: -0.85, stages: 6, wetMix: 1 },
      ];

      for (const cfg of extremeModes) {
        const out = processStereoModulation(left, right, sampleRate, cfg);
        for (let i = 0; i < out.left.length; i += 1) {
          expect(Number.isFinite(out.left[i])).toBe(true);
          expect(Number.isFinite(out.right[i])).toBe(true);
          expect(out.left[i]).toBeGreaterThanOrEqual(-1);
          expect(out.left[i]).toBeLessThanOrEqual(1);
          expect(out.right[i]).toBeGreaterThanOrEqual(-1);
          expect(out.right[i]).toBeLessThanOrEqual(1);
        }
      }
    });

    it('formats concise human-readable summaries for bypass, presets, and custom configs', () => {
      expect(summarizeStereoModulationConfig(createBypassStereoModulationConfig())).toBe(
        'Bypass (off)',
      );

      expect(
        summarizeStereoModulationConfig(getStereoModulationPresetById('lush-stereo-chorus').config),
      ).toBe('Lush Stereo Chorus · Chorus · 0.65 Hz · Depth 65% · Wet 42%');

      expect(
        summarizeStereoModulationConfig(getStereoModulationPresetById('jet-tape-flanger').config),
      ).toBe('Jet Tape Flanger · Flanger · 0.25 Hz · Depth 78% · Wet 50%');

      expect(
        summarizeStereoModulationConfig(
          getStereoModulationPresetById('analog-4stage-phaser').config,
        ),
      ).toBe('Analog 4-Stage Phaser · Phaser · 0.45 Hz · Depth 75% · Wet 50%');

      expect(
        summarizeStereoModulationConfig({
          enabled: true,
          presetId: 'custom',
          mode: 'flanger',
          rateHz: 1.5,
          depth: 0.6,
          wetMix: 0.35,
        }),
      ).toBe('Custom · Flanger · 1.5 Hz · Depth 60% · Wet 35%');
    });
  });

  describe('2. Lazy AudioMixerPanel Stereo Modulation UI Wiring', () => {
    beforeEach(() => {
      useEditorStore.getState().resetProject();
    });

    it('renders collapsible Chorus, Flanger & Phaser Modulation controls, updates presets/sliders/bypass, and preserves single role="status"', () => {
      render(<AudioMixerPanel />);

      const panel = screen.getByTestId('stereo-modulation-panel');
      expect(panel).toBeInTheDocument();

      // Critical: preserve the panel's single role="status" contract
      expect(screen.getAllByRole('status')).toHaveLength(1);

      const status = screen.getByTestId('stereo-modulation-status');
      expect(status).toHaveAttribute('aria-live', 'polite');
      expect(status).not.toHaveAttribute('role', 'status');
      expect(status.textContent).toBe('Bypass (off)');

      const chorusBtn = screen.getByTestId('stereo-modulation-preset-lush-stereo-chorus');
      const flangerBtn = screen.getByTestId('stereo-modulation-preset-jet-tape-flanger');
      const phaserBtn = screen.getByTestId('stereo-modulation-preset-analog-4stage-phaser');
      const doublerBtn = screen.getByTestId('stereo-modulation-preset-subtle-vocal-doubler');

      expect(chorusBtn).toHaveAttribute('aria-pressed', 'false');
      expect(flangerBtn).toHaveAttribute('aria-pressed', 'false');
      expect(phaserBtn).toHaveAttribute('aria-pressed', 'false');
      expect(doublerBtn).toHaveAttribute('aria-pressed', 'false');

      // Select Lush Stereo Chorus preset
      fireEvent.click(chorusBtn);
      expect(chorusBtn).toHaveAttribute('aria-pressed', 'true');
      expect(flangerBtn).toHaveAttribute('aria-pressed', 'false');
      expect(status.textContent).toBe('Lush Stereo Chorus · Chorus · 0.65 Hz · Depth 65% · Wet 42%');

      // Select Analog 4-Stage Phaser preset
      fireEvent.click(phaserBtn);
      expect(phaserBtn).toHaveAttribute('aria-pressed', 'true');
      expect(chorusBtn).toHaveAttribute('aria-pressed', 'false');
      expect(status.textContent).toBe(
        'Analog 4-Stage Phaser · Phaser · 0.45 Hz · Depth 75% · Wet 50%',
      );

      // Adjust Rate, Depth, Feedback, and Wet Mix sliders
      fireEvent.change(screen.getByTestId('stereo-modulation-rate'), {
        target: { value: '1.25' },
      });
      fireEvent.change(screen.getByTestId('stereo-modulation-depth'), {
        target: { value: '80' },
      });
      fireEvent.change(screen.getByTestId('stereo-modulation-feedback'), {
        target: { value: '40' },
      });
      fireEvent.change(screen.getByTestId('stereo-modulation-wet-mix'), {
        target: { value: '55' },
      });
      expect(phaserBtn).toHaveAttribute('aria-pressed', 'false');
      expect(status.textContent).toContain('Custom · Phaser');
      expect(status.textContent).toContain('1.25 Hz');
      expect(status.textContent).toContain('Depth 80%');
      expect(status.textContent).toContain('Wet 55%');

      // Reset to Bypass
      fireEvent.click(screen.getByTestId('stereo-modulation-reset'));
      expect(status.textContent).toBe('Bypass (off)');

      // Collapse & expand cleanly
      const collapseBtn = screen.getByTestId('stereo-modulation-collapse-toggle');
      expect(collapseBtn).toHaveAttribute('aria-expanded', 'true');
      fireEvent.click(collapseBtn);
      expect(collapseBtn).toHaveAttribute('aria-expanded', 'false');
      expect(screen.queryByTestId('stereo-modulation-status')).toBeNull();
      fireEvent.click(collapseBtn);
      expect(collapseBtn).toHaveAttribute('aria-expanded', 'true');
      expect(screen.getByTestId('stereo-modulation-status')).toBeInTheDocument();
    });
  });

  describe('3. 532-Route Milestone SEO/AEO/GEO Expansion Parity', () => {
    it('registers 4 net-new Wave 113 guides without duplicates and updates sitemap.xml, llms.txt & llms-full.txt to 532 routes', () => {
      const indexRaw = fs.readFileSync(
        path.join(ROOT, 'src/lib/seo/data/programmaticIndex.json'),
        'utf8',
      );
      const indexEntries = JSON.parse(indexRaw) as Array<{ slug: string; path: string }>;
      const slugs = indexEntries.map((entry) => entry.slug);

      // Zero duplicate slugs across programmaticIndex.json
      expect(new Set(slugs).size).toBe(slugs.length);

      for (const slug of WAVE_113_GUIDE_SLUGS) {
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
      expect(locMatches.length).toBeGreaterThanOrEqual(532);

      for (const slug of WAVE_113_GUIDE_SLUGS) {
        expect(sitemap).toContain(`/guides/${slug}</loc>`);
      }

      const llmsTxt = fs.readFileSync(path.join(ROOT, 'public/llms.txt'), 'utf8');
      const llmsFullTxt = fs.readFileSync(path.join(ROOT, 'public/llms-full.txt'), 'utf8');
      const llmsRouteMatch = llmsTxt.match(/\((\d+)\s+prerendered routes/);
      const llmsFullRouteMatch = llmsFullTxt.match(/Prerendered Coverage:\s+(\d+)\s+static/);
      expect(Number(llmsRouteMatch?.[1] ?? 0)).toBeGreaterThanOrEqual(532);
      expect(Number(llmsFullRouteMatch?.[1] ?? 0)).toBeGreaterThanOrEqual(532);

      for (const slug of WAVE_113_GUIDE_SLUGS) {
        expect(llmsTxt).toContain(`/guides/${slug}`);
      }
    });
  });
});
