import GenericFilterTool from '../GenericFilterTool';
import { COLOR_FILTERS_CONFIGS } from '@/lib/toolConfigs/colorFilters';

const config = COLOR_FILTERS_CONFIGS.EdgeDetectTool;

export default function EdgeDetectTool() {
  return <GenericFilterTool config={config} />;
}
