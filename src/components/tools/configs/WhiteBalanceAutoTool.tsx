import GenericFilterTool from '../GenericFilterTool';
import { PRO_COLOR_CONFIGS } from '@/lib/toolConfigs/proColor';

const config = PRO_COLOR_CONFIGS.WhiteBalanceAutoTool;

export default function WhiteBalanceAutoTool() {
  return <GenericFilterTool config={config} />;
}
