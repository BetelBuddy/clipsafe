import GenericFilterTool from '../GenericFilterTool';
import { COMBINE_EXTRACT_CONFIGS } from '@/lib/toolConfigs/combineExtract';

const config = COMBINE_EXTRACT_CONFIGS.EveryNthFrameTool;

export default function EveryNthFrameTool() {
  return <GenericFilterTool config={config} />;
}
