import GenericFilterTool from '../GenericFilterTool';
import { PRO_COLOR_CONFIGS } from '@/lib/toolConfigs/proColor';

const config = PRO_COLOR_CONFIGS.ExposureFixTool;

export default function ExposureFixTool() {
  return <GenericFilterTool config={config} />;
}
