import GenericFilterTool from '../GenericFilterTool';
import { getToolConfig } from '@/lib/toolConfigs';

const config = getToolConfig('DenoiseTool');

export default function DenoiseTool() {
  return <GenericFilterTool config={config} />;
}
