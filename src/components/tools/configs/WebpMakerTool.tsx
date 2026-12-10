import GenericFilterTool from '../GenericFilterTool';
import { getToolConfig } from '@/lib/toolConfigs';

const config = getToolConfig('WebpMakerTool');

export default function WebpMakerTool() {
  return <GenericFilterTool config={config} />;
}
