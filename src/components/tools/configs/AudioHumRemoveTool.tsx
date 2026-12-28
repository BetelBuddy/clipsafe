import GenericFilterTool from '../GenericFilterTool';
import { STABILIZE_AI_CONFIGS } from '@/lib/toolConfigs/stabilizeAi';

const config = STABILIZE_AI_CONFIGS.AudioHumRemoveTool;

export default function AudioHumRemoveTool() {
  return <GenericFilterTool config={config} />;
}
