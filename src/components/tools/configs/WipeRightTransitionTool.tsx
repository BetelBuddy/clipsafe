import GenericFilterTool from '../GenericFilterTool';
import { TRANSITIONS_CONFIGS } from '@/lib/toolConfigs/transitions';

const config = TRANSITIONS_CONFIGS.WipeRightTransitionTool;

export default function WipeRightTransitionTool() {
  return <GenericFilterTool config={config} />;
}
