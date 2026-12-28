import GenericFilterTool from '../GenericFilterTool';
import { STABILIZE_AI_CONFIGS } from '@/lib/toolConfigs/stabilizeAi';

const config = STABILIZE_AI_CONFIGS.SmartCropAiTool;

export default function SmartCropAiTool() {
  return <GenericFilterTool config={config} />;
}
