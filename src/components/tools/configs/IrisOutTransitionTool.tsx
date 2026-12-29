import GenericFilterTool from '../GenericFilterTool';
import { TRANSITIONS_CONFIGS } from '@/lib/toolConfigs/transitions';

const config = TRANSITIONS_CONFIGS.IrisOutTransitionTool;

export default function IrisOutTransitionTool() {
  return <GenericFilterTool config={config} />;
}
