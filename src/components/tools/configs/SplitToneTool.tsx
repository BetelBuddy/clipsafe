import GenericFilterTool from '../GenericFilterTool';
import { getToolConfig } from '@/lib/toolConfigs';

const config = getToolConfig('SplitToneTool');

export default function SplitToneTool() {
  return <GenericFilterTool config={config} />;
}
