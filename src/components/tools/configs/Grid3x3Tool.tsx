import GenericFilterTool from '../GenericFilterTool';
import { COMBINE_EXTRACT_CONFIGS } from '@/lib/toolConfigs/combineExtract';

const config = COMBINE_EXTRACT_CONFIGS.Grid3x3Tool;

export default function Grid3x3Tool() {
  return <GenericFilterTool config={config} />;
}
