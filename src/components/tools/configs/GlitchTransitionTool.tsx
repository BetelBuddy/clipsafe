import GenericFilterTool from '../GenericFilterTool';
import { TRANSITIONS_CONFIGS } from '@/lib/toolConfigs/transitions';

const config = TRANSITIONS_CONFIGS.GlitchTransitionTool;

export default function GlitchTransitionTool() {
  return <GenericFilterTool config={config} />;
}
