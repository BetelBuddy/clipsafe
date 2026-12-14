import GenericFilterTool from '../GenericFilterTool';
import { getToolConfig } from '@/lib/toolConfigs';

const config = getToolConfig('DuotoneTool');

export default function DuotoneTool() {
  return <GenericFilterTool config={config} />;
}
