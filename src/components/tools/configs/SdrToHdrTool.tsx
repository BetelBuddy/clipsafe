import GenericFilterTool from '../GenericFilterTool';
import { PRO_COLOR_CONFIGS } from '@/lib/toolConfigs/proColor';

const config = PRO_COLOR_CONFIGS.SdrToHdrTool;

export default function SdrToHdrTool() {
  return <GenericFilterTool config={config} />;
}
