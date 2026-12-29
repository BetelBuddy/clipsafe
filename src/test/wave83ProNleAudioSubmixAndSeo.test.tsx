import { Suspense } from 'react';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it } from 'vitest';
import {
  AUDIO_STEM_BUSES,
  AUDIO_SUBMIX_BUSES,
  AUDIO_SUBMIX_BUS_MAP,
  assignTrackToBus,
  buildStemExportPlan,
  computeEffectiveTrackBusGain,
  createDefaultBusMixState,
  inferDefaultBusRole,
  MAX_BUS_GAIN_DB,
  MIN_BUS_GAIN_DB,
  setBusGainDb,
  setBusMute,
  setBusSolo,
  type AudioBusRole,
} from '@/lib/audioSubmixEngine';
import { LazyAudioMixerPanel } from '@/components/editor/lazyPanels';
import { useEditorStore } from '@/stores/editorStore';

const WAVE_83_GUIDE_SLUGS = [
  'export-youtube-podcast-webvtt-chapters-browser-video-editor',
  'customize-premiere-resolve-fcp-keyboard-shortcuts-browser-editor',
  'batch-render-queue-multi-format-video-export-browser-privately',
  'version-project-snapshots-and-timeline-diff-browser-video-editor',
  'route-audio-stems-dialogue-music-sfx-submix-buses-browser-editor',
] as const;

describe('Wave 83 — Audio Stem & Submix Bus Routing Engine + 472-Route SEO/AEO/GEO Expansion', () => {
  beforeEach(() => {
    useEditorStore.getState().resetProject();
  });

  describe('1. Pure Audio Submix Bus Routing Engine (audioSubmixEngine.ts)', () => {
    it('exports deeply frozen bus configs and ReadonlyMap lookup with all 4 roles', () => {
      expect(Object.isFrozen(AUDIO_SUBMIX_BUSES)).toBe(true);
      expect(Object.isFrozen(AUDIO_STEM_BUSES)).toBe(true);
      expect(AUDIO_SUBMIX_BUSES.map((b) => b.role)).toEqual([
        'dialogue',
        'music',
        'sfx',
        'master',
      ]);
      expect(AUDIO_STEM_BUSES.map((b) => b.role)).toEqual(['dialogue', 'music', 'sfx']);
      expect(AUDIO_SUBMIX_BUS_MAP.size).toBe(4);
      for (const bus of AUDIO_SUBMIX_BUSES) {
        expect(Object.isFrozen(bus)).toBe(true);
        expect(AUDIO_SUBMIX_BUS_MAP.get(bus.role)).toBe(bus);
      }
    });

    it('assigns tracks to buses immutably and handles empty IDs or invalid roles safely', () => {
      const initial = new Map<string, AudioBusRole>();
      const step1 = assignTrackToBus(initial, 't-dialog', 'dialogue');
      const step2 = assignTrackToBus(step1, 't-music', 'music');
      const step3 = assignTrackToBus(step2, '   ', 'sfx');
      const step4 = assignTrackToBus(step3, 't-unknown', 'bogus' as AudioBusRole);

      expect(initial.size).toBe(0);
      expect(step1.size).toBe(1);
      expect(step2.get('t-dialog')).toBe('dialogue');
      expect(step2.get('t-music')).toBe('music');
      expect(step3.size).toBe(2);
      expect(step4.get('t-unknown')).toBe('master');
    });

    it('clamps bus gain to [-24, +12] dB, handles NaN/Infinity safely, and preserves immutability', () => {
      const base = createDefaultBusMixState();
      const boosted = setBusGainDb(base, 'dialogue', 25);
      const cut = setBusGainDb(boosted, 'music', -40);
      const nanSafe = setBusGainDb(cut, 'sfx', Number.NaN);
      const infSafe = setBusGainDb(nanSafe, 'master', Number.POSITIVE_INFINITY);

      expect(base.get('dialogue')?.gainDb).toBe(0);
      expect(boosted.get('dialogue')?.gainDb).toBe(MAX_BUS_GAIN_DB);
      expect(cut.get('music')?.gainDb).toBe(MIN_BUS_GAIN_DB);
      expect(nanSafe.get('sfx')?.gainDb).toBe(0);
      expect(infSafe.get('master')?.gainDb).toBe(0);
    });

    it('computes effective track bus gain with Solo precedence, Mute -> 0, Master Mute -> 0, and 10^(gainDb/20)', () => {
      let assignments = assignTrackToBus(new Map(), 't-dx', 'dialogue');
      assignments = assignTrackToBus(assignments, 't-mx', 'music');
      assignments = assignTrackToBus(assignments, 't-fx', 'sfx');

      let busState = createDefaultBusMixState();
      busState = setBusGainDb(busState, 'dialogue', 6);
      busState = setBusGainDb(busState, 'music', -6);

      // Default unmuted/unsoloed: 10^(6/20) ~= 1.9953, 10^(-6/20) ~= 0.5012
      expect(computeEffectiveTrackBusGain('t-dx', assignments, busState)).toBeCloseTo(
        Math.pow(10, 6 / 20),
        4,
      );
      expect(computeEffectiveTrackBusGain('t-mx', assignments, busState)).toBeCloseTo(
        Math.pow(10, -6 / 20),
        4,
      );
      expect(computeEffectiveTrackBusGain('t-fx', assignments, busState)).toBeCloseTo(1, 5);

      // Solo Dialogue -> Music and SFX become 0; Dialogue keeps gain
      const soloDx = setBusSolo(busState, 'dialogue', true);
      expect(computeEffectiveTrackBusGain('t-dx', assignments, soloDx)).toBeCloseTo(
        Math.pow(10, 6 / 20),
        4,
      );
      expect(computeEffectiveTrackBusGain('t-mx', assignments, soloDx)).toBe(0);
      expect(computeEffectiveTrackBusGain('t-fx', assignments, soloDx)).toBe(0);

      // Mute on soloed Dialogue -> Mute wins (0)
      const mutedSoloDx = setBusMute(soloDx, 'dialogue', true);
      expect(computeEffectiveTrackBusGain('t-dx', assignments, mutedSoloDx)).toBe(0);

      // Master mute silences all buses
      const masterMuted = setBusMute(busState, 'master', true);
      expect(computeEffectiveTrackBusGain('t-dx', assignments, masterMuted)).toBe(0);
      expect(computeEffectiveTrackBusGain('t-mx', assignments, masterMuted)).toBe(0);
    });

    it('builds non-muted non-empty stem export plan descriptors and handles empty inputs', () => {
      const busState = createDefaultBusMixState();
      expect(buildStemExportPlan([], new Map(), busState)).toEqual([]);

      const tracks = [
        { id: 'v1', label: 'Dialogue Mic', type: 'video', muted: false },
        { id: 'a1', label: 'Music Bed', type: 'audio', muted: false },
        { id: 'a2', label: 'SFX Foley', type: 'audio', muted: true },
        { id: 'a3', label: 'SFX Whoosh', type: 'audio', muted: false },
      ];

      let assignments = new Map<string, AudioBusRole>();
      for (const track of tracks) {
        assignments = new Map(assignTrackToBus(assignments, track.id, inferDefaultBusRole(track)));
      }

      const stateWithGain = setBusGainDb(busState, 'music', -3);
      const fullPlan = buildStemExportPlan(tracks, assignments, stateWithGain);

      expect(Object.isFrozen(fullPlan)).toBe(true);
      expect(fullPlan.map((s) => s.role)).toEqual(['dialogue', 'music', 'sfx']);
      expect(fullPlan[0]).toMatchObject({
        role: 'dialogue',
        label: 'Dialogue',
        trackIds: ['v1'],
        trackCount: 1,
        gainDb: 0,
        filenameSlug: 'stem-dialogue',
      });
      expect(fullPlan[1]).toMatchObject({
        role: 'music',
        label: 'Music',
        trackIds: ['a1'],
        trackCount: 1,
        gainDb: -3,
        filenameSlug: 'stem-music',
      });
      // Muted track a2 is excluded, leaving only a3 in SFX stem
      expect(fullPlan[2]).toMatchObject({
        role: 'sfx',
        label: 'SFX',
        trackIds: ['a3'],
        trackCount: 1,
        gainDb: 0,
        filenameSlug: 'stem-sfx',
      });

      // Muting Music excludes Music from stem export plan
      const musicMutedPlan = buildStemExportPlan(
        tracks,
        assignments,
        setBusMute(stateWithGain, 'music', true),
      );
      expect(musicMutedPlan.map((s) => s.role)).toEqual(['dialogue', 'sfx']);

      // Soloing Dialogue leaves only Dialogue stem
      const dialogueSoloPlan = buildStemExportPlan(
        tracks,
        assignments,
        setBusSolo(stateWithGain, 'dialogue', true),
      );
      expect(dialogueSoloPlan.map((s) => s.role)).toEqual(['dialogue']);
    });
  });

  describe('2. Lazy AudioMixerPanel Submix Buses & Stems UI', () => {
    it('renders Dialogue/Music/SFX Solo & Mute toggles with aria-pressed and live stem status summary', async () => {
      render(
        <Suspense fallback={<div>Loading mixer…</div>}>
          <LazyAudioMixerPanel />
        </Suspense>,
      );

      await waitFor(() => {
        expect(screen.getByTestId('audio-submix-panel')).toBeInTheDocument();
      });
      await act(async () => {
        await new Promise((r) => setTimeout(r, 0));
      });

      const dxSolo = screen.getByTestId('submix-bus-solo-dialogue');
      const dxMute = screen.getByTestId('submix-bus-mute-dialogue');
      const mxSolo = screen.getByTestId('submix-bus-solo-music');
      const mxMute = screen.getByTestId('submix-bus-mute-music');
      const fxSolo = screen.getByTestId('submix-bus-solo-sfx');
      const fxMute = screen.getByTestId('submix-bus-mute-sfx');

      expect(dxSolo).toHaveAttribute('aria-pressed', 'false');
      expect(dxMute).toHaveAttribute('aria-pressed', 'false');
      expect(mxSolo).toHaveAttribute('aria-pressed', 'false');
      expect(mxMute).toHaveAttribute('aria-pressed', 'false');
      expect(fxSolo).toHaveAttribute('aria-pressed', 'false');
      expect(fxMute).toHaveAttribute('aria-pressed', 'false');

      // Default project has Video 1 (Dialogue) + Audio 1 (Music) -> 2 active stems
      const statusEl = screen.getByRole('status');
      expect(statusEl).toHaveAttribute('aria-live', 'polite');
      expect(statusEl).toHaveTextContent(/Stems: 2 active stems \(Dialogue, Music\)/i);
      expect(screen.getByTestId('audio-submix-summary')).toHaveTextContent(
        /Stems: 2 active stems \(Dialogue, Music\)/i,
      );

      // Mute Music -> 1 active stem (Dialogue)
      fireEvent.click(mxMute);
      expect(mxMute).toHaveAttribute('aria-pressed', 'true');
      expect(statusEl).toHaveTextContent(/Stems: 1 active stem \(Dialogue\)/i);

      // Unmute Music, then Solo Music -> 1 active stem (Music)
      fireEvent.click(mxMute);
      fireEvent.click(mxSolo);
      expect(mxMute).toHaveAttribute('aria-pressed', 'false');
      expect(mxSolo).toHaveAttribute('aria-pressed', 'true');
      expect(statusEl).toHaveTextContent(/Stems: 1 active stem \(Music\)/i);

      // Mute Music while Music is soloed -> 0 active stems
      fireEvent.click(mxMute);
      expect(statusEl).toHaveTextContent(/Stems: 0 active/i);
    });
  });

  describe('3. 472-Route SEO/AEO/GEO Expansion Parity', () => {
    it('registers Wave 83 Pro-NLE guides without duplicates and updates sitemap.xml, llms.txt & llms-full.txt to >= 472 routes', () => {
      const indexPath = resolve(process.cwd(), 'src/lib/seo/data/programmaticIndex.json');
      const indexData = JSON.parse(readFileSync(indexPath, 'utf-8')) as Array<{
        slug: string;
        path: string;
      }>;
      const slugs = indexData.map((entry) => entry.slug);

      // Zero duplicate slugs
      expect(new Set(slugs).size).toBe(slugs.length);

      for (const slug of WAVE_83_GUIDE_SLUGS) {
        expect(slugs).toContain(slug);
        const guidePath = resolve(process.cwd(), `src/lib/seo/data/programmatic/${slug}.json`);
        const guide = JSON.parse(readFileSync(guidePath, 'utf-8')) as {
          slug: string;
          path: string;
          directAnswer: string;
          howTo: unknown[];
          faqs: unknown[];
        };
        expect(guide.slug).toBe(slug);
        expect(guide.path).toBe(`/guides/${slug}`);
        expect(guide.directAnswer.length).toBeGreaterThan(40);
        expect(guide.howTo.length).toBeGreaterThanOrEqual(3);
        expect(guide.faqs.length).toBeGreaterThanOrEqual(3);
      }

      const sitemap = readFileSync(resolve(process.cwd(), 'public/sitemap.xml'), 'utf-8');
      const locMatches = sitemap.match(/<loc>/g) ?? [];
      expect(locMatches.length).toBeGreaterThanOrEqual(472);
      for (const slug of WAVE_83_GUIDE_SLUGS) {
        expect(sitemap).toContain(`/guides/${slug}`);
      }

      const llms = readFileSync(resolve(process.cwd(), 'public/llms.txt'), 'utf-8');
      const llmsFull = readFileSync(resolve(process.cwd(), 'public/llms-full.txt'), 'utf-8');
      const llmsRouteMatch = llms.match(/\((\d+) prerendered routes/);
      const llmsFullRouteMatch = llmsFull.match(/Prerendered Coverage: (\d+) static SEO\/AEO routes/);

      expect(Number(llmsRouteMatch?.[1] ?? 0)).toBeGreaterThanOrEqual(472);
      expect(Number(llmsFullRouteMatch?.[1] ?? 0)).toBeGreaterThanOrEqual(472);
    });
  });
});
