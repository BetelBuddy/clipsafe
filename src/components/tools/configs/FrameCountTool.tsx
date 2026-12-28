import GenericFilterTool from '../GenericFilterTool';
import { COMBINE_EXTRACT_CONFIGS } from '@/lib/toolConfigs/combineExtract';

const config = COMBINE_EXTRACT_CONFIGS.FrameCountTool;

export default function FrameCountTool() {
  return <GenericFilterTool config={config} />;
}
