import GenericFilterTool from '../GenericFilterTool';
import { CUT_TRIM_TRANSFORM_SPEED_CONFIGS } from '@/lib/toolConfigs/cutTrimTransformSpeed';

const config = CUT_TRIM_TRANSFORM_SPEED_CONFIGS.RotateTool;

export default function RotateTool() {
  return <GenericFilterTool config={config} />;
}
