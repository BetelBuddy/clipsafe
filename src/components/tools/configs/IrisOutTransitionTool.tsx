import GenericFilterTool from '../GenericFilterTool';
import { getToolConfig } from '@/lib/toolConfigs';

const config = getToolConfig('IrisOutTransitionTool');

export default function IrisOutTransitionTool() {
  return <GenericFilterTool config={config} />;
}
