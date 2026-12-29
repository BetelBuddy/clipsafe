import GenericFilterTool from '../GenericFilterTool';
import { COMBINE_EXTRACT_CONFIGS } from '@/lib/toolConfigs/combineExtract';

const config = COMBINE_EXTRACT_CONFIGS.SilenceDetectTool;

export default function SilenceDetectTool() {
  return <GenericFilterTool config={config} />;
}
