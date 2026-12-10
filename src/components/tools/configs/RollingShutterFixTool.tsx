import GenericFilterTool from '../GenericFilterTool';
import { getToolConfig } from '@/lib/toolConfigs';

const config = getToolConfig('RollingShutterFixTool');

export default function RollingShutterFixTool() {
  return <GenericFilterTool config={config} />;
}
