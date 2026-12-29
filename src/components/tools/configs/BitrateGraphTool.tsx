import GenericFilterTool from '../GenericFilterTool';
import { COMBINE_EXTRACT_CONFIGS } from '@/lib/toolConfigs/combineExtract';

const config = COMBINE_EXTRACT_CONFIGS.BitrateGraphTool;

export default function BitrateGraphTool() {
  return <GenericFilterTool config={config} />;
}
