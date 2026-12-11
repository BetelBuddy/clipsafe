import GenericFilterTool from '../GenericFilterTool';
import { getToolConfig } from '@/lib/toolConfigs';

const config = getToolConfig('GlitchTransitionTool');

export default function GlitchTransitionTool() {
  return <GenericFilterTool config={config} />;
}
