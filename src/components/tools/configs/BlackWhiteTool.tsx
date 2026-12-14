import GenericFilterTool from '../GenericFilterTool';
import { getToolConfig } from '@/lib/toolConfigs';

const config = getToolConfig('BlackWhiteTool');

export default function BlackWhiteTool() {
  return <GenericFilterTool config={config} />;
}
