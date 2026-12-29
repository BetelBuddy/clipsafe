import fs from 'node:fs';
import path from 'node:path';
import { beforeEach, describe, expect, it } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import {
  analyzeSilenceFromWaveform,
  dbToLinearAmplitude,
  detectKeepSegmentsFromWaveform,
} from '@/lib/silenceDetection';
import { useEditorStore, type Clip, type MediaFile } from '@/stores/editorStore';
import {
  parseAndValidateProjectBackup,
  serializeProjectBackup,
} from '@/lib/projectBackup';
import { evaluateTimelineAtPlayhead } from '@/lib/previewEngine';
import { buildExportArgs, filterClipsForExport } from '@/lib/exportPipeline';
import { DEFAULT_CAPTION_STYLE } from '@/lib/captionStyles';
import { PropertiesPanel } from '@/components/editor/PropertiesPanel';
import { TimelineClip } from '@/components/editor/Timeline';
import { SHORTCUTS, useKeyboardShortcuts } from '@/hooks/useKeyboardShortcuts';

function makeClip(overrides: Partial<Clip> = {}): Clip {
  return {
    id: 'clip-1',
    trackId: 'v1',
    type: 'video',
    sourceFileId: 'media-1',
    sourceFileName: 'talking-head.mp4',
    startOnTimeline: 0,
    trimStart: 0,
    trimEnd: 10,
    duration: 10,
    sourceDuration: 10,
    filters: [{ id: 'f1', type: 'brightness', label: 'Brightness', params: { value: 0.1 } }],
    color: 'hsl(217 91% 60%)',
    label: 'Talking Head',
    opacity: 1,
    volume: 0.9,
    speed: 1,
    transform: { x: 5, y: 0, scale: 1.1, rotation: 0, flipH: false, flipV: false },
    ...overrides,
  };
}

function makeMedia(overrides: Partial<MediaFile> = {}): MediaFile {
  const file = new File(['dummy'], 'talking-head.mp4', { type: 'video/mp4' });
  return {
    id: 'media-1',
    file,
    url: 'blob:https://example.test/media-1',
    name: 'talking-head.mp4',
    duration: 10,
    width: 1920,
    height: 1080,
    size: 1024,
    type: 'video',
    addedAt: 1,
    waveform: buildSampleWaveform(),
    ...overrides,
  };
}

/**
 * 100 bins over 10s (0.1s per bin):
 *  - 0.0s..3.0s: speech (0.4)
 *  - 3.0s..5.0s: silence (0.005) -> 2.0s silent run
 *  - 5.0s..7.0s: speech (0.5)
 *  - 7.0s..7.3s: short pause (0.005) -> 0.3s (< 0.6s minSilenceSec, kept)
 *  - 7.3s..10.0s: speech (0.45)
 */
function buildSampleWaveform(): number[] {
  const peaks = new Array<number>(100).fill(0.45);
  for (let i = 30; i < 50; i++) peaks[i] = 0.005;
  for (let i = 70; i < 73; i++) peaks[i] = 0.005;
  return peaks;
}

function KeyboardHarness() {
  useKeyboardShortcuts();
  return (
    <div>
      <input aria-label="Test input" />
      <div contentEditable suppressContentEditableWarning data-testid="ce-box">
        Editable
      </div>
    </div>
  );
}

describe('Wave 20: Auto-Cut Silence, Clip Color Labels, Bypass (Shift+E) & SEO Guides', () => {
  beforeEach(() => {
    useEditorStore.getState().resetProject();
  });

  it('detectKeepSegmentsFromWaveform applies thresholdDb, minSilenceSec, paddingSec, merging, and edge cases', () => {
    expect(dbToLinearAmplitude(-20)).toBeCloseTo(0.1, 5);
    expect(dbToLinearAmplitude(-32)).toBeCloseTo(10 ** (-32 / 20), 5);

    const peaks = buildSampleWaveform();
    const segments = detectKeepSegmentsFromWaveform(peaks, 10, 0, 10, {
      thresholdDb: -32,
      minSilenceSec: 0.6,
      paddingSec: 0.15,
    });

    // Only the 3.0..5.0s silence is >= 0.6s; 0.15s padding produces [0, 3.15] and [4.85, 10]
    expect(segments).toEqual([
      { start: 0, end: 3.15 },
      { start: 4.85, end: 10 },
    ]);

    const summary = analyzeSilenceFromWaveform(peaks, 10, 0, 10, {
      thresholdDb: -32,
      minSilenceSec: 0.6,
      paddingSec: 0.15,
    });
    expect(summary.cutCount).toBe(1);
    expect(summary.removedSeconds).toBeCloseTo(1.7, 2);
    expect(summary.percentRemoved).toBe(17);

    // Large padding overlaps and merges the two segments back into [0, 10]
    const merged = detectKeepSegmentsFromWaveform(peaks, 10, 0, 10, {
      thresholdDb: -32,
      minSilenceSec: 0.6,
      paddingSec: 1.1,
    });
    expect(merged).toEqual([{ start: 0, end: 10 }]);

    // Trimmed window [2, 8] -> 6s clip with silence at clip-relative [1.0, 3.0]
    const trimmed = detectKeepSegmentsFromWaveform(peaks, 10, 2, 6, {
      thresholdDb: -32,
      minSilenceSec: 0.6,
      paddingSec: 0.15,
    });
    expect(trimmed).toEqual([
      { start: 0, end: 1.15 },
      { start: 2.85, end: 6 },
    ]);

    // Edge cases: empty peaks, all silent, all loud
    expect(detectKeepSegmentsFromWaveform([], 10, 0, 10)).toEqual([]);
    expect(detectKeepSegmentsFromWaveform(new Array(50).fill(0.001), 5, 0, 5)).toEqual([]);
    expect(detectKeepSegmentsFromWaveform(new Array(50).fill(0.8), 5, 0, 5)).toEqual([
      { start: 0, end: 5 },
    ]);
  });

  it('applySilenceCuts supports ripple shift, single-step undo/redo, in-place mode, and locked-track guard', () => {
    const store = useEditorStore.getState();
    const clip1 = makeClip({ id: 'clip-1', startOnTimeline: 0, duration: 10, colorLabel: 'emerald' });
    const downstream = makeClip({
      id: 'clip-2',
      label: 'Outro',
      startOnTimeline: 12,
      duration: 4,
    });
    const otherTrackClip = makeClip({
      id: 'audio-1',
      trackId: 'a1',
      type: 'audio',
      startOnTimeline: 12,
      duration: 4,
    });

    useEditorStore.setState({
      clips: { [clip1.id]: clip1, [downstream.id]: downstream, [otherTrackClip.id]: otherTrackClip },
      selection: [clip1.id],
    });

    // Empty keepSegments is a no-op returning 0
    expect(store.applySilenceCuts(clip1.id, [], true)).toBe(0);

    // Locked track guard returns 0 and leaves clips untouched
    store.toggleTrackLock('v1');
    expect(
      store.applySilenceCuts(
        clip1.id,
        [
          { start: 0, end: 3.15 },
          { start: 4.85, end: 10 },
        ],
        true,
      ),
    ).toBe(0);
    expect(Object.keys(useEditorStore.getState().clips)).toHaveLength(3);

    // Unlock and apply ripple silence cuts (saves 1.7s)
    store.toggleTrackLock('v1');
    const created = store.applySilenceCuts(
      clip1.id,
      [
        { start: 0, end: 3.15 },
        { start: 4.85, end: 10 },
      ],
      true,
    );
    expect(created).toBe(2);

    const after = useEditorStore.getState();
    const v1Clips = Object.values(after.clips)
      .filter((c) => c.trackId === 'v1')
      .sort((a, b) => a.startOnTimeline - b.startOnTimeline);
    expect(v1Clips).toHaveLength(3);
    expect(v1Clips[0].startOnTimeline).toBe(0);
    expect(v1Clips[0].duration).toBe(3.15);
    expect(v1Clips[0].colorLabel).toBe('emerald');
    expect(v1Clips[1].startOnTimeline).toBe(3.15);
    expect(v1Clips[1].duration).toBe(5.15);
    expect(v1Clips[1].trimStart).toBe(4.85);
    expect(v1Clips[1].colorLabel).toBe('emerald');
    expect(v1Clips[1].volume).toBe(0.9);
    expect(v1Clips[1].filters).toHaveLength(1);
    // Downstream clip shifted left by 1.7s (12 -> 10.3), other track untouched
    expect(after.clips['clip-2'].startOnTimeline).toBe(10.3);
    expect(after.clips['audio-1'].startOnTimeline).toBe(12);

    // Single undo restores original clip & downstream position
    after.undo();
    const undone = useEditorStore.getState();
    expect(Object.keys(undone.clips)).toHaveLength(3);
    expect(undone.clips['clip-1'].duration).toBe(10);
    expect(undone.clips['clip-2'].startOnTimeline).toBe(12);

    // Redo reapplies
    undone.redo();
    expect(useEditorStore.getState().clips['clip-2'].startOnTimeline).toBe(10.3);
  });

  it('setClipColorLabel and toggleSelectedClipsDisabled support undo/redo, locked-track guard, backup round-trip, preview & export skip', () => {
    const store = useEditorStore.getState();
    const media = makeMedia();
    const vClip1 = makeClip({ id: 'v-clip-1', startOnTimeline: 0, duration: 5 });
    const vClip2 = makeClip({ id: 'v-clip-2', startOnTimeline: 5, duration: 5, label: 'Second' });
    const aClip = makeClip({ id: 'a-clip-1', trackId: 'a1', type: 'audio', startOnTimeline: 0, duration: 5 });

    useEditorStore.setState({
      mediaFiles: [media],
      clips: { [vClip1.id]: vClip1, [vClip2.id]: vClip2, [aClip.id]: aClip },
      selection: [vClip1.id],
    });

    // Color label change + undo/redo
    store.setClipColorLabel(vClip1.id, 'violet');
    expect(useEditorStore.getState().clips[vClip1.id].colorLabel).toBe('violet');
    useEditorStore.getState().undo();
    expect(useEditorStore.getState().clips[vClip1.id].colorLabel).toBeUndefined();
    useEditorStore.getState().redo();
    expect(useEditorStore.getState().clips[vClip1.id].colorLabel).toBe('violet');

    // Toggle disabled + undo/redo
    store.toggleSelectedClipsDisabled();
    expect(useEditorStore.getState().clips[vClip1.id].disabled).toBe(true);
    useEditorStore.getState().undo();
    expect(useEditorStore.getState().clips[vClip1.id].disabled).toBeUndefined();
    useEditorStore.getState().redo();
    expect(useEditorStore.getState().clips[vClip1.id].disabled).toBe(true);

    // Locked-track guard prevents colorLabel & disable changes
    store.toggleTrackLock('v1');
    store.setClipColorLabel(vClip1.id, 'rose');
    expect(useEditorStore.getState().clips[vClip1.id].colorLabel).toBe('violet');
    store.toggleSelectedClipsDisabled();
    expect(useEditorStore.getState().clips[vClip1.id].disabled).toBe(true);
    store.toggleTrackLock('v1');

    // Preview engine skips disabled clip at t=2s
    const currentState = useEditorStore.getState();
    const evalAt2 = evaluateTimelineAtPlayhead(
      currentState.tracks,
      currentState.clips,
      currentState.mediaFiles,
      2,
    );
    expect(evalAt2.visualClips).toHaveLength(0);
    expect(evalAt2.audioClips).toHaveLength(1);

    // Export pipeline excludes disabled clip from filterClipsForExport and buildExportArgs
    const filtered = filterClipsForExport(
      Object.values(currentState.clips),
      currentState.tracks,
    );
    expect(filtered.visualClips.map((c) => c.id)).toEqual(['v-clip-2']);

    const exportRes = buildExportArgs({
      clips: Object.values(currentState.clips).map((c) =>
        c.id === vClip1.id ? { ...c, transitionOut: 'dissolve' } : c,
      ),
      tracks: currentState.tracks,
      format: 'mp4',
      quality: 'medium',
      resolution: '1920x1080',
      burnCaptions: false,
      captions: [],
      captionStyle: DEFAULT_CAPTION_STYLE,
    });
    expect(exportRes.args).toContain('input');
    expect(exportRes.args.join(' ')).not.toContain('xfade');
    expect(exportRes.inputClipIds).toBeUndefined(); // single enabled visual clip (disabled clip skipped)

    // .clipsafe.json backup round-trip preserves colorLabel & disabled, and rejects invalid values
    const serialized = serializeProjectBackup({
      projectName: 'Wave 20 Project',
      aspectRatio: '16:9',
      fps: 30,
      tracks: currentState.tracks,
      clips: currentState.clips,
      duration: 10,
      mediaFiles: currentState.mediaFiles,
    });
    const parsed = parseAndValidateProjectBackup(serialized);
    expect(parsed.clips[vClip1.id].colorLabel).toBe('violet');
    expect(parsed.clips[vClip1.id].disabled).toBe(true);

    // Backwards-compatible when omitted
    const legacyObj = JSON.parse(serialized);
    delete legacyObj.clips[vClip1.id].colorLabel;
    delete legacyObj.clips[vClip1.id].disabled;
    const parsedLegacy = parseAndValidateProjectBackup(JSON.stringify(legacyObj));
    expect(parsedLegacy.clips[vClip1.id].colorLabel).toBeUndefined();
    expect(parsedLegacy.clips[vClip1.id].disabled).toBeUndefined();

    // Strict allowlist validation rejects bad colorLabel and non-boolean disabled
    const badColor = JSON.parse(serialized);
    badColor.clips[vClip1.id].colorLabel = 'neon-rainbow';
    expect(() => parseAndValidateProjectBackup(JSON.stringify(badColor))).toThrow(/colorLabel/i);

    const badDisabled = JSON.parse(serialized);
    badDisabled.clips[vClip1.id].disabled = 'yes';
    expect(() => parseAndValidateProjectBackup(JSON.stringify(badDisabled))).toThrow(/disabled/i);
  });

  it('PropertiesPanel, SilenceRemovalModal, TimelineClip, and Shift+E shortcut work end-to-end', async () => {
    const media = makeMedia();
    const clip = makeClip({ id: 'clip-ui', startOnTimeline: 0, duration: 10 });
    useEditorStore.setState({
      mediaFiles: [media],
      clips: { [clip.id]: clip },
      selection: [clip.id],
    });

    const { rerender } = render(
      <MemoryRouter initialEntries={['/editor']}>
        <KeyboardHarness />
        <PropertiesPanel />
        <TimelineClip
          clipId={clip.id}
          trackLabel="Video 1"
          zoom={20}
          duration={10}
          locked={false}
          onSelect={() => {}}
          onOpenContextMenu={() => {}}
          onDragStart={() => {}}
        />
      </MemoryRouter>,
    );

    // Color label swatch updates store & aria-pressed
    const amberSwatch = screen.getByTestId('color-label-amber');
    expect(amberSwatch).toHaveAttribute('aria-pressed', 'false');
    fireEvent.click(amberSwatch);
    expect(useEditorStore.getState().clips[clip.id].colorLabel).toBe('amber');
    expect(amberSwatch).toHaveAttribute('aria-pressed', 'true');

    // Shift+E toggles disabled state, ignored inside INPUT / contentEditable
    const input = screen.getByLabelText('Test input');
    fireEvent.keyDown(input, { key: 'E', shiftKey: true });
    expect(useEditorStore.getState().clips[clip.id].disabled).toBeUndefined();

    fireEvent.keyDown(window, { key: 'E', shiftKey: true });
    expect(useEditorStore.getState().clips[clip.id].disabled).toBe(true);
    expect(screen.getByTestId('clip-disabled-badge')).toHaveTextContent('Disabled');

    // Shift+E documented in SHORTCUTS
    expect(SHORTCUTS.some((s) => s.keys.join('+') === 'Shift+E')).toBe(true);

    // Re-enable via button
    fireEvent.click(screen.getByTestId('toggle-clip-disabled-btn'));
    expect(useEditorStore.getState().clips[clip.id].disabled).toBe(false);

    // Open lazy SilenceRemovalModal, verify live status summary, and click Apply Cuts
    fireEvent.click(screen.getByTestId('remove-silences-btn'));
    const statusBox = await screen.findByTestId('silence-preview-summary');
    expect(statusBox).toHaveAttribute('role', 'status');
    expect(statusBox.textContent).toMatch(/Removes 1 pause — saves 1\.7s \(17% shorter\)/);

    fireEvent.click(screen.getByTestId('apply-silence-cuts-btn'));
    await waitFor(() => {
      expect(Object.keys(useEditorStore.getState().clips)).toHaveLength(2);
    });

    rerender(<div />);
  });

  it('registers all 4 new Wave 20 /guides/* routes in programmaticIndex.json, sitemap.xml, and llms.txt', () => {
    const repoRoot = process.cwd();
    const indexJson = JSON.parse(
      fs.readFileSync(path.join(repoRoot, 'src/lib/seo/data/programmaticIndex.json'), 'utf8'),
    ) as Array<{ slug: string; path: string }>;
    const sitemap = fs.readFileSync(path.join(repoRoot, 'public/sitemap.xml'), 'utf8');
    const llmsTxt = fs.readFileSync(path.join(repoRoot, 'public/llms.txt'), 'utf8');

    const newSlugs = [
      'remove-silence-and-pauses-from-video-free',
      'normalize-video-audio-volume-lufs-online',
      'reverse-video-online-without-uploading',
      'convert-mkv-to-mp4-privately-in-browser',
    ];

    const allSlugs = indexJson.map((entry) => entry.slug);
    expect(new Set(allSlugs).size).toBe(allSlugs.length);

    for (const slug of newSlugs) {
      expect(allSlugs).toContain(slug);
      expect(sitemap).toContain(`/guides/${slug}`);
    }

    expect(llmsTxt).toMatch(/Auto-Cut Silences/i);
    expect(llmsTxt).toMatch(/Shift\+E/);
    expect(llmsTxt).toMatch(/clip color labels/i);
  });
});
