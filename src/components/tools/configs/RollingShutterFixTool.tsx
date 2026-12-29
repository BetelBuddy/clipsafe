import GenericFilterTool from '../GenericFilterTool';
import { STABILIZE_AI_CONFIGS } from '@/lib/toolConfigs/stabilizeAi';

const config = STABILIZE_AI_CONFIGS.RollingShutterFixTool;

export default function RollingShutterFixTool() {
  return <GenericFilterTool config={config} />;
}
