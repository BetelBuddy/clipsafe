import type { FilterToolConfig } from '@/components/tools/GenericFilterTool';
import { CUT_TRIM_TRANSFORM_SPEED_CONFIGS } from './cutTrimTransformSpeed';
import { COLOR_FILTERS_CONFIGS } from './colorFilters';
import { PRO_COLOR_CONFIGS } from './proColor';
import { AUDIO_CONFIGS } from './audio';
import { TRANSITIONS_CONFIGS } from './transitions';
import { FORMAT_SOCIAL_CONFIGS } from './formatSocial';
import { TEXT_CAPTIONS_CONFIGS } from './textCaptions';
import { COMBINE_EXTRACT_CONFIGS } from './combineExtract';
import { STABILIZE_AI_CONFIGS } from './stabilizeAi';

export const ALL_TOOL_CONFIGS: Record<string, FilterToolConfig> = {
  ...CUT_TRIM_TRANSFORM_SPEED_CONFIGS,
  ...COLOR_FILTERS_CONFIGS,
  ...PRO_COLOR_CONFIGS,
  ...AUDIO_CONFIGS,
  ...TRANSITIONS_CONFIGS,
  ...FORMAT_SOCIAL_CONFIGS,
  ...TEXT_CAPTIONS_CONFIGS,
  ...COMBINE_EXTRACT_CONFIGS,
  ...STABILIZE_AI_CONFIGS,
};

export function getToolConfig(componentName: string): FilterToolConfig {
  const cfg = ALL_TOOL_CONFIGS[componentName];
  if (!cfg) {
    throw new Error(`Missing tool config for ${componentName}`);
  }
  return cfg;
}
