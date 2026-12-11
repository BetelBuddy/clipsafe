import GenericFilterTool from '../GenericFilterTool';
import { getToolConfig } from '@/lib/toolConfigs';

const config = getToolConfig('AudioFadeTool');

export default function AudioFadeTool() {
  return <GenericFilterTool config={config} />;
}
