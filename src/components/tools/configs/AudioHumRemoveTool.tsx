import GenericFilterTool from '../GenericFilterTool';
import { getToolConfig } from '@/lib/toolConfigs';

const config = getToolConfig('AudioHumRemoveTool');

export default function AudioHumRemoveTool() {
  return <GenericFilterTool config={config} />;
}
