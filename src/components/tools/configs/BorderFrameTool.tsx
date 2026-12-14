import GenericFilterTool from '../GenericFilterTool';
import { getToolConfig } from '@/lib/toolConfigs';

const config = getToolConfig('BorderFrameTool');

export default function BorderFrameTool() {
  return <GenericFilterTool config={config} />;
}
