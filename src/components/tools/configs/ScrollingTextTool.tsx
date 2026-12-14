import GenericFilterTool from '../GenericFilterTool';
import { getToolConfig } from '@/lib/toolConfigs';

const config = getToolConfig('ScrollingTextTool');

export default function ScrollingTextTool() {
  return <GenericFilterTool config={config} />;
}
