import GenericFilterTool from '../GenericFilterTool';
import { getToolConfig } from '@/lib/toolConfigs';

const config = getToolConfig('ImageOverlayTool');

export default function ImageOverlayTool() {
  return <GenericFilterTool config={config} />;
}
