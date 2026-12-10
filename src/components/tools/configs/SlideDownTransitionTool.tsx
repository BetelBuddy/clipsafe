import GenericFilterTool from '../GenericFilterTool';
import { getToolConfig } from '@/lib/toolConfigs';

const config = getToolConfig('SlideDownTransitionTool');

export default function SlideDownTransitionTool() {
  return <GenericFilterTool config={config} />;
}
