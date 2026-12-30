import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import {
  TIMECODE_RATE_PRESETS,
  TIMECODE_RATE_PRESET_MAP,
  getTimecodeRatePreset,
  formatSecondsToTimecode,
  parseTimecodeToSeconds,
  addTimecodeOffset,
  exportMarkerCueSheetCsv,
  exportMarkerCueSheetMarkdown,
  type TimecodeRateId,
} from '@/lib/timecodeEngine';
import { TEXT_CAPTIONS_CONFIGS } from '@/lib/toolConfigs/textCaptions';
import GenericFilterTool, {
  type BuildArgsContext,
  type FilterToolConfig,
  type ParamRecord,
} from '@/components/tools/GenericFilterTool';
import { ExportModal } from '@/components/editor/ExportModal';
import { useEditorStore, type Clip, type MediaFile, type Track } from '@/stores/editorStore';
import { useVideoStore } from '@/stores/videoStore';

const MOCK_CTX: BuildArgsContext = {
  duration: 30,
  width: 1920,
  height: 1080,
  extraVideoCount: 0,
  extraVideoNames: [],
  hasExtraFile: false,
  extraFileName: undefined,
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

function makeTrack(overrides: Partial<Track> = {}): Track {
  return {
    id: 'v1',
    type: 'video',
    label: 'V1',
    muted: false,
    locked: false,
    visible: true,
    height: 64,
    volume: 1,
    ...overrides,
  };
}

function makeClip(overrides: Partial<Clip> = {}): Clip {
  return {
    id: 'clip-1',
    trackId: 'v1',
    type: 'video',
    sourceFileId: 'media-1',
    sourceFileName: 'master.mp4',
    startOnTimeline: 0,
    trimStart: 0,
    trimEnd: 0,
    duration: 60.06,
    filters: [],
    color: '#3b82f6',
    label: 'Master Cut',
    opacity: 1,
    volume: 1,
    speed: 1,
    ...overrides,
  };
}

function makeMediaFile(overrides: Partial<MediaFile> = {}): MediaFile {
  return {
    id: 'media-1',
    url: 'blob:https://clipsafe.local/media-1',
    name: 'master.mp4',
    duration: 60.06,
    width: 1920,
    height: 1080,
    size: 4096000,
    type: 'video',
    addedAt: 1700000000000,
    ...overrides,
  };
}

describe('Wave 90 — Timecode Calculator, Drop-Frame SMPTE Converter & Marker Cue-Sheet Exporter + 2 Standalone Tool Upgrades', () => {
  beforeEach(() => {
    useEditorStore.setState({
      projectName: 'Wave 90 Broadcast Cut',
      fps: 30,
      tracks: [
        makeTrack({ id: 'v1', label: 'V1' }),
        makeTrack({ id: 'a1', type: 'audio', label: 'A1' }),
      ],
      mediaFiles: [makeMediaFile()],
      clips: { 'clip-1': makeClip() },
      chapters: [
        { id: 'ch-2', time: 60.06, label: 'Act Two', color: '#0ea5e9' },
        { id: 'ch-1', time: 12.5, label: 'Cold Open', color: '#f59e0b' },
      ],
      inPoint: null,
      outPoint: null,
      duration: 60.06,
    });
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  describe('1. timecodeEngine.ts — presets, SMPTE DF/NDF conversion & offset math', () => {
    it('exports all 8 deeply frozen rate presets, ReadonlyMap, and safe fallback to 30 fps', () => {
      expect(Object.isFrozen(TIMECODE_RATE_PRESETS)).toBe(true);
      expect(TIMECODE_RATE_PRESETS).toHaveLength(8);
      expect(TIMECODE_RATE_PRESET_MAP.size).toBe(8);

      const expectedIds: readonly TimecodeRateId[] = [
        '23.976',
        '24',
        '25',
        '29.97-df',
        '29.97-ndf',
        '30',
        '59.94-df',
        '60',
      ];
      expect(TIMECODE_RATE_PRESETS.map((p) => p.id)).toEqual(expectedIds);

      for (const preset of TIMECODE_RATE_PRESETS) {
        expect(Object.isFrozen(preset)).toBe(true);
        expect(TIMECODE_RATE_PRESET_MAP.get(preset.id)).toBe(preset);
        expect(getTimecodeRatePreset(preset.id)).toBe(preset);
        expect(preset.separator).toBe(preset.dropFrame ? ';' : ':');
      }

      expect(getTimecodeRatePreset('unknown-rate').id).toBe('30');
      expect(getTimecodeRatePreset(undefined).id).toBe('30');
    });

    it('formats and parses NDF rates (24, 30, 60) with accurate round-trips and safe clamping', () => {
      expect(formatSecondsToTimecode(0, '30')).toBe('00:00:00:00');
      expect(formatSecondsToTimecode(1.5, '24')).toBe('00:00:01:12');
      expect(formatSecondsToTimecode(65.5, '30')).toBe('00:01:05:15');
      expect(formatSecondsToTimecode(3661.5, '60')).toBe('01:01:01:30');

      // Clamps negative & non-finite values safely to 0
      expect(formatSecondsToTimecode(-10, '30')).toBe('00:00:00:00');
      expect(formatSecondsToTimecode(Number.NaN, '29.97-df')).toBe('00:00:00;00');
      expect(formatSecondsToTimecode(Number.POSITIVE_INFINITY, '60')).toBe('00:00:00:00');
      expect(formatSecondsToTimecode(Number.NEGATIVE_INFINITY, '24')).toBe('00:00:00:00');

      // Round-trip accuracy across NDF rates
      const samples: Array<[number, TimecodeRateId]> = [
        [0, '24'],
        [12.5, '24'],
        [95.5, '30'],
        [3661.25, '60'],
      ];
      for (const [sec, rate] of samples) {
        const tc = formatSecondsToTimecode(sec, rate);
        const parsed = parseTimecodeToSeconds(tc, rate);
        expect(parsed).not.toBeNull();
        expect(parsed as number).toBeCloseTo(sec, 4);
        expect(formatSecondsToTimecode(parsed as number, rate)).toBe(tc);
      }
    });

    it('handles SMPTE drop-frame math accurately at 1:00 and 10:00 boundaries for 29.97-df and 59.94-df', () => {
      const exact2997 = 30000 / 1001;
      // 29.97-df: frame 1799 -> 00:00:59;29, frame 1800 -> 00:01:00;02 (drops 00 & 01)
      expect(formatSecondsToTimecode(1799 / exact2997, '29.97-df')).toBe('00:00:59;29');
      expect(formatSecondsToTimecode(1800 / exact2997, '29.97-df')).toBe('00:01:00;02');
      // 29.97-df: 10:00 boundary does NOT drop frames (frame 17982 -> 00:10:00;00)
      expect(formatSecondsToTimecode(17981 / exact2997, '29.97-df')).toBe('00:09:59;29');
      expect(formatSecondsToTimecode(17982 / exact2997, '29.97-df')).toBe('00:10:00;00');

      // Round-trip 29.97-df parse -> format
      const sec1Min = parseTimecodeToSeconds('00:01:00;02', '29.97-df');
      expect(sec1Min).not.toBeNull();
      expect(sec1Min as number).toBeCloseTo(1800 / exact2997, 6);
      expect(formatSecondsToTimecode(sec1Min as number, '29.97-df')).toBe('00:01:00;02');

      const sec10Min = parseTimecodeToSeconds('00:10:00;00', '29.97-df');
      expect(sec10Min).not.toBeNull();
      expect(sec10Min as number).toBeCloseTo(17982 / exact2997, 6);
      expect(formatSecondsToTimecode(sec10Min as number, '29.97-df')).toBe('00:10:00;00');

      // 59.94-df: drops 4 frames every minute except every 10th minute
      const exact5994 = 60000 / 1001;
      expect(formatSecondsToTimecode(3599 / exact5994, '59.94-df')).toBe('00:00:59;59');
      expect(formatSecondsToTimecode(3600 / exact5994, '59.94-df')).toBe('00:01:00;04');
      expect(formatSecondsToTimecode(35964 / exact5994, '59.94-df')).toBe('00:10:00;00');

      const sec5994 = parseTimecodeToSeconds('00:01:00;04', '59.94-df');
      expect(sec5994).not.toBeNull();
      expect(sec5994 as number).toBeCloseTo(3600 / exact5994, 6);
      expect(formatSecondsToTimecode(sec5994 as number, '59.94-df')).toBe('00:01:00;04');
    });

    it('rejects malformed, out-of-range, negative, empty, and dropped-frame timestamps', () => {
      expect(parseTimecodeToSeconds('', '30')).toBeNull();
      expect(parseTimecodeToSeconds('not-a-tc', '30')).toBeNull();
      expect(parseTimecodeToSeconds('-00:00:01:00', '30')).toBeNull();
      expect(parseTimecodeToSeconds('00:60:00:00', '30')).toBeNull();
      expect(parseTimecodeToSeconds('00:00:60:00', '30')).toBeNull();
      expect(parseTimecodeToSeconds('00:00:00:30', '30')).toBeNull();
      expect(parseTimecodeToSeconds('00:00:00:24', '24')).toBeNull();
      expect(parseTimecodeToSeconds('00:00:00:60', '60')).toBeNull();
      // Dropped frames 00 and 01 do not exist at 00:01:00 in 29.97-df
      expect(parseTimecodeToSeconds('00:01:00;00', '29.97-df')).toBeNull();
      expect(parseTimecodeToSeconds('00:01:00;01', '29.97-df')).toBeNull();
      // Dropped frames 00..03 do not exist at 00:01:00 in 59.94-df
      expect(parseTimecodeToSeconds('00:01:00;03', '59.94-df')).toBeNull();
    });

    it('addTimecodeOffset clamps negative/non-finite results to 0 and returns deeply frozen result', () => {
      const forward = addTimecodeOffset(10, 5.5, '30');
      expect(Object.isFrozen(forward)).toBe(true);
      expect(forward.seconds).toBe(15.5);
      expect(forward.timecode).toBe('00:00:15:15');

      const clampedNeg = addTimecodeOffset(5, -20, '24');
      expect(clampedNeg.seconds).toBe(0);
      expect(clampedNeg.timecode).toBe('00:00:00:00');

      const clampedNaN = addTimecodeOffset(Number.NaN, Number.POSITIVE_INFINITY, '29.97-df');
      expect(clampedNaN.seconds).toBe(0);
      expect(clampedNaN.timecode).toBe('00:00:00;00');
    });
  });

  describe('2. Cue-sheet CSV & Markdown export with security sanitization', () => {
    it('sorts ascending, neutralizes CSV formula injection, strips control chars, and quotes RFC-4180 cells', () => {
      const csv = exportMarkerCueSheetCsv(
        [
          { time: 30, label: '=CMD|" /C calc"!A0', color: '+1', note: '-1\r\nNext\tLine\u0007' },
          { time: 5, label: '@SUM(A1:A2), "Quoted"', color: '#f59e0b', note: 'Clean, note' },
          { time: -4, label: 'Negative Clamped', color: '#10b981', note: '' },
        ],
        '30',
        'Security Test',
      );

      const lines = csv.split('\r\n');
      expect(lines[0]).toBe('Index,Timecode,Seconds,Label,Color,Note');
      expect(lines).toHaveLength(4);

      // Row 1: negative time clamped to 0
      expect(lines[1]).toBe('1,00:00:00:00,0.000,Negative Clamped,#10b981,');
      // Row 2: @ formula neutralized and RFC-4180 quoted
      expect(lines[2]).toBe('2,00:00:05:00,5.000,"\'@SUM(A1:A2), ""Quoted""",#f59e0b,"Clean, note"');
      // Row 3: =, +, - formulas neutralized and control chars stripped
      expect(lines[3]).toBe('3,00:00:30:00,30.000,"\'=CMD|"" /C calc""!A0",\'+1,\'-1 Next Line');
    });

    it('exports clean Markdown cue-sheet summary + table with pipe escaping and control-char stripping', () => {
      const md = exportMarkerCueSheetMarkdown(
        [
          { time: 45, label: 'Scene | B\nTake 2', note: 'Check | audio\r\nlevels' },
          { time: 10, label: 'Intro', note: '' },
        ],
        '29.97-df',
        'Episode 1 | Cut\nFinal',
      );

      expect(md).toContain('# Episode 1 \\| Cut Final — Marker Cue Sheet');
      expect(md).toContain('- Frame Rate: 29.97 DF');
      expect(md).toContain('- Markers: 2');
      expect(md).toContain('| # | Timecode | Label | Note |');
      expect(md).toContain('| 1 | 00:00:10;00 | Intro | — |');
      expect(md).toContain('| 2 | 00:00:44;29 | Scene \\| B Take 2 | Check \\| audio levels |');
    });
  });

  describe('3. Lazy ExportModal — SMPTE Timecode & Marker Cue Sheet UI', () => {
    it('switches aria-pressed frame rates, updates polite status live, and exports safe CSV/Markdown blobs', () => {
      const originalCreateObjectURL = URL.createObjectURL;
      const originalRevokeObjectURL = URL.revokeObjectURL;
      const createObjectURLMock = vi.fn(() => 'blob:https://clipsafe.local/cuesheet-blob');
      const revokeObjectURLMock = vi.fn();
      Object.defineProperty(URL, 'createObjectURL', {
        value: createObjectURLMock,
        configurable: true,
        writable: true,
      });
      Object.defineProperty(URL, 'revokeObjectURL', {
        value: revokeObjectURLMock,
        configurable: true,
        writable: true,
      });
      const anchorClickSpy = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {});

      try {
        render(<ExportModal onClose={() => {}} />);

        expect(screen.getByTestId('timecode-cuesheet-panel')).toBeInTheDocument();

        const rate24 = screen.getByTestId('timecode-rate-24');
        const rate2997Df = screen.getByTestId('timecode-rate-29.97-df');
        const rate30 = screen.getByTestId('timecode-rate-30');
        const rate60 = screen.getByTestId('timecode-rate-60');
        const status = screen.getByTestId('timecode-cuesheet-status');

        expect(status).toHaveAttribute('role', 'status');
        expect(rate30).toHaveAttribute('aria-pressed', 'true');
        expect(rate2997Df).toHaveAttribute('aria-pressed', 'false');
        expect(status).toHaveTextContent('00:01:00:02');
        expect(status).toHaveTextContent('2 markers');

        // Switch to 29.97 DF -> 60.06s is frame 1800 -> 00:01:00;02
        fireEvent.click(rate2997Df);
        expect(rate2997Df).toHaveAttribute('aria-pressed', 'true');
        expect(rate30).toHaveAttribute('aria-pressed', 'false');
        expect(status).toHaveTextContent('00:01:00;02');
        expect(status).toHaveTextContent('29.97 DF');

        // Switch to 24 fps
        fireEvent.click(rate24);
        expect(rate24).toHaveAttribute('aria-pressed', 'true');
        expect(status).toHaveTextContent('24 fps');

        // Switch to 60 fps
        fireEvent.click(rate60);
        expect(rate60).toHaveAttribute('aria-pressed', 'true');
        expect(status).toHaveTextContent('60 fps');

        // Export CSV cue sheet
        fireEvent.click(screen.getByTestId('export-cuesheet-csv'));
        expect(createObjectURLMock).toHaveBeenCalledTimes(1);
        expect(anchorClickSpy).toHaveBeenCalledTimes(1);
        expect(revokeObjectURLMock).toHaveBeenCalledTimes(1);
        expect(status).toHaveTextContent(/Exported CSV cue sheet/i);

        // Export Markdown cue sheet
        fireEvent.click(screen.getByTestId('export-cuesheet-md'));
        expect(createObjectURLMock).toHaveBeenCalledTimes(2);
        expect(anchorClickSpy).toHaveBeenCalledTimes(2);
        expect(revokeObjectURLMock).toHaveBeenCalledTimes(2);
        expect(status).toHaveTextContent(/Exported Markdown cue sheet/i);
      } finally {
        Object.defineProperty(URL, 'createObjectURL', {
          value: originalCreateObjectURL,
          configurable: true,
          writable: true,
        });
        Object.defineProperty(URL, 'revokeObjectURL', {
          value: originalRevokeObjectURL,
          configurable: true,
          writable: true,
        });
      }
    });
  });

  describe('4. Standalone Tool Upgrades — CaptionBoxTool & CaptionPositionTool', () => {
    it('CaptionBoxTool exposes 4 curated presets and ReadonlyMap-backed live status + aria-pressed UI', () => {
      const tool = TEXT_CAPTIONS_CONFIGS.CaptionBoxTool;
      expect(tool.presets).toHaveLength(4);
      expect(typeof tool.getLiveStatus).toBe('function');

      const defaultStatus = tool.getLiveStatus!(buildToolParams(tool), MOCK_CTX);
      expect(defaultStatus).toBe('Bottom-Center · 44px · 75% box (14px pad) · CRF 22');

      const shortsParams = buildToolParams(tool, tool.presets![1].values);
      expect(tool.getLiveStatus!(shortsParams, MOCK_CTX)).toBe('Center · 56px · 95% box (18px pad) · CRF 18');
      expect(tool.buildArgs(shortsParams, 'mp4', MOCK_CTX).args.join(' ')).toContain('drawtext');

      const file = new File(['video'], 'sample.mp4', { type: 'video/mp4' });
      useVideoStore.getState().setFile(file, {
        url: 'blob:https://clipsafe.local/sample',
        duration: 30,
        width: 1920,
        height: 1080,
        size: file.size,
        name: file.name,
      });

      render(
        <MemoryRouter>
          <GenericFilterTool config={tool} />
        </MemoryRouter>,
      );

      const presetBtn = screen.getByRole('button', { name: 'Shorts Neon Highlight' });
      expect(presetBtn).toHaveAttribute('aria-pressed', 'false');
      fireEvent.click(presetBtn);
      expect(presetBtn).toHaveAttribute('aria-pressed', 'true');
      expect(screen.getByRole('status')).toHaveTextContent('Center · 56px · 95% box (18px pad) · CRF 18');
    });

    it('CaptionPositionTool exposes 4 curated presets and ReadonlyMap-backed live status + aria-pressed UI', () => {
      const tool = TEXT_CAPTIONS_CONFIGS.CaptionPositionTool;
      expect(tool.presets).toHaveLength(4);
      expect(typeof tool.getLiveStatus).toBe('function');

      const defaultStatus = tool.getLiveStatus!(buildToolParams(tool), MOCK_CTX);
      expect(defaultStatus).toBe('Bottom-Center · 40px margin · 46px · 2px outline · CRF 22');

      const hookParams = buildToolParams(tool, tool.presets![2].values);
      expect(tool.getLiveStatus!(hookParams, MOCK_CTX)).toBe('Center · 40px margin · 64px · 4px outline · CRF 18');
      expect(tool.buildArgs(hookParams, 'mp4', MOCK_CTX).args.join(' ')).toContain('drawtext');

      const file = new File(['video'], 'sample.mp4', { type: 'video/mp4' });
      useVideoStore.getState().setFile(file, {
        url: 'blob:https://clipsafe.local/sample',
        duration: 30,
        width: 1920,
        height: 1080,
        size: file.size,
        name: file.name,
      });

      render(
        <MemoryRouter>
          <GenericFilterTool config={tool} />
        </MemoryRouter>,
      );

      const presetBtn = screen.getByRole('button', { name: 'Center Hook Title' });
      expect(presetBtn).toHaveAttribute('aria-pressed', 'false');
      fireEvent.click(presetBtn);
      expect(presetBtn).toHaveAttribute('aria-pressed', 'true');
      expect(screen.getByRole('status')).toHaveTextContent('Center · 40px margin · 64px · 4px outline · CRF 18');
    });
  });
});
