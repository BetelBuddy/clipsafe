import GenericFilterTool from '../GenericFilterTool';
import { COMBINE_EXTRACT_CONFIGS } from '@/lib/toolConfigs/combineExtract';

const config = COMBINE_EXTRACT_CONFIGS.LastFrameTool;

export default function LastFrameTool() {
  return <GenericFilterTool config={config} />;
}
