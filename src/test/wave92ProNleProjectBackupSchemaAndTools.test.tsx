import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import {
  CURRENT_PROJECT_SCHEMA_VERSION,
  MAX_PROJECT_BACKUP_BYTES,
  PROJECT_BACKUP_FORMAT_ID,
  buildProjectBackupEnvelope,
  serializeProjectBackup,
  validateAndMigrateProjectBackup,
  summarizeProjectBackup,
} from '@/lib/projectBackupSchema';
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
  duration: 24,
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
    sourceFileName: 'intro.mp4',
    startOnTimeline: 0,
    trimStart: 0,
    trimEnd: 0,
    duration: 18.5,
    filters: [],
    color: '#3b82f6',
    label: 'Intro Shot',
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
    name: 'intro.mp4',
    duration: 18.5,
    width: 1920,
    height: 1080,
    size: 2048000,
    type: 'video',
    addedAt: 1700000000000,
    ...overrides,
  };
}

describe('Wave 92 — Project Backup JSON Schema Validator & Version Migrator + 2 Standalone Tool Upgrades', () => {
  beforeEach(() => {
    useEditorStore.setState({
      projectName: 'Wave 92 Master Edit',
      fps: 30,
      tracks: [
        makeTrack({ id: 'v1', label: 'V1' }),
        makeTrack({ id: 'a1', type: 'audio', label: 'A1' }),
      ],
      mediaFiles: [makeMediaFile()],
      clips: { 'clip-1': makeClip() },
      chapters: [
        { id: 'm1', time: 5.25, label: 'Hook', color: '#f59e0b' },
      ],
      inPoint: null,
      outPoint: null,
      duration: 18.5,
    });
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  describe('1. projectBackupSchema.ts — serialization, determinism & finite sanitization', () => {
    it('exports expected frozen schema constants and produces deterministic JSON with metadata summary', () => {
      expect(CURRENT_PROJECT_SCHEMA_VERSION).toBe(2);
      expect(MAX_PROJECT_BACKUP_BYTES).toBe(10 * 1024 * 1024);
      expect(PROJECT_BACKUP_FORMAT_ID).toBe('clipsafe.project.backup');

      const input = {
        name: 'Studio Cut',
        fps: 60,
        width: 3840,
        height: 2160,
        tracks: [
          { id: 'v1', type: 'video', label: 'Video 1', muted: false, locked: false, visible: true, height: 64, volume: 1 },
        ],
        clips: [
          {
            id: 'c1',
            trackId: 'v1',
            type: 'video',
            label: 'Scene A',
            sourceFileId: 'm1',
            sourceFileName: 'scene_a.mp4',
            start: 2,
            duration: 10,
            volume: 1.2,
            opacity: 0.9,
            speed: 1.5,
          },
        ],
        markers: [
          { id: 'mk1', time: 4.5, label: 'Beat Drop', color: '#10b981' },
        ],
      };

      const fixedTimestamp = '2026-12-29T12:00:00.000Z';
      const jsonA = serializeProjectBackup(input, { exportedAt: fixedTimestamp });
      const jsonB = serializeProjectBackup(input, { exportedAt: fixedTimestamp });

      expect(jsonA).toBe(jsonB);

      const parsed = JSON.parse(jsonA);
      expect(parsed.format).toBe(PROJECT_BACKUP_FORMAT_ID);
      expect(parsed.schemaVersion).toBe(2);
      expect(parsed.exportedAt).toBe(fixedTimestamp);
      expect(parsed.appName).toBe('ClipSafe');
      expect(parsed.summary).toEqual({
        clipCount: 1,
        trackCount: 1,
        markerCount: 1,
        durationSec: 12,
      });
      expect(parsed.project.clips[0].end).toBe(12);
    });

    it('clamps non-finite/out-of-range numeric values and omits sensitive or blob URLs', () => {
      const envelope = buildProjectBackupEnvelope(
        {
          name: 'blob:https://evil.example/secret-id',
          fps: Number.NaN,
          width: Number.POSITIVE_INFINITY,
          height: -500,
          durationSec: Number.NEGATIVE_INFINITY,
          tracks: [{ id: 'v1', type: 'video', label: 'V1', height: 9999, volume: -5 }],
          clips: [
            {
              id: 'c1',
              trackId: 'v1',
              label: 'Clip 1',
              sourceFileName: 'blob:https://clipsafe.local/abc123',
              start: -10,
              duration: 5,
              volume: 99,
              opacity: 5,
              speed: 0.001,
            },
          ],
        },
        { exportedAt: '2026-12-29T12:00:00.000Z' },
      );

      expect(envelope.project.name).toBe('Untitled Project');
      expect(envelope.project.fps).toBe(30);
      expect(envelope.project.width).toBe(1920);
      expect(envelope.project.height).toBe(16);
      expect(envelope.project.tracks[0].height).toBe(320);
      expect(envelope.project.tracks[0].volume).toBe(0);

      const clip = envelope.project.clips[0];
      expect(clip.sourceFileName).not.toContain('blob:');
      expect(clip.start).toBe(0);
      expect(clip.end).toBe(5);
      expect(clip.volume).toBe(4);
      expect(clip.opacity).toBe(1);
      expect(clip.speed).toBe(0.1);
      expect(JSON.stringify(envelope)).not.toContain('blob:');
    });

    it('strips any RFC-3986 URL scheme including vbscript:, javascript:, data:, file:, and https: during export and validation', () => {
      const envelope = buildProjectBackupEnvelope(
        {
          name: '  VbScript:msgbox(1)',
          tracks: [{ id: 'v1', type: 'video', label: 'javascript:alert(1)' }],
          clips: [
            {
              id: 'c1',
              trackId: 'v1',
              label: 'Scene 1: Intro',
              sourceFileName: 'data:text/html,<script>alert(1)</script>',
              start: 0,
              duration: 5,
            },
          ],
          markers: [
            { id: 'm1', time: 1, label: 'file:///etc/passwd' },
            { id: 'm2', time: 2, label: 'custom+scheme:payload' },
          ],
        },
        { exportedAt: '2026-12-29T12:00:00.000Z' },
      );

      expect(envelope.project.name).toBe('Untitled Project');
      expect(envelope.project.tracks[0].label).toBe('V1');
      expect(envelope.project.clips[0].label).toBe('Scene 1: Intro');
      expect(envelope.project.clips[0].sourceFileName).toBe('Scene 1: Intro');
      expect(envelope.project.markers[0].label).toBe('Marker 1');
      expect(envelope.project.markers[1].label).toBe('Marker 2');
      expect(envelope.exportedAt).toBe('2026-12-29T12:00:00.000Z');
      const serialized = JSON.stringify(envelope).toLowerCase();
      expect(serialized).not.toContain('vbscript:');
      expect(serialized).not.toContain('javascript:');
      expect(serialized).not.toContain('data:');
      expect(serialized).not.toContain('file:');
      expect(serialized).not.toContain('custom+scheme:');

      const validated = validateAndMigrateProjectBackup({
        format: PROJECT_BACKUP_FORMAT_ID,
        schemaVersion: 2,
        project: {
          name: 'vbscript:msgbox(1)',
          tracks: [{ id: 'v1', type: 'video', label: 'javascript:void(0)' }],
          clips: [
            {
              id: 'c1',
              trackId: 'v1',
              label: 'https://evil.example/payload',
              start: 0,
              duration: 4,
            },
          ],
        },
      });
      expect(validated.ok).toBe(true);
      if (!validated.ok) return;
      expect(validated.backup.project.name).toBe('Untitled Project');
      expect(validated.backup.project.tracks[0].label).toBe('V1');
      expect(validated.backup.project.clips[0].label).toBe('c1');
      expect(validated.warnings.some((w) => w.includes('project.name'))).toBe(true);
      expect(validated.warnings.some((w) => w.includes('track[0].label'))).toBe(true);
      expect(validated.warnings.some((w) => w.includes('clip[0].label'))).toBe(true);
    });
  });

  describe('2. validateAndMigrateProjectBackup & summarizeProjectBackup', () => {
    it('validates a v2 JSON backup cleanly and deeply freezes the entire result', () => {
      const json = serializeProjectBackup(
        {
          name: 'V2 Clean Project',
          fps: 24,
          width: 1920,
          height: 1080,
          tracks: [{ id: 'v1', type: 'video', label: 'V1' }],
          clips: [{ id: 'c1', trackId: 'v1', label: 'Main', start: 0, duration: 15 }],
          markers: [{ id: 'm1', time: 3, label: 'Intro' }],
        },
        { exportedAt: '2026-12-29T12:00:00.000Z' },
      );

      const result = validateAndMigrateProjectBackup(json);
      expect(result.ok).toBe(true);
      if (!result.ok) return;

      expect(result.schemaVersion).toBe(2);
      expect(result.migratedFromVersion).toBeNull();
      expect(result.migrationsApplied).toEqual([]);
      expect(result.warnings).toEqual([]);
      expect(result.backup.summary).toEqual({
        clipCount: 1,
        trackCount: 1,
        markerCount: 1,
        durationSec: 15,
      });

      // Deep freeze checks
      expect(Object.isFrozen(result)).toBe(true);
      expect(Object.isFrozen(result.migrationsApplied)).toBe(true);
      expect(Object.isFrozen(result.warnings)).toBe(true);
      expect(Object.isFrozen(result.backup)).toBe(true);
      expect(Object.isFrozen(result.backup.summary)).toBe(true);
      expect(Object.isFrozen(result.backup.project)).toBe(true);
      expect(Object.isFrozen(result.backup.project.tracks)).toBe(true);
      expect(Object.isFrozen(result.backup.project.tracks[0])).toBe(true);
      expect(Object.isFrozen(result.backup.project.clips)).toBe(true);
      expect(Object.isFrozen(result.backup.project.clips[0])).toBe(true);
      expect(Object.isFrozen(result.backup.project.markers)).toBe(true);
      expect(Object.isFrozen(result.backup.project.markers[0])).toBe(true);

      const uiSummary = summarizeProjectBackup(result.backup, result.migratedFromVersion);
      expect(Object.isFrozen(uiSummary)).toBe(true);
      expect(uiSummary.versionBadge).toBe('v2');
      expect(uiSummary.migrationBadge).toBeNull();
      expect(uiSummary.headline).toContain('V2 Clean Project');
      expect(uiSummary.headline).toContain('1 clip');
    });

    it('migrates legacy schemaVersion 1 and unversioned v1 payloads to v2 with migrationsApplied and warnings', () => {
      const legacyUnversioned = JSON.stringify({
        projectName: 'Legacy Draft',
        fps: 25,
        unknownRootKey: 'strip-me',
        tracks: [{ id: 'v1', type: 'video', label: 'V1', extraTrackKey: 123 }],
        clips: {
          'clip-a': {
            id: 'clip-a',
            trackId: 'v1',
            name: 'Old Clip',
            startOnTimeline: 1.5,
            duration: 8.5,
            volume: 10, // clamped to 4
            blobUrl: 'blob:https://example.com/1', // unknown key stripped
          },
        },
        chapters: [{ id: 'ch1', timeSec: 4, name: 'Legacy Chapter' }],
      });

      const res = validateAndMigrateProjectBackup(legacyUnversioned);
      expect(res.ok).toBe(true);
      if (!res.ok) return;

      expect(res.schemaVersion).toBe(2);
      expect(res.migratedFromVersion).toBe(1);
      expect(res.migrationsApplied.length).toBeGreaterThanOrEqual(2);
      expect(res.migrationsApplied.some((m) => m.includes('unversioned v1'))).toBe(true);
      expect(res.migrationsApplied.some((m) => m.includes('dictionary map'))).toBe(true);
      expect(res.warnings.length).toBeGreaterThan(0);
      expect(res.warnings.some((w) => w.includes('unknownRootKey'))).toBe(true);
      expect(res.warnings.some((w) => w.includes('Clamped'))).toBe(true);

      expect(res.backup.project.name).toBe('Legacy Draft');
      expect(res.backup.project.clips[0].start).toBe(1.5);
      expect(res.backup.project.clips[0].end).toBe(10);
      expect(res.backup.project.clips[0].volume).toBe(4);
      expect('blobUrl' in res.backup.project.clips[0]).toBe(false);
      expect(res.backup.project.markers[0].label).toBe('Legacy Chapter');

      const uiSummary = summarizeProjectBackup(res.backup, res.migratedFromVersion);
      expect(uiSummary.migrationBadge).toBe('Migrated v1 → v2');
      expect(uiSummary.headline).toContain('Migrated v1 → v2');

      // Also test explicit schemaVersion: 1 envelope
      const v1Envelope = {
        schemaVersion: 1,
        project: {
          name: 'Explicit V1',
          tracks: [{ id: 'v1', type: 'video', label: 'V1' }],
          clips: [{ id: 'c1', trackId: 'v1', start: 0, duration: 5 }],
        },
      };
      const v1Res = validateAndMigrateProjectBackup(v1Envelope);
      expect(v1Res.ok).toBe(true);
      if (!v1Res.ok) return;
      expect(v1Res.migratedFromVersion).toBe(1);
      expect(v1Res.migrationsApplied.some((m) => m.includes('schemaVersion 1'))).toBe(true);
    });

    it('rejects prototype-pollution keys (__proto__, constructor, prototype) at root and nested levels', () => {
      const protoRoot = '{"__proto__": {"polluted": true}, "schemaVersion": 2, "project": {}}';
      const constructorNested = JSON.stringify({
        format: PROJECT_BACKUP_FORMAT_ID,
        schemaVersion: 2,
        project: {
          name: 'Bad',
          tracks: [],
          clips: [{ id: 'c1', constructor: { prototype: { pwn: 1 } } }],
        },
      });
      const prototypeNested = '{"format":"clipsafe.project.backup","schemaVersion":2,"project":{"tracks":[{"prototype":{}}]}}';

      for (const payload of [protoRoot, constructorNested, prototypeNested]) {
        const res = validateAndMigrateProjectBackup(payload);
        expect(res.ok).toBe(false);
        if (res.ok) continue;
        expect(res.errors[0]).toMatch(/prototype-pollution/i);
        expect(Object.isFrozen(res)).toBe(true);
      }
    });

    it('rejects oversized payloads, malformed JSON, non-object roots, and unsupported future versions', () => {
      const oversized = 'a'.repeat(MAX_PROJECT_BACKUP_BYTES + 1);
      const oversizedRes = validateAndMigrateProjectBackup(oversized);
      expect(oversizedRes.ok).toBe(false);
      if (!oversizedRes.ok) {
        expect(oversizedRes.errors[0]).toMatch(/exceeds maximum allowed size/i);
      }

      const malformedRes = validateAndMigrateProjectBackup('{not valid json');
      expect(malformedRes.ok).toBe(false);
      if (!malformedRes.ok) {
        expect(malformedRes.errors[0]).toMatch(/Malformed JSON/i);
      }

      const arrayRootRes = validateAndMigrateProjectBackup('[1, 2, 3]');
      expect(arrayRootRes.ok).toBe(false);
      if (!arrayRootRes.ok) {
        expect(arrayRootRes.errors[0]).toMatch(/JSON object/i);
      }

      const futureRes = validateAndMigrateProjectBackup({
        format: PROJECT_BACKUP_FORMAT_ID,
        schemaVersion: 99,
        project: {},
      });
      expect(futureRes.ok).toBe(false);
      if (!futureRes.ok) {
        expect(futureRes.errors[0]).toMatch(/future schemaVersion 99/i);
      }
    });

    it('sanitizes non-finite numeric fields on object inputs with warnings', () => {
      const res = validateAndMigrateProjectBackup({
        format: PROJECT_BACKUP_FORMAT_ID,
        schemaVersion: 2,
        project: {
          name: 'Sanitize Numbers',
          fps: Number.NaN,
          width: Number.POSITIVE_INFINITY,
          height: 1080,
          tracks: [{ id: 'v1', type: 'video', label: 'V1' }],
          clips: [
            {
              id: 'c1',
              trackId: 'v1',
              start: Number.NaN,
              duration: 6,
              volume: Number.POSITIVE_INFINITY,
              opacity: Number.NEGATIVE_INFINITY,
              speed: Number.NaN,
            },
          ],
        },
      });
      expect(res.ok).toBe(true);
      if (!res.ok) return;

      expect(res.backup.project.fps).toBe(30);
      expect(res.backup.project.width).toBe(1920);
      expect(res.backup.project.clips[0].start).toBe(0);
      expect(res.backup.project.clips[0].volume).toBe(1);
      expect(res.backup.project.clips[0].opacity).toBe(1);
      expect(res.backup.project.clips[0].speed).toBe(1);
      expect(res.warnings.length).toBeGreaterThanOrEqual(5);
    });
  });

  describe('3. ExportModal — lazy Project Backup JSON export / validate & restore UI', () => {
    it('exports backup JSON, validates & migrates a pasted v1 backup, rejects polluted JSON, and restores into editorStore', () => {
      const origCreate = URL.createObjectURL;
      const origRevoke = URL.revokeObjectURL;
      const createObjectUrlMock = vi.fn(() => 'blob:https://clipsafe.local/backup-test');
      const revokeObjectUrlMock = vi.fn();
      Object.defineProperty(URL, 'createObjectURL', {
        configurable: true,
        writable: true,
        value: createObjectUrlMock,
      });
      Object.defineProperty(URL, 'revokeObjectURL', {
        configurable: true,
        writable: true,
        value: revokeObjectUrlMock,
      });
      const anchorClickSpy = vi
        .spyOn(HTMLAnchorElement.prototype, 'click')
        .mockImplementation(() => {});

      try {
        render(
          <MemoryRouter>
            <ExportModal onClose={() => {}} />
          </MemoryRouter>,
        );

        expect(screen.getByTestId('project-backup-panel')).toBeTruthy();

        // 1. Export backup JSON
        fireEvent.click(screen.getByTestId('export-backup-json'));
        expect(createObjectUrlMock).toHaveBeenCalled();
        expect(anchorClickSpy).toHaveBeenCalled();
        expect(revokeObjectUrlMock).toHaveBeenCalled();
        expect(screen.getByTestId('project-backup-status').textContent).toContain('Exported v2 backup');

        // 2. Open validator
        fireEvent.click(screen.getByTestId('toggle-backup-validator'));
        const input = screen.getByTestId('backup-json-input');

        // 3. Reject prototype-polluted payload
        fireEvent.change(input, {
          target: { value: '{"__proto__":{"polluted":true},"tracks":[]}' },
        });
        fireEvent.click(screen.getByTestId('validate-backup-json'));
        expect(screen.getByTestId('project-backup-errors').textContent).toMatch(/prototype-pollution/i);
        expect(screen.queryByTestId('import-backup-json')).toBeNull();

        // 4. Validate & migrate a v1 backup payload
        const v1Payload = JSON.stringify({
          projectName: 'Restored V1 Timeline',
          fps: 24,
          tracks: [{ id: 'v1', type: 'video', label: 'Main Video' }],
          clips: [
            { id: 'restored-clip', trackId: 'v1', label: 'Restored Shot', startOnTimeline: 0, duration: 12 },
          ],
          markers: [{ id: 'mk-1', time: 6, label: 'Midpoint' }],
        });
        fireEvent.change(input, { target: { value: v1Payload } });
        fireEvent.click(screen.getByTestId('validate-backup-json'));

        expect(screen.getByTestId('project-backup-badge').textContent).toBe('Migrated v1 → v2');
        expect(screen.getByTestId('project-backup-status').textContent).toContain('Restored V1 Timeline');

        // 5. Restore validated backup into editorStore
        fireEvent.click(screen.getByTestId('import-backup-json'));
        const updatedState = useEditorStore.getState();
        expect(updatedState.projectName).toBe('Restored V1 Timeline');
        expect(updatedState.fps).toBe(24);
        expect(Object.keys(updatedState.clips)).toEqual(['restored-clip']);
        expect(updatedState.chapters).toHaveLength(1);
      } finally {
        Object.defineProperty(URL, 'createObjectURL', {
          configurable: true,
          writable: true,
          value: origCreate,
        });
        Object.defineProperty(URL, 'revokeObjectURL', {
          configurable: true,
          writable: true,
          value: origRevoke,
        });
      }
    });
  });

  describe('4. Standalone Tool Upgrades — CaptionColorTool & CaptionSizeTool', () => {
    beforeEach(() => {
      const mockFile = new File([new Uint8Array(64)], 'sample.mp4', { type: 'video/mp4' });
      useVideoStore.getState().setFile(mockFile, {
        url: 'blob:https://clipsafe.local/sample.mp4',
        duration: 24,
        width: 1920,
        height: 1080,
        size: 64,
        name: 'sample.mp4',
      });
    });

    it('CaptionColorTool has 4 curated aria-pressed presets and ReadonlyMap-backed getLiveStatus', () => {
      const config = TEXT_CAPTIONS_CONFIGS.CaptionColorTool;
      expect(config.presets).toHaveLength(4);
      expect(typeof config.getLiveStatus).toBe('function');

      const defaultStatus = config.getLiveStatus!(buildToolParams(config), MOCK_CTX);
      expect(defaultStatus).toContain('Yellow');
      expect(defaultStatus).toContain('Bottom-Center');
      expect(defaultStatus).toContain('48px');

      const built = config.buildArgs(buildToolParams(config, { color: 'cyan', size: 60 }), 'mp4', MOCK_CTX);
      expect(built.args.join(' ')).toContain('drawtext');

      render(
        <MemoryRouter>
          <GenericFilterTool config={config} />
        </MemoryRouter>,
      );

      const presetBtn = screen.getByRole('button', { name: 'Neon Cyan Callout' });
      expect(presetBtn.getAttribute('aria-pressed')).toBe('false');
      fireEvent.click(presetBtn);
      expect(presetBtn.getAttribute('aria-pressed')).toBe('true');

      const liveStatus = screen.getByText(/Cyan · Center · 60px · 3px outline · CRF 20/i);
      expect(liveStatus).toBeTruthy();
    });

    it('CaptionSizeTool has 4 curated aria-pressed presets and ReadonlyMap-backed getLiveStatus', () => {
      const config = TEXT_CAPTIONS_CONFIGS.CaptionSizeTool;
      expect(config.presets).toHaveLength(4);
      expect(typeof config.getLiveStatus).toBe('function');

      const defaultStatus = config.getLiveStatus!(buildToolParams(config), MOCK_CTX);
      expect(defaultStatus).toContain('64px (Social)');
      expect(defaultStatus).toContain('Bottom-Center');

      const built = config.buildArgs(buildToolParams(config, { size: 136 }), 'mp4', MOCK_CTX);
      expect(built.args.join(' ')).toContain('drawtext');

      render(
        <MemoryRouter>
          <GenericFilterTool config={config} />
        </MemoryRouter>,
      );

      const presetBtn = screen.getByRole('button', { name: 'Giant Poster Title' });
      expect(presetBtn.getAttribute('aria-pressed')).toBe('false');
      fireEvent.click(presetBtn);
      expect(presetBtn.getAttribute('aria-pressed')).toBe('true');

      const liveStatus = screen.getByText(/136px \(Poster\) · Center · 6px outline · CRF 18/i);
      expect(liveStatus).toBeTruthy();
    });
  });
});
