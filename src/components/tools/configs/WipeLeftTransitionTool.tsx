import GenericFilterTool from '../GenericFilterTool';
import { getToolConfig } from '@/lib/toolConfigs';

const config = getToolConfig('WipeLeftTransitionTool');

export default function WipeLeftTransitionTool() {
  return <GenericFilterTool config={config} />;
}
