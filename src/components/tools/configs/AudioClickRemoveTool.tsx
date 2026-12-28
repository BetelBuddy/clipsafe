import GenericFilterTool from '../GenericFilterTool';
import { STABILIZE_AI_CONFIGS } from '@/lib/toolConfigs/stabilizeAi';

const config = STABILIZE_AI_CONFIGS.AudioClickRemoveTool;

export default function AudioClickRemoveTool() {
  return <GenericFilterTool config={config} />;
}
