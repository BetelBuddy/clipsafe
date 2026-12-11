import GenericFilterTool from '../GenericFilterTool';
import { getToolConfig } from '@/lib/toolConfigs';

const config = getToolConfig('FadeWhiteTransitionTool');

export default function FadeWhiteTransitionTool() {
  return <GenericFilterTool config={config} />;
}
