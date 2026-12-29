import GenericFilterTool from '../GenericFilterTool';
import { TRANSITIONS_CONFIGS } from '@/lib/toolConfigs/transitions';

const config = TRANSITIONS_CONFIGS.SlideRightTransitionTool;

export default function SlideRightTransitionTool() {
  return <GenericFilterTool config={config} />;
}
