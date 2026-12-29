import GenericFilterTool from '../GenericFilterTool';
import { COLOR_FILTERS_CONFIGS } from '@/lib/toolConfigs/colorFilters';

const config = COLOR_FILTERS_CONFIGS.NightVisionTool;

export default function NightVisionTool() {
  return <GenericFilterTool config={config} />;
}
