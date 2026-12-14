import GenericFilterTool from '../GenericFilterTool';
import { getToolConfig } from '@/lib/toolConfigs';

const config = getToolConfig('IrisInTransitionTool');

export default function IrisInTransitionTool() {
  return <GenericFilterTool config={config} />;
}
