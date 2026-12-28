import GenericFilterTool from '../GenericFilterTool';
import { COLOR_FILTERS_CONFIGS } from '@/lib/toolConfigs/colorFilters';

const config = COLOR_FILTERS_CONFIGS.MirrorTool;

export default function MirrorTool() {
  return <GenericFilterTool config={config} />;
}
