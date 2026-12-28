import GenericFilterTool from '../GenericFilterTool';
import { STABILIZE_AI_CONFIGS } from '@/lib/toolConfigs/stabilizeAi';

const config = STABILIZE_AI_CONFIGS.AutoReframeTool;

export default function AutoReframeTool() {
  return <GenericFilterTool config={config} />;
}
