import GenericFilterTool from '../GenericFilterTool';
import { COLOR_FILTERS_CONFIGS } from '@/lib/toolConfigs/colorFilters';

const config = COLOR_FILTERS_CONFIGS.CurvesTool;

export default function CurvesTool() {
  return <GenericFilterTool config={config} />;
}
