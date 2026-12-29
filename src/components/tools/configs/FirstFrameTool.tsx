import GenericFilterTool from '../GenericFilterTool';
import { COMBINE_EXTRACT_CONFIGS } from '@/lib/toolConfigs/combineExtract';

const config = COMBINE_EXTRACT_CONFIGS.FirstFrameTool;

export default function FirstFrameTool() {
  return <GenericFilterTool config={config} />;
}
