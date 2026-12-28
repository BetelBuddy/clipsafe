import GenericFilterTool from '../GenericFilterTool';
import { AUDIO_CONFIGS } from '@/lib/toolConfigs/audio';

const config = AUDIO_CONFIGS.AudioFadeTool;

export default function AudioFadeTool() {
  return <GenericFilterTool config={config} />;
}
