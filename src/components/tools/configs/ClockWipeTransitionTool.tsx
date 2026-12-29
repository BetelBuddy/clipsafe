import GenericFilterTool from '../GenericFilterTool';
import { TRANSITIONS_CONFIGS } from '@/lib/toolConfigs/transitions';

const config = TRANSITIONS_CONFIGS.ClockWipeTransitionTool;

export default function ClockWipeTransitionTool() {
  return <GenericFilterTool config={config} />;
}
