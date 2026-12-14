import GenericFilterTool from '../GenericFilterTool';
import { getToolConfig } from '@/lib/toolConfigs';

const config = getToolConfig('ThumbnailGridTool');

export default function ThumbnailGridTool() {
  return <GenericFilterTool config={config} />;
}
