import GenericFilterTool from '../GenericFilterTool';
import { getToolConfig } from '@/lib/toolConfigs';

const config = getToolConfig('PushTransitionTool');

export default function PushTransitionTool() {
  return <GenericFilterTool config={config} />;
}
