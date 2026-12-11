import GenericFilterTool from '../GenericFilterTool';
import { getToolConfig } from '@/lib/toolConfigs';

const config = getToolConfig('AudioClickRemoveTool');

export default function AudioClickRemoveTool() {
  return <GenericFilterTool config={config} />;
}
