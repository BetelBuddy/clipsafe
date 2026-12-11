import GenericFilterTool from '../GenericFilterTool';
import { getToolConfig } from '@/lib/toolConfigs';

const config = getToolConfig('VignetteTool');

export default function VignetteTool() {
  return <GenericFilterTool config={config} />;
}
