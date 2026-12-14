import GenericFilterTool from '../GenericFilterTool';
import { getToolConfig } from '@/lib/toolConfigs';

const config = getToolConfig('ZoomOutTransitionTool');

export default function ZoomOutTransitionTool() {
  return <GenericFilterTool config={config} />;
}
