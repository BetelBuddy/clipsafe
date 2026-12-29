import GenericFilterTool from '../GenericFilterTool';
import { TRANSITIONS_CONFIGS } from '@/lib/toolConfigs/transitions';

const config = TRANSITIONS_CONFIGS.Spin360TransitionTool;

export default function Spin360TransitionTool() {
  return <GenericFilterTool config={config} />;
}
