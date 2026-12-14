import GenericFilterTool from '../GenericFilterTool';
import { getToolConfig } from '@/lib/toolConfigs';

const config = getToolConfig('SrtBurnInTool');

export default function SrtBurnInTool() {
  return <GenericFilterTool config={config} />;
}
