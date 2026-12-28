import GenericFilterTool from '../GenericFilterTool';
import { STABILIZE_AI_CONFIGS } from '@/lib/toolConfigs/stabilizeAi';

const config = STABILIZE_AI_CONFIGS.AutoRotateFixTool;

export default function AutoRotateFixTool() {
  return <GenericFilterTool config={config} />;
}
