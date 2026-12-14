import GenericFilterTool from '../GenericFilterTool';
import { getToolConfig } from '@/lib/toolConfigs';

const config = getToolConfig('SpeedChangeTool');

export default function SpeedChangeTool() {
  return <GenericFilterTool config={config} />;
}
