import GenericFilterTool from '../GenericFilterTool';
import { getToolConfig } from '@/lib/toolConfigs';

const config = getToolConfig('VintageTool');

export default function VintageTool() {
  return <GenericFilterTool config={config} />;
}
