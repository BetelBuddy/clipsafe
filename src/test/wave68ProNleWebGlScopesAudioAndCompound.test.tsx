import { describe, it, expect, beforeEach, vi } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import {
  DEFAULT_COLOR_GRADE,
  applyColorGradeCpu,
  parseCubeLut,
  sampleCubeLutTrilinear,
} from '@/lib/lutParser';
import { createWebGl2Compositor } from '@/lib/webglCompositor';
import {
  SKIN_TONE_LINE_ANGLE_DEG,
  computeHistogram,
  computeLumaWaveform,
  computeRgbParade,
  computeVectorscope,
} from '@/lib/videoScopes';
import {
  BROADCAST_EBU_R128_LUFS,
  PODCAST_LUFS,
  YOUTUBE_LUFS,
  computeStereoMeterMetrics,
} from '@/lib/audioMetering';
import { VideoScopesPanel } from '@/components/editor/VideoScopesPanel';
import { AudioMeterBar } from '@/components/editor/AudioMeterBar';
import { ToolBarOverflowMenu } from '@/components/editor/ToolBarOverflowMenu';
import { DropdownMenu } from '@/components/ui/dropdown-menu';
import { useEditorStore, type Clip } from '@/stores/editorStore';

const SWAP_RB_CUBE_2X2X2 = `
# Swap Red and Blue channels 2x2x2 3D LUT
TITLE "Swap RB Test"
LUT_3D_SIZE 2
DOMAIN_MIN 0.0 0.0 0.0
DOMAIN_MAX 1.0 1.0 1.0

0.0 0.0 0.0
0.0 0.0 1.0
0.0 1.0 0.0
0.0 1.0 1.0
1.0 0.0 0.0
1.0 0.0 1.0
1.0 1.0 0.0
1.0 1.0 1.0
`;

function makeTestClip(overrides: Partial<Clip> & { id: string; trackId: string }): Clip {
  return {
    type: 'video',
    sourceFileId: 'media-1',
    sourceFileName: 'sample.mp4',
    startOnTimeline: 0,
    trimStart: 0,
    trimEnd: 5,
    duration: 5,
    sourceDuration: 10,
    filters: [],
    color: 'hsl(217 91% 60%)',
    label: overrides.id,
    opacity: 1,
    volume: 1,
    speed: 1,
    fadeIn: 0,
    fadeOut: 0,
    ...overrides,
  };
}

describe('Wave 68 — WebGL2 GPU Compositor & .cube 3D LUT Engine', () => {
  it('parses a valid Adobe .cube 3D LUT and interpolates trilinearly with domain scaling', () => {
    const lut = parseCubeLut(SWAP_RB_CUBE_2X2X2);
    expect(lut.title).toBe('Swap RB Test');
    expect(lut.size).toBe(2);
    expect(lut.domainMin).toEqual([0, 0, 0]);
    expect(lut.domainMax).toEqual([1, 1, 1]);
    expect(lut.data).toBeInstanceOf(Float32Array);
    expect(lut.data.length).toBe(2 * 2 * 2 * 3);

    // Pure red (1, 0, 0) swaps to pure blue (0, 0, 1)
    const [r1, g1, b1] = sampleCubeLutTrilinear(lut, 1, 0, 0);
    expect(r1).toBeCloseTo(0, 4);
    expect(g1).toBeCloseTo(0, 4);
    expect(b1).toBeCloseTo(1, 4);

    // Midpoint interpolation (0.5, 0.25, 0.75) -> swaps R and B to (0.75, 0.25, 0.5)
    const [r2, g2, b2] = sampleCubeLutTrilinear(lut, 0.5, 0.25, 0.75);
    expect(r2).toBeCloseTo(0.75, 4);
    expect(g2).toBeCloseTo(0.25, 4);
    expect(b2).toBeCloseTo(0.5, 4);

    // Custom domain scaling [0.2, 0.8]
    const scaledCube = SWAP_RB_CUBE_2X2X2.replace('DOMAIN_MIN 0.0 0.0 0.0', 'DOMAIN_MIN 0.2 0.2 0.2').replace(
      'DOMAIN_MAX 1.0 1.0 1.0',
      'DOMAIN_MAX 0.8 0.8 0.8',
    );
    const scaledLut = parseCubeLut(scaledCube);
    const [sr, sg, sb] = sampleCubeLutTrilinear(scaledLut, 0.8, 0.2, 0.2);
    expect(sr).toBeCloseTo(0, 4);
    expect(sg).toBeCloseTo(0, 4);
    expect(sb).toBeCloseTo(1, 4);
  });

  it('rejects malformed, out-of-range, or incomplete .cube LUT inputs', () => {
    expect(() => parseCubeLut('')).toThrow(/Empty/i);
    expect(() => parseCubeLut('LUT_1D_SIZE 32\n0 0 0')).toThrow(/1D/i);
    expect(() => parseCubeLut('LUT_3D_SIZE 1\n0 0 0')).toThrow(/out of bounds/i);
    expect(() => parseCubeLut('LUT_3D_SIZE 66\n0 0 0')).toThrow(/out of bounds/i);
    expect(() => parseCubeLut('TITLE "Missing Size"\n0 0 0')).toThrow(/Missing required LUT_3D_SIZE/i);
    expect(() => parseCubeLut('LUT_3D_SIZE 2\n0 0 0\n1 1 1')).toThrow(/requires exactly 8/i);
    expect(() => parseCubeLut('LUT_3D_SIZE 2\n0 NaN 0')).toThrow(/finite/i);
    expect(() =>
      parseCubeLut(
        SWAP_RB_CUBE_2X2X2.replace('DOMAIN_MIN 0.0 0.0 0.0', 'DOMAIN_MIN 1.0 0.0 0.0'),
      ),
    ).toThrow(/DOMAIN_MAX/i);
  });

  it('applies CPU Lift/Gamma/Gain, exposure, saturation, and 3D LUT without mutating input', () => {
    const input = new Uint8ClampedArray([200, 100, 50, 255]);
    const neutral = applyColorGradeCpu(input, DEFAULT_COLOR_GRADE, null);
    expect(Array.from(neutral)).toEqual([200, 100, 50, 255]);
    expect(neutral).not.toBe(input);

    // Desaturate completely -> R === G === B === Rec.709 luma
    const mono = applyColorGradeCpu(input, { saturation: 0 }, null);
    expect(mono[0]).toBe(mono[1]);
    expect(mono[1]).toBe(mono[2]);
    expect(mono[3]).toBe(255);

    // Lift & Exposure brighten image
    const lifted = applyColorGradeCpu(input, { lift: [0.1, 0.1, 0.1], exposure: 0.5 }, null);
    expect(lifted[0]).toBeGreaterThan(input[0]);
    expect(lifted[1]).toBeGreaterThan(input[1]);

    // 3D LUT swaps R and B
    const lut = parseCubeLut(SWAP_RB_CUBE_2X2X2);
    const graded = applyColorGradeCpu(input, { lutIntensity: 1 }, lut);
    expect(graded[0]).toBe(50);
    expect(graded[1]).toBe(100);
    expect(graded[2]).toBe(200);
    expect(graded[3]).toBe(255);
  });

  it('returns null cleanly when WebGL2 is unavailable and manages resources when mocked', () => {
    const canvas = document.createElement('canvas');
    // In jsdom, getContext('webgl2') returns null
    expect(createWebGl2Compositor(canvas)).toBeNull();

    // Mock a minimal WebGL2 context to verify TEXTURE_3D upload, renderFrame, and dispose
    const mockGl = {
      VERTEX_SHADER: 0x8b31,
      FRAGMENT_SHADER: 0x8b30,
      COMPILE_STATUS: 0x8b81,
      LINK_STATUS: 0x8b82,
      TEXTURE0: 0x84c0,
      TEXTURE1: 0x84c1,
      TEXTURE_2D: 0x0de1,
      TEXTURE_3D: 0x806f,
      TEXTURE_WRAP_S: 0x2802,
      TEXTURE_WRAP_T: 0x2803,
      TEXTURE_WRAP_R: 0x8072,
      TEXTURE_MIN_FILTER: 0x2801,
      TEXTURE_MAG_FILTER: 0x2800,
      CLAMP_TO_EDGE: 0x812f,
      LINEAR: 0x2601,
      RGBA8: 0x8058,
      RGBA: 0x1908,
      UNSIGNED_BYTE: 0x1401,
      UNPACK_ALIGNMENT: 0x0cf5,
      TRIANGLE_STRIP: 0x0005,
      createShader: vi.fn(() => ({})),
      shaderSource: vi.fn(),
      compileShader: vi.fn(),
      getShaderParameter: vi.fn(() => true),
      deleteShader: vi.fn(),
      createProgram: vi.fn(() => ({})),
      attachShader: vi.fn(),
      linkProgram: vi.fn(),
      getProgramParameter: vi.fn(() => true),
      deleteProgram: vi.fn(),
      createVertexArray: vi.fn(() => ({})),
      bindVertexArray: vi.fn(),
      deleteVertexArray: vi.fn(),
      createTexture: vi.fn(() => ({})),
      activeTexture: vi.fn(),
      bindTexture: vi.fn(),
      texParameteri: vi.fn(),
      texImage2D: vi.fn(),
      texImage3D: vi.fn(),
      pixelStorei: vi.fn(),
      deleteTexture: vi.fn(),
      getUniformLocation: vi.fn(() => ({})),
      viewport: vi.fn(),
      useProgram: vi.fn(),
      uniform1i: vi.fn(),
      uniform1f: vi.fn(),
      uniform3f: vi.fn(),
      uniform3fv: vi.fn(),
      drawArrays: vi.fn(),
      isContextLost: vi.fn(() => false),
    };

    const mockCanvas = {
      width: 16,
      height: 16,
      getContext: vi.fn((type: string) => (type === 'webgl2' ? mockGl : null)),
    } as unknown as HTMLCanvasElement;

    const compositor = createWebGl2Compositor(mockCanvas);
    expect(compositor).not.toBeNull();
    expect(compositor?.isWebGl2).toBe(true);

    const lut = parseCubeLut(SWAP_RB_CUBE_2X2X2);
    compositor?.setColorGrade({ exposure: 0.25, contrast: 1.1 });
    compositor?.setLut(lut);
    expect(mockGl.texImage3D).toHaveBeenCalledWith(
      mockGl.TEXTURE_3D,
      0,
      mockGl.RGBA8,
      2,
      2,
      2,
      0,
      mockGl.RGBA,
      mockGl.UNSIGNED_BYTE,
      expect.any(Uint8Array),
    );

    const frameCanvas = document.createElement('canvas');
    frameCanvas.width = 32;
    frameCanvas.height = 18;
    expect(compositor?.renderFrame(frameCanvas)).toBe(true);
    expect(mockGl.drawArrays).toHaveBeenCalledWith(mockGl.TRIANGLE_STRIP, 0, 4);

    compositor?.dispose();
    expect(mockGl.deleteTexture).toHaveBeenCalledTimes(2);
    expect(mockGl.deleteProgram).toHaveBeenCalledTimes(1);
    expect(compositor?.renderFrame(frameCanvas)).toBe(false);
  });
});

describe('Wave 68 — Live Broadcast Video Scopes', () => {
  it('computes Histogram, Luma Waveform, RGB Parade, and Vectorscope accurately', () => {
    // 4x2 frame: left half pure black (0,0,0), right half pure red (255,0,0) and white (255,255,255)
    const width = 4;
    const height = 2;
    const rgba = new Uint8ClampedArray(width * height * 4);
    for (let y = 0; y < height; y += 1) {
      for (let x = 0; x < width; x += 1) {
        const idx = (y * width + x) * 4;
        if (x < 2) {
          rgba[idx] = 0;
          rgba[idx + 1] = 0;
          rgba[idx + 2] = 0;
        } else if (x === 2) {
          rgba[idx] = 255;
          rgba[idx + 1] = 0;
          rgba[idx + 2] = 0;
        } else {
          rgba[idx] = 255;
          rgba[idx + 1] = 255;
          rgba[idx + 2] = 255;
        }
        rgba[idx + 3] = 255;
      }
    }

    const hist = computeHistogram(rgba, 256);
    expect(hist.pixelCount).toBe(8);
    expect(hist.crushedBlacksPct).toBe(50);
    expect(hist.clippedHighlightsPct).toBe(25);
    expect(hist.luma[0]).toBe(1); // 4 black pixels is the mode

    const wf = computeLumaWaveform(rgba, width, height, 4, 16);
    expect(wf.columns).toBe(4);
    expect(wf.rows).toBe(16);
    // Col 0 is black -> row 0 populated; col 3 is white -> top row (15) populated
    expect(wf.matrix[0 * 4 + 0]).toBeGreaterThan(0);
    expect(wf.matrix[15 * 4 + 3]).toBeGreaterThan(0);

    const parade = computeRgbParade(rgba, width, height, 4, 16);
    // Col 2 is pure red -> R top row populated, G & B bottom row populated
    expect(parade.r[15 * 4 + 2]).toBeGreaterThan(0);
    expect(parade.g[0 * 4 + 2]).toBeGreaterThan(0);
    expect(parade.b[0 * 4 + 2]).toBeGreaterThan(0);

    const vec = computeVectorscope(rgba, width, height, 32);
    expect(vec.skinToneAngleDeg).toBe(SKIN_TONE_LINE_ANGLE_DEG);
    expect(vec.maxSaturationPct).toBeGreaterThan(80);
  });

  it('switches VideoScopesPanel modes with aria-pressed and renders live clipping readout', () => {
    const whiteFrame = new Uint8ClampedArray(4 * 4 * 4).fill(255);
    render(<VideoScopesPanel rgba={whiteFrame} width={4} height={4} />);

    const waveformBtn = screen.getByTestId('scope-mode-waveform');
    const paradeBtn = screen.getByTestId('scope-mode-parade');
    const histogramBtn = screen.getByTestId('scope-mode-histogram');
    const vectorscopeBtn = screen.getByTestId('scope-mode-vectorscope');

    expect(waveformBtn).toHaveAttribute('aria-pressed', 'true');
    expect(paradeBtn).toHaveAttribute('aria-pressed', 'false');

    fireEvent.click(paradeBtn);
    expect(paradeBtn).toHaveAttribute('aria-pressed', 'true');
    expect(waveformBtn).toHaveAttribute('aria-pressed', 'false');

    fireEvent.click(histogramBtn);
    expect(histogramBtn).toHaveAttribute('aria-pressed', 'true');

    fireEvent.click(vectorscopeBtn);
    expect(vectorscopeBtn).toHaveAttribute('aria-pressed', 'true');

    const status = screen.getByRole('status');
    expect(status.textContent).toContain('Highlights: 100.0%');
    expect(status.textContent).toContain('Skin 123°');
  });
});

describe('Wave 68 — Live Stereo dBFS / LUFS Broadcast Audio Meters', () => {
  it('computes silence, full-scale clipping, LUFS, and mono vs inverted phase correlation', () => {
    expect(YOUTUBE_LUFS).toBe(-14);
    expect(BROADCAST_EBU_R128_LUFS).toBe(-23);
    expect(PODCAST_LUFS).toBe(-16);

    // Silence
    const zeros = new Float32Array(256);
    const silent = computeStereoMeterMetrics(zeros, zeros);
    expect(silent.leftPeakDb).toBe(-Infinity);
    expect(silent.rightPeakDb).toBe(-Infinity);
    expect(silent.momentaryLufs).toBe(-Infinity);
    expect(silent.phaseCorrelation).toBe(0);
    expect(silent.isClipping).toBe(false);

    // Full-scale mono 1kHz-style sine -> clipping + phaseCorrelation = +1
    const sine = new Float32Array(256);
    for (let i = 0; i < sine.length; i += 1) {
      sine[i] = Math.sin((2 * Math.PI * i) / 32);
    }
    const loud = computeStereoMeterMetrics(sine, sine);
    expect(loud.leftPeakDb).toBeCloseTo(0, 1);
    expect(loud.rightPeakDb).toBeCloseTo(0, 1);
    expect(loud.isClipping).toBe(true);
    expect(loud.phaseCorrelation).toBeCloseTo(1, 4);
    expect(loud.momentaryLufs).toBeGreaterThan(-5);

    // Phase-inverted right channel -> phaseCorrelation = -1
    const inverted = new Float32Array(sine.length);
    for (let i = 0; i < sine.length; i += 1) {
      inverted[i] = -sine[i] * 0.5;
    }
    const halfSine = new Float32Array(sine.length);
    for (let i = 0; i < sine.length; i += 1) {
      halfSine[i] = sine[i] * 0.5;
    }
    const outOfPhase = computeStereoMeterMetrics(halfSine, inverted);
    expect(outOfPhase.isClipping).toBe(false);
    expect(outOfPhase.phaseCorrelation).toBeCloseTo(-1, 4);
  });

  it('renders AudioMeterBar with L/R meters, peak-hold, LUFS readout, and clip warning badge', () => {
    const sine = new Float32Array(128).map((_, i) => Math.sin((2 * Math.PI * i) / 16));
    render(<AudioMeterBar leftSamples={sine} rightSamples={sine} targetStandard="broadcast" />);

    expect(screen.getAllByRole('meter')).toHaveLength(2);
    expect(screen.getByTestId('audio-meter-peak-hold-L')).toBeInTheDocument();
    expect(screen.getByTestId('audio-meter-peak-hold-R')).toBeInTheDocument();
    expect(screen.getByTestId('audio-meter-clip-badge')).toHaveTextContent('CLIP 0 dBFS');
    expect(screen.getByTestId('audio-meter-readout').textContent).toContain('EBU R128 -23');
  });
});

describe('Wave 68 — Compound / Nested Clips & ToolBarOverflowMenu Wiring', () => {
  beforeEach(() => {
    useEditorStore.getState().resetProject();
  });

  it('creates and breaks apart compound clips with single-snapshot Undo/Redo and shifted children', () => {
    const store = useEditorStore.getState();
    const c1 = makeTestClip({ id: 'c1', trackId: 'v1', startOnTimeline: 2, duration: 4, label: 'Intro' });
    const c2 = makeTestClip({ id: 'c2', trackId: 'a1', type: 'audio', startOnTimeline: 4, duration: 6, label: 'VO' });
    store.addClip(c1);
    store.addClip(c2);
    useEditorStore.setState({ selection: ['c1', 'c2'], past: [], history: [], future: [] });

    // Create compound clip
    const compoundId = useEditorStore.getState().createCompoundClip(undefined, 'Scene 1');
    expect(compoundId).toBeTruthy();

    let state = useEditorStore.getState();
    expect(state.past).toHaveLength(1); // single undo snapshot
    expect(Object.keys(state.clips)).toEqual([compoundId]);
    expect(state.selection).toEqual([compoundId]);
    expect(state.clips[compoundId!].isCompound).toBe(true);
    expect(state.clips[compoundId!].startOnTimeline).toBe(2);
    expect(state.clips[compoundId!].duration).toBe(8); // [2, 10]
    expect(state.clips[compoundId!].trackId).toBe('v1');
    expect(state.compoundClips[compoundId!].childClips).toHaveLength(2);
    expect(state.liveAnnouncement).toContain('Created compound clip');

    // Undo restores exact original clips and selection
    useEditorStore.getState().undo();
    state = useEditorStore.getState();
    expect(Object.keys(state.clips).sort()).toEqual(['c1', 'c2']);
    expect(state.selection).toEqual(['c1', 'c2']);
    expect(Object.keys(state.compoundClips)).toHaveLength(0);

    // Redo restores compound clip
    useEditorStore.getState().redo();
    state = useEditorStore.getState();
    expect(Object.keys(state.clips)).toEqual([compoundId]);
    expect(state.selection).toEqual([compoundId]);

    // Move compound clip to startOnTimeline = 12s, then break apart
    useEditorStore.getState().moveClip(compoundId!, 12);
    const pastBeforeBreak = useEditorStore.getState().past.length;
    const restoredCount = useEditorStore.getState().breakApartCompoundClip(compoundId!);
    expect(restoredCount).toBe(2);

    state = useEditorStore.getState();
    expect(state.past.length).toBe(pastBeforeBreak + 1); // single snapshot
    expect(state.clips[compoundId!]).toBeUndefined();
    expect(state.clips.c1.startOnTimeline).toBe(12); // 0 + 12
    expect(state.clips.c2.startOnTimeline).toBe(14); // (4 - 2) + 12
    expect(state.clips.c2.trackId).toBe('a1');
    expect(state.selection.sort()).toEqual(['c1', 'c2']);
    expect(state.liveAnnouncement).toContain('Broke apart compound clip');

    // Undo break-apart restores the moved compound clip
    useEditorStore.getState().undo();
    state = useEditorStore.getState();
    expect(state.clips[compoundId!]?.startOnTimeline).toBe(12);
    expect(state.clips.c1).toBeUndefined();
  });

  it('enforces < 2 clip no-op and locked-track protection', () => {
    const store = useEditorStore.getState();
    const c1 = makeTestClip({ id: 'c1', trackId: 'v1', startOnTimeline: 0, duration: 3 });
    const c2 = makeTestClip({ id: 'c2', trackId: 'a1', type: 'audio', startOnTimeline: 1, duration: 3 });
    store.addClip(c1);
    store.addClip(c2);

    // Only 1 selected -> no-op
    useEditorStore.setState({ selection: ['c1'], past: [], history: [] });
    expect(useEditorStore.getState().createCompoundClip()).toBeNull();
    expect(useEditorStore.getState().past).toHaveLength(0);

    // Lock a1 so only 1 unlocked clip remains -> no-op
    useEditorStore.getState().toggleTrackLock('a1');
    useEditorStore.setState({ selection: ['c1', 'c2'], past: [], history: [] });
    expect(useEditorStore.getState().createCompoundClip()).toBeNull();
    expect(useEditorStore.getState().past).toHaveLength(0);

    // Unlock a1, create compound clip, then lock a1 -> breakApart refuses
    useEditorStore.getState().toggleTrackLock('a1');
    const compoundId = useEditorStore.getState().createCompoundClip(['c1', 'c2']);
    expect(compoundId).toBeTruthy();

    useEditorStore.getState().toggleTrackLock('a1');
    expect(useEditorStore.getState().breakApartCompoundClip(compoundId!)).toBe(0);
    expect(useEditorStore.getState().clips[compoundId!]).toBeDefined();
  });

  it('conditionally renders Create and Break Apart Compound Clip items in ToolBarOverflowMenu', () => {
    const store = useEditorStore.getState();
    store.addClip(makeTestClip({ id: 'm1', trackId: 'v1', startOnTimeline: 0, duration: 3 }));
    store.addClip(makeTestClip({ id: 'm2', trackId: 'v1', startOnTimeline: 4, duration: 3 }));
    useEditorStore.setState({ selection: ['m1', 'm2'] });

    const menuProps = {
      isCloudAiActive: false,
      onTogglePlay: vi.fn(),
      onShowImportModal: vi.fn(),
      onShowProjectsModal: vi.fn(),
      onShowResetConfirm: vi.fn(),
    };

    const { rerender } = render(
      <MemoryRouter>
        <DropdownMenu open>
          <ToolBarOverflowMenu {...menuProps} />
        </DropdownMenu>
      </MemoryRouter>,
    );

    const createItem = screen.getByText(/Create Compound Clip \(2\)/i);
    expect(createItem).toBeInTheDocument();
    expect(screen.queryByText(/Break Apart Compound Clip/i)).not.toBeInTheDocument();

    fireEvent.click(createItem);
    const compoundIds = Object.keys(useEditorStore.getState().clips);
    expect(compoundIds).toHaveLength(1);

    rerender(
      <MemoryRouter>
        <DropdownMenu open>
          <ToolBarOverflowMenu {...menuProps} />
        </DropdownMenu>
      </MemoryRouter>,
    );

    expect(screen.queryByText(/Create Compound Clip/i)).not.toBeInTheDocument();
    const breakItem = screen.getByText(/Break Apart Compound Clip/i);
    expect(breakItem).toBeInTheDocument();

    fireEvent.click(breakItem);
    expect(Object.keys(useEditorStore.getState().clips).sort()).toEqual(['m1', 'm2']);
  });
});
