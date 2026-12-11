import GenericFilterTool from '../GenericFilterTool';
import { getToolConfig } from '@/lib/toolConfigs';

const config = getToolConfig('RotateTool');

export default function RotateTool() {
  return <GenericFilterTool config={config} />;
}
