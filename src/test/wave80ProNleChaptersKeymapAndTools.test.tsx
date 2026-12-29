import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import {
  formatChapterTimestamp,
  exportYouTubeChapters,
  exportPodcastChaptersJson,
  exportWebVttChapters,
} from '@/lib/chapterExporter';
import {
  NLE_KEYMAP_PROFILES,
  NLE_KEYMAP_PROFILE_MAP,
  NLE_KEYMAP_STORAGE_KEY,
  getNleKeymapProfile,
  loadNleKeymapProfileId,
  saveNleKeymapProfileId,
} from '@/lib/nleKeymapProfiles';
import { TEXT_CAPTIONS_CONFIGS } from '@/lib/toolConfigs/textCaptions';
import type { BuildArgsContext, FilterToolConfig, ParamRecord } from '@/components/tools/GenericFilterTool';
import { useEditorStore } from '@/stores/editorStore';
import { ExportModal } from '@/components/editor/ExportModal';
import { KeyboardShortcutsModal } from '@/components/KeyboardShortcutsModal';

const MOCK_CTX: BuildArgsContext = {
  duration: 60,
  width: 1920,
  height: 1080,
  extraVideoCount: 0,
  extraVideoNames: [],
  hasExtraFile: false,
  hasAudio: true,
};

function buildToolParams(tool: FilterToolConfig, overrides: Partial<ParamRecord> = {}): ParamRecord {
  const entries: Array<[string, string | number | boolean]> = tool.params.map((param) => [
    param.id,
    param.defaultValue,
  ]);
  for (const [key, val] of Object.entries(overrides)) {
    if (val !== undefined) {
      entries.push([key, val]);
    }
  }
  return Object.fromEntries(entries);
}

describe('Wave 80 — Chapter Exporter, Pro NLE Keymap Profiles & Standalone Tool Upgrades', () => {
  beforeEach(() => {
    window.localStorage.removeItem(NLE_KEYMAP_STORAGE_KEY);
    useEditorStore.setState({
      tracks: [
        { id: 'v1', type: 'video', label: 'V1', muted: false, locked: false, visible: true, height: 64, volume: 1 },
        { id: 'a1', type: 'audio', label: 'A1', muted: false, locked: false, visible: true, height: 48, volume: 1 },
      ],
      mediaFiles: [],
      clips: {},
      duration: 120,
      inPoint: null,
      outPoint: null,
      chapters: [],
    });
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  describe('1. chapterExporter.ts utilities', () => {
    it('formats finite non-negative timestamps as MM:SS or HH:MM:SS and clamps invalid inputs', () => {
      expect(formatChapterTimestamp(0)).toBe('00:00');
      expect(formatChapterTimestamp(65.9)).toBe('01:05');
      expect(formatChapterTimestamp(3661)).toBe('01:01:01');
      expect(formatChapterTimestamp(75, true)).toBe('00:01:15');
      expect(formatChapterTimestamp(-12)).toBe('00:00');
      expect(formatChapterTimestamp(Number.NaN)).toBe('00:00');
      expect(formatChapterTimestamp(Number.POSITIVE_INFINITY)).toBe('00:00');
      expect(formatChapterTimestamp(Number.NEGATIVE_INFINITY, true)).toBe('00:00:00');
    });

    it('exports YouTube chapters with 00:00 auto-intro, sorting, and newline/control-char sanitization', () => {
      const result = exportYouTubeChapters(
        [
          { time: 45, label: 'Deep\nDive\tSection' },
          { time: 15, label: 'Setup\r\nOverview\u0007' },
        ],
        120,
      );

      expect(result.chapterCount).toBe(3);
      expect(result.valid).toBe(true);
      expect(result.warnings).toHaveLength(0);
      expect(result.text).toBe('00:00 Intro\n00:15 Setup Overview\n00:45 Deep Dive Section');
    });

    it('warns when fewer than 3 chapters or consecutive spacing is < 10s, and handles empty arrays', () => {
      const empty = exportYouTubeChapters([]);
      expect(empty.text).toBe('');
      expect(empty.chapterCount).toBe(0);
      expect(empty.valid).toBe(false);
      expect(empty.warnings.length).toBeGreaterThan(0);

      const tooFew = exportYouTubeChapters([
        { time: 0, label: 'Start' },
        { time: 30, label: 'Finish' },
      ]);
      expect(tooFew.chapterCount).toBe(2);
      expect(tooFew.valid).toBe(false);
      expect(tooFew.warnings.some((w) => /at least 3 chapters/i.test(w))).toBe(true);

      const tooClose = exportYouTubeChapters([
        { time: 0, label: 'Intro' },
        { time: 5, label: 'Quick Cut' },
        { time: 30, label: 'Main' },
      ]);
      expect(tooClose.chapterCount).toBe(3);
      expect(tooClose.valid).toBe(false);
      expect(tooClose.warnings.some((w) => /shorter than 10s/i.test(w))).toBe(true);
    });

    it('exports valid Podcasting 2.0 application/json+chapters (version 1.2.0)', () => {
      const jsonStr = exportPodcastChaptersJson([
        { time: 90, label: 'Q&A\nWrap' },
        { time: 0, label: 'Cold Open' },
      ]);
      const parsed = JSON.parse(jsonStr) as {
        version: string;
        chapters: Array<{ startTime: number; title: string }>;
      };

      expect(parsed.version).toBe('1.2.0');
      expect(parsed.chapters).toEqual([
        { startTime: 0, title: 'Cold Open' },
        { startTime: 90, title: 'Q&A Wrap' },
      ]);
    });

    it('exports valid WEBVTT chapter cues with HH:MM:SS.mmm timestamps and safe NaN handling', () => {
      const vtt = exportWebVttChapters(
        [
          { time: 0, label: 'Opening' },
          { time: 32.5, label: 'Demo\nWalkthrough' },
        ],
        90,
      );

      expect(vtt).toContain('WEBVTT');
      expect(vtt).toContain('00:00:00.000 --> 00:00:32.500\nOpening');
      expect(vtt).toContain('00:00:32.500 --> 00:01:30.000\nDemo Walkthrough');

      expect(exportWebVttChapters([], Number.NaN)).toBe('WEBVTT\n');
    });
  });

  describe('2. nleKeymapProfiles.ts profiles & persistence', () => {
    it('exports all 4 frozen NLE profiles in array and ReadonlyMap with safe fallback', () => {
      expect(Object.isFrozen(NLE_KEYMAP_PROFILES)).toBe(true);
      expect(NLE_KEYMAP_PROFILES.map((p) => p.id)).toEqual(['clipsafe', 'premiere', 'resolve', 'fcp']);
      expect(NLE_KEYMAP_PROFILE_MAP.size).toBe(4);

      expect(getNleKeymapProfile('premiere').name).toBe('Premiere Pro');
      expect(getNleKeymapProfile('premiere').bindings.some((b) => b.keys.includes('C'))).toBe(true);
      expect(getNleKeymapProfile('resolve').bindings.some((b) => b.keys.includes('Ctrl+B'))).toBe(true);
      expect(getNleKeymapProfile('fcp').bindings.some((b) => b.keys.includes('P'))).toBe(true);

      // Unknown id falls back to ClipSafe Default
      expect(getNleKeymapProfile('unknown-nle').id).toBe('clipsafe');
    });

    it('persists profile IDs safely to localStorage and handles storage exceptions', () => {
      expect(loadNleKeymapProfileId()).toBe('clipsafe');

      saveNleKeymapProfileId('resolve');
      expect(loadNleKeymapProfileId()).toBe('resolve');

      window.localStorage.setItem(NLE_KEYMAP_STORAGE_KEY, 'invalid-profile');
      expect(loadNleKeymapProfileId()).toBe('clipsafe');

      const getSpy = vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => {
        throw new Error('QuotaExceeded');
      });
      const setSpy = vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
        throw new Error('QuotaExceeded');
      });

      expect(loadNleKeymapProfileId()).toBe('clipsafe');
      expect(saveNleKeymapProfileId('fcp')).toBe('fcp');

      getSpy.mockRestore();
      setSpy.mockRestore();
    });
  });

  describe('3. Lazy modal UI wiring (ExportModal & KeyboardShortcutsModal)', () => {
    it('copies YouTube chapters and announces polite role="status" feedback in ExportModal', async () => {
      const writeText = vi.fn().mockResolvedValue(undefined);
      Object.defineProperty(navigator, 'clipboard', {
        value: { writeText },
        configurable: true,
      });

      useEditorStore.setState({
        chapters: [
          { id: 'ch-1', time: 15, label: 'Hook' },
          { id: 'ch-2', time: 45, label: 'Breakdown' },
        ],
      });

      render(<ExportModal onClose={() => {}} />);

      expect(screen.getByTestId('export-chapters-section')).toBeInTheDocument();
      fireEvent.click(screen.getByTestId('export-copy-youtube-chapters'));

      await waitFor(() => {
        expect(writeText).toHaveBeenCalledWith('00:00 Intro\n00:15 Hook\n00:45 Breakdown');
      });

      const status = screen.getByTestId('export-chapters-status');
      expect(status).toHaveAttribute('role', 'status');
      expect(status).toHaveTextContent(/Copied 3 YouTube chapters/i);
    });

    it('switches NLE keymap profiles with aria-pressed buttons, role="status" readout, and persistence', () => {
      render(<KeyboardShortcutsModal open onOpenChange={() => {}} />);

      const clipsafeBtn = screen.getByTestId('nle-keymap-profile-clipsafe');
      const premiereBtn = screen.getByTestId('nle-keymap-profile-premiere');
      const resolveBtn = screen.getByTestId('nle-keymap-profile-resolve');
      const fcpBtn = screen.getByTestId('nle-keymap-profile-fcp');

      expect(clipsafeBtn).toHaveAttribute('aria-pressed', 'true');
      expect(premiereBtn).toHaveAttribute('aria-pressed', 'false');

      fireEvent.click(premiereBtn);
      expect(premiereBtn).toHaveAttribute('aria-pressed', 'true');
      expect(clipsafeBtn).toHaveAttribute('aria-pressed', 'false');
      expect(loadNleKeymapProfileId()).toBe('premiere');

      const status = screen.getByTestId('nle-keymap-status');
      expect(status).toHaveAttribute('role', 'status');
      expect(status).toHaveTextContent(/Premiere Pro/i);

      fireEvent.click(resolveBtn);
      expect(resolveBtn).toHaveAttribute('aria-pressed', 'true');
      expect(status).toHaveTextContent(/DaVinci Resolve/i);

      fireEvent.click(fcpBtn);
      expect(fcpBtn).toHaveAttribute('aria-pressed', 'true');
      expect(status).toHaveTextContent(/Final Cut Pro/i);
    });
  });

  describe('4. Upgraded standalone tools (TextOverlayTool & TimestampOverlayTool)', () => {
    it('provides 4 curated presets and ReadonlyMap-backed getLiveStatus on TextOverlayTool', () => {
      const tool = TEXT_CAPTIONS_CONFIGS.TextOverlayTool;
      expect(tool.presets).toHaveLength(4);
      expect(typeof tool.getLiveStatus).toBe('function');

      const presetStatus = tool.getLiveStatus?.(buildToolParams(tool, tool.presets![0].values), MOCK_CTX);
      expect(presetStatus).toContain('Bottom-Left');
      expect(presetStatus).toContain('44px');
      expect(presetStatus).toContain('Pill Box');

      const fallbackStatus = tool.getLiveStatus?.(
        buildToolParams(tool, { position: 'unknown-pos', size: Number.NaN, crf: 20 }),
        MOCK_CTX,
      );
      expect(fallbackStatus).toContain('Bottom-Center');
      expect(fallbackStatus).toContain('48px');
    });

    it('provides 4 curated presets and ReadonlyMap-backed getLiveStatus on TimestampOverlayTool', () => {
      const tool = TEXT_CAPTIONS_CONFIGS.TimestampOverlayTool;
      expect(tool.presets).toHaveLength(4);
      expect(typeof tool.getLiveStatus).toBe('function');

      const presetStatus = tool.getLiveStatus?.(buildToolParams(tool, tool.presets![1].values), MOCK_CTX);
      expect(presetStatus).toContain('HH:MM:SS');
      expect(presetStatus).toContain('Top-Right');
      expect(presetStatus).toContain('28px');

      const transparentStatus = tool.getLiveStatus?.(buildToolParams(tool, tool.presets![3].values), MOCK_CTX);
      expect(transparentStatus).toContain('Bottom-Right');
      expect(transparentStatus).toContain('Transparent');
    });
  });
});
