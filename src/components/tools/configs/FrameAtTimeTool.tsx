import GenericFilterTool from '../GenericFilterTool';
import { COMBINE_EXTRACT_CONFIGS } from '@/lib/toolConfigs/combineExtract';

const config = COMBINE_EXTRACT_CONFIGS.FrameAtTimeTool;

export default function FrameAtTimeTool() {
  return <GenericFilterTool config={config} />;
}
