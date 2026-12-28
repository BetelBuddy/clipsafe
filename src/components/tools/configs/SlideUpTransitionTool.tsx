import GenericFilterTool from '../GenericFilterTool';
import { TRANSITIONS_CONFIGS } from '@/lib/toolConfigs/transitions';

const config = TRANSITIONS_CONFIGS.SlideUpTransitionTool;

export default function SlideUpTransitionTool() {
  return <GenericFilterTool config={config} />;
}
