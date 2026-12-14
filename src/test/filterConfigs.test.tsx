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
} from '@/lib/toolRegistry';
import { ALL_TOOL_CONFIGS, getToolConfig } from '@/lib/toolConfigs';
import { CUT_TRIM_TRANSFORM_SPEED_CONFIGS } from '@/lib/toolConfigs/cutTrimTransformSpeed';
import { COLOR_FILTERS_CONFIGS } from '@/lib/toolConfigs/colorFilters';
import { PRO_COLOR_CONFIGS } from '@/lib/toolConfigs/proColor';
import { AUDIO_CONFIGS } from '@/lib/toolConfigs/audio';
import { TRANSITIONS_CONFIGS } from '@/lib/toolConfigs/transitions';
import { FORMAT_SOCIAL_CONFIGS } from '@/lib/toolConfigs/formatSocial';
import { TEXT_CAPTIONS_CONFIGS } from '@/lib/toolConfigs/textCaptions';
import { COMBINE_EXTRACT_CONFIGS } from '@/lib/toolConfigs/combineExtract';
import { STABILIZE_AI_CONFIGS } from '@/lib/toolConfigs/stabilizeAi';
import { useVideoStore } from '@/stores/videoStore';

const CONFIG_MODULES = [
  CUT_TRIM_TRANSFORM_SPEED_CONFIGS,
  COLOR_FILTERS_CONFIGS,
  PRO_COLOR_CONFIGS,
  AUDIO_CONFIGS,
  TRANSITIONS_CONFIGS,
  FORMAT_SOCIAL_CONFIGS,
  TEXT_CAPTIONS_CONFIGS,
  COMBINE_EXTRACT_CONFIGS,
  STABILIZE_AI_CONFIGS,
];

describe('toolConfigs category modules and lazy toolRegistry', () => {
  beforeEach(() => {
    useVideoStore.getState().clearFile();
  });

  it('exports all 9 category config modules totaling 185 unique FilterToolConfig entries', () => {
    const totalConfigs = CONFIG_MODULES.reduce(
      (sum, configs) => sum + Object.keys(configs).length,
      0,
    );
    expect(totalConfigs).toBe(185);
    expect(Object.keys(ALL_TOOL_CONFIGS)).toHaveLength(185);
  });

  it('preserves all 203 TOOLS entries and registry helper APIs', () => {
    expect(TOOLS).toHaveLength(203);
    expect(CATEGORIES).toHaveLength(15);

    const uniqueIds = new Set(TOOLS.map((t) => t.id));
    expect(uniqueIds.size).toBe(203);

    expect(getToolById('crop')?.title).toBe('Crop');
    expect(getToolById('non-existent')).toBeUndefined();
    expect(getToolsByCategory('social-export')).toHaveLength(10);
    expect(searchTools('instagram').some((t) => t.id === 'instagram-reels')).toBe(true);
    expect(searchTools('')).toHaveLength(203);
  });

  it('shares the exact same FilterToolConfig for audio-visualizer and audio-visualizer-extract', async () => {
    const audioVisTool = getToolById('audio-visualizer');
    const audioVisExtractTool = getToolById('audio-visualizer-extract');
    expect(audioVisTool).toBeDefined();
    expect(audioVisExtractTool).toBeDefined();

    const expectedConfig = getToolConfig('AudioVisualizerTool');
    const CompA = audioVisTool!.component;
    const CompB = audioVisExtractTool!.component;

    const { unmount } = render(
      <MemoryRouter>
        <Suspense fallback={<div>loading</div>}>
          <CompA />
        </Suspense>
      </MemoryRouter>,
    );
    await waitFor(() => {
      expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent(expectedConfig.title);
    });
    expect(screen.getByText(expectedConfig.description)).toBeInTheDocument();
    unmount();

    render(
      <MemoryRouter>
        <Suspense fallback={<div>loading</div>}>
          <CompB />
        </Suspense>
      </MemoryRouter>,
    );
    await waitFor(() => {
      expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent(expectedConfig.title);
    });
    expect(screen.getByText(expectedConfig.description)).toBeInTheDocument();
  });

  it('resolves every tool in TOOLS cleanly without throwing', async () => {
    for (const tool of TOOLS) {
      const ToolComponent = tool.component;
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
    }
  }, 60000);
});
