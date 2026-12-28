import GenericFilterTool from '../GenericFilterTool';
import { TRANSITIONS_CONFIGS } from '@/lib/toolConfigs/transitions';

const config = TRANSITIONS_CONFIGS.ZoomInTransitionTool;

export default function ZoomInTransitionTool() {
  return <GenericFilterTool config={config} />;
}
