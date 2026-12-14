import GenericFilterTool from '../GenericFilterTool';
import { getToolConfig } from '@/lib/toolConfigs';

const config = getToolConfig('SlideRightTransitionTool');

export default function SlideRightTransitionTool() {
  return <GenericFilterTool config={config} />;
}
