import GenericFilterTool from '../GenericFilterTool';
import { COLOR_FILTERS_CONFIGS } from '@/lib/toolConfigs/colorFilters';

const config = COLOR_FILTERS_CONFIGS.FadeTool;

export default function FadeTool() {
  return <GenericFilterTool config={config} />;
}
