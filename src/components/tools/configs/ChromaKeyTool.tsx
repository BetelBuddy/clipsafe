import GenericFilterTool from '../GenericFilterTool';
import { getToolConfig } from '@/lib/toolConfigs';

const config = getToolConfig('ChromaKeyTool');

export default function ChromaKeyTool() {
  return <GenericFilterTool config={config} />;
}
