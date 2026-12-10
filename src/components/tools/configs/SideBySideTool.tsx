import GenericFilterTool from '../GenericFilterTool';
import { getToolConfig } from '@/lib/toolConfigs';

const config = getToolConfig('SideBySideTool');

export default function SideBySideTool() {
  return <GenericFilterTool config={config} />;
}
