import GenericFilterTool from '../GenericFilterTool';
import { getToolConfig } from '@/lib/toolConfigs';

const config = getToolConfig('PixelateTool');

export default function PixelateTool() {
  return <GenericFilterTool config={config} />;
}
