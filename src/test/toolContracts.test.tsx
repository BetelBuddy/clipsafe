import fs from 'node:fs';
import path from 'node:path';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { ThemeProvider } from '@/components/theme-provider';
import { ALL_TOOL_CONFIGS } from '@/lib/toolConfigs';
import { getToolById } from '@/lib/toolRegistry';
import { FFMPEG_FONT_PATH, getMimeType, type RunFFmpegOptions } from '@/lib/ffmpegHelpers';
import GenericFilterTool, { type ParamRecord } from '@/components/tools/GenericFilterTool';
import ToolsBrowserPage from '@/pages/ToolsBrowserPage';
import { useVideoStore } from '@/stores/videoStore';

const mockRunFFmpegCommand = vi.fn(
  async (
    _inputFile: File,
    _args: string[],
    _outputFileName: string,
    _options?: RunFFmpegOptions
  ) => ({
    url: 'blob:mock-output',
    size: 1024,
    duration: 5,
    logs: [] as string[],
  })
);

vi.mock('@/lib/ffmpeg', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/lib/ffmpeg')>();
  return {
    ...actual,
    runFFmpegCommand: (...args: Parameters<typeof actual.runFFmpegCommand>) =>
      mockRunFFmpegCommand(...args),
  };
});

const CONFIGS_DIR = path.resolve(process.cwd(), 'src/components/tools/configs');
const PUBLIC_FONT_FILE = path.resolve(process.cwd(), 'public/fonts/default.ttf');
const STANDALONE_CUSTOM_TOOLS = ['CaptionsProTool', 'MetadataTool'];

const NINE_FIXED_FILENAME_TOOLS = [
  'AudioVisualizerTool',
  'FrameCountTool',
  'Grid2x2Tool',
  'ImageOverlayTool',
  'RemoveSilenceTool',
  'SceneDetectTool',
  'SpeedChangeTool',
  'StackVerticalTool',
  'WebpMakerTool',
] as const;

function countInputFlags(args: string[]): string[] {
  const inputs: string[] = [];
  for (let i = 0; i < args.length - 1; i++) {
    if (args[i] === '-i') {
      inputs.push(args[i + 1]);
    }
  }
  return inputs;
}

function getMaxReferencedStreamIndex(args: string[]): number {
  let maxIndex = 0;
  for (const arg of args) {
    for (const match of arg.matchAll(/\[(\d+):[va]\??\]/g)) {
      const idx = Number(match[1]);
      if (idx > maxIndex) maxIndex = idx;
    }
  }
  return maxIndex;
}

describe('187-Tool FFmpeg Pipeline & Contract Suite', () => {
  beforeEach(() => {
    mockRunFFmpegCommand.mockClear();
    useVideoStore.setState({
      file: new File([new Uint8Array([0, 1, 2, 3])], 'sample.mp4', { type: 'video/mp4' }),
      fileUrl: 'blob:sample-video',
      fileName: 'sample.mp4',
      fileDuration: 12,
      fileWidth: 1280,
      fileHeight: 720,
      isProcessing: false,
      outputUrl: null,
    });
  });

  it('accounts for all 187 standalone tool files in src/components/tools/configs/', () => {
    const files = fs
      .readdirSync(CONFIGS_DIR)
      .filter((f) => f.endsWith('.tsx'))
      .map((f) => f.replace(/\.tsx$/, ''))
      .sort();

    expect(files.length).toBe(187);

    const registeredNames = new Set([
      ...Object.keys(ALL_TOOL_CONFIGS),
      ...STANDALONE_CUSTOM_TOOLS,
    ]);

    for (const name of files) {
      expect(registeredNames.has(name), `Unverified tool config file: ${name}.tsx`).toBe(true);
    }
  });

  it('bundles /public/fonts/default.ttf under 300 KB and maps image MIME types', () => {
    expect(fs.existsSync(PUBLIC_FONT_FILE)).toBe(true);
    const stat = fs.statSync(PUBLIC_FONT_FILE);
    expect(stat.size).toBeGreaterThan(10_000);
    expect(stat.size).toBeLessThan(300 * 1024);

    expect(getMimeType('clip.webp')).toBe('image/webp');
    expect(getMimeType('frame.png')).toBe('image/png');
    expect(getMimeType('thumb.jpg')).toBe('image/jpeg');
    expect(getMimeType('thumb.jpeg')).toBe('image/jpeg');
  });

  it('enforces input path, output filename, drawtext fontfile, and multi-stream declared inputs across all 185 GenericFilterTool configs', () => {
    const entries = Object.entries(ALL_TOOL_CONFIGS);
    expect(entries.length).toBe(185);

    for (const [name, cfg] of entries) {
      const defaults: ParamRecord = {};
      for (const p of cfg.params) {
        defaults[p.id] = p.defaultValue;
      }

      const extraVideoNames = cfg.multiInput
        ? Array.from({ length: Math.max(1, cfg.multiInput.minExtra ?? 1) }, (_, i) => `input_${i + 1}`)
        : [];

      const res = cfg.buildArgs(defaults, 'mp4', {
        duration: 15,
        width: 1280,
        height: 720,
        extraVideoCount: extraVideoNames.length,
        extraVideoNames,
        hasExtraFile: Boolean(cfg.extraFile),
        extraFileName: cfg.extraFile?.mountName,
        extraFileText:
          cfg.id === 'srt-burn-in'
            ? '1\n00:00:01,000 --> 00:00:03,000\nHello contract test\n'
            : undefined,
        hasAudio: true,
      });

      const inputs = countInputFlags(res.args);
      expect(inputs.length, `${name} missing -i input`).toBeGreaterThanOrEqual(1);
      expect(inputs[0], `${name} primary -i must be 'input'`).toBe('input');

      if (!res.analyzeOnly && !res.outputPattern) {
        expect(
          res.args[res.args.length - 1],
          `${name} last FFmpeg arg must match outputFileName`
        ).toBe(res.outputFileName);
      }

      const joined = res.args.join(' ');
      if (joined.includes('drawtext=')) {
        const dtCount = (joined.match(/\bdrawtext=/g) || []).length;
        const fontCount = (
          joined.match(new RegExp(`fontfile=(?:${FFMPEG_FONT_PATH}|/fonts/default\\.ttf)`, 'g')) || []
        ).length;
        expect(fontCount, `${name} drawtext= missing bundled fontfile=`).toBe(dtCount);
      }

      const maxStreamIdx = getMaxReferencedStreamIndex(res.args);
      if (maxStreamIdx >= 1) {
        expect(
          inputs.length,
          `${name} references [${maxStreamIdx}:v] but only declares ${inputs.length} -i input(s)`
        ).toBeGreaterThanOrEqual(maxStreamIdx + 1);

        const declaresSecondaryInput = Boolean(
          cfg.extraFile ||
            cfg.multiInput ||
            cfg.params.some((p) => p.type === 'file')
        );
        expect(
          declaresSecondaryInput,
          `${name} references [${maxStreamIdx}:v] without declaring extraFile, multiInput, or file param`
        ).toBe(true);
      }
    }
  });

  it('verifies all 9 previously mismatched tools pass filename and output contracts', () => {
    for (const toolName of NINE_FIXED_FILENAME_TOOLS) {
      const cfg = ALL_TOOL_CONFIGS[toolName];
      expect(cfg, `Missing config for ${toolName}`).toBeDefined();

      const defaults: ParamRecord = {};
      cfg.params.forEach((p) => {
        defaults[p.id] = p.defaultValue;
      });

      const res = cfg.buildArgs(defaults, 'mp4', {
        duration: 10,
        width: 1280,
        height: 720,
        extraVideoCount: cfg.multiInput ? 1 : 0,
        extraVideoNames: cfg.multiInput ? ['input_1'] : [],
        hasExtraFile: Boolean(cfg.extraFile),
        extraFileName: cfg.extraFile?.mountName,
        hasAudio: true,
      });

      const inputs = countInputFlags(res.args);
      expect(inputs[0]).toBe('input');
      if (!res.analyzeOnly && !res.outputPattern) {
        expect(res.args[res.args.length - 1]).toBe(res.outputFileName);
      }
    }
  });

  it('verifies CaptionsProTool and MetadataTool follow input, output, and font contracts', () => {
    const captionsSource = fs.readFileSync(path.join(CONFIGS_DIR, 'CaptionsProTool.tsx'), 'utf8');
    expect(captionsSource).toContain("'-i', 'input'");
    expect(captionsSource).toContain('buildAssFilter(');
    expect(captionsSource).toContain('CAPTIONS_ASS_FILE');
    expect(captionsSource).not.toMatch(/drawtext=/);

    const metadataSource = fs.readFileSync(path.join(CONFIGS_DIR, 'MetadataTool.tsx'), 'utf8');
    expect(metadataSource).toContain("'-i', 'input'");
    expect(metadataSource).toContain('analyzeOnly: true');
  });

  describe('Required secondary-file enforcement for multi-input tools', () => {
    it('blocks ImageOverlayTool until a PNG/JPG/WebP overlay image is selected, then stages it', async () => {
      render(
        <MemoryRouter>
          <GenericFilterTool config={ALL_TOOL_CONFIGS.ImageOverlayTool} />
        </MemoryRouter>
      );

      fireEvent.click(screen.getByRole('button', { name: /apply image overlay/i }));
      expect(mockRunFFmpegCommand).not.toHaveBeenCalled();
      expect(screen.getByText(/please upload a overlay image first/i)).toBeInTheDocument();

      const fileInput = screen.getByLabelText(/overlay image/i) as HTMLInputElement;
      const pngFile = new File([new Uint8Array([137, 80, 78, 71])], 'logo.png', { type: 'image/png' });
      fireEvent.change(fileInput, { target: { files: [pngFile] } });

      fireEvent.click(screen.getByRole('button', { name: /apply image overlay/i }));
      await waitFor(() => expect(mockRunFFmpegCommand).toHaveBeenCalledTimes(1));

      const [, args, , opts] = mockRunFFmpegCommand.mock.calls[0];
      expect(args).toContain('overlay_img');
      expect(opts?.extraInputs).toEqual([{ name: 'overlay_img', file: pngFile }]);
    });

    it('blocks PipTool until a second video clip is selected, then stages input_1', async () => {
      render(
        <MemoryRouter>
          <GenericFilterTool config={ALL_TOOL_CONFIGS.PipTool} />
        </MemoryRouter>
      );

      fireEvent.click(screen.getByRole('button', { name: /apply picture in picture/i }));
      expect(mockRunFFmpegCommand).not.toHaveBeenCalled();
      expect(screen.getByText(/please add at least 1 additional clip/i)).toBeInTheDocument();

      const clipInput = screen.getByLabelText(/overlay \/ inset video clip/i) as HTMLInputElement;
      const secondVideo = new File([new Uint8Array([1, 2, 3])], 'inset.mp4', { type: 'video/mp4' });
      fireEvent.change(clipInput, { target: { files: [secondVideo] } });

      fireEvent.click(screen.getByRole('button', { name: /apply picture in picture/i }));
      await waitFor(() => expect(mockRunFFmpegCommand).toHaveBeenCalledTimes(1));

      const [, args, , opts] = mockRunFFmpegCommand.mock.calls[0];
      expect(args).toContain('input_1');
      expect(args.join(' ')).toContain('[1:v]');
      expect(opts?.extraInputs).toEqual([{ name: 'input_1', file: secondVideo }]);
    });

    it('blocks LutImportTool until a .cube file is selected, then runs lut3d', async () => {
      render(
        <MemoryRouter>
          <GenericFilterTool config={ALL_TOOL_CONFIGS.LutImportTool} />
        </MemoryRouter>
      );

      fireEvent.click(screen.getByRole('button', { name: /apply lut import/i }));
      expect(mockRunFFmpegCommand).not.toHaveBeenCalled();
      expect(screen.getByText(/please upload a 3d lut file/i)).toBeInTheDocument();

      const lutInput = screen.getByLabelText(/3d lut file/i) as HTMLInputElement;
      const cubeFile = new File(['TITLE "Test"\nLUT_3D_SIZE 2\n'], 'cinematic.cube', { type: 'text/plain' });
      fireEvent.change(lutInput, { target: { files: [cubeFile] } });

      fireEvent.click(screen.getByRole('button', { name: /apply lut import/i }));
      await waitFor(() => expect(mockRunFFmpegCommand).toHaveBeenCalledTimes(1));

      const [, args, , opts] = mockRunFFmpegCommand.mock.calls[0];
      expect(args.join(' ')).toContain('lut3d=file=custom.cube');
      expect(opts?.extraInputs).toEqual([{ name: 'custom.cube', file: cubeFile }]);
    });

    it('blocks SrtBurnInTool until a valid .srt file is selected, then burns parsed timed cues', async () => {
      render(
        <MemoryRouter>
          <GenericFilterTool config={ALL_TOOL_CONFIGS.SrtBurnInTool} />
        </MemoryRouter>
      );

      fireEvent.click(screen.getByRole('button', { name: /apply srt burn-in/i }));
      expect(mockRunFFmpegCommand).not.toHaveBeenCalled();
      expect(screen.getByText(/please upload a subtitle file/i)).toBeInTheDocument();

      const srtInput = screen.getByLabelText(/subtitle file/i) as HTMLInputElement;
      const srtContent = '1\n00:00:01,000 --> 00:00:03,500\nFirst subtitle cue\n\n2\n00:00:04,000 --> 00:00:06,000\nSecond subtitle cue\n';
      const srtFile = new File([srtContent], 'captions.srt', { type: 'text/plain' });
      fireEvent.change(srtInput, { target: { files: [srtFile] } });

      fireEvent.click(screen.getByRole('button', { name: /apply srt burn-in/i }));
      await waitFor(() => expect(mockRunFFmpegCommand).toHaveBeenCalledTimes(1));

      const [, args] = mockRunFFmpegCommand.mock.calls[0];
      const joined = args.join(' ');
      expect(joined).toContain(`fontfile=${FFMPEG_FONT_PATH}`);
      expect(joined).toContain('First subtitle cue');
      expect(joined).toContain('Second subtitle cue');
      expect(joined).toContain("enable='between(t,1.000,3.500)'");
      expect(joined).toContain("enable='between(t,4.000,6.000)'");
    });
  });

  describe('Honest capability labels for relabeled non-AI tools', () => {
    it('preserves existing routes while replacing misleading AI copy with accurate labels and badges', () => {
      const upscale = getToolById('upscale-ai');
      const smartCrop = getToolById('smart-crop-ai');
      const bgRemove = getToolById('background-remove');

      expect(upscale?.title).toBe('Sharpened Upscale');
      expect(upscale?.badge).toBe('Filter Preset');
      expect(upscale?.description).not.toMatch(/\bAI\b/i);
      expect(ALL_TOOL_CONFIGS.UpscaleAiTool.title).toBe('Sharpened Upscale');
      expect(ALL_TOOL_CONFIGS.UpscaleAiTool.badge).toBe('Filter Preset');

      expect(smartCrop?.title).toBe('Center Aspect Crop');
      expect(smartCrop?.badge).toBe('Filter Preset');
      expect(smartCrop?.description).not.toMatch(/\bAI\b/i);
      expect(ALL_TOOL_CONFIGS.SmartCropAiTool.title).toBe('Center Aspect Crop');
      expect(ALL_TOOL_CONFIGS.SmartCropAiTool.badge).toBe('Filter Preset');

      expect(bgRemove?.title).toBe('Chroma Key Removal');
      expect(bgRemove?.badge).toBe('Chroma Key');
      expect(bgRemove?.description).not.toMatch(/\bAI\b/i);
      expect(ALL_TOOL_CONFIGS.BackgroundRemoveTool.title).toBe('Chroma Key Removal');
      expect(ALL_TOOL_CONFIGS.BackgroundRemoveTool.badge).toBe('Chroma Key');
    });

    it('displays capability badges for relabeled tools on /tools', () => {
      render(
        <ThemeProvider>
          <MemoryRouter>
            <ToolsBrowserPage />
          </MemoryRouter>
        </ThemeProvider>
      );

      expect(screen.getByRole('heading', { name: 'Sharpened Upscale' })).toBeInTheDocument();
      expect(screen.getByRole('heading', { name: 'Center Aspect Crop' })).toBeInTheDocument();
      expect(screen.getByRole('heading', { name: 'Chroma Key Removal' })).toBeInTheDocument();
      expect(screen.getAllByText('Filter Preset').length).toBeGreaterThanOrEqual(2);
      expect(screen.getAllByText('Chroma Key').length).toBeGreaterThanOrEqual(1);
    });
  });
});
