import GenericFilterTool from '../GenericFilterTool';
import { getToolConfig } from '@/lib/toolConfigs';

const config = getToolConfig('Av1EncodeTool');

export default function Av1EncodeTool() {
  return <GenericFilterTool config={config} />;
}
