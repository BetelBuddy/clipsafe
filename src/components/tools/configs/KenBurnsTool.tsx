import GenericFilterTool from '../GenericFilterTool';
import { getToolConfig } from '@/lib/toolConfigs';

const config = getToolConfig('KenBurnsTool');

export default function KenBurnsTool() {
  return <GenericFilterTool config={config} />;
}
