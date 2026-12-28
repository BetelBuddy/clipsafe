import GenericFilterTool from '../GenericFilterTool';
import { TRANSITIONS_CONFIGS } from '@/lib/toolConfigs/transitions';

const config = TRANSITIONS_CONFIGS.CrossZoomTransitionTool;

export default function CrossZoomTransitionTool() {
  return <GenericFilterTool config={config} />;
}
