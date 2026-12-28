import GenericFilterTool from '../GenericFilterTool';
import { COLOR_FILTERS_CONFIGS } from '@/lib/toolConfigs/colorFilters';

const config = COLOR_FILTERS_CONFIGS.DuotoneTool;

export default function DuotoneTool() {
  return <GenericFilterTool config={config} />;
}
