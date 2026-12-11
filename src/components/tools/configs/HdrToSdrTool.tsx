import GenericFilterTool from '../GenericFilterTool';
import { getToolConfig } from '@/lib/toolConfigs';

const config = getToolConfig('HdrToSdrTool');

export default function HdrToSdrTool() {
  return <GenericFilterTool config={config} />;
}
