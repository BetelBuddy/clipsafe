import GenericFilterTool from '../GenericFilterTool';
import { getToolConfig } from '@/lib/toolConfigs';

const config = getToolConfig('AutoReframeTool');

export default function AutoReframeTool() {
  return <GenericFilterTool config={config} />;
}
