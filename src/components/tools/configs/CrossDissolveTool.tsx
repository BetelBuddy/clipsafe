import GenericFilterTool from '../GenericFilterTool';
import { getToolConfig } from '@/lib/toolConfigs';

const config = getToolConfig('CrossDissolveTool');

export default function CrossDissolveTool() {
  return <GenericFilterTool config={config} />;
}
