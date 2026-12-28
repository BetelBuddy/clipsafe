import GenericFilterTool from '../GenericFilterTool';
import { COLOR_FILTERS_CONFIGS } from '@/lib/toolConfigs/colorFilters';

const config = COLOR_FILTERS_CONFIGS.TiltShiftTool;

export default function TiltShiftTool() {
  return <GenericFilterTool config={config} />;
}
