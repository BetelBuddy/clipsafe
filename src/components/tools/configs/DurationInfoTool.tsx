import GenericFilterTool from '../GenericFilterTool';
import { COMBINE_EXTRACT_CONFIGS } from '@/lib/toolConfigs/combineExtract';

const config = COMBINE_EXTRACT_CONFIGS.DurationInfoTool;

export default function DurationInfoTool() {
  return <GenericFilterTool config={config} />;
}
