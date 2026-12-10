import GenericFilterTool from '../GenericFilterTool';
import { getToolConfig } from '@/lib/toolConfigs';

const config = getToolConfig('WhipPanTransitionTool');

export default function WhipPanTransitionTool() {
  return <GenericFilterTool config={config} />;
}
