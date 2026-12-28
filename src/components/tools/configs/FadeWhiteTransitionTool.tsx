import GenericFilterTool from '../GenericFilterTool';
import { TRANSITIONS_CONFIGS } from '@/lib/toolConfigs/transitions';

const config = TRANSITIONS_CONFIGS.FadeWhiteTransitionTool;

export default function FadeWhiteTransitionTool() {
  return <GenericFilterTool config={config} />;
}
