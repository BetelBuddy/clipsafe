import GenericFilterTool from '../GenericFilterTool';
import { STABILIZE_AI_CONFIGS } from '@/lib/toolConfigs/stabilizeAi';

const config = STABILIZE_AI_CONFIGS.DeadPixelFixTool;

export default function DeadPixelFixTool() {
  return <GenericFilterTool config={config} />;
}
