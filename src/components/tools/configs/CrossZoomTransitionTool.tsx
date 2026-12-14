import GenericFilterTool from '../GenericFilterTool';
import { getToolConfig } from '@/lib/toolConfigs';

const config = getToolConfig('CrossZoomTransitionTool');

export default function CrossZoomTransitionTool() {
  return <GenericFilterTool config={config} />;
}
