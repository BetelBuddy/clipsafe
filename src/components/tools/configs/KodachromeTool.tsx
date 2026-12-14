import GenericFilterTool from '../GenericFilterTool';
import { getToolConfig } from '@/lib/toolConfigs';

const config = getToolConfig('KodachromeTool');

export default function KodachromeTool() {
  return <GenericFilterTool config={config} />;
}
