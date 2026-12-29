import GenericFilterTool from '../GenericFilterTool';
import { AUDIO_CONFIGS } from '@/lib/toolConfigs/audio';

const config = AUDIO_CONFIGS.AudioVisualizerTool;

export default function AudioVisualizerTool() {
  return <GenericFilterTool config={config} />;
}
