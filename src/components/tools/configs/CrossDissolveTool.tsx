import GenericFilterTool from '../GenericFilterTool';
import { COMBINE_EXTRACT_CONFIGS } from '@/lib/toolConfigs/combineExtract';

const config = COMBINE_EXTRACT_CONFIGS.CrossDissolveTool;

export default function CrossDissolveTool() {
  return <GenericFilterTool config={config} />;
}
