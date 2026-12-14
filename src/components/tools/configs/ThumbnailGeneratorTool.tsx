import GenericFilterTool from '../GenericFilterTool';
import { getToolConfig } from '@/lib/toolConfigs';

const config = getToolConfig('ThumbnailGeneratorTool');

export default function ThumbnailGeneratorTool() {
  return <GenericFilterTool config={config} />;
}
