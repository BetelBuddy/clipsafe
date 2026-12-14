import GenericFilterTool from '../GenericFilterTool';
import { getToolConfig } from '@/lib/toolConfigs';

const config = getToolConfig('ZoomInTransitionTool');

export default function ZoomInTransitionTool() {
  return <GenericFilterTool config={config} />;
}
