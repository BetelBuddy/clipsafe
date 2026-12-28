import GenericFilterTool from '../GenericFilterTool';
import { STABILIZE_AI_CONFIGS } from '@/lib/toolConfigs/stabilizeAi';

const config = STABILIZE_AI_CONFIGS.UpscaleAiTool;

export default function UpscaleAiTool() {
  return <GenericFilterTool config={config} />;
}
