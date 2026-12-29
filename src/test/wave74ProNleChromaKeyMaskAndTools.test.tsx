import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { toast } from 'sonner';
import {
  applyChromaKeyCpu,
  CHROMA_KEY_PRESET_MAP,
  CHROMA_KEY_PRESETS,
  DEFAULT_CHROMA_KEY_CONFIG,
  getChromaKeyPreset,
  hexToRgb,
  rgbToCbCr,
} from '@/lib/chromaKeyEngine';
import {
  applyShapeMaskCpu,
  DEFAULT_SHAPE_MASK_CONFIG,
  evaluateMaskAlpha,
  getShapeMaskPreset,
  SHAPE_MASK_PRESET_MAP,
  SHAPE_MASK_PRESETS,
} from '@/lib/shapeMaskEngine';
import { DropdownMenu } from '@/components/ui/dropdown-menu';
import { ToolBarOverflowMenu } from '@/components/editor/ToolBarOverflowMenu';
import GenericFilterTool from '@/components/tools/GenericFilterTool';
import { PRO_COLOR_CONFIGS } from '@/lib/toolConfigs/proColor';
import { useEditorStore, type Clip, type Track } from '@/stores/editorStore';
import { useVideoStore } from '@/stores/videoStore';

function makeClip(overrides: Partial<Clip> & { id: string; trackId: string }): Clip {
  return {
    type: 'video',
    sourceFileId: 'media-1',
    sourceFileName: 'greenscreen.mp4',
    startOnTimeline: 0,
    trimStart: 0,
    trimEnd: 8,
    duration: 8,
    sourceDuration: 8,
    filters: [],
    color: 'hsl(217 91% 60%)',
    label: overrides.id,
    opacity: 1,
    volume: 1,
    speed: 1,
    ...overrides,
  };
}

describe('Wave 74 — Pro-NLE Chroma Key Engine, Shape Mask Engine & Standalone Tool Upgrades', () => {
  beforeEach(() => {
    useEditorStore.getState().resetProject();
  });

  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
    useVideoStore.getState().clearFile();
  });

  it('provides 4 curated studio chroma key presets and parses hex/BT.601 CbCr safely', () => {
    expect(CHROMA_KEY_PRESETS).toHaveLength(4);
    expect(CHROMA_KEY_PRESET_MAP.size).toBe(4);
    expect(CHROMA_KEY_PRESETS.map((p) => p.label)).toEqual([
      'Studio Green',
      'Studio Blue',
      'Uneven Home Green',
      'Subtle Spill Clean',
    ]);

    const studioGreen = getChromaKeyPreset('studio-green');
    expect(studioGreen?.config.keyColorHex).toBe('#00b140');
    expect(studioGreen?.config.similarity).toBe(0.38);
    expect(studioGreen?.config.smoothness).toBe(0.12);
    expect(studioGreen?.config.spillSuppression).toBe(0.65);

    const studioBlue = getChromaKeyPreset('studio-blue');
    expect(studioBlue?.config.keyColorHex).toBe('#0047bb');
    expect(studioBlue?.config.similarity).toBe(0.36);

    const unevenHome = getChromaKeyPreset('uneven-home-green');
    expect(unevenHome?.config.keyColorHex).toBe('#1fa84f');
    expect(unevenHome?.config.similarity).toBe(0.48);

    const subtleSpill = getChromaKeyPreset('subtle-spill-clean');
    expect(subtleSpill?.config.spillSuppression).toBe(0.9);
    expect(getChromaKeyPreset('unknown-preset')).toBeUndefined();

    expect(hexToRgb('#00b140')).toEqual({ r: 0, g: 177, b: 64 });
    expect(hexToRgb('#0f0')).toEqual({ r: 0, g: 255, b: 0 });
    expect(hexToRgb('not-a-hex')).toEqual({ r: 0, g: 177, b: 64 });

    // Gray has neutral chroma (0, 0), red has positive Cr, blue has positive Cb
    const gray = rgbToCbCr(128, 128, 128);
    expect(Math.abs(gray.cb)).toBeLessThan(1e-5);
    expect(Math.abs(gray.cr)).toBeLessThan(1e-5);

    const red = rgbToCbCr(255, 0, 0);
    expect(red.cr).toBeGreaterThan(0.45);
    const blue = rgbToCbCr(0, 0, 255);
    expect(blue.cb).toBeGreaterThan(0.45);
  });

  it('keys green screen pixels to alpha=0, preserves non-green foreground at alpha=255, suppresses green spill, and handles empty/disabled buffers safely', () => {
    const studioGreen = getChromaKeyPreset('studio-green')!;

    // Pixel 0: Studio green (#00b140) -> alpha === 0
    // Pixel 1: Pure green (#00ff00) -> alpha === 0
    // Pixel 2: Red foreground (220, 40, 40) -> alpha === 255
    // Pixel 3: Skin foreground (220, 175, 145) -> alpha === 255
    // Pixel 4: Semi-transparent green-fringed edge (125, 145, 115) -> reduced green channel with spill suppression
    const input = new Uint8ClampedArray([
      0, 177, 64, 255,
      0, 255, 0, 255,
      220, 40, 40, 255,
      220, 175, 145, 255,
      125, 145, 115, 255,
    ]);

    const keyed = applyChromaKeyCpu(input, studioGreen.config);
    expect(keyed).not.toBe(input);
    expect(keyed[3]).toBe(0);
    expect(keyed[7]).toBe(0);
    expect(keyed[11]).toBe(255);
    expect(keyed[15]).toBe(255);

    // Compare spill-suppressed edge pixel vs zero-spill config
    const noSpill = applyChromaKeyCpu(input, {
      ...studioGreen.config,
      spillSuppression: 0,
    });
    expect(keyed[19]).toBeGreaterThan(0);
    expect(keyed[17]).toBeLessThan(noSpill[17]);

    // Disabled config returns an untouched copy
    const disabledOut = applyChromaKeyCpu(input, DEFAULT_CHROMA_KEY_CONFIG);
    expect(Array.from(disabledOut)).toEqual(Array.from(input));

    // Empty buffer safety
    const emptyOut = applyChromaKeyCpu(new Uint8ClampedArray(0), studioGreen.config);
    expect(emptyOut).toHaveLength(0);
  });

  it('evaluates smoothstep SDF shape masks across all 4 presets, invert mode, split-screen, and handles invalid dimensions safely', () => {
    expect(SHAPE_MASK_PRESETS).toHaveLength(4);
    expect(SHAPE_MASK_PRESET_MAP.size).toBe(4);
    expect(SHAPE_MASK_PRESETS.map((p) => p.label)).toEqual([
      'Circle Picture-in-Picture',
      'Widescreen Matte',
      'Split-Screen Left',
      'Soft Spotlight',
    ]);

    const circlePip = getShapeMaskPreset('circle-pip')!;
    expect(circlePip.config.shape).toBe('ellipse');
    expect(circlePip.config.radiusX).toBe(0.35);

    // Center inside ellipse is opaque (1), far corner is transparent (0)
    expect(evaluateMaskAlpha(0.5, 0.5, circlePip.config)).toBe(1);
    expect(evaluateMaskAlpha(0.02, 0.02, circlePip.config)).toBe(0);

    // Invert swaps inside and outside
    const inverted = { ...circlePip.config, invert: true };
    expect(evaluateMaskAlpha(0.5, 0.5, inverted)).toBe(0);
    expect(evaluateMaskAlpha(0.02, 0.02, inverted)).toBe(1);

    // Zero-feather split-screen left: left side = 1, right side = 0
    const splitLeft = getShapeMaskPreset('split-screen-left')!;
    expect(evaluateMaskAlpha(0.2, 0.5, splitLeft.config)).toBe(1);
    expect(evaluateMaskAlpha(0.8, 0.5, splitLeft.config)).toBe(0);

    // Zero-division-safe feather=0
    expect(
      evaluateMaskAlpha(0.5, 0.5, { ...circlePip.config, feather: 0 }),
    ).toBe(1);
    expect(
      evaluateMaskAlpha(0.0, 0.0, { ...circlePip.config, feather: 0 }),
    ).toBe(0);

    // applyShapeMaskCpu on a 5x5 solid white frame with Circle PiP
    const width = 5;
    const height = 5;
    const frame = new Uint8ClampedArray(width * height * 4);
    frame.fill(255);

    const masked = applyShapeMaskCpu(frame, width, height, circlePip.config);
    expect(masked).not.toBe(frame);
    const centerAlpha = masked[(2 * width + 2) * 4 + 3];
    const cornerAlpha = masked[3];
    expect(centerAlpha).toBe(255);
    expect(cornerAlpha).toBe(0);

    // None shape leaves alpha untouched
    const noneOut = applyShapeMaskCpu(frame, width, height, DEFAULT_SHAPE_MASK_CONFIG);
    expect(noneOut[3]).toBe(255);

    // Empty / invalid dimensions safety
    expect(applyShapeMaskCpu(new Uint8ClampedArray(0), 0, 0, circlePip.config)).toHaveLength(0);
    const invalidDimOut = applyShapeMaskCpu(frame, -4, Number.NaN, circlePip.config);
    expect(Array.from(invalidDimOut)).toEqual(Array.from(frame));
  });

  it('executes single-snapshot undoable setClipChromaKey and setClipShapeMask with locked-track protection and Undo/Redo restoration', () => {
    const tracks: Track[] = [
      { id: 'v1', label: 'V1', type: 'video', muted: false, solo: false, locked: false, visible: true, volume: 1, height: 64 },
      { id: 'vLocked', label: 'V2 Locked', type: 'video', muted: false, solo: false, locked: true, visible: true, volume: 1, height: 64 },
    ];
    const clips: Record<string, Clip> = {
      c1: makeClip({ id: 'c1', trackId: 'v1' }),
      cLocked: makeClip({ id: 'cLocked', trackId: 'vLocked' }),
    };
    useEditorStore.setState({ tracks, clips, selection: ['c1'], past: [], future: [] });

    const greenPreset = getChromaKeyPreset('studio-green')!.config;
    const pipPreset = getShapeMaskPreset('circle-pip')!.config;

    // Locked track is protected
    expect(useEditorStore.getState().setClipChromaKey('cLocked', { ...greenPreset })).toBe(false);
    expect(useEditorStore.getState().setClipShapeMask('cLocked', { ...pipPreset })).toBe(false);
    expect(useEditorStore.getState().past).toHaveLength(0);

    // Apply chroma key (1 snapshot)
    expect(useEditorStore.getState().setClipChromaKey('c1', { ...greenPreset })).toBe(true);
    expect(useEditorStore.getState().past).toHaveLength(1);
    expect(useEditorStore.getState().clips.c1.chromaKey?.keyColorHex).toBe('#00b140');
    expect(useEditorStore.getState().clips.c1.chromaKey?.enabled).toBe(true);

    // Apply shape mask (2nd snapshot)
    expect(useEditorStore.getState().setClipShapeMask('c1', { ...pipPreset })).toBe(true);
    expect(useEditorStore.getState().past).toHaveLength(2);
    expect(useEditorStore.getState().clips.c1.shapeMask?.shape).toBe('ellipse');
    expect(useEditorStore.getState().clips.c1.shapeMask?.radiusX).toBe(0.35);

    // Undo shape mask -> chromaKey remains, shapeMask cleared
    useEditorStore.getState().undo();
    expect(useEditorStore.getState().clips.c1.shapeMask).toBeUndefined();
    expect(useEditorStore.getState().clips.c1.chromaKey?.enabled).toBe(true);

    // Undo chroma key -> both cleared
    useEditorStore.getState().undo();
    expect(useEditorStore.getState().clips.c1.chromaKey).toBeUndefined();
    expect(useEditorStore.getState().clips.c1.shapeMask).toBeUndefined();

    // Redo both -> both restored cleanly
    useEditorStore.getState().redo();
    expect(useEditorStore.getState().clips.c1.chromaKey?.keyColorHex).toBe('#00b140');
    useEditorStore.getState().redo();
    expect(useEditorStore.getState().clips.c1.shapeMask?.shape).toBe('ellipse');
  });

  it('wires conditional Apply Studio Green Screen Key and Apply Circle PiP Mask in ToolBarOverflowMenu with toast and liveAnnouncement', () => {
    const toastSpy = vi.spyOn(toast, 'success').mockImplementation(() => '');
    const tracks: Track[] = [
      { id: 'v1', label: 'V1', type: 'video', muted: false, solo: false, locked: false, visible: true, volume: 1, height: 64 },
    ];
    const clips: Record<string, Clip> = {
      c1: makeClip({ id: 'c1', trackId: 'v1' }),
    };
    useEditorStore.setState({ tracks, clips, selection: ['c1'], past: [], future: [] });

    const noop = () => {};
    render(
      <MemoryRouter>
        <DropdownMenu open>
          <ToolBarOverflowMenu
            isCloudAiActive={false}
            onTogglePlay={noop}
            onShowImportModal={noop}
            onShowProjectsModal={noop}
            onShowHistoryModal={noop}
            onShowSettingsModal={noop}
            onShowResetConfirm={noop}
            onShowShortcuts={noop}
            onShowTimelineSearch={noop}
          />
        </DropdownMenu>
      </MemoryRouter>,
    );

    const keyItem = screen.getByRole('menuitem', { name: /Apply Studio Green Screen Key/i });
    const maskItem = screen.getByRole('menuitem', { name: /Apply Circle PiP Mask/i });
    expect(keyItem).toBeTruthy();
    expect(maskItem).toBeTruthy();

    act(() => {
      fireEvent.click(keyItem);
    });
    expect(useEditorStore.getState().clips.c1.chromaKey?.keyColorHex).toBe('#00b140');
    expect(useEditorStore.getState().liveAnnouncement).toContain('Studio Green');
    expect(toastSpy).toHaveBeenCalledWith('Applied Studio Green chroma key');

    act(() => {
      fireEvent.click(maskItem);
    });
    expect(useEditorStore.getState().clips.c1.shapeMask?.shape).toBe('ellipse');
    expect(useEditorStore.getState().liveAnnouncement).toContain('Circle Picture-in-Picture');
    expect(toastSpy).toHaveBeenCalledWith('Applied Circle Picture-in-Picture mask');
  });

  it('renders 4 curated aria-pressed presets and Map-based role="status" live readouts for AcesConvertTool and HdrToSdrTool', () => {
    const file = new File(['dummy-video-bytes'], 'cinema.mp4', { type: 'video/mp4' });
    useVideoStore.getState().setFile(file, {
      url: 'blob:https://clipsafe.local/cinema',
      name: 'cinema.mp4',
      size: 4_200_000,
      duration: 15,
      width: 1920,
      height: 1080,
    });

    // 1. AcesConvertTool
    const { unmount } = render(
      <MemoryRouter>
        <GenericFilterTool config={PRO_COLOR_CONFIGS.AcesConvertTool} />
      </MemoryRouter>,
    );

    const acesPresets = [
      'ACES Rec.709 Standard',
      'Soft Highlight Roll-Off',
      'High-Contrast Cinema',
      'Vivid Commercial',
    ];
    for (const label of acesPresets) {
      const btn = screen.getByRole('button', { name: label });
      expect(btn.getAttribute('aria-pressed')).not.toBeNull();
    }

    fireEvent.click(screen.getByRole('button', { name: 'High-Contrast Cinema' }));
    expect(screen.getByRole('button', { name: 'High-Contrast Cinema' }).getAttribute('aria-pressed')).toBe('true');

    const acesStatus = screen.getByRole('status');
    expect(acesStatus.textContent).toContain('ACES Filmic Tone Map');
    expect(acesStatus.textContent).toContain('Cinema Contrast');
    unmount();

    // 2. HdrToSdrTool
    render(
      <MemoryRouter>
        <GenericFilterTool config={PRO_COLOR_CONFIGS.HdrToSdrTool} />
      </MemoryRouter>,
    );

    const hdrPresets = [
      'Broadcast SDR Rec.709',
      'Soft Highlight Recovery',
      'Punchy Web SDR',
      'Vivid Social SDR',
    ];
    for (const label of hdrPresets) {
      const btn = screen.getByRole('button', { name: label });
      expect(btn.getAttribute('aria-pressed')).not.toBeNull();
    }

    fireEvent.click(screen.getByRole('button', { name: 'Soft Highlight Recovery' }));
    expect(screen.getByRole('button', { name: 'Soft Highlight Recovery' }).getAttribute('aria-pressed')).toBe('true');

    const hdrStatus = screen.getByRole('status');
    expect(hdrStatus.textContent).toContain('HDR to SDR Tone Map');
    expect(hdrStatus.textContent).toContain('Strong Highlight Recovery');
  });
});
