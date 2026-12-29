import GenericFilterTool from '../GenericFilterTool';
import { COLOR_FILTERS_CONFIGS } from '@/lib/toolConfigs/colorFilters';

const config = COLOR_FILTERS_CONFIGS.OilPaintTool;

export default function OilPaintTool() {
  return <GenericFilterTool config={config} />;
}
