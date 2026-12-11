import GenericFilterTool from '../GenericFilterTool';
import { getToolConfig } from '@/lib/toolConfigs';

const config = getToolConfig('ShakeReduceTool');

export default function ShakeReduceTool() {
  return <GenericFilterTool config={config} />;
}
