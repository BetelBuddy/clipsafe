import GenericFilterTool from '../GenericFilterTool';
import { getToolConfig } from '@/lib/toolConfigs';

const config = getToolConfig('FalseColorTool');

export default function FalseColorTool() {
  return <GenericFilterTool config={config} />;
}
