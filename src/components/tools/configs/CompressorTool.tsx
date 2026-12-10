import GenericFilterTool from '../GenericFilterTool';
import { getToolConfig } from '@/lib/toolConfigs';

const config = getToolConfig('CompressorTool');

export default function CompressorTool() {
  return <GenericFilterTool config={config} />;
}
