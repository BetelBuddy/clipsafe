import GenericFilterTool from '../GenericFilterTool';
import { STABILIZE_AI_CONFIGS } from '@/lib/toolConfigs/stabilizeAi';

const config = STABILIZE_AI_CONFIGS.HorizonLevelTool;

export default function HorizonLevelTool() {
  return <GenericFilterTool config={config} />;
}
