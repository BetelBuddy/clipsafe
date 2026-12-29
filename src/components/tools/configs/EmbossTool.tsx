import GenericFilterTool from '../GenericFilterTool';
import { COLOR_FILTERS_CONFIGS } from '@/lib/toolConfigs/colorFilters';

const config = COLOR_FILTERS_CONFIGS.EmbossTool;

export default function EmbossTool() {
  return <GenericFilterTool config={config} />;
}
