import GenericFilterTool from '../GenericFilterTool';
import { COLOR_FILTERS_CONFIGS } from '@/lib/toolConfigs/colorFilters';

const config = COLOR_FILTERS_CONFIGS.ColorBalanceTool;

export default function ColorBalanceTool() {
  return <GenericFilterTool config={config} />;
}
