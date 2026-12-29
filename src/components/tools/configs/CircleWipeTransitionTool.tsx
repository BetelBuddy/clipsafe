import GenericFilterTool from '../GenericFilterTool';
import { TRANSITIONS_CONFIGS } from '@/lib/toolConfigs/transitions';

const config = TRANSITIONS_CONFIGS.CircleWipeTransitionTool;

export default function CircleWipeTransitionTool() {
  return <GenericFilterTool config={config} />;
}
