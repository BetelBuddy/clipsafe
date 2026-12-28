import GenericFilterTool from '../GenericFilterTool';
import { STABILIZE_AI_CONFIGS } from '@/lib/toolConfigs/stabilizeAi';

const config = STABILIZE_AI_CONFIGS.BackgroundRemoveTool;

export default function BackgroundRemoveTool() {
  return <GenericFilterTool config={config} />;
}
