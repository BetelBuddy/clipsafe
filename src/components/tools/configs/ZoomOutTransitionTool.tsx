import GenericFilterTool from '../GenericFilterTool';
import { TRANSITIONS_CONFIGS } from '@/lib/toolConfigs/transitions';

const config = TRANSITIONS_CONFIGS.ZoomOutTransitionTool;

export default function ZoomOutTransitionTool() {
  return <GenericFilterTool config={config} />;
}
