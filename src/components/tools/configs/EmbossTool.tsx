import GenericFilterTool from '../GenericFilterTool';
import { getToolConfig } from '@/lib/toolConfigs';

const config = getToolConfig('EmbossTool');

export default function EmbossTool() {
  return <GenericFilterTool config={config} />;
}
