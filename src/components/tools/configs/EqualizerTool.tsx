import GenericFilterTool from '../GenericFilterTool';
import { AUDIO_CONFIGS } from '@/lib/toolConfigs/audio';

const config = AUDIO_CONFIGS.EqualizerTool;

export default function EqualizerTool() {
  return <GenericFilterTool config={config} />;
}
