import GenericFilterTool from '../GenericFilterTool';
import { TRANSITIONS_CONFIGS } from '@/lib/toolConfigs/transitions';

const config = TRANSITIONS_CONFIGS.WipeLeftTransitionTool;

export default function WipeLeftTransitionTool() {
  return <GenericFilterTool config={config} />;
}
