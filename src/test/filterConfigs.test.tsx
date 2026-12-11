import { describe, it, expect, beforeEach } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import { Suspense } from 'react';
import { MemoryRouter } from 'react-router-dom';
import {
  CATEGORIES,
  TOOLS,
  getToolById,
  getToolsByCategory,
  searchTools,
  type ToolCategory,
} from '@/lib/toolRegistry';
import type { FilterToolConfig } from '@/components/tools/GenericFilterTool';
import { buildAspectRatioCropArgs, buildScalePadArgs } from '@/components/tools/filterConfigs/builders';
import cutTrimConfigs from '@/components/tools/filterConfigs/cut-trim';
import transformConfigs from '@/components/tools/filterConfigs/transform';
import speedTimeConfigs from '@/components/tools/filterConfigs/speed-time';
import colorFiltersConfigs from '@/components/tools/filterConfigs/color-filters';
import proColorConfigs from '@/components/tools/filterConfigs/pro-color';
import audioConfigs from '@/components/tools/filterConfigs/audio';
import transitionsConfigs from '@/components/tools/filterConfigs/transitions';
import formatExportConfigs from '@/components/tools/filterConfigs/format-export';
import socialExportConfigs from '@/components/tools/filterConfigs/social-export';
import textOverlayConfigs from '@/components/tools/filterConfigs/text-overlay';
import captionsConfigs from '@/components/tools/filterConfigs/captions';
import combineLayoutConfigs from '@/components/tools/filterConfigs/combine-layout';
import extractAnalyzeConfigs from '@/components/tools/filterConfigs/extract-analyze';
import stabilizeFixConfigs from '@/components/tools/filterConfigs/stabilize-fix';
import aiSmartConfigs from '@/components/tools/filterConfigs/ai-smart';
import { useVideoStore } from '@/stores/videoStore';

const CATEGORY_CONFIGS: Record<ToolCategory, Record<string, FilterToolConfig>> = {
  'cut-trim': cutTrimConfigs,
  transform: transformConfigs,
  'speed-time': speedTimeConfigs,
  'color-filters': colorFiltersConfigs,
  'pro-color': proColorConfigs,
  audio: audioConfigs,
  transitions: transitionsConfigs,
  'format-export': formatExportConfigs,
  'social-export': socialExportConfigs,
  'text-overlay': textOverlayConfigs,
  captions: captionsConfigs,
  'combine-layout': combineLayoutConfigs,
  'extract-analyze': extractAnalyzeConfigs,
  'stabilize-fix': stabilizeFixConfigs,
  'ai-smart': aiSmartConfigs,
};

const NON_FILTER_TOOL_IDS = new Set([
  // 14 page tools
  'trim',
  'split',
  'resize',
  'reverse',
  'loop',
  'color',
  'audio',
  'compress',
  'convert',
  'gif',
  'fps',
  'subtitles',
  'merge',
  'utilities',
  // 2 custom config components
  'metadata',
  'captions-pro',
]);

function getDefaultParams(config: FilterToolConfig): Record<string, number | string | boolean> {
  const defaults: Record<string, number | string | boolean> = {};
  for (const param of config.params) {
    defaults[param.id] = param.defaultValue;
  }
  return defaults;
}

function getExpectedFilterConfig(id: string, category: ToolCategory): FilterToolConfig | undefined {
  if (id === 'audio-visualizer-extract') {
    return CATEGORY_CONFIGS.audio['audio-visualizer'];
  }
  return CATEGORY_CONFIGS[category][id];
}

describe('filterConfigs category modules and toolRegistry', () => {
  beforeEach(() => {
    useVideoStore.getState().clearFile();
  });

  it('exports all 15 category modules totaling 185 unique FilterToolConfig entries', () => {
    expect(Object.keys(CATEGORY_CONFIGS)).toHaveLength(15);
    const totalConfigs = Object.values(CATEGORY_CONFIGS).reduce(
      (sum, configs) => sum + Object.keys(configs).length,
      0,
    );
    expect(totalConfigs).toBe(185);
  });

  it('preserves all 202 TOOLS entries and registry helper APIs', () => {
    expect(TOOLS).toHaveLength(202);
    expect(CATEGORIES).toHaveLength(15);

    const uniqueIds = new Set(TOOLS.map((t) => t.id));
    expect(uniqueIds.size).toBe(202);

    expect(getToolById('crop')?.title).toBe('Crop');
    expect(getToolById('non-existent')).toBeUndefined();
    expect(getToolsByCategory('social-export')).toHaveLength(10);
    expect(searchTools('instagram').some((t) => t.id === 'instagram-reels')).toBe(true);
    expect(searchTools('')).toHaveLength(202);
  });

  it('builds valid FFmpeg arguments for every FilterToolConfig with default parameters', () => {
    for (const [category, configs] of Object.entries(CATEGORY_CONFIGS)) {
      for (const [id, config] of Object.entries(configs)) {
        expect(config.title.length, `${category}/${id} title`).toBeGreaterThan(0);
        expect(config.description.length, `${category}/${id} description`).toBeGreaterThan(0);
        expect(Array.isArray(config.params), `${category}/${id} params`).toBe(true);

        const result = config.buildArgs(getDefaultParams(config), 'mp4');
        expect(Array.isArray(result.args), `${category}/${id} args`).toBe(true);
        expect(result.args.length, `${category}/${id} args length`).toBeGreaterThan(0);
        expect(result.outputFileName.length, `${category}/${id} outputFileName`).toBeGreaterThan(0);
      }
    }
  });

  it('preserves original FilterToolConfig titles where they differ from ToolDef titles', () => {
    expect(CATEGORY_CONFIGS['cut-trim']['scene-detect'].title).toBe('Scene Detect & Split');
    expect(CATEGORY_CONFIGS['ai-smart']['smart-crop-ai'].title).toBe('Smart Crop AI');
    expect(CATEGORY_CONFIGS['ai-smart']['auto-color-correct-ai'].title).toBe('Auto Color Correct AI');
    expect(CATEGORY_CONFIGS['social-export']['square-export'].title).toBe('Square 1:1 Export');
  });

  it('shares the exact same FilterToolConfig for audio-visualizer and audio-visualizer-extract', async () => {
    const audioVisTool = getToolById('audio-visualizer');
    const audioVisExtractTool = getToolById('audio-visualizer-extract');
    expect(audioVisTool).toBeDefined();
    expect(audioVisExtractTool).toBeDefined();

    const expectedConfig = CATEGORY_CONFIGS.audio['audio-visualizer'];
    const CompA = audioVisTool!.component;
    const CompB = audioVisExtractTool!.component;

    const { unmount } = render(
      <Suspense fallback={<div>loading</div>}>
        <CompA />
      </Suspense>,
    );
    await waitFor(() => {
      expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent(expectedConfig.title);
    });
    expect(screen.getByText(expectedConfig.description)).toBeInTheDocument();
    unmount();

    render(
      <Suspense fallback={<div>loading</div>}>
        <CompB />
      </Suspense>,
    );
    await waitFor(() => {
      expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent(expectedConfig.title);
    });
    expect(screen.getByText(expectedConfig.description)).toBeInTheDocument();
  });

  it('resolves every tool in TOOLS cleanly and renders original config title and description for all filter tools', async () => {
    for (const tool of TOOLS) {
      const ToolComponent = tool.component;

      if (NON_FILTER_TOOL_IDS.has(tool.id)) {
        const { unmount } = render(
          <MemoryRouter>
            <Suspense fallback={<div data-testid="loading">loading</div>}>
              <ToolComponent />
            </Suspense>
          </MemoryRouter>,
        );
        await waitFor(() => {
          expect(screen.queryByTestId('loading')).not.toBeInTheDocument();
        });
        unmount();
        continue;
      }

      const expectedConfig = getExpectedFilterConfig(tool.id, tool.category);
      expect(expectedConfig, `Missing config for ${tool.id}`).toBeDefined();

      const { unmount } = render(
        <Suspense fallback={<div data-testid="loading">loading</div>}>
          <ToolComponent />
        </Suspense>,
      );

      await waitFor(() => {
        expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent(expectedConfig!.title);
      });
      expect(screen.getByText(expectedConfig!.description)).toBeInTheDocument();
      unmount();
    }
  }, 30000);
});

describe('shared FFmpeg builders', () => {
  it('buildScalePadArgs(1080, 1920) produces identical args and outputFileName across all 4 vertical export tools', () => {
    const expected = {
      args: [
        '-i',
        'input',
        '-vf',
        'scale=1080:1920:force_original_aspect_ratio=decrease,pad=1080:1920:(ow-iw)/2:(oh-ih)/2:black',
        '-c:a',
        'copy',
        'output.mp4',
      ],
      outputFileName: 'output.mp4',
    };

    expect(buildScalePadArgs(1080, 1920)({}, 'mp4')).toEqual(expected);

    for (const id of ['tiktok-916', 'instagram-reels', 'youtube-shorts', 'stories-export']) {
      const config = socialExportConfigs[id];
      expect(config.buildArgs({}, 'mp4')).toEqual(expected);
      expect(config.buildArgs({}, 'mov')).toEqual({
        args: [...expected.args.slice(0, -1), 'output.mov'],
        outputFileName: 'output.mov',
      });
    }
  });

  it('buildScalePadArgs(1280, 720) produces identical args and outputFileName across both landscape export tools', () => {
    const expected = {
      args: [
        '-i',
        'input',
        '-vf',
        'scale=1280:720:force_original_aspect_ratio=decrease,pad=1280:720:(ow-iw)/2:(oh-ih)/2:black',
        '-c:a',
        'copy',
        'output.mp4',
      ],
      outputFileName: 'output.mp4',
    };

    expect(buildScalePadArgs(1280, 720)({}, 'mp4')).toEqual(expected);

    for (const id of ['twitter-x-video', 'linkedin-video']) {
      const config = socialExportConfigs[id];
      expect(config.buildArgs({}, 'mp4')).toEqual(expected);
      expect(config.buildArgs({}, 'webm')).toEqual({
        args: [...expected.args.slice(0, -1), 'output.webm'],
        outputFileName: 'output.webm',
      });
    }
  });

  it('buildAspectRatioCropArgs produces identical args and outputFileName for auto-reframe and smart-crop-ai', () => {
    const ratios = [
      { ratio: '9:16', expectedVf: "crop='min(iw,ih*9/16)':'min(ih,iw*16/9)'" },
      { ratio: '1:1', expectedVf: "crop='min(iw,ih*1/1)':'min(ih,iw*1/1)'" },
      { ratio: '16:9', expectedVf: "crop='min(iw,ih*16/9)':'min(ih,iw*9/16)'" },
    ];

    for (const { ratio, expectedVf } of ratios) {
      const expected = {
        args: ['-i', 'input', '-vf', expectedVf, '-c:a', 'copy', 'output.mp4'],
        outputFileName: 'output.mp4',
      };

      expect(buildAspectRatioCropArgs({ ratio }, 'mp4')).toEqual(expected);
      expect(aiSmartConfigs['auto-reframe'].buildArgs({ ratio }, 'mp4')).toEqual(expected);
      expect(aiSmartConfigs['smart-crop-ai'].buildArgs({ ratio }, 'mp4')).toEqual(expected);
    }
  });
});
