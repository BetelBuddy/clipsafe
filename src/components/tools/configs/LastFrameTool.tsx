import GenericFilterTool from '../GenericFilterTool';
import { getToolConfig } from '@/lib/toolConfigs';

const config = getToolConfig('LastFrameTool');

export default function LastFrameTool() {
  return <GenericFilterTool config={config} />;
}
