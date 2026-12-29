import GenericFilterTool from '../GenericFilterTool';
import { PRO_COLOR_CONFIGS } from '@/lib/toolConfigs/proColor';

const config = PRO_COLOR_CONFIGS.AcesConvertTool;

export default function AcesConvertTool() {
  return <GenericFilterTool config={config} />;
}
