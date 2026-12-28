import GenericFilterTool from '../GenericFilterTool';
import { PRO_COLOR_CONFIGS } from '@/lib/toolConfigs/proColor';

const config = PRO_COLOR_CONFIGS.SplitToneTool;

export default function SplitToneTool() {
  return <GenericFilterTool config={config} />;
}
