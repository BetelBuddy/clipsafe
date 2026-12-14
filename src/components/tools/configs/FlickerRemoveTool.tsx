import GenericFilterTool from '../GenericFilterTool';
import { getToolConfig } from '@/lib/toolConfigs';

const config = getToolConfig('FlickerRemoveTool');

export default function FlickerRemoveTool() {
  return <GenericFilterTool config={config} />;
}
