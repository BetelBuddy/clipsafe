import GenericFilterTool from '../GenericFilterTool';
import { STABILIZE_AI_CONFIGS } from '@/lib/toolConfigs/stabilizeAi';

const config = STABILIZE_AI_CONFIGS.AutoEnhanceTool;

export default function AutoEnhanceTool() {
  return <GenericFilterTool config={config} />;
}
