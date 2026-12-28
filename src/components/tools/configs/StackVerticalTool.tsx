import GenericFilterTool from '../GenericFilterTool';
import { COMBINE_EXTRACT_CONFIGS } from '@/lib/toolConfigs/combineExtract';

const config = COMBINE_EXTRACT_CONFIGS.StackVerticalTool;

export default function StackVerticalTool() {
  return <GenericFilterTool config={config} />;
}
