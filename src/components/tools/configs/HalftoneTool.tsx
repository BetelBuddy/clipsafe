import GenericFilterTool from '../GenericFilterTool';
import { COLOR_FILTERS_CONFIGS } from '@/lib/toolConfigs/colorFilters';

const config = COLOR_FILTERS_CONFIGS.HalftoneTool;

export default function HalftoneTool() {
  return <GenericFilterTool config={config} />;
}
