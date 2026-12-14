import GenericFilterTool from '../GenericFilterTool';
import { getToolConfig } from '@/lib/toolConfigs';

const config = getToolConfig('Scale2xTool');

export default function Scale2xTool() {
  return <GenericFilterTool config={config} />;
}
