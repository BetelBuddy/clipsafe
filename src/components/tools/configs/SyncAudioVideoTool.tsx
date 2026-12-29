import GenericFilterTool from '../GenericFilterTool';
import { STABILIZE_AI_CONFIGS } from '@/lib/toolConfigs/stabilizeAi';

const config = STABILIZE_AI_CONFIGS.SyncAudioVideoTool;

export default function SyncAudioVideoTool() {
  return <GenericFilterTool config={config} />;
}
