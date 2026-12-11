import GenericFilterTool from '../GenericFilterTool';
import { getToolConfig } from '@/lib/toolConfigs';

const config = getToolConfig('VideoStabilizeTool');

export default function VideoStabilizeTool() {
  return <GenericFilterTool config={config} />;
}
