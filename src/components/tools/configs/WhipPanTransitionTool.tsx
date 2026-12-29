import GenericFilterTool from '../GenericFilterTool';
import { TRANSITIONS_CONFIGS } from '@/lib/toolConfigs/transitions';

const config = TRANSITIONS_CONFIGS.WhipPanTransitionTool;

export default function WhipPanTransitionTool() {
  return <GenericFilterTool config={config} />;
}
