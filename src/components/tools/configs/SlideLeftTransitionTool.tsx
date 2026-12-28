import GenericFilterTool from '../GenericFilterTool';
import { TRANSITIONS_CONFIGS } from '@/lib/toolConfigs/transitions';

const config = TRANSITIONS_CONFIGS.SlideLeftTransitionTool;

export default function SlideLeftTransitionTool() {
  return <GenericFilterTool config={config} />;
}
