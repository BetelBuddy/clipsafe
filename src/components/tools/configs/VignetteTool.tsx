import GenericFilterTool from '../GenericFilterTool';
import { COLOR_FILTERS_CONFIGS } from '@/lib/toolConfigs/colorFilters';

const config = COLOR_FILTERS_CONFIGS.VignetteTool;

export default function VignetteTool() {
  return <GenericFilterTool config={config} />;
}
