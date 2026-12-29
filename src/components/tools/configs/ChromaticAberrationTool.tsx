import GenericFilterTool from '../GenericFilterTool';
import { COLOR_FILTERS_CONFIGS } from '@/lib/toolConfigs/colorFilters';

const config = COLOR_FILTERS_CONFIGS.ChromaticAberrationTool;

export default function ChromaticAberrationTool() {
  return <GenericFilterTool config={config} />;
}
