import GenericFilterTool from '../GenericFilterTool';
import { AUDIO_CONFIGS } from '@/lib/toolConfigs/audio';

const config = AUDIO_CONFIGS.AudioReverseTool;

export default function AudioReverseTool() {
  return <GenericFilterTool config={config} />;
}
