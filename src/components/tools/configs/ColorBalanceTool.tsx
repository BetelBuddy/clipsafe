import GenericFilterTool from '../GenericFilterTool';
import { getToolConfig } from '@/lib/toolConfigs';

const config = getToolConfig('ColorBalanceTool');

export default function ColorBalanceTool() {
  return <GenericFilterTool config={config} />;
}
