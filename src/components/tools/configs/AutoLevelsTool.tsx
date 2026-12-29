import GenericFilterTool from '../GenericFilterTool';
import { COLOR_FILTERS_CONFIGS } from '@/lib/toolConfigs/colorFilters';

const config = COLOR_FILTERS_CONFIGS.AutoLevelsTool;

export default function AutoLevelsTool() {
  return <GenericFilterTool config={config} />;
}
