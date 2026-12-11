import GenericFilterTool from '../GenericFilterTool';
import { getToolConfig } from '@/lib/toolConfigs';

const config = getToolConfig('AutoEnhanceTool');

export default function AutoEnhanceTool() {
  return <GenericFilterTool config={config} />;
}
