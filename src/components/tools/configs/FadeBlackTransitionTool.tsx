import GenericFilterTool from '../GenericFilterTool';
import { TRANSITIONS_CONFIGS } from '@/lib/toolConfigs/transitions';

const config = TRANSITIONS_CONFIGS.FadeBlackTransitionTool;

export default function FadeBlackTransitionTool() {
  return <GenericFilterTool config={config} />;
}
