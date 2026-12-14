import GenericFilterTool from '../GenericFilterTool';
import { getToolConfig } from '@/lib/toolConfigs';

const config = getToolConfig('RgbParadeTool');

export default function RgbParadeTool() {
  return <GenericFilterTool config={config} />;
}
