import GenericFilterTool from '../GenericFilterTool';
import { getToolConfig } from '@/lib/toolConfigs';

const config = getToolConfig('FlipTool');

export default function FlipTool() {
  return <GenericFilterTool config={config} />;
}
