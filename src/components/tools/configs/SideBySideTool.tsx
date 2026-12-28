import GenericFilterTool from '../GenericFilterTool';
import { COMBINE_EXTRACT_CONFIGS } from '@/lib/toolConfigs/combineExtract';

const config = COMBINE_EXTRACT_CONFIGS.SideBySideTool;

export default function SideBySideTool() {
  return <GenericFilterTool config={config} />;
}
