import GenericFilterTool from '../GenericFilterTool';
import { COLOR_FILTERS_CONFIGS } from '@/lib/toolConfigs/colorFilters';

const config = COLOR_FILTERS_CONFIGS.BlurTool;

export default function BlurTool() {
  return <GenericFilterTool config={config} />;
}
