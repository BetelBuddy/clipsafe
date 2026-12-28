import GenericFilterTool from '../GenericFilterTool';
import { PRO_COLOR_CONFIGS } from '@/lib/toolConfigs/proColor';

const config = PRO_COLOR_CONFIGS.VectorscopeTool;

export default function VectorscopeTool() {
  return <GenericFilterTool config={config} />;
}
