import GenericFilterTool from '../GenericFilterTool';
import { getToolConfig } from '@/lib/toolConfigs';

const config = getToolConfig('VectorscopeTool');

export default function VectorscopeTool() {
  return <GenericFilterTool config={config} />;
}
