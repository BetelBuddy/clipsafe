import GenericFilterTool from '../GenericFilterTool';
import { getToolConfig } from '@/lib/toolConfigs';

const config = getToolConfig('WipeRightTransitionTool');

export default function WipeRightTransitionTool() {
  return <GenericFilterTool config={config} />;
}
