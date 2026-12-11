import GenericFilterTool from '../GenericFilterTool';
import { getToolConfig } from '@/lib/toolConfigs';

const config = getToolConfig('BlurTool');

export default function BlurTool() {
  return <GenericFilterTool config={config} />;
}
