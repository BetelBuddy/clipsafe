import GenericFilterTool from '../GenericFilterTool';
import { getToolConfig } from '@/lib/toolConfigs';

const config = getToolConfig('HalftoneTool');

export default function HalftoneTool() {
  return <GenericFilterTool config={config} />;
}
