import GenericFilterTool from '../GenericFilterTool';
import { STABILIZE_AI_CONFIGS } from '@/lib/toolConfigs/stabilizeAi';

const config = STABILIZE_AI_CONFIGS.VideoStabilizeTool;

export default function VideoStabilizeTool() {
  return <GenericFilterTool config={config} />;
}
