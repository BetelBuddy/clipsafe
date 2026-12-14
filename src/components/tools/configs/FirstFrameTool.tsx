import GenericFilterTool from '../GenericFilterTool';
import { getToolConfig } from '@/lib/toolConfigs';

const config = getToolConfig('FirstFrameTool');

export default function FirstFrameTool() {
  return <GenericFilterTool config={config} />;
}
