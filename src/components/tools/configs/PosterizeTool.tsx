import GenericFilterTool from '../GenericFilterTool';
import { getToolConfig } from '@/lib/toolConfigs';

const config = getToolConfig('PosterizeTool');

export default function PosterizeTool() {
  return <GenericFilterTool config={config} />;
}
