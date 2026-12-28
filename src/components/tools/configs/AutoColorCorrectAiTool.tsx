import GenericFilterTool from '../GenericFilterTool';
import { STABILIZE_AI_CONFIGS } from '@/lib/toolConfigs/stabilizeAi';

const config = STABILIZE_AI_CONFIGS.AutoColorCorrectAiTool;

export default function AutoColorCorrectAiTool() {
  return <GenericFilterTool config={config} />;
}
