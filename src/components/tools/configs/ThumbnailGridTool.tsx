import GenericFilterTool from '../GenericFilterTool';
import { COMBINE_EXTRACT_CONFIGS } from '@/lib/toolConfigs/combineExtract';

const config = COMBINE_EXTRACT_CONFIGS.ThumbnailGridTool;

export default function ThumbnailGridTool() {
  return <GenericFilterTool config={config} />;
}
