import GenericFilterTool from '../GenericFilterTool';
import { getToolConfig } from '@/lib/toolConfigs';

const config = getToolConfig('SlideLeftTransitionTool');

export default function SlideLeftTransitionTool() {
  return <GenericFilterTool config={config} />;
}
