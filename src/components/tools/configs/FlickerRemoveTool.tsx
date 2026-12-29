import GenericFilterTool from '../GenericFilterTool';
import { STABILIZE_AI_CONFIGS } from '@/lib/toolConfigs/stabilizeAi';

const config = STABILIZE_AI_CONFIGS.FlickerRemoveTool;

export default function FlickerRemoveTool() {
  return <GenericFilterTool config={config} />;
}
