import GenericFilterTool from '../GenericFilterTool';
import { getToolConfig } from '@/lib/toolConfigs';

const config = getToolConfig('FadeBlackTransitionTool');

export default function FadeBlackTransitionTool() {
  return <GenericFilterTool config={config} />;
}
