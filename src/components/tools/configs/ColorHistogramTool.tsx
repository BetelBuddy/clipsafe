import GenericFilterTool from '../GenericFilterTool';
import { COMBINE_EXTRACT_CONFIGS } from '@/lib/toolConfigs/combineExtract';

const config = COMBINE_EXTRACT_CONFIGS.ColorHistogramTool;

export default function ColorHistogramTool() {
  return <GenericFilterTool config={config} />;
}
