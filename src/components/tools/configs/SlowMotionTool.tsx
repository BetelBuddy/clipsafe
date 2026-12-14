import GenericFilterTool from '../GenericFilterTool';
import { getToolConfig } from '@/lib/toolConfigs';

const config = getToolConfig('SlowMotionTool');

export default function SlowMotionTool() {
  return <GenericFilterTool config={config} />;
}
