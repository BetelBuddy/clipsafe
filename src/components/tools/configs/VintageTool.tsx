import GenericFilterTool from '../GenericFilterTool';
import { COLOR_FILTERS_CONFIGS } from '@/lib/toolConfigs/colorFilters';

const config = COLOR_FILTERS_CONFIGS.VintageTool;

export default function VintageTool() {
  return <GenericFilterTool config={config} />;
}
