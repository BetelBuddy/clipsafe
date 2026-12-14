import GenericFilterTool from '../GenericFilterTool';
import { getToolConfig } from '@/lib/toolConfigs';

const config = getToolConfig('MotionBlurTool');

export default function MotionBlurTool() {
  return <GenericFilterTool config={config} />;
}
