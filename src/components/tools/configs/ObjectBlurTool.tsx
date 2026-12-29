import GenericFilterTool from '../GenericFilterTool';
import { STABILIZE_AI_CONFIGS } from '@/lib/toolConfigs/stabilizeAi';

const config = STABILIZE_AI_CONFIGS.ObjectBlurTool;

export default function ObjectBlurTool() {
  return <GenericFilterTool config={config} />;
}
