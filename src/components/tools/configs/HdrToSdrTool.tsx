import GenericFilterTool from '../GenericFilterTool';
import { PRO_COLOR_CONFIGS } from '@/lib/toolConfigs/proColor';

const config = PRO_COLOR_CONFIGS.HdrToSdrTool;

export default function HdrToSdrTool() {
  return <GenericFilterTool config={config} />;
}
