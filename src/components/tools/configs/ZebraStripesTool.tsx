import GenericFilterTool from '../GenericFilterTool';
import { PRO_COLOR_CONFIGS } from '@/lib/toolConfigs/proColor';

const config = PRO_COLOR_CONFIGS.ZebraStripesTool;

export default function ZebraStripesTool() {
  return <GenericFilterTool config={config} />;
}
