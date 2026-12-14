import GenericFilterTool from '../GenericFilterTool';
import { getToolConfig } from '@/lib/toolConfigs';

const config = getToolConfig('AudioVisualizerTool');

export default function AudioVisualizerTool() {
  return <GenericFilterTool config={config} />;
}
