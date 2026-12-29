import GenericFilterTool from '../GenericFilterTool';
import { COLOR_FILTERS_CONFIGS } from '@/lib/toolConfigs/colorFilters';

const config = COLOR_FILTERS_CONFIGS.PixelateTool;

export default function PixelateTool() {
  return <GenericFilterTool config={config} />;
}
