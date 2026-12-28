import GenericFilterTool from '../GenericFilterTool';
import { TRANSITIONS_CONFIGS } from '@/lib/toolConfigs/transitions';

const config = TRANSITIONS_CONFIGS.IrisInTransitionTool;

export default function IrisInTransitionTool() {
  return <GenericFilterTool config={config} />;
}
