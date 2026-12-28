import GenericFilterTool from '../GenericFilterTool';
import { COMBINE_EXTRACT_CONFIGS } from '@/lib/toolConfigs/combineExtract';

const config = COMBINE_EXTRACT_CONFIGS.SplitScreenTool;

export default function SplitScreenTool() {
  return <GenericFilterTool config={config} />;
}
