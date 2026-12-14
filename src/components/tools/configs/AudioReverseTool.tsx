import GenericFilterTool from '../GenericFilterTool';
import { getToolConfig } from '@/lib/toolConfigs';

const config = getToolConfig('AudioReverseTool');

export default function AudioReverseTool() {
  return <GenericFilterTool config={config} />;
}
