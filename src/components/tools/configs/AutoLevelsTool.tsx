import GenericFilterTool from '../GenericFilterTool';
import { getToolConfig } from '@/lib/toolConfigs';

const config = getToolConfig('AutoLevelsTool');

export default function AutoLevelsTool() {
  return <GenericFilterTool config={config} />;
}
