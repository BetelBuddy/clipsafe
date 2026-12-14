import GenericFilterTool from '../GenericFilterTool';
import { getToolConfig } from '@/lib/toolConfigs';

const config = getToolConfig('EveryNthFrameTool');

export default function EveryNthFrameTool() {
  return <GenericFilterTool config={config} />;
}
