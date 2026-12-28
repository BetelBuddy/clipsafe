import GenericFilterTool from '../GenericFilterTool';
import { TRANSITIONS_CONFIGS } from '@/lib/toolConfigs/transitions';

const config = TRANSITIONS_CONFIGS.SlideDownTransitionTool;

export default function SlideDownTransitionTool() {
  return <GenericFilterTool config={config} />;
}
