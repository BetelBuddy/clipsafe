import GenericFilterTool from '../GenericFilterTool';
import { AUDIO_CONFIGS } from '@/lib/toolConfigs/audio';

const config = AUDIO_CONFIGS.AudioDelayTool;

export default function AudioDelayTool() {
  return <GenericFilterTool config={config} />;
}
