import GenericFilterTool from '../GenericFilterTool';
import { COLOR_FILTERS_CONFIGS } from '@/lib/toolConfigs/colorFilters';

const config = COLOR_FILTERS_CONFIGS.SharpenTool;

export default function SharpenTool() {
  return <GenericFilterTool config={config} />;
}
