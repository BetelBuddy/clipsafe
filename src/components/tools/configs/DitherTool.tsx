import GenericFilterTool from '../GenericFilterTool';
import { COLOR_FILTERS_CONFIGS } from '@/lib/toolConfigs/colorFilters';

const config = COLOR_FILTERS_CONFIGS.DitherTool;

export default function DitherTool() {
  return <GenericFilterTool config={config} />;
}
