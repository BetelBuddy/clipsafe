import GenericFilterTool from '../GenericFilterTool';
import { getToolConfig } from '@/lib/toolConfigs';

const config = getToolConfig('BackgroundRemoveTool');

export default function BackgroundRemoveTool() {
  return <GenericFilterTool config={config} />;
}
