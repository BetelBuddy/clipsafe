import GenericFilterTool from '../GenericFilterTool';
import { CUT_TRIM_TRANSFORM_SPEED_CONFIGS } from '@/lib/toolConfigs/cutTrimTransformSpeed';

const config = CUT_TRIM_TRANSFORM_SPEED_CONFIGS.RemoveSilenceTool;

export default function RemoveSilenceTool() {
  return <GenericFilterTool config={config} />;
}
