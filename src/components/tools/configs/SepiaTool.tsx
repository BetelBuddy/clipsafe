import GenericFilterTool from '../GenericFilterTool';
import { COLOR_FILTERS_CONFIGS } from '@/lib/toolConfigs/colorFilters';

const config = COLOR_FILTERS_CONFIGS.SepiaTool;

export default function SepiaTool() {
  return <GenericFilterTool config={config} />;
}
