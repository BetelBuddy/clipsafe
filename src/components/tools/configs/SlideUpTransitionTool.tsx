import GenericFilterTool from '../GenericFilterTool';
import { getToolConfig } from '@/lib/toolConfigs';

const config = getToolConfig('SlideUpTransitionTool');

export default function SlideUpTransitionTool() {
  return <GenericFilterTool config={config} />;
}
