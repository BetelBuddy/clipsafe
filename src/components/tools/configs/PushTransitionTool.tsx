import GenericFilterTool from '../GenericFilterTool';
import { TRANSITIONS_CONFIGS } from '@/lib/toolConfigs/transitions';

const config = TRANSITIONS_CONFIGS.PushTransitionTool;

export default function PushTransitionTool() {
  return <GenericFilterTool config={config} />;
}
