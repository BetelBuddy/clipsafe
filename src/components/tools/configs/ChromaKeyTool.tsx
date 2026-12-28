import GenericFilterTool from '../GenericFilterTool';
import { COLOR_FILTERS_CONFIGS } from '@/lib/toolConfigs/colorFilters';

const config = COLOR_FILTERS_CONFIGS.ChromaKeyTool;

export default function ChromaKeyTool() {
  return <GenericFilterTool config={config} />;
}
