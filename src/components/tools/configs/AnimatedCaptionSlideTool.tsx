import GenericFilterTool from '../GenericFilterTool';
import { getToolConfig } from '@/lib/toolConfigs';

const config = getToolConfig('AnimatedCaptionSlideTool');

export default function AnimatedCaptionSlideTool() {
  return <GenericFilterTool config={config} />;
}
