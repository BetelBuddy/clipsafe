import GenericFilterTool from '../GenericFilterTool';
import { COMBINE_EXTRACT_CONFIGS } from '@/lib/toolConfigs/combineExtract';

const config = COMBINE_EXTRACT_CONFIGS.Grid2x2Tool;

export default function Grid2x2Tool() {
  return <GenericFilterTool config={config} />;
}
