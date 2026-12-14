import GenericFilterTool from '../GenericFilterTool';
import { getToolConfig } from '@/lib/toolConfigs';

const config = getToolConfig('FreezeFrameTool');

export default function FreezeFrameTool() {
  return <GenericFilterTool config={config} />;
}
