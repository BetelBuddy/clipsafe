import GenericFilterTool from '../GenericFilterTool';
import { COLOR_FILTERS_CONFIGS } from '@/lib/toolConfigs/colorFilters';

const config = COLOR_FILTERS_CONFIGS.PencilSketchTool;

export default function PencilSketchTool() {
  return <GenericFilterTool config={config} />;
}
