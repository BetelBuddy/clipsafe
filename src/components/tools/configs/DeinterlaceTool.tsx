import GenericFilterTool from '../GenericFilterTool';
import { getToolConfig } from '@/lib/toolConfigs';

const config = getToolConfig('DeinterlaceTool');

export default function DeinterlaceTool() {
  return <GenericFilterTool config={config} />;
}
