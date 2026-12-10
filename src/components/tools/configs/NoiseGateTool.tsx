import GenericFilterTool from '../GenericFilterTool';
import { getToolConfig } from '@/lib/toolConfigs';

const config = getToolConfig('NoiseGateTool');

export default function NoiseGateTool() {
  return <GenericFilterTool config={config} />;
}
