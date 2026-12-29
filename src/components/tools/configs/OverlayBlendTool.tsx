import GenericFilterTool from '../GenericFilterTool';
import { COMBINE_EXTRACT_CONFIGS } from '@/lib/toolConfigs/combineExtract';

const config = COMBINE_EXTRACT_CONFIGS.OverlayBlendTool;

export default function OverlayBlendTool() {
  return <GenericFilterTool config={config} />;
}
