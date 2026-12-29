import GenericFilterTool from '../GenericFilterTool';
import { PRO_COLOR_CONFIGS } from '@/lib/toolConfigs/proColor';

const config = PRO_COLOR_CONFIGS.RgbParadeTool;

export default function RgbParadeTool() {
  return <GenericFilterTool config={config} />;
}
