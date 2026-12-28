import GenericFilterTool from '../GenericFilterTool';
import { COLOR_FILTERS_CONFIGS } from '@/lib/toolConfigs/colorFilters';

const config = COLOR_FILTERS_CONFIGS.BlackWhiteTool;

export default function BlackWhiteTool() {
  return <GenericFilterTool config={config} />;
}
