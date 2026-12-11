import GenericFilterTool from '../GenericFilterTool';
import { getToolConfig } from '@/lib/toolConfigs';

const config = getToolConfig('BitrateGraphTool');

export default function BitrateGraphTool() {
  return <GenericFilterTool config={config} />;
}
