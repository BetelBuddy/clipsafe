import GenericFilterTool from '../GenericFilterTool';
import { getToolConfig } from '@/lib/toolConfigs';

const config = getToolConfig('ZebraStripesTool');

export default function ZebraStripesTool() {
  return <GenericFilterTool config={config} />;
}
