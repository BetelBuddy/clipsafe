import GenericFilterTool from '../GenericFilterTool';
import { STABILIZE_AI_CONFIGS } from '@/lib/toolConfigs/stabilizeAi';

const config = STABILIZE_AI_CONFIGS.ShakeReduceTool;

export default function ShakeReduceTool() {
  return <GenericFilterTool config={config} />;
}
