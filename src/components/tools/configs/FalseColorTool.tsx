import GenericFilterTool from '../GenericFilterTool';
import { PRO_COLOR_CONFIGS } from '@/lib/toolConfigs/proColor';

const config = PRO_COLOR_CONFIGS.FalseColorTool;

export default function FalseColorTool() {
  return <GenericFilterTool config={config} />;
}
