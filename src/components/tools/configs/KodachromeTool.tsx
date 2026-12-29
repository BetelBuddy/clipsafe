import GenericFilterTool from '../GenericFilterTool';
import { PRO_COLOR_CONFIGS } from '@/lib/toolConfigs/proColor';

const config = PRO_COLOR_CONFIGS.KodachromeTool;

export default function KodachromeTool() {
  return <GenericFilterTool config={config} />;
}
