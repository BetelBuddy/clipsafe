import GenericFilterTool from '../GenericFilterTool';
import { CUT_TRIM_TRANSFORM_SPEED_CONFIGS } from '@/lib/toolConfigs/cutTrimTransformSpeed';

const config = CUT_TRIM_TRANSFORM_SPEED_CONFIGS.LensCorrectionTool;

export default function LensCorrectionTool() {
  return <GenericFilterTool config={config} />;
}
