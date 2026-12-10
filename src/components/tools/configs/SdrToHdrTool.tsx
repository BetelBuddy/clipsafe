import GenericFilterTool from '../GenericFilterTool';
import { getToolConfig } from '@/lib/toolConfigs';

const config = getToolConfig('SdrToHdrTool');

export default function SdrToHdrTool() {
  return <GenericFilterTool config={config} />;
}
