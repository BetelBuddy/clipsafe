import GenericFilterTool from '../GenericFilterTool';
import { CUT_TRIM_TRANSFORM_SPEED_CONFIGS } from '@/lib/toolConfigs/cutTrimTransformSpeed';

const config = CUT_TRIM_TRANSFORM_SPEED_CONFIGS.Scale2xTool;

export default function Scale2xTool() {
  return <GenericFilterTool config={config} />;
}
